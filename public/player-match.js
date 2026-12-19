// A player sees their own pairing first; only the official result form writes scores.
export function pairingLiveBlock(m,t,esc){
  if(!m.b||m.result)return '';
  return `<div class="pairing-live" data-live-match="${esc(m.id)}" hidden><span class="live-label">${t('● En diffusion','● On air')}</span><div class="pairing-live-values"><div><strong data-live-lp="0">—</strong><small>LP</small></div><div><strong data-live-wins>—</strong><small>${t('Manches','Games')}</small></div><div><strong data-live-lp="1">—</strong><small>LP</small></div></div></div>`;
}
export function updatePairingLP(s,root=document){
  for(const el of root.querySelectorAll('[data-live-match]')){
    const live=s?.featureLP;
    const visible=live?.match===el.dataset.liveMatch&&live.lp?.length===2&&live.wins?.length===2;
    el.hidden=!visible;
    if(visible){
      for(let i=0;i<2;i++)el.querySelector(`[data-live-lp="${i}"]`).textContent=live.lp[i];
      el.querySelector('[data-live-wins]').textContent=live.wins.join(' – ');
    }
  }
}
export function playerMatchUI(s,t,esc){
  const c=s.competition,r=c?.rounds.at(-1),finished=c?.status==='finished'||!!s.lifecycle;
  const m=r?.published?r.matches.find(m=>[m.a,m.b].includes(s.me)):null;
  const name=id=>esc(s.players.find(p=>p.id===id)?.name||'BYE');
  let html=`<section class="panel player-match" data-player-match><div class="player-match-heading"><div><small>${esc(s.config.name)}</small><h2>${r?t('Ronde','Round')+' '+r.number:t('Mon pairing','My pairing')}</h2></div>${r&&!finished?`<div class="player-round-clock"><strong id="roundClock">--:--</strong><small>${t('Temps restant','Time remaining')}</small></div>`:''}</div>`;
  if(!m)return html+`<p class="match-waiting">${finished?t('Le tournoi est terminé.','The tournament is complete.'):t('En attente de ton prochain pairing.','Waiting for your next pairing.')}</p></section>`;
  const reports=Object.values(m.reports||{}),result=m.result,mode=s.config.resultMode||'hybrid';
  const status=result?t('Résultat confirmé','Result confirmed'):!m.b?'BYE':reports.length===2?t('Résultats différents','Conflicting results'):reports.length?t('En attente de confirmation','Awaiting confirmation'):t('À jouer','Ready to play');
  html+=`<article class="my-pairing"><div class="my-table"><small>${t('TABLE','TABLE')}</small><strong>${m.table}</strong>${esc(m.bracket||'')}</div><div class="pairing-names">${['a','b'].map(k=>`<div><small>${m[k]===s.me?t('Toi','You'):t('Adversaire','Opponent')}</small><strong>${name(m[k])}</strong></div>`).join('<span>VS</span>')}</div>${m.feature!=null?`<p class="feature-tag">${t('Table de diffusion','Feature table')}</p>`:''}${pairingLiveBlock(m,t,esc)}<p class="pair-status">${status}${result&&!result.bye?` · <strong>${result.a} – ${result.b}${result.draw?' =':''}</strong>`:''}</p>`;
  if(!finished&&m.b&&!result){
    html+=`<a class="duel-launch" href="/duel/table.html?event=${encodeURIComponent(s.id)}&match=${encodeURIComponent(m.id)}">${t('Ouvrir le Duel Manager','Open Duel Manager')} <span aria-hidden="true">→</span></a>`;
    if(mode!=='admin'){
      const p=m.reports?.[s.me]||m.reports?.[s.me===m.a?m.b:m.a]||{a:0,b:0};
      const target=(c.settings.bo+1)/2,draw=['swiss','groups'].includes(c.settings.format)&&m.stage==='main';
      const choices=Array.from({length:target},(_,i)=>[target,i]).concat(Array.from({length:target},(_,i)=>[i,target]));
      html+=`<form class="report player-report" data-match="${esc(m.id)}"><h3>${t('Résultat du match','Match result')}</h3><div class="report-names"><span>${name(m.a)}</span><span>${name(m.b)}</span></div><div class="quickscore player-quickscore">${choices.map(([a,b])=>`<button type="button" data-score="${a},${b}" aria-pressed="${p.a===a&&p.b===b&&!p.draw}">${a} – ${b}</button>`).join('')}${draw?`<button type="button" data-score="${target-1},${target-1}" data-draw aria-pressed="${!!p.draw}">${t('Égalité','Draw')}</button>`:''}</div><details class="manual-score"><summary>${t('Saisie manuelle / correction','Manual entry / correction')}</summary><div class="scoregrid">${['a','b'].map(k=>`<div class="scoreplayer"><label>${name(m[k])}</label><div class="scorecontrols"><button type="button" data-step="${k}:-1">−</button><input aria-label="${name(m[k])}" name="${k}" type="number" min="0" max="${target}" required value="${p[k]}"><button type="button" data-step="${k}:1">+</button></div></div>`).join('')}</div>${draw?`<label><input type="checkbox" name="draw" ${p.draw?'checked':''}> ${t('Égalité (temps écoulé)','Draw (time expired)')}</label>`:''}</details><button class="primary confirm-score">${t('Transmettre le résultat','Submit result')}</button></form>`;
    }else html+=`<p class="muted">${t('Le résultat officiel est enregistré par l’organisateur.','The organizer records the official result.')}</p>`;
  }
  return html+'</article></section>';
}
