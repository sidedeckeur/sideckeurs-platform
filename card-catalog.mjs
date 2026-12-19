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
let searchIndex = [];
let frenchCount = 0;
let frenchRetryAt = 0;

function normalize(value) {
  return String(value).normalize('NFKD').replace(/\p{M}/gu,'')
    .replace(/[’‘]/g,"'").trim().toLowerCase();
}
const validName=v=>typeof v==='string'&&v.trim()&&v.length<=512;
const frName=(card,data=snapshot)=>data?.frenchNames?.[card.id]||card.name_fr||card.nameFr||'';
const raritiesOf=card=>[...new Set((Array.isArray(card.card_sets)?card.card_sets:[]).map(s=>s?.set_rarity).filter(v=>typeof v==='string'&&v.length>0&&v.length<=100))].sort((a,b)=>a.localeCompare(b));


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
    const fr=frName(card,data);if(validName(fr)&&!names.has(normalize(fr)))names.set(normalize(fr),card);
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
  searchIndex=data.cards.map(card=>({card,fr:validName(frName(card,data))?frName(card,data):'',keys:[normalize(card.name),normalize(frName(card,data))].filter(Boolean),rarities:raritiesOf(card)}));
  frenchCount=searchIndex.reduce((n,x)=>n+Number(Boolean(x.fr)),0);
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
    frenchNames: frenchCount,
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

  return searchIndex.filter(x=>x.keys.some(k=>k.includes(query))).map(x=>x.card);
}

// Compact, paginated public search — no card text or pricing payload required.
export function searchCards({query='',rarity='',page=1,limit=18}={}){
  const q=normalize(query),rr=normalize(rarity);
  if(q.length<2||!snapshot)return {data:[],total:0,rarities:[],page};
  const matches=searchIndex.filter(x=>x.keys.some(k=>k.includes(q)));
  const rarities=[...new Set(matches.flatMap(x=>x.rarities))].sort((a,b)=>a.localeCompare(b));
  const rank=x=>x.keys.includes(q)?0:x.keys.some(k=>k.startsWith(q))?1:2;
  const filtered=matches.filter(x=>!rr||x.rarities.some(r=>normalize(r)===rr)).sort((a,b)=>rank(a)-rank(b)||a.card.name.localeCompare(b.card.name));
  const data=filtered.slice((page-1)*limit,page*limit).map(({card,fr,rarities})=>({
    id:card.id,name:card.name,nameFr:fr,rarities,
    images:[...new Set((card.card_images||[]).map(x=>x.id).filter(id=>Number.isSafeInteger(id)&&id>0&&id<=9999999999))].slice(0,24)
  }));
  return {data,total:filtered.length,rarities,page};
}
async function frenchNames(version,cards,previous={}){
  if(process.env.STM_CARD_SYNC_FR!=='1'||Date.now()<frenchRetryAt)return null;
  try{
    const response=await request('cardinfo.php?language=fr'),ids=new Set(cards.map(c=>c.id)),names={};
    if(!Array.isArray(response.data)||response.data.length<5000)throw Error('French catalog incomplete');
    for(const c of response.data)if(ids.has(c?.id)&&validName(c.name))names[c.id]=c.name;
    if(Object.keys(names).length<5000)throw Error('French catalog incomplete');
    return {frenchNames:{...Object.fromEntries(Object.entries(previous).filter(([id,v])=>ids.has(Number(id))&&validName(v))),...names},frenchVersion:version.database_version};
  }catch(error){frenchRetryAt=Date.now()+3600000;console.warn('[Card catalog] French translations unavailable; English retained');return null;}
}
function persistCatalog(next,indexes){
  const temporary=FILE+'.write';
  try{fs.writeFileSync(temporary,JSON.stringify(next),{mode:0o600,flush:true});fs.renameSync(temporary,FILE);}
  finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
  activate(next,indexes);
}
async function synchronize() {
  const version = await remoteVersion();

  if (snapshot?.version === version.database_version) {
    if(snapshot.frenchVersion!==version.database_version){
      const fr=await frenchNames(version,snapshot.cards,snapshot.frenchNames);
      if(fr){const next={...snapshot,...fr};persistCatalog(next,prepare(next));return {...catalogStatus(),updated:true};}
    }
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
    cards: result.data,
    ...(snapshot?.frenchNames?{frenchNames:snapshot.frenchNames,frenchVersion:snapshot.frenchVersion}:{}),
    ...(Array.isArray(result.data)?await frenchNames(version,result.data,snapshot?.frenchNames):null)
  };

  const indexes = prepare(next);

  if (snapshot &&
      next.cards.length < snapshot.cards.length * 0.9) {
    throw new Error('Unexpected catalog size reduction');
  }

  persistCatalog(next,indexes);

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
