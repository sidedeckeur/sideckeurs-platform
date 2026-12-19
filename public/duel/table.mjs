import {fetchJSON,pollDelay} from '../polling.js';
import {editAmount,lpCommand} from './keypad.mjs';
const root=document.querySelector('#table-app'),params=new URLSearchParams(location.search);
const event=params.get('event'),match=params.get('match');
const en=localStorage.getItem('stm-lang')==='en',t=(fr,enText)=>en?enText:fr;
document.documentElement.lang=en?'en':'fr';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pairing=event?'/?page=events#event='+encodeURIComponent(event):'/?page=events';
const listURL='/duel/table.html';
const endpoint='/api/duel/table?event='+encodeURIComponent(event||'')+'&match='+encodeURIComponent(match||'');
let data=null,failures=0,busy=false,loading=false,stop=false,next=0,pending=null,displayedRev=-1,offline=true,selected=0,amount='',actionWarning='';
const q=x=>root.querySelector(x);
function message(v,error=false){const el=q('#status');if(el){el.textContent=v;el.classList.toggle('error',error);}}
function matchLink(m){return listURL+'?event='+encodeURIComponent(m.event)+'&match='+encodeURIComponent(m.match);}
async function list(){
  root.innerHTML=`<a href="/?page=events">${t('← Mes tournois','← My tournaments')}</a><h1>${t('Mes duels','My matches')}</h1><p id="status" class="status"></p><div id="matches"></div>`;
  try{const {matches}=await fetchJSON('/api/duel/tables',{signal:AbortSignal.timeout(5000)});q('#matches').innerHTML=matches.length?matches.map(m=>`<a class="action match-link" href="${matchLink(m)}"><small>${esc(m.eventName)} · R${m.round} · ${t('Table','Table')} ${m.table}</small>${esc(m.names.join(' — '))}</a>`).join(''):`<p>${t('Aucune rencontre active. Vérifie que tes pairings sont publiés et que ton inscription est liée à ton compte.','No active match. Check that pairings are published and your registration is linked to your account.')}</p>`;}
  catch(e){message(e.status===403?t('Connecte-toi à ton compte Sideckeurs, puis reviens.','Sign in to Sideckeurs and return.'):e.message,true);if(e.status===403)q('#matches').innerHTML='<a href="/?account=login">'+t('Connexion','Sign in')+'</a>';}
}
function build(){
  root.innerHTML=`<header><div><a href="${pairing}">${t('← Mon tournoi','← My event')}</a><h1>${t('Duel de tournoi','Tournament duel')}</h1><div class="context" id="context"></div></div><div><small class="muted">${t('Temps de ronde','Round time')}</small><div class="clock" id="clock">--:--</div></div></header>
  <div class="grid player-grid" role="group" aria-label="${t('Choisir le joueur','Select player')}">${[0,1].map(i=>`<button class="panel player player-select" data-player="${i}" aria-pressed="${i===0}" aria-label="${t('Sélectionner le joueur','Select player')} ${i+1}"><span class="player-name" id="name${i}">—</span><span class="lp" id="lp${i}">—</span><span class="bar"><i id="bar${i}"></i></span><span class="player-games" id="games${i}">0 ${t('manche','game')}</span><span class="player-caption" id="pick${i}">${t('Sélectionner','Select')}</span></button>`).join('')}</div>
  <section class="panel keypad-panel" aria-label="${t('Clavier numérique LP','LP keypad')}">
    <div class="entry-top"><div class="entry-display"><span class="muted" id="target">${t('Joueur sélectionné','Selected player')}</span><output id="amount" aria-label="${t('Montant LP','LP amount')}">0</output></div><div class="entry-tools"><button data-key="clear">${t('Effacer','Clear')}</button><button data-key="backspace" aria-label="${t('Effacer le dernier chiffre','Delete last digit')}">⌫</button></div></div>
    <div class="key-grid">${['7','8','9','4','5','6','1','2','3','0','00','000'].map(k=>`<button class="number-key" data-key="${k}">${k}</button>`).join('')}</div>
    <div class="lp-actions"><button class="subtract" data-lp="-1">− ${t('Retirer','Subtract')}</button><button class="add" data-lp="1">+ ${t('Ajouter','Add')}</button></div>
    <button class="entry-undo" data-undo>${t('Annuler le dernier LP','Undo last LP')}</button><p id="status" class="status" role="status"></p>
  </section>
  <section class="panel"><div class="center muted" id="game"></div><div class="score" id="score">0 — 0</div><h2 class="center">${t('Qui a gagné la partie ?','Who won the game?')}</h2><div class="row">${[0,1].map(i=>`<button class="win" data-win="${i}" id="win${i}">—</button>`).join('')}</div><div class="row" style="margin-top:8px">${[0,1].map(i=>`<button data-correct="${i}" id="correct${i}">− 1</button>`).join('')}</div><p class="winner-note" id="winner"></p><button class="primary" data-new style="width:100%">${t('Partie suivante','Next game')}</button><p id="official" class="muted"></p></section>
  <section class="panel"><div class="row"><button data-dice>${t('Dés','Dice')}</button><button data-coin>${t('Pile ou face','Coin toss')}</button></div><p class="center" id="random"></p><details><summary>${t('Historique des LP','LP history')}</summary><ul class="history" id="history"></ul></details></section><a href="${pairing}" id="return">${t('Retour aux pairings et au résultat officiel','Back to pairings and official result')}</a>`;
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled||!data||busy)return;
    const {dataset:d}=b;
    if(d.player!=null){const i=Number(d.player);if(i!==selected){selected=i;amount='';}paintEntry();return;}
    if(d.key!=null){amount=editAmount(amount,d.key);paintEntry();return;}
    if(d.lp){const cmd=lpCommand(selected,amount,Number(d.lp));if(cmd)applyAmount(cmd);return;}
    if(d.win!=null){const i=Number(d.win);if(confirm(t('Attribuer cette partie à ','Award this game to ')+data.state.players[i].name+' ?'))act({type:'wins',i,n:1});return;}
    if(d.correct!=null){const i=Number(d.correct);if(confirm(t('Corriger la victoire de ','Correct the win of ')+data.state.players[i].name+' ?'))act({type:'wins',i,n:-1});return;}
    if('new' in d){if(confirm(t('Commencer la partie suivante à 8000 LP ?','Start the next game at 8000 LP?')))act({type:'new'});return;}
    for(const type of ['undo','dice','coin'])if(type in d)act({type});
  });
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.repeat||!data||!q('[data-key="1"]')||q('[data-key="1"]').disabled)return;
    let key=e.key;
    if(/^[0-9]$/.test(key)||['Backspace','Delete','Escape'].includes(key)){
      e.preventDefault();amount=editAmount(amount,key==='Backspace'?'backspace':['Delete','Escape'].includes(key)?'clear':key);paintEntry();
    }else if(['+','-'].includes(key)){
      e.preventDefault();const cmd=lpCommand(selected,amount,key==='+'?1:-1);if(cmd)applyAmount(cmd);
    }
  });
}
function paintEntry(){
  if(!data||!q('#amount'))return;
  const s=data.state,locked=busy||offline||!data.active||s.players.some(p=>p.wins>=(s.bo+1)/2)||s.players.reduce((sum,p)=>sum+p.wins,0)>=s.game;
  if(q('#amount').textContent!==(amount||'0'))q('#amount').textContent=amount||'0';
  if(q('#target').textContent!==s.players[selected].name)q('#target').textContent=s.players[selected].name;
  for(let i=0;i<2;i++){
    const b=q(`[data-player="${i}"]`);b.setAttribute('aria-pressed',String(i===selected));b.setAttribute('aria-label',t('Sélectionner ','Select ')+s.players[i].name+' · '+s.players[i].lp+' LP');
    q('#pick'+i).textContent=i===selected?t('● Sélectionné','● Selected'):t('Sélectionner','Select');b.disabled=locked;
  }
  for(const b of root.querySelectorAll('[data-key]'))b.disabled=locked;
  for(const b of root.querySelectorAll('[data-lp]'))b.disabled=locked||!lpCommand(selected,amount,Number(b.dataset.lp));
}
async function applyAmount(cmd){
  // Always clear a submitted entry, including an uncertain network result: never invite an accidental replay.
  amount='';await act(cmd);paintEntry();
}
function clock(){if(!data||!q('#clock'))return;const n=Math.max(0,data.timer.ends?Math.ceil((data.timer.ends-Date.now())/1000):data.timer.remaining);q('#clock').textContent=Math.floor(n/60)+':'+String(n%60).padStart(2,'0');}
function paint(){
  if(!data)return;const s=data.state,done=s.players.some(p=>p.wins>=(s.bo+1)/2),sum=s.players.reduce((n,p)=>n+p.wins,0),awarded=sum>=s.game,blocked=busy||offline||!data.active;
  clock();
  q('#context').textContent=data.eventName+' · '+t('Ronde','Round')+' '+data.round+' · '+t('Table','Table')+' '+data.table;
  if(displayedRev!==s.rev){
    if(displayedRev!==-1&&q('#game').textContent!==(t('Partie','Game')+' '+s.game+' · BO'+s.bo))amount='';
    displayedRev=s.rev;
    for(let i=0;i<2;i++){let p=s.players[i];q('#name'+i).textContent=p.name;q('#lp'+i).textContent=p.lp;q('#games'+i).textContent=p.wins+' '+t(p.wins===1?'manche gagnée':'manches gagnées',p.wins===1?'game won':'games won');q('#bar'+i).style.width=Math.min(100,p.lp/80)+'%';q('#win'+i).textContent=p.name;q('#correct'+i).textContent='− 1 '+p.name;}
    q('#game').textContent=t('Partie','Game')+' '+s.game+' · BO'+s.bo;
    q('#score').textContent=s.players.map(p=>p.wins).join(' — ');
    q('#random').textContent=s.dice?.some(Boolean)?s.dice.join(' — '):s.coin?t(s.coin==='heads'?'Face':'Pile',s.coin==='heads'?'Heads':'Tails'):'';
    q('#history').innerHTML=s.history.map(h=>`<li>${esc(s.players[h.i]?.name)} : ${h.delta>0?'+':''}${h.delta} → ${h.lp}</li>`).join('');
  }
  q('#winner').textContent=done?t('Match terminé : ','Match complete: ')+s.players.find(p=>p.wins>=(s.bo+1)/2).name:awarded?t('Partie attribuée. Démarrer la suivante.','Game awarded. Start the next one.'):'';
  q('#official').textContent=data.official?t('Résultat officiel : ','Official result: ')+data.official.a+' — '+data.official.b:t('Score du duel non officiel : valider le résultat dans les pairings selon le mode du tournoi.','Duel score is not official: submit the result through pairings according to tournament mode.');
  for(const b of root.querySelectorAll('button'))b.disabled=blocked;
  for(const b of root.querySelectorAll('[data-lp],[data-dice],[data-coin],[data-win],[data-undo]'))b.disabled=blocked||done||awarded;
  paintEntry();
  q('[data-undo]').disabled=blocked||done||awarded||!s.canUndo;
  q('[data-new]').disabled=blocked||done||!awarded||s.game>=s.bo;
  for(let i=0;i<2;i++)q('#correct'+i).disabled=blocked||!awarded||!s.players[i].wins||s.winner!==i;
}
async function refresh(){
  if(stop||loading||busy||document.hidden||Date.now()<next)return;
  loading=true;
  try{const d=await fetchJSON(endpoint,{signal:AbortSignal.timeout(5000)});if(!busy&&(!data||d.state.rev>=data.state.rev)){offline=false;data=d;paint();}failures=0;next=0;message(actionWarning||t('Connecté','Connected'),!!actionWarning);}
  catch(e){offline=true;next=Date.now()+pollDelay(++failures,e);paint();message(e.message,true);if(e.status===403){stop=true;data=null;root.innerHTML='<h1>'+t('Accès indisponible','Access unavailable')+'</h1><p>'+esc(e.message)+'</p><a href="/duel/table.html">'+t('Mes duels','My matches')+'</a>';}}
  finally{loading=false}
}
async function act(command){
  if(!data||!data.active||busy||offline)return false;
  let saved=false;actionWarning='';busy=true;paint();
  try{const d=await fetchJSON(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...command,rev:data.state.rev}),signal:AbortSignal.timeout(8000)});data=d;saved=true;offline=false;message(t('Enregistré','Saved'));failures=0;next=0;}
  catch(e){offline=true;next=Date.now()+(e.status===429?pollDelay(1,e):0);actionWarning=e.message+' · '+t('Vérifie le score avant de réessayer.','Check the score before retrying.');message(actionWarning,true);pending=e;}
  finally{busy=false;paint();if(pending){pending=null;await refresh();}}
  return saved;
}
if(!event||!match){list();}else{build();for(const b of root.querySelectorAll('button'))b.disabled=true;refresh();setInterval(refresh,1000);setInterval(clock,250);}
