import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = 'https://db.ygoprodeck.com/api/v7/';
const FILE = fileURLToPath(
  new URL('./card-catalog.json', import.meta.url)
);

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
      typeof data.version !== 'string') {
    throw new Error('Invalid card catalog');
  }

  const ids = new Map();
  const names = new Map();

  for (const card of data.cards) {
    if (!Number.isSafeInteger(card.id) ||
        typeof card.name !== 'string' ||
        !card.name.trim()) {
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

  return response.json();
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
