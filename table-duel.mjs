// Tournament-scoped live state. No account identifiers, links, names or media
// are stored here; authorization and display names are resolved on every call.
import {randomInt} from 'node:crypto';
import {initial,apply} from './public/duel/core.mjs';
import {playerLinks} from './membership.mjs';
import {selectedMatch} from './public/dynamic-sources.js';

const fields=['round','game','starter','winner','dice','coin','coinRev','diceRev','diceAt','history','undo','rev','event','bo','provisional'];
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const ids=m=>[m.a,m.b];
const same=(s,e,r,m)=>s?.mode==='tournament'&&s.context?.event===e.id&&s.context?.round===r.number&&s.context?.match===m.id&&s.context.players?.[0]===m.a&&s.context.players?.[1]===m.b;
const record=(m)=>m.tableDuel?.players?.[0]===m.a&&m.tableDuel.players[1]===m.b?m.tableDuel.state:null;
function membership(db,a,e){
  if(!a?.verified||!e?.config||!Array.isArray(e.players))return {admin:false,player:null};
  const p=db._profiles?.[a.profile];
  const admin=!!p?.events?.some(l=>l.event===e.id&&l.key===e.key);
  const link=playerLinks(p,e)[0];
  const player=e.players.find(x=>x.key===link?.key&&x.status==='approved');
  return {admin,player};
}
function locate(db,a,event,match){
  if(!a?.verified)fail('Sign in required',403);
  const e=db[event],access=membership(db,a,e);
  if(!access.admin&&!access.player)fail('Accès à ce duel interdit',403);
  const c=e.competition,r=c?.rounds.at(-1),m=r?.matches.find(x=>x.id===match);
  if(!m?.b||!r.published||(!access.admin&&!ids(m).includes(access.player.id)))fail('Rencontre indisponible',403);
  return {e,c,r,m,access,active:!e.lifecycle&&c.status==='running'&&!m.result};
}
function legacy(db,e,r,m){
  // Only the actual tournament owner's current matching duel may seed the new engine.
  for(const [pid,p] of Object.entries(db._profiles||{})){
    if(p.events?.some(l=>l.event===e.id&&l.key===e.key)){
      const d=db._duels?.[pid];if(same(d?.state,e,r,m))return d;
    }
  }
  return null;
}
function storeState(s){
  const out=Object.fromEntries(fields.filter(k=>s[k]!==undefined).map(k=>[k,structuredClone(s[k])]));
  out.players=s.players.map(({lp,wins})=>({lp,wins}));
  out.history=(out.history||[]).map(({name,...h})=>h).slice(0,100);
  out.undo=(out.undo||[]).slice(-100);
  return out;
}
function materialize(e,c,r,m,src){
  const s={...initial(),...structuredClone(src||{}),bo:c.settings.bo,round:r.number,mode:'tournament'};
  s.players=ids(m).map((id,i)=>{const p=e.players.find(p=>p.id===id);return {name:p?.name||'—',deck:p?.deck||'',lp:src?.players?.[i]?.lp??8000,wins:src?.players?.[i]?.wins??0};});
  s.history=(s.history||[]).map(h=>({...h,name:s.players[h.i]?.name||'—'}));
  s.context={event:e.id,match:m.id,round:r.number,table:m.table,players:ids(m),status:'Synchronisé'};
  s.duration=c.settings.minutes*60;s.remaining=c.timer.remaining;s.end=c.timer.ends||0;
  return s;
}
function seed(db,e,c,r,m){const s=record(m)||legacy(db,e,r,m)?.state;return materialize(e,c,r,m,s?storeState(s):null);}
function persist(m,s){m.tableDuel={players:ids(m),state:storeState(s)};}
function summary(e,c,r,m){return {event:e.id,eventName:e.config.name,match:m.id,table:m.table,round:r.number,bo:c.settings.bo,names:ids(m).map(id=>e.players.find(p=>p.id===id)?.name||'—'),feature:m.feature!=null};}
export function tableList(db,a){
  if(!a?.verified)fail('Sign in required',403);
  const rows=[];
  for(const e of Object.values(db)){
    if(!e?.config||!Array.isArray(e.players)||e.lifecycle)continue;
    const c=e.competition,r=c?.rounds.at(-1);if(c?.status!=='running'||!r?.published)continue;
    const {admin,player}=membership(db,a,e);
    if(!admin&&!player)continue;
    for(const m of r.matches)if(m.b&&!m.result&&(admin||ids(m).includes(player.id)))rows.push(summary(e,c,r,m));
  }
  return {matches:rows};
}
function view(e,c,r,m,s,active){
  return {...summary(e,c,r,m),active,official:m.result?{a:m.result.a,b:m.result.b}:null,
    state:{rev:s.rev,players:s.players.map(({name,lp,wins})=>({name,lp,wins})),game:s.game,bo:s.bo,winner:s.winner,starter:s.starter,
      dice:s.dice,coin:s.coin,history:s.history.slice(0,10).map(({i,delta,lp,time})=>({i,delta,lp,time})),
      canUndo:!!s.undo.length,provisional:s.provisional??null},timer:{remaining:c.timer.remaining,ends:c.timer.ends}};
}
export function tableDuel(db,a,event,match,command){
  const {e,c,r,m,active}=locate(db,a,event,match);
  let s=seed(db,e,c,r,m);
  if(!command){const created=active&&!record(m);if(created)persist(m,s);return {...view(e,c,r,m,s,active),...(created?{created:true}:{})};}
  if(!active)fail('Ce duel est terminé',409);
  if(!Number.isSafeInteger(command.rev)||command.rev!==s.rev)fail('Duel actualisé — réessayer',409);
  const {type,i,n}=command,target=(s.bo+1)/2,done=s.players.some(p=>p.wins>=target),awarded=s.players[0].wins+s.players[1].wins>=s.game;
  let x;
  switch(type){
    case 'lp':
      if(done||awarded||![0,1].includes(i)||!Number.isSafeInteger(n)||!n||Math.abs(n)>999999)fail('Montant indisponible');
      x={type,i,n};break;
    case 'undo':
      if(done||awarded||!s.undo.length)fail('Aucune action LP à annuler');x={type};break;
    case 'wins':
      if(![0,1].includes(i)||![-1,1].includes(n))fail('Score invalide');
      if(n===1&&(done||s.players[0].wins+s.players[1].wins>=s.game))fail('Partie déjà attribuée');
      if(n===-1&&(!s.players[i].wins||!awarded||s.winner!==i))fail('Aucune victoire de cette partie à corriger');
      x={type,i,n};break;
    case 'new':
      if(done||s.game>=s.bo||s.players[0].wins+s.players[1].wins!==s.game)fail('Attribuer la victoire avant la partie suivante');
      x={type};break;
    case 'dice':
      if(done||awarded)fail('Match terminé');x={type,values:[randomInt(1,7),randomInt(1,7)]};break;
    case 'coin':
      if(done||awarded)fail('Match terminé');x={type,face:randomInt(2)?'heads':'tails'};break;
    case 'setting':
      if(done||awarded||command.key!=='starter'||![-1,0,1].includes(n))fail('Commande invalide');
      x={type,key:'starter',n};break;
    default:fail('Commande interdite',403);
  }
  s=apply(s,x);
  if(type==='wins')s.winner=n===1?i:-1;
  s.provisional=s.players.some(p=>p.wins>=target)?{a:s.players[0].wins,b:s.players[1].wins}:null;
  persist(m,s);
  // Keep an already selected organizer duel in sync for existing controls and
  // overlays, without creating a personal duel or exposing a public token.
  const d=legacy(db,e,r,m);
  if(d)mergeLegacy(d.state,s,true);
  return view(e,c,r,m,s,active);
}
function mergeLegacy(dst,src,bump=false){
  const oldRev=dst.rev;
  for(const k of fields)if(k!=='rev'&&src[k]!==undefined)dst[k]=structuredClone(src[k]);
  dst.players.forEach((p,i)=>{p.lp=src.players[i].lp;p.wins=src.players[i].wins;});
  dst.rev=bump?Math.max(oldRev+1,src.rev):Math.max(oldRev,src.rev);
}
function current(db,s){
  const e=db[s?.context?.event],c=e?.competition,r=c?.rounds.find(x=>x.number===s?.context?.round),m=r?.matches.find(x=>x.id===s?.context?.match);
  return e&&r&&m&&same(s,e,r,m)&&record(m)?{e,c,r,m}:null;
}
export function hydrateLegacyTable(db,s){
  const v=current(db,s);if(v)mergeLegacy(s,materialize(v.e,v.c,v.r,v.m,record(v.m)));
  return s;
}
export function saveLegacyTable(db,s){
  const v=current(db,s);if(v&&!v.e.lifecycle&&v.c.status==='running'&&v.r===v.c.rounds.at(-1)&&v.r.published&&!v.m.result)persist(v.m,s);
}
export function legacyTableLocked(db,s){
  const v=current(db,s);return v&&(!v.r.published||v.r!==v.c.rounds.at(-1)||v.c.status!=='running'||v.e.lifecycle||v.m.result);
}
// Only the organizer's explicitly selected Feature Match may inject a shared
// table's projection into a private or public broadcast output.
export function featureTableDuel(db,a,event,table){
  const e=db[event?.id];if(!membership(db,a,e).admin)return null;
  const c=e.competition,r=c?.rounds.at(-1),chosen=selectedMatch(event,table),m=r?.matches.find(x=>x.id===chosen?.id);
  if(!r?.published||!m?.b||!record(m))return null;
  const s=materialize(e,c,r,m,record(m));
  const prefs=db._duels?.[a.profile]?.state||{};for(const k of ['sound','volume','speed','deltaTime','motion','showDelta','showResult','lang','glow'])if(prefs[k]!==undefined)s[k]=prefs[k];
  return {...s,context:{event:e.id,match:m.id,players:ids(m)},history:s.history.slice(0,8),undo:undefined};
}

