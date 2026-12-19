import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,cp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {requestBudget,budgetClass,rateReporter} from './request-budget.mjs';
import {pollDelay} from './public/polling.js';
import {competitionUI} from './public/competition.js';

const dir=await mkdtemp(path.join(tmpdir(),'stm729-'));
await cp(process.cwd(),dir,{recursive:true,filter:p=>!p.includes('local-data.json')&&!p.includes('local-backups')&&!p.includes('node_modules')&&!p.endsWith('/.git')});
const base='http://127.0.0.1:18766';
let server,logs='',count=0;
const pass=s=>{count++;console.log('PASS - '+s);};
async function wait(fn){for(let i=0;i<200;i++){let v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40));}throw Error('Timeout: '+logs);}
async function start(){
 logs='';server=spawn(process.execPath,['local.mjs'],{cwd:dir,env:{...process.env,STM_MODE:'local',STM_HTTP_PORT:'18766',STM_DISABLE_LAN:'1',STM_CARD_SYNC:'0'},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',b=>logs+=b);server.stderr.on('data',b=>logs+=b);
 await wait(()=>logs.includes('18766'));
}
async function stop(){if(server?.exitCode===null&&server?.signalCode===null){const end=new Promise(r=>server.once('exit',r));server.kill();await end;}}
function client(){let cookie='';const call=async (url,body,expected=200)=>{
 const r=await fetch(base+url,{method:body?'POST':'GET',headers:{Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];const data=await r.json();
 assert.equal(r.status,expected,JSON.stringify(data));return data;};call.burst=async(url)=>{for(let i=0;i<610;i++){let r=await fetch(base+url,{headers:{Cookie:cookie}});await r.arrayBuffer();if(r.status===429)return r.headers.get('Retry-After');assert.equal(r.status,200);}throw Error('Expected HTTP 429');};return call;}
const owner=client(),outside=client(),anon=client(),players=[client(),client(),client(),client()];
async function account(call,name){
 const email=name+'@example.test',password='QA password example 123!';
 await call('/api/account',{type:'register',email,name,password,ageConfirmed:true,termsAccepted:true,privacyRead:true});
 const code=await wait(()=>logs.match(new RegExp('verify '+email+': ([a-f0-9]+)'))?.[1]);
 await call('/api/account',{type:'verify',email,code});await call('/api/account',{type:'login',email,password});
}
try{
 await start();await account(owner,'director');await account(outside,'outside');
 for(let i=0;i<players.length;i++)await account(players[i],'player'+i);
 const ev=await owner('/api/create',{name:'Phase 1 tournament',registration:'auto',bo:3,minutes:40,featureCount:1,resultMode:'players'});
 const url='/api/event/'+ev.id,who=new Map();
 for(let i=0;i<players.length;i++){let d=await players[i](url,{type:'register',name:'Player '+i});who.set(d.playerId,players[i]);}
 await owner(url,{type:'comp-start'});await owner(url,{type:'comp-next'});
 const draft=(await owner(url)).competition.rounds.at(-1);
 const route=m=>'/api/duel/table?event='+ev.id+'&match='+m.id;
 assert.equal((await players[0]('/api/duel/tables')).matches.length,0);
 await owner(route(draft.matches[0]),null,403);
 pass('Unpublished pairings do not grant access');
 await owner(url,{type:'comp-publish'});
 const event=await owner(url),r=event.competition.rounds.at(-1),m=r.matches.find(m=>m.feature!=null),n=r.matches.find(x=>x.id!==m?.id);
 assert(m&&n);
 const a=who.get(m.a),b=who.get(m.b),other=who.get(n.a),p=route(m),q=route(n);
 for(const x of [anon,outside,other])await x(p,null,403);
 assert.equal((await owner('/api/duel/tables')).matches.length,2);
 assert.deepEqual((await a('/api/duel/tables')).matches.map(m=>m.match),[m.id]);
 const ui=competitionUI(await a(url),(a)=>a,String);
 assert(ui.includes('/duel/table.html?event='+ev.id+'&match='+m.id));
 assert(ui.includes('data-player-match')&&ui.includes('duel-launch')&&!ui.includes('matchSearch'));
 assert(!ui.includes('/duel/table.html?event='+ev.id+'&match='+n.id));
 assert(ui.includes('player-report')&&ui.includes('data-score'));
 assert(!competitionUI(await anon(url+'?view=public'),(a)=>a,String).includes('/duel/table.html'));
 pass('Only linked participants and organizer can open their own published matches');
 let d=await a(p);assert.deepEqual(d.state.players.map(p=>p.lp),[8000,8000]);
 let cmd={type:'lp',i:0,n:-500,rev:d.state.rev};d=await a(p,cmd);
 assert.equal(d.state.players[0].lp,7500);assert.equal((await b(p)).state.players[0].lp,7500);
 await b(p,cmd,409);await other(p,{type:'lp',i:1,n:-500,rev:d.state.rev},403);
 await a(p,{type:'audio',rev:d.state.rev},403);
 let o=await other(q);o=await other(q,{type:'lp',i:1,n:-1000,rev:o.state.rev});assert.equal(o.state.players[1].lp,7000);
 assert.equal((await b(p)).state.players[1].lp,8000);
 pass('Shared LP, second table independent, stale writes and illicit commands rejected');
 // Nothing in the public tournament response, nor the general authenticated dynamic endpoint, exposes shared table state.
 const pub=await anon(url+'?view=public');assert.equal(pub.featureLP,null);assert(!JSON.stringify(pub).includes('tableDuel'));assert(!JSON.stringify(await a(url)).includes('tableDuel'));
 assert(!JSON.stringify(await owner(url)).includes('tableDuel'));assert.equal((await outside('/api/dynamic?event='+ev.id)).event.duel,null);
 await outside('/api/broadcast/monitor',null,200);await anon('/api/broadcast/monitor',null,403);
 await owner('/api/broadcast',{type:'preview',key:'official:feature',event:ev.id,table:m.id,simulation:false});
 assert.equal((await anon(url+'?view=public')).featureLP,null);
 await owner('/api/broadcast',{type:'take'});
 assert.deepEqual((await anon(url+'?view=public')).featureLP,{match:m.id,lp:[7500,8000],wins:[0,0]});
 assert.deepEqual((await a(url)).featureLP,{match:m.id,lp:[7500,8000],wins:[0,0]});
 await owner('/api/broadcast',{type:'preview',key:'official:feature',event:ev.id,table:n.id,simulation:false});
 assert.equal((await anon(url+'?view=public')).featureLP.match,m.id);
 await owner('/api/broadcast',{type:'black'});
 assert.equal((await anon(url+'?view=public')).featureLP,null);
 await owner('/api/broadcast',{type:'black'});
 assert.equal((await anon(url+'?view=public')).featureLP.match,m.id);
 const mon=await owner('/api/broadcast/monitor?config=1');
 assert.match(mon.program.html,/live-number">7500</);assert(mon.config&&mon.health);
 const link=(await owner('/api/broadcast',{type:'link',mode:'program'})).links.at(-1).token;
 assert.match((await anon('/api/broadcast/output?token='+link)).html,/live-number">7500</);
 await outside('/api/broadcast',{type:'preview',key:'official:feature',event:ev.id,table:m.id,simulation:false});
 assert(!((await outside('/api/broadcast/monitor')).preview.html).includes('live-number">7500'));
 pass('Feature Match receives live shared LP; outsiders and public pairing data cannot read other tables');
 // Existing organizer controls must hydrate, not reset, a participant's match.
 let old=await owner('/api/duel',{type:'mode',mode:'tournament',event:ev.id,match:m.id,round:r.number,confirm:true});
 assert.equal(old.players[0].lp,7500);
 old=await owner('/api/duel',{type:'lp',i:1,n:-300});assert.equal((await a(p)).state.players[1].lp,7700);
 assert.equal((await owner('/api/duel')).state.players[1].lp,7700);
 pass('Legacy organizer controls load and update the same table state');
 d=await a(p);d=await a(p,{type:'wins',i:0,n:1,rev:d.state.rev});
 await a(p,{type:'wins',i:0,n:1,rev:d.state.rev},400);await a(p,{type:'lp',i:1,n:-300,rev:d.state.rev},400);
 d=await b(p,{type:'new',rev:d.state.rev});assert.deepEqual(d.state.players.map(p=>p.lp),[8000,8000]);assert.equal(d.state.players[0].wins,1);assert.equal(d.state.game,2);
 d=await a(p,{type:'wins',i:0,n:1,rev:d.state.rev});assert.deepEqual(d.state.provisional,{a:2,b:0});
 assert.equal((await owner(url)).competition.rounds.at(-1).matches.find(x=>x.id===m.id).result,null);
 pass('Win recorded once per game; next game resets LP; official result untouched');
 await stop();await start();
 d=await a(p);assert.deepEqual(d.state.provisional,{a:2,b:0});
 const db=JSON.parse(await readFile(path.join(dir,'local-data.json'),'utf8'));const stored=db[ev.id].competition.rounds.at(-1).matches.find(x=>x.id===m.id).tableDuel;
 assert(stored&&!JSON.stringify(stored).includes('Player ')&&!JSON.stringify(stored).includes('@example.test'));
 pass('State persisted across restart without duplicating personal identifiers');
 await a(url,{type:'comp-report',match:m.id,a:2,b:0});await b(url,{type:'comp-report',match:m.id,a:2,b:0});
 d=await a(p);assert.equal(d.active,false);assert.deepEqual(d.official,{a:2,b:0});assert.equal((await anon(url+'?view=public')).featureLP,null);
 await a(p,{type:'lp',i:0,n:-100,rev:d.state.rev},409);
 pass('Official confirmation closes the table and blocks further writes');
 // Actual independent HTTP budgets, in addition to the simulated tournament load.
 assert.equal(await outside.burst('/api/account'),'60');
 assert.deepEqual((await outside('/api/duel/tables')).matches,[]);
 await wait(()=>logs.includes('[rate-limit] general denied'));
 await Promise.all([a(p),b(p),other(q),owner('/api/broadcast/monitor')]);
 pass('Actual HTTP 429 includes Retry-After; live polling remains available for the same account and other players');
 const budget=requestBudget(),ip='shared-wifi';
 for(let i=0;i<600;i++)assert(budget.general(ip,'organizer',0));
 assert(!budget.general(ip,'organizer',0));assert(budget.live(ip,'organizer',0));
 for(let i=0;i<16*60;i++)assert(budget.live(ip,'table'+Math.floor(i/60),0));
 for(let i=0;i<600;i++)assert(budget.assets(ip,'image-browser',0));
 assert(!budget.assets(ip,'image-browser',0));assert.equal(budgetClass('POST','/api/duel/table'),'general');
 assert.equal(budgetClass('GET','/api/duel/table'),'live');assert.equal(budgetClass('GET','/card-images/cards/123.jpg'),'assets');
 for(let i=0;i<6000;i++)assert(budget.aggregate(ip,0));assert(!budget.aggregate(ip,0));
 assert.equal(pollDelay(1,{status:429,retryAfter:90000}),90000);assert.equal(pollDelay(0,null,750),750);
 let time=0,lines=[],log=rateReporter(x=>lines.push(x),()=>time);log('live');log('live');assert.equal(lines.length,1);time=60000;log('live');assert.match(lines[1],/suppressed: 1/);
 pass('16 active tables share an IP; finite isolated and global ceilings maintained; Retry-After and safe log aggregation');
 console.log(count+'/10 phase 1 checks PASSED');
}finally{await stop();await rm(dir,{recursive:true,force:true});}
