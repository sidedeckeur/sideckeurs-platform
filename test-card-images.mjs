import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createImageCache} from './card-images.mjs';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'stm-images-'));
const bytes=Buffer.from([255,216,1,2,255,217]);
const lookup=id=>['1','2','3','4','5'].includes(id)?{id:1,card_images:[{id:1},{id:2},{id:3},{id:4},{id:5}]}:null;
let calls=[];
const fetchImage=async (url,options)=>{calls.push(url);assert.equal(options.redirect,'error');return new Response(url.endsWith('/3.jpg')?Buffer.from('bad'):bytes,{headers:{'content-type':'image/jpeg'}});};
try{
 const cache=createImageCache({dir,lookup,fetchImage,interval:0});
 const b=await Promise.all(Array.from({length:15},()=>cache.get('cards','0001')));assert(b.every(x=>x.equals(bytes)));assert.equal(calls.length,1);
 assert((await cache.get('cards','1')).equals(bytes));assert.equal(calls.length,1);
 assert((await cache.get('cards_small','2')).equals(bytes));assert.equal(calls.length,2);
 assert.equal(await cache.get('cards','3'),null);assert.equal(await cache.get('cards','3'),null);assert.equal(calls.length,3);
 assert.equal(await cache.get('cards','999'),null);assert.equal(await cache.get('../','1'),null);assert.equal(calls.length,3);
 const again=createImageCache({dir,lookup,fetchImage,interval:0});assert((await again.get('cards','1')).equals(bytes));assert.equal(calls.length,3);
 const tiny=createImageCache({dir,lookup,fetchImage,maxBytes:1,interval:0});assert.equal(await tiny.get('cards','4'),null);assert.equal(calls.length,3);
 const res={writeHead(code,headers){this.code=code;this.headers=headers;},end(data){this.data=data;}};
 assert(await cache.serve({method:'GET'},res,new URL('http://localhost/card-images/cards/1.jpg')));assert.equal(res.headers['Content-Type'],'image/jpeg');assert(res.data.equals(bytes));
 assert(await cache.serve({method:'GET'},res,new URL('http://localhost/card-images/cards/999.jpg')));assert.equal(res.headers['Content-Type'],'image/svg+xml');assert.equal(res.headers['Cache-Control'],'no-store');
 assert(await cache.serve({method:'POST'},res,new URL('http://localhost/card-images/cards/1.jpg')));assert.equal(res.code,405);
 assert.equal((await fs.readdir(dir)).length,2);
 console.log('PASS - Cache images: deduplication, formats, persistency, validation, quota, fallback, HTTP');
}finally{await fs.rm(dir,{recursive:true,force:true});}
