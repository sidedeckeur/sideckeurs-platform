import {fetchJSON,pollDelay} from './polling.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const imageId=id=>/^\d{1,10}$/.test(String(id))?String(id):'';
export function cardPickerUI(t){
  return `<div class="card-picker"><div class="card-picker-controls"><label>${t('Nom de la carte','Card name')}<input data-card-query type="search" autocomplete="off" maxlength="100" placeholder="${t('Ex. Ash Blossom, Dragon Blanc…','E.g. Ash Blossom, Blue-Eyes…')}"></label><label>${t('Rareté','Rarity')}<select data-card-rarity><option value="">${t('Toutes','All')}</option></select></label></div><p data-card-status class="muted" role="status">${t('Saisis au moins deux lettres.','Enter at least two letters.')}</p><div class="card-picker-grid" data-card-results></div><button data-card-more type="button" hidden>${t('Voir plus de cartes','Show more cards')}</button></div>`;
}
export function cardPickerResult(c,t){
  const imgs=(c.images||[]).map(imageId).filter(Boolean),main=imgs[0]||imageId(c.id),name=t(c.nameFr||c.name,c.name);
  const tile=(id,alt=false)=>`<button class="${alt?'card-picker-art':'card-picker-tile'}" type="button" data-pick-card="${esc(c.id)}" data-image-id="${id}" aria-label="${esc(name)}${alt?' · '+t('Illustration','Artwork')+' '+id:''}">${id?`<img loading="lazy" decoding="async" alt="${esc(name)}" src="/card-images/cards_small/${id}.jpg">`:''}${alt?'':`<strong>${esc(name)}</strong>${name!==c.name?`<small>${esc(c.name)}</small>`:''}<span class="card-picker-select">${t('Sélectionner','Select')} +</span>`}</button>`;
  return `<article class="card-picker-item">${tile(main)}${imgs.length>1?`<details data-card-arts="${esc(c.id)}"><summary>${t('Autres illustrations','Other artworks')} (${imgs.length-1})</summary><div class="card-picker-arts" data-art-host></div></details>`:''}</article>`;
}
export function mountCardPicker(root,t,onPick){
  const picker=root.querySelector('.card-picker');if(!picker)return;
  const query=picker.querySelector('[data-card-query]'),rarity=picker.querySelector('[data-card-rarity]'),results=picker.querySelector('[data-card-results]'),status=picker.querySelector('[data-card-status]'),more=picker.querySelector('[data-card-more]');
  let timer,controller,seq=0,page=1,total=0,loaded=[],blockedUntil=0,activeQuery='',activeRarity='';
  const cache=new Map();
  function setRarities(values,keep){const options=[...new Set([...(keep?[keep]:[]),...values])];rarity.innerHTML='<option value="">'+t('Toutes','All')+'</option>'+options.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');rarity.value=keep;}
  function show(v,append=false){
    if(!append){loaded=[];setRarities(v.rarities||[],activeRarity);results.innerHTML='';}
    loaded.push(...v.data);total=v.total;results.insertAdjacentHTML('beforeend',v.data.map(c=>cardPickerResult(c,t)).join(''));
    status.textContent=total?t(loaded.length+' / '+total+' cartes',loaded.length+' / '+total+' cards'):t('Aucune carte correspondante.','No matching cards.');
    more.hidden=loaded.length>=total||!v.data.length;
  }
  async function search(append=false){
    const q=query.value.trim(),r=rarity.value;
    if(q.length<2){results.innerHTML='';more.hidden=true;status.textContent=t('Saisis au moins deux lettres.','Enter at least two letters.');return;}
    if(Date.now()<blockedUntil){status.textContent=t('Trop de recherches. Réessaie dans quelques instants.','Too many searches. Try again shortly.');return;}
    const n=++seq;controller?.abort();controller=new AbortController();
    if(!append){page=1;activeQuery=q;activeRarity=r;loaded=[];results.innerHTML='';}
    else page++;
    status.textContent=t('Recherche…','Searching…');more.hidden=true;
    const key=JSON.stringify([q,r,page]);try{
      let v=cache.get(key);if(!v){const u=new URL('/api/cards/search',location.origin);u.searchParams.set('q',q);if(r)u.searchParams.set('rarity',r);u.searchParams.set('page',page);v=await fetchJSON(u,{signal:controller.signal});cache.set(key,v);if(cache.size>40)cache.delete(cache.keys().next().value);}
      if(n===seq&&picker.isConnected)show(v,append);
    }catch(e){if(e.name==='AbortError'||n!==seq||!picker.isConnected)return;if(e.status===429)blockedUntil=Date.now()+pollDelay(1,e);status.textContent=e.status===503?t('Catalogue local indisponible.','Local catalog unavailable.'):e.status===429?t('Trop de recherches. Réessaie dans quelques instants.','Too many searches. Try again shortly.'):t('Recherche indisponible.','Search unavailable.');if(append){page--;more.hidden=loaded.length>=total;}}
  }
  function schedule(){clearTimeout(timer);controller?.abort();seq++;results.innerHTML='';more.hidden=true;loaded=[];if(query.value.trim().length<2){status.textContent=t('Saisis au moins deux lettres.','Enter at least two letters.');return;}status.textContent=t('Recherche…','Searching…');timer=setTimeout(()=>{if(picker.isConnected)search()},350);}
  query.addEventListener('input',schedule);query.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault()});rarity.addEventListener('change',schedule);more.addEventListener('click',()=>search(true));
  picker.addEventListener('toggle',e=>{const d=e.target;if(!d.matches('details[data-card-arts]')||!d.open)return;const c=loaded.find(c=>String(c.id)===d.dataset.cardArts),host=d.querySelector('[data-art-host]');if(!c||host.children.length)return;host.innerHTML=(c.images||[]).slice(1).map((id,i)=>imageId(id)?`<button class="card-picker-art" type="button" data-pick-card="${c.id}" data-image-id="${id}" aria-label="${t('Illustration','Artwork')} ${i+2}"><img loading="lazy" alt="${esc(c.name)}" src="/card-images/cards_small/${id}.jpg"></button>`:'').join('')},true);
  picker.addEventListener('click',e=>{const b=e.target.closest('[data-pick-card]');if(!b)return;const c=loaded.find(c=>String(c.id)===b.dataset.pickCard);if(!c)return;picker.querySelectorAll('[data-pick-card][aria-pressed]').forEach(x=>x.removeAttribute('aria-pressed'));b.setAttribute('aria-pressed','true');onPick({id:c.id,imageId:Number(b.dataset.imageId)||c.id,name:t(c.nameFr||c.name,c.name),rarity:rarity.value,card:c});});
  return {query,rarity};
}
