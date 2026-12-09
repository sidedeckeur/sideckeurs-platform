import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://db.ygoprodeck.com/api/v7/';
const dataDir = process.env.STM_DATA_DIR;
if (dataDir && (!path.isAbsolute(dataDir) || !fs.statSync(dataDir).isDirectory())) {
  throw new Error('STM_DATA_DIR must be an existing absolute directory');
}
const FILE = dataDir ? path.join(dataDir, 'card-catalog.json') : fileURLToPath(
  new URL('./card-catalog.json', import.meta.url)
);

const MAX_CATALOG_BYTES = 64 * 1024 * 1024;
const MAX_VERSION_BYTES = 64 * 1024;
const MAX_CARDS = 100000;

let snapshot = null;
let byId = new Map();
let byName = new Map();
let pending = null;

function normalize(value) {
  return String(value).normalize('NFKC')
    .trim().toLowerCase();
}

function prepare(data) {
  if (!data || !Array.isArray(data.cards) ||
      data.cards.length < 10000 ||
      data.cards.length > MAX_CARDS ||
      typeof data.version !== 'string' ||
      !data.version.trim() ||
      data.version.length > 128) {
    throw new Error('Invalid card catalog');
  }

  const ids = new Map();
  const names = new Map();

  for (const card of data.cards) {
    if (!card || typeof card !== 'object' ||
        !Number.isSafeInteger(card.id) ||
        card.id <= 0 ||
        typeof card.name !== 'string' ||
        !card.name.trim() ||
        card.name.length > 512 ||
        (card.desc !== undefined &&
          (typeof card.desc !== 'string' ||
           card.desc.length > 32768)) ||
        (card.card_images !== undefined &&
          !Array.isArray(card.card_images))) {
      throw new Error('Invalid card');
    }

    ids.set(String(card.id), card);
    names.set(normalize(card.name), card);
  }

  for (const card of data.cards) {
    for (const image of card.card_images || []) {
      if (Number.isSafeInteger(image.id) &&
          !ids.has(String(image.id))) {
        ids.set(String(image.id), card);
      }
    }
  }

  return { ids, names };
}

function activate(data, indexes) {
  snapshot = data;
  byId = indexes.ids;
  byName = indexes.names;
}

if (fs.existsSync(FILE)) {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    activate(data, prepare(data));
  } catch (error) {
    console.warn('Card catalog:', error.message);
  }
}

async function request(endpoint) {
  const response = await fetch(BASE + endpoint, {
    signal: AbortSignal.timeout(120000),
    cache: 'no-cache'
  });

  if (!response.ok) {
    throw new Error('YGOPRODeck HTTP ' + response.status);
  }

  const limit = endpoint === 'checkDBVer.php'
    ? MAX_VERSION_BYTES
    : MAX_CATALOG_BYTES;

  const declared = Number(
    response.headers.get('content-length')
  );

  if (declared > limit) {
    await response.body?.cancel();
    throw new Error('Remote response too large');
  }

  if (!response.body) {
    throw new Error('Missing remote response body');
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const {done, value} = await reader.read();

      if (done) break;

      total += value.byteLength;

      if (total > limit) {
        await reader.cancel();
        throw new Error('Remote response too large');
      }

      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return JSON.parse(
    Buffer.concat(chunks, total).toString('utf8')
  );
}

async function remoteVersion() {
  const result = await request('checkDBVer.php');
  const entry = result[0];

  if (typeof entry?.database_version !== 'string') {
    throw new Error('Invalid remote version');
  }

  return entry;
}

export function catalogStatus() {
  return {
    ready: Boolean(snapshot),
    version: snapshot?.version ?? null,
    cards: snapshot?.cards.length ?? 0,
    indexedIds: byId.size,
    lastSync: snapshot?.lastSync ?? null,
    sourceUpdated: snapshot?.sourceUpdated ?? null
  };
}

export function findCards({ id, name, fname } = {}) {
  if (id !== undefined) {
    const key = String(id).replace(/^0+(?=\d)/, '');
    const card = byId.get(key);
    return card ? [card] : [];
  }

  if (name !== undefined) {
    const card = byName.get(normalize(name));
    return card ? [card] : [];
  }

  const query = normalize(fname ?? '');
  if (!query || !snapshot) return [];

  return snapshot.cards.filter(
    card => normalize(card.name).includes(query)
  );
}

async function synchronize() {
  const version = await remoteVersion();

  if (snapshot?.version === version.database_version) {
    return { ...catalogStatus(), updated: false };
  }

  const result = await request('cardinfo.php');
  const confirmed = await remoteVersion();

  if (confirmed.database_version !== version.database_version) {
    throw new Error('Remote version changed during download');
  }

  const next = {
    version: version.database_version,
    sourceUpdated: version.last_update,
    lastSync: new Date().toISOString(),
    cards: result.data
  };

  const indexes = prepare(next);

  if (snapshot &&
      next.cards.length < snapshot.cards.length * 0.9) {
    throw new Error('Unexpected catalog size reduction');
  }

  const temporary = FILE + '.write';

  try {
    fs.writeFileSync(temporary, JSON.stringify(next), {
      mode: 0o600,
      flush: true
    });
    fs.renameSync(temporary, FILE);
  } finally {
    if (fs.existsSync(temporary)) {
      fs.unlinkSync(temporary);
    }
  }

  activate(next, indexes);

  return { ...catalogStatus(), updated: true };
}

export function syncCatalog() {
  if (!pending) {
    pending = synchronize().finally(() => {
      pending = null;
    });
  }

  return pending;
}
