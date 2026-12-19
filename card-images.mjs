import fs from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';
import {findCards} from './card-catalog.mjs';

const MAX_IMAGE = 4 * 1024 * 1024;
const LIMIT = 8 * 1024 ** 3;
const PLACEHOLDER = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="260" viewBox="0 0 180 260"><rect width="180" height="260" rx="8" fill="#252525"/><rect x="10" y="10" width="160" height="240" rx="5" fill="none" stroke="#777"/><text x="90" y="130" text-anchor="middle" fill="#ccc" font-size="13">Image indisponible</text></svg>');
const pattern = /^(cards|cards_small)-[1-9]\d{0,9}\.jpg$/;
const jpeg = b => b.length >= 4 && b[0] === 255 && b[1] === 216 && b[b.length-2] === 255 && b[b.length-1] === 217;

export function createImageCache({dir = path.resolve(process.env.STM_DATA_DIR || '.', 'card-images'), lookup = id => findCards({id})[0], fetchImage = fetch, interval = 500, maxBytes = LIMIT, maxPending = 96} = {}) {
  let used = 0, reserved = 0, initialized, tail = Promise.resolve(), upstreamPauseUntil = 0;
  const pending = new Map(), failures = new Map();
  async function init() {
    await fs.mkdir(dir,{recursive:true,mode:0o700});
    const st = await fs.lstat(dir);
    if (!st.isDirectory() || st.isSymbolicLink() || (process.platform!=='win32'&&(st.mode & 0o077))) throw Error('Unsafe image cache directory');
    for (const entry of await fs.readdir(dir,{withFileTypes:true})) {
      if (entry.isFile() && pattern.test(entry.name)) used += (await fs.stat(path.join(dir,entry.name))).size;
      else if (entry.isFile() && /^\.part-[a-f0-9-]{36}$/.test(entry.name)) await fs.unlink(path.join(dir,entry.name));
    }
  }
  async function read(file) {
    try {
      const st=await fs.lstat(file);
      if (!st.isFile() || st.isSymbolicLink() || st.size>MAX_IMAGE) throw Error('Invalid cached image');
      const b=await fs.readFile(file);
      if (!jpeg(b)) throw Error('Invalid cached JPEG');
      return b;
    } catch(e) { if(e.code==='ENOENT') return null; throw e; }
  }
  async function download(key,format,id) {
    const file=path.join(dir,key);
    const cached=await read(file); if(cached) return cached;
    if(used+reserved+MAX_IMAGE>maxBytes) throw Error('Cache capacity reached');
    reserved+=MAX_IMAGE;
    const tmp=path.join(dir,'.part-'+randomUUID());
    try {
      const r=await fetchImage(`https://images.ygoprodeck.com/images/${format}/${id}.jpg`,{redirect:'error',signal:AbortSignal.timeout(12000)});
      if(r.status===429 || r.status===403 || r.status>=500) upstreamPauseUntil=Date.now()+300000;
      if(!r.ok || !/^image\/jpeg(?:;|$)/i.test(r.headers.get('content-type')||'') || Number(r.headers.get('content-length'))>MAX_IMAGE || !r.body){await r.body?.cancel();throw Error('Image unavailable');}
      const reader=r.body.getReader(), chunks=[];let n=0;
      try { while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX_IMAGE){await reader.cancel();throw Error('Image too large');}chunks.push(Buffer.from(value));} } finally {reader.releaseLock();}
      const b=Buffer.concat(chunks,n);if(!jpeg(b))throw Error('Invalid JPEG');
      await fs.writeFile(tmp,b,{mode:0o600,flag:'wx'});await fs.rename(tmp,file);used+=n;return b;
    } finally {reserved-=MAX_IMAGE;await fs.unlink(tmp).catch(()=>{});}
  }
  async function get(format,rawId) {
    if(!['cards','cards_small'].includes(format)||!/^\d{1,10}$/.test(rawId))return null;
    const id=String(Number(rawId));const card=lookup(id);
    if(!card || !Array.isArray(card.card_images))return null;
    const image=card.card_images.find(x=>String(x.id)===id) || (String(card.id)===id?card.card_images[0]:null);
    const imageId=String(image?.id);if(!/^[1-9]\d{0,9}$/.test(imageId))return null;
    const key=`${format}-${imageId}.jpg`;
    await (initialized ||= init());
    const cached=await read(path.join(dir,key));if(cached)return cached;
    if(pending.has(key))return pending.get(key);
    if(upstreamPauseUntil>Date.now()||(failures.get(key)||0)>Date.now()||pending.size>=maxPending)return null;
    const deadline=Date.now()+30000;
    // One upstream request at a time, with a minimum delay between requests.
    const job=tail.then(()=>Date.now()>deadline||upstreamPauseUntil>Date.now()?null:download(key,format,imageId)).catch(()=>{failures.set(key,Date.now()+300000);while(failures.size>1024)failures.delete(failures.keys().next().value);return null;});
    pending.set(key,job);tail=job.then(()=>sleep(interval));
    try{return await job;}finally{pending.delete(key);}
  }
  async function serve(req,res,u) {
    if(!u.pathname.startsWith('/card-images/'))return false;
    const m=/^\/card-images\/(cards|cards_small)\/(\d{1,10})\.jpg$/.exec(u.pathname);
    if(req.method!=='GET'||!m||u.search){res.writeHead(req.method==='GET'?404:405,{'Cache-Control':'no-store'});res.end();return true;}
    let b;try{b=await get(m[1],m[2]);}catch{b=null;}
    res.writeHead(200,{'Content-Type':b?'image/jpeg':'image/svg+xml','Cache-Control':b?'public, max-age=86400':'no-store','X-Content-Type-Options':'nosniff'});res.end(b||PLACEHOLDER);return true;
  }
  return {get,serve};
}
export const cardImages=createImageCache();