export function sharedLegacyIsPublic(db,s){
  const v=current(db,s);if(!v)return true;
  if(v.m.feature!=null)return true;
  const owner=Object.entries(db._profiles||{}).find(([,p])=>p.events?.some(l=>l.event===v.e.id&&l.key===v.e.key))?.[0];
  const program=db._broadcast?.[owner]?.program,model=program?.model;
  if(db._broadcast?.[owner]?.black||program?.key!=='official:feature'||model?.simulation||model?.event!==v.e.id)return false;
  return selectedMatch({matches:v.r.matches},model.table)?.id===v.m.id;
}

// Preserve existing organizer and LAN controls, but once a table is shared
// they must obey exactly the same scoring rules as the participant UI.
export function routeLegacyTableCommand(db,a,s,command){
  const v=current(db,s);if(!v)return false;
  const type=command.type;
  if(type==='setting'&&['game','winner'].includes(command.key))fail('Utiliser la victoire de partie ou la partie suivante');
  if(!['lp','undo','wins','new','dice','coin'].includes(type)&&!(type==='setting'&&command.key==='starter'))return false;
  tableDuel(db,a,v.e.id,v.m.id,{...command,rev:record(v.m).rev});
  return true;
}

// Public match-page projection: only the actual organizer's live program,
// never previews, simulations, hidden scenes or another table's private data.
export function broadcastPairingLP(db,e){
  const c=e.competition,r=c?.rounds.at(-1);
  if(e.lifecycle||c?.status!=='running'||!r?.published)return null;
  for(const a of Object.values(db._accounts||{})){
    if(!membership(db,a,e).admin)continue;
    const studio=db._broadcast?.[a.profile],program=studio?.program,model=program?.model;
    if(studio?.black||program?.key!=='official:feature'||model?.simulation||model?.event!==e.id)continue;
    const m=selectedMatch({matches:r.matches},model.table);
    if(!m?.b||m.result)continue;
    const s=record(m)||legacy(db,e,r,m)?.state;
    if(!s?.players||s.players.length!==2)continue;
    return {match:m.id,lp:s.players.map(p=>p.lp),wins:s.players.map(p=>p.wins)};
  }
  return null;
}
