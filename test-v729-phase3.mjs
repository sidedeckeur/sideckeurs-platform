import assert from 'node:assert/strict';
import {official} from './public/overlay-collection.js';
import {normalize} from './public/overlay-model.js';
import {videoRects,videoBackgroundTiles} from './public/video-cutouts.js';
import {renderScene} from './public/broadcast-render.js';
import {sample} from './public/dynamic-sources.js';
import {newProfile} from './profile.mjs';
import {action,config,privateOutput,publicOutput} from './broadcast.mjs';

const model=official('feature'),rects=videoRects(model);
assert.deepEqual(rects,[{x:450,y:120,w:1020,h:900},{x:33,y:120,w:384,h:216},{x:1503,y:120,w:384,h:216}]);
assert.equal(normalize(model).videoCutouts,true);
assert.equal(model.sources.find(s=>s.id==='cam-a').w/model.sources.find(s=>s.id==='cam-a').h,16/9);
assert.equal(model.sources.find(s=>s.id==='cam-a').x+384/2,30+390/2);
assert.equal(model.sources.find(s=>s.id==='cam-b').x+384/2,1500+390/2);
const tiles=videoBackgroundTiles(rects);
assert.equal(tiles.reduce((n,r)=>n+r.w*r.h,0),1920*1080-1020*900-2*384*216);
function covered(x,y){return tiles.some(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h);}
for(const [x,y] of [[960,550],[225,220],[1695,220]])assert.equal(covered(x,y),false,'video center transparent');
for(const [x,y] of [[20,20],[225,350],[1695,380],[435,500],[1480,500],[960,50],[960,1050]])assert.equal(covered(x,y),true,'outside background retained');
for(const t of tiles)for(const hole of rects)assert(Math.max(t.x,hole.x)>=Math.min(t.x+t.w,hole.x+hole.w)||Math.max(t.y,hole.y)>=Math.min(t.y+t.h,hole.y+hole.h),'no tile overlaps video');
const f=renderScene(model,sample);
assert.equal(f.transparent,true);assert.match(f.html,/data-kind="video-backdrop"/);assert.match(f.html,/class="od-video-tile"/);assert.doesNotMatch(f.html,/clip-path:/);
for(const id of ['field','cam-a','cam-b']){
 const m=f.html.match(new RegExp('data-source="'+id+'"[^>]*>(.*?)</div>','s'));
 assert(m&&m[1]===''&&m[0].includes('background:transparent')&&m[0].includes('solid #D4AF37'));
}
assert.match(f.html,/data-source="lp-a"/);assert.match(f.html,/data-source="name-b"/);
assert.equal(renderScene(official('standings'),sample).transparent,false);
const individual=renderScene(model,sample,{},null,'cam-a');
assert.equal(individual.transparent,true);assert.doesNotMatch(individual.html,/video-backdrop|data-source="cam-b"/);

// Upgrade existing official saved snapshots and tokens without changing
// database records, registered accounts, or other scene geometry.
const p=newProfile(),a={id:'a',profile:p.id,verified:true},db={_profiles:{[p.id]:p},_accounts:{a}};
const cmd=x=>action(db,a,x);
cmd({type:'preview',key:'official:feature',simulation:true});cmd({type:'take'});
cmd({type:'link',mode:'program'});cmd({type:'link',mode:'overlay',key:'official:feature',simulation:true});
let studio=config(db,a);
for(const target of [studio.program,studio.preview,studio.links.find(l=>l.mode==='overlay').target]){
 delete target.model.videoCutouts;
 for(const s of target.model.sources)if(s.id==='cam-a'||s.id==='cam-b'){s.x=s.id==='cam-a'?30:1500;s.w=390;s.h=250;s.background=true;}
}
const before=JSON.stringify(db),tokens=studio.links.map(x=>x.token);
for(const key of tokens){const out=publicOutput(db,key);assert.equal(out.transparent,true);assert.match(out.html,/data-kind="video-backdrop"/);assert.match(out.html,/width:20%;height:20%/);}
assert.equal(privateOutput(db,a,'preview').transparent,true);
assert.equal(JSON.stringify(db),before);
cmd({type:'black'});assert.equal(publicOutput(db,tokens[0]).transparent,false);assert.equal(publicOutput(db,tokens[0]).black,true);
cmd({type:'black'});assert.equal(publicOutput(db,tokens[0]).transparent,true);
const custom=normalize({...model,videoCutouts:false});assert.equal(renderScene(custom,sample).transparent,false);
console.log('PASS - 16:9 fixed geometry, exact opaque tile coverage, normal layer opacity, independent outputs, old program/overlay tokens, black and unchanged custom models');
