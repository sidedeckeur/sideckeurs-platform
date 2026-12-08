import {apply} from './core.mjs';
import {randomUUID} from 'node:crypto';
export function resultSync(db,account,x={}){
 if(!account?.verified)throw Error('Connexion requise');
 const d=db._duels?.[account.profile],s=d?.state,c=s?.context;
 if(s?.mode!=='tournament'||!c)throw Error('Duel de tournoi requis');
 const ev=db[c.event],member=db._profiles?.[account.profile]?.events?.find(e=>e.event===c.event&&e.key===ev?.key);
 if(!ev||member?.key!==ev.key)throw Error('Organisateur requis');
 const r=ev.competition?.rounds.find(r=>r.number===c.round),m=r?.matches.find(m=>m.id===c.match);
 if(!m||m.a!==c.players?.[0]||m.b!==c.players?.[1])throw Error('Rencontre modifiée');
 const rows=()=> (ev.resultSyncLog||[]).filter(l=>l.match===m.id);
 const view=()=>({official:m.result,mode:ev.config.resultMode,proposal:m.resultProposal||null,history:rows(),active:!ev.lifecycle&&ev.competition.status==='running'&&r.published&&r===ev.competition.rounds.at(-1),context:{event:ev.id,match:m.id,round:r.number},bo:ev.competition.settings.bo});
 if(!x.type)return view();
 if(x.event!==ev.id||x.match!==m.id||x.round!==r.number)throw Error('Rencontre obsolète');
 if(!view().active)throw Error('Ronde inactive');
 if(m.result?.forfeit)throw Error('Forfait officiel verrouillé');
 if(x.type==='prepare'){
  if(x.rev!==s.rev)throw Error('Duel modifié : actualiser');
  let kind=x.kind||'score',a=s.players[0].wins,b=s.players[1].wins,draw=false;
  if(kind==='draw')draw=true;
  else if(kind==='manual'){a=x.a;b=x.b;draw=x.draw===true;}
  else if(kind==='concede'){if(![0,1].includes(x.loser))throw Error('Joueur invalide');const target=(s.bo+1)/2;if(x.loser===0)b=target;else a=target;}
  else if(kind!=='score')throw Error('Type invalide');
  if(m.result&&!x.correction)throw Error('Résultat déjà officiel');
  if(ev.config.resultMode==='players'&&m.result)throw Error('Correction par procédure officielle requise');
  // Validate using the official scoring rules on a disposable copy, never changing the mode of the real event.
  const trial=structuredClone(ev);trial.config.resultMode='admin';apply(trial,{type:'comp-admin-result',match:m.id,a,b,draw},trial.key);
  const result=trial.competition.rounds.at(-1).matches.find(y=>y.id===m.id).result;
  m.resultProposal={id:randomUUID(),result,kind,at:Date.now(),base:structuredClone(m.result),wins:s.players.map(p=>p.wins)};ev.rev++;return view();
 }
 if(x.type==='confirm'){
  const p=m.resultProposal;if(!p||p.id!==x.id)throw Error('Proposition absente ou déjà confirmée');
  if(JSON.stringify(m.result)!==JSON.stringify(p.base))throw Error('Résultat officiel modifié');
  if(JSON.stringify(p.wins)!==JSON.stringify(s.players.map(p=>p.wins)))throw Error('Score du duel modifié');
  if(ev.config.resultMode==='players')throw Error('Les deux joueurs doivent confirmer via leur espace joueur');
  const next=structuredClone(ev);apply(next,{type:'comp-admin-result',match:m.id,...p.result},next.key);
  const nm=next.competition.rounds.at(-1).matches.find(y=>y.id===m.id);nm.eloAt=m.eloAt||m.resultAt||Date.now();nm.resultAt=Date.now();delete nm.resultProposal;
  next.resultSyncLog??=[];next.resultSyncLog.push({at:Date.now(),match:m.id,round:r.number,by:account.id,previous:m.result,result:nm.result,kind:p.kind,id:p.id});next.resultSyncLog=next.resultSyncLog.slice(-1000);db[ev.id]=next;
  return resultSync(db,account);
 }
 throw Error('Action inconnue');
}
