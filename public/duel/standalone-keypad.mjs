import {editAmount,lpCommand} from './keypad.mjs';

// Shared numeric-entry behavior with the tournament keypad. Only +/- submits.
export function standaloneKeypadHTML(t){
  return `<section class="panel standalone-keypad" aria-label="${t('Contrôle des LP','LP controls')}"><div class="sk-head"><h2>${t('Points de vie','Life points')}</h2><div class="sk-clock"><small>${t('Chronomètre','Timer')}</small><strong data-sk-clock>--:--</strong></div></div>
  <div class="sk-players" role="group" aria-label="${t('Choisir le joueur','Select player')}">${[0,1].map(i=>`<button class="sk-player" data-sk-player="${i}" aria-pressed="${i===0}"><span data-sk-name="${i}">—</span><strong data-sk-lp="${i}">8000</strong><span class="sk-bar"><i data-sk-bar="${i}"></i></span><small data-sk-wins="${i}">0</small><small data-sk-pick="${i}">${t('Sélectionner','Select')}</small></button>`).join('')}</div>
  <div class="sk-entry"><div class="sk-display"><small data-sk-target>—</small><output data-sk-amount aria-label="${t('Montant LP','LP amount')}">0</output></div><button data-sk-key="clear">${t('Effacer','Clear')}</button><button data-sk-key="backspace" aria-label="${t('Effacer le dernier chiffre','Delete last digit')}">⌫</button></div>
  <div class="sk-numbers">${['7','8','9','4','5','6','1','2','3','0','00','000'].map(key=>`<button data-sk-key="${key}">${key}</button>`).join('')}</div>
  <div class="sk-actions"><button class="minus" data-sk-sign="-1">− ${t('Retirer','Subtract')}</button><button class="plus" data-sk-sign="1">+ ${t('Ajouter','Add')}</button></div>
  <button class="sk-undo" data-sk-undo>${t('Annuler le dernier LP','Undo last LP')}</button><p class="sk-message" data-sk-message role="status"></p></section>`;
}
export function createStandaloneKeypad({getState,isBlocked,send,root,t}){
  let selected=0,amount='',context='',message='';
  const q=s=>root.querySelector(s);
  const put=(selector,value)=>{const el=q(selector);if(el&&el.textContent!==String(value))el.textContent=value;};
  function paint(){
    const s=getState();if(!q('[data-sk-amount]')||!s)return;
    const next=JSON.stringify([s.mode,s.context?.event,s.context?.match,s.round,s.game]);
    if(context&&context!==next){amount='';selected=0;}context=next;
    const locked=isBlocked();
    for(let i=0;i<2;i++){
      const p=s.players[i],b=q(`[data-sk-player="${i}"]`);
      b.disabled=locked;b.setAttribute('aria-pressed',String(i===selected));
      b.setAttribute('aria-label',t('Sélectionner ','Select ')+p.name+' · '+p.lp+' LP');
      put(`[data-sk-name="${i}"]`,p.name);put(`[data-sk-lp="${i}"]`,p.lp);q(`[data-sk-bar="${i}"]`).style.width=Math.min(100,p.lp/80)+'%';
      put(`[data-sk-wins="${i}"]`,p.wins+' '+t(p.wins===1?'manche gagnée':'manches gagnées',p.wins===1?'game won':'games won'));
      put(`[data-sk-pick="${i}"]`,i===selected?t('● Sélectionné','● Selected'):t('Sélectionner','Select'));
    }
    put('[data-sk-target]',s.players[selected].name);put('[data-sk-amount]',amount||'0');put('[data-sk-message]',message);
    for(const b of root.querySelectorAll('[data-sk-key]'))b.disabled=locked;
    for(const b of root.querySelectorAll('[data-sk-sign]'))b.disabled=locked||!lpCommand(selected,amount,Number(b.dataset.skSign));
    q('[data-sk-undo]').disabled=locked||!s.undo?.length;
  }
  async function submit(cmd){if(!cmd||isBlocked())return;amount='';message='';paint();try{await send(cmd);message=t('Enregistré','Saved');}catch{message=t('Vérifie les LP avant de réessayer.','Check LP before trying again.');}paint();}
  function click(b){if(!b.matches('[data-sk-player],[data-sk-key],[data-sk-sign],[data-sk-undo]'))return false;
    if(b.disabled||isBlocked())return true;
    if(b.dataset.skPlayer!=null){const i=Number(b.dataset.skPlayer);if(i!==selected){selected=i;amount='';}}
    if(b.dataset.skKey!=null)amount=editAmount(amount,b.dataset.skKey);
    if(b.dataset.skSign)submit(lpCommand(selected,amount,Number(b.dataset.skSign)));
    if(b.hasAttribute('data-sk-undo'))submit({type:'undo'});
    paint();return true;
  }
  function keydown(e){
    if(!e.target.closest('.standalone-keypad')||e.ctrlKey||e.metaKey||e.altKey||e.repeat||isBlocked())return;
    const k=e.key;if(/^[0-9]$/.test(k)||['Backspace','Delete','Escape'].includes(k)){e.preventDefault();amount=editAmount(amount,k==='Backspace'?'backspace':/Delete|Escape/.test(k)?'clear':k);paint();}
    else if(k==='+'||k==='-'){e.preventDefault();submit(lpCommand(selected,amount,k==='+'?1:-1));}
  }
  return {paint,click,keydown,reset(){amount='';selected=0;message='';paint();}};
}
