import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {create,apply,response} from './core.mjs';
import {newProfile,profileApply,profileResponse} from './profile.mjs';
import {action,config,publicOutput} from './broadcast.mjs';
import {notify,localizeNotice} from './public/notifications.js';
import {readFileSync} from 'node:fs';
for(const n of [16,32,64,128,256]){
 const start=performance.now(),s=create({max:n,rounds:Math.ceil(Math.log2(n)),cut:0,resultMode:'admin'});
 const act=(type,extra={})=>apply(s,{type,...extra},s.key);
 for(let i=0;i<n;i++)act('add',{name:'Player '+i});
 act('comp-start');let rounds=0,matches=0;
 while(s.competition.status!=='finished'){
  act('comp-next');if(s.competition.status==='finished')break;
  const r=s.competition.rounds.at(-1);act('comp-publish');
  const ids=r.matches.flatMap(m=>[m.a,m.b].filter(Boolean));assert.equal(new Set(ids).size,n);assert.equal(ids.length,n);
  for(const m of r.matches){act('comp-admin-result',{match:m.id,a:2,b:0});matches++}
  const v=response(s,'');assert.equal(v.standings.length,n);assert.equal(v.players.some(p=>p.key),false);rounds++;assert.ok(rounds<=10);
 }
 assert.equal(rounds,Math.ceil(Math.log2(n)));console.log(`Load ${n} players: ${rounds} rounds, ${matches} matches, ${Math.round(performance.now()-start)} ms`);
}
const p=newProfile(),other=newProfile(),a={profile:p.id,verified:true},db={_profiles:{[p.id]:p,[other.id]:other},_accounts:{a}};
const image='data:image/png;base64,AAAA';profileApply(p,p.key,{type:'overlay-media',key:'deck:Test',kind:'art',image});assert.equal(profileResponse(p,p.key).overlayMedia['deck:Test'],image);assert.deepEqual(profileResponse(other,other.key).overlayMedia,{});profileApply(p,p.key,{type:'overlay-media',key:'deck:Test',kind:'art',image:null});assert.equal(profileResponse(p,p.key).overlayMedia['deck:Test'],undefined);
action(db,a,{type:'preview',key:'official:versus',simulation:true});action(db,a,{type:'take'});action(db,a,{type:'link',mode:'program'});const token=config(db,a).links[0].token;const start=performance.now();for(let i=0;i<14400;i++){assert.equal(publicOutput(db,token).dataStatus,'simulation');}console.log(`Broadcast: 14400 consecutive projections (4h at 1 Hz, accelerated), ${Math.round(performance.now()-start)} ms`);
assert.equal(localizeNotice('Forbidden'), 'Accès refusé');assert.equal(localizeNotice('Connexion requise',true),'Sign in required');const attrs={};const target={setAttribute:(k,v)=>attrs[k]=v,classList:{toggle:()=>{}}};notify(target,'Saved');assert.equal(target.textContent,'Saved');assert.equal(attrs['aria-live'],'polite');
const releaseVersion = JSON.parse(
  readFileSync('package.json')
).version;

assert.match(
  releaseVersion,
  /^\d+\.\d+\.\d+$/
);

const [major, minor, patch] =
  releaseVersion.split('.').map(Number);

assert.ok(
  major > 7 ||
  (major === 7 && minor >= 2),
  'Expected version 7.2.0 or newer'
);
console.log('V7.1 media add/remove isolation, notifications and version OK');
