import {cardPickerUI,mountCardPicker} from './card-picker.js';
import {fetchJSON} from './polling.js';

const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const searchable=v=>String(v??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
const img=r=>/^\d{1,10}$/.test(String(r.imageId||r.cardId))?'<img loading="lazy" decoding="async" class="inventory-image" alt="" src="/card-images/cards_small/'+e(r.imageId||r.cardId)+'.jpg">':'';
const api=body=>fetchJSON('/api/inventory',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
const matches=(r,q)=>searchable(r.name+' '+r.rarity).includes(searchable(q));
const date=v=>new Date(v).toLocaleDateString(document.documentElement.lang==='en'?'en-CA':'fr-CA');
const left=i=>i.quantity-i.returned;
const cardDetails=p=>({cardId:p.id,imageId:p.imageId,name:p.name,rarity:'',rarities:p.card.rarities||[]});
const rarityOptions=r=>(r.rarities||[]).map(v=>'<option value="'+e(v)+'"></option>').join('');

export async function mountInventory(host,t){
  const root=document.createElement('section');root.className='panel inventory-panel';host.append(root);
  root.textContent=t('Chargement…','Loading…');
  let data,tab='stock',filter='',page=1,searchOpen=true,saving=false,composer='',friendId='',due='',basket=new Map(),requestId='',message='',newRow='';
  const drafts=new Map();
  const tabs=[['stock',t('Mes cartes','My cards')],['lent',t('Prêts','Lent')],['borrowed',t('Emprunts','Borrowed')],['history',t('Historique','History')]];
  const rowName=(r,showRarity=true)=>'<div class="inventory-card-name">'+img(r)+'<div><strong>'+e(r.name)+'</strong>'+(showRarity?'<small>'+e(r.rarity||t('Rareté non précisée','Unspecified rarity'))+'</small>':'')+'</div></div>';
  function rarityField(r,key,field,value){return '<label>'+t('Rareté','Rarity')+'<input '+field+' list="'+e(key)+'" maxlength="100" placeholder="'+t('À préciser','Unspecified')+'" autocomplete="off" value="'+e(value)+'"><datalist id="'+e(key)+'">'+rarityOptions(r)+'</datalist></label>';}
  function stockRow(r){
    const d=drafts.get(r.id)||r;
    return '<form class="inventory-row inventory-stock-row '+(r.id===newRow?'inventory-new-row':'')+'" data-stock-row="'+e(r.id)+'">'+rowName(r,false)+rarityField(r,'stock-rarity-'+r.id,'name="rarity"',d.rarity)+'<label>'+t('Quantité','Quantity')+'<input type="number" name="quantity" min="1" max="9999" required value="'+e(d.quantity)+'"></label><div class="inventory-actions"><button type="submit" class="primary" '+(drafts.has(r.id)?'':'disabled')+'>'+t('Enregistrer','Save')+'</button><button type="button" data-inv-delete="'+e(r.id)+'" aria-label="'+t('Supprimer','Delete')+'">×</button></div></form>';
  }
  function pagination(count,size,current){const pages=Math.max(1,Math.ceil(count/size));return pages>1?'<div class="inventory-pager"><button type="button" data-inv-page="'+(current-1)+'" '+(current<=1?'disabled':'')+'>‹</button><span>'+current+' / '+pages+'</span><button type="button" data-inv-page="'+(current+1)+'" '+(current>=pages?'disabled':'')+'>›</button></div>':'';}
  function renderStockRows(){
    const list=root.querySelector('[data-stock-list]');if(!list)return;
    const all=data.inventory.filter(r=>matches(r,filter)).sort((a,b)=>b.updated-a.updated||a.name.localeCompare(b.name));page=Math.min(page,Math.max(1,Math.ceil(all.length/40)));
    const total=data.inventory.reduce((n,r)=>n+r.quantity,0);
    root.querySelector('[data-stock-count]').textContent=total+' '+t('exemplaires','copies')+' · '+data.inventory.length+' '+t('variantes','variants');
    list.innerHTML=all.slice((page-1)*40,page*40).map(stockRow).join('')||'<p class="muted">'+t('Aucune carte dans cette liste.','No cards in this list.')+'</p>';
    list.innerHTML+=pagination(all.length,40,page);
  }
  function stockPanel(){
    return '<details class="inventory-add-cards" '+(searchOpen?'open':'')+'><summary>'+t('Ajouter des cartes','Add cards')+'</summary><p class="muted">'+t('Sélectionne une carte pour ajouter un exemplaire. Précise ensuite sa rareté et sa quantité dans la liste.','Select a card to add one copy. Then set its rarity and quantity in the list.')+'</p><div class="inventory-card-search">'+cardPickerUI(t)+'</div></details><section class="inventory-stock"><div class="inventory-title"><h3>'+t('Cartes possédées','Owned cards')+'</h3><small data-stock-count></small></div><p class="muted">'+t('Les amis voient les quantités déclarées des cartes recherchées, pas tes prêts.','Friends see declared quantities of wanted cards, not your loans.')+'</p><input type="search" data-stock-filter placeholder="'+t('Rechercher dans mon inventaire','Search my inventory')+'" value="'+e(filter)+'"><div data-stock-list></div></section>';
  }
  function renderBasket(){
    const el=root.querySelector('[data-loan-basket]');if(!el)return;
    el.innerHTML=[...basket].map(([id,r])=>'<article class="inventory-row inventory-basket-row">'+rowName(r,false)+rarityField(r,'loan-rarity-'+id,'data-basket-rarity="'+e(id)+'"',r.rarity)+'<label>'+t('Quantité','Quantity')+'<input type="number" min="1" max="9999" value="'+e(r.quantity)+'" data-basket-qty="'+e(id)+'" required></label><button type="button" data-basket-remove="'+e(id)+'" aria-label="'+t('Retirer','Remove')+'">×</button></article>').join('')||'<p class="muted">'+t('Aucune carte sélectionnée.','No cards selected.')+'</p>';
    updateLoanButton();
  }
  function updateLoanButton(){const btn=root.querySelector('[data-submit-loan]');if(btn)btn.disabled=!basket.size||!friendId||saving;}
  function addBasket(r){
    if(saving)return;
    if(basket.size>=30){say(t('Maximum 30 cartes par fiche','Maximum 30 cards per record'));return;}
    basket.set(crypto.randomUUID(),{...r,quantity:1});
    renderBasket();
    say(t('Carte ajoutée à la fiche.','Card added to the record.'));
  }
  function loanForm(){
    const borrowed=composer==='borrowed';
    return '<form data-loan-form class="inventory-form"><h3>'+t(borrowed?'Nouvel emprunt':'Nouveau prêt',borrowed?'New borrowing':'New loan')+'</h3><div class="inventory-form-fields"><label>'+t(borrowed?'À qui appartiennent les cartes ?':'À qui prêtes-tu les cartes ?',borrowed?'Who owns the cards?':'Who are you lending to?')+'<select name="friendId" required><option value="">'+t('Choisir un ami','Choose a friend')+'</option>'+data.friends.map(f=>'<option value="'+e(f.id)+'" '+(f.id===friendId?'selected':'')+'>'+e(f.name)+'</option>').join('')+'</select></label><label>'+t('Retour prévu (facultatif)','Due date (optional)')+'<input type="date" name="due" value="'+e(due)+'"></label></div>'+(!data.friends.length?'<p>'+t('Ajoute d’abord un ami dans la communauté.','Add a friend in the community first.')+' <a href="/?page=community">'+t('Communauté','Community')+'</a></p>':'')+'<div class="inventory-card-search">'+cardPickerUI(t)+'</div><details><summary>'+t('Saisir un nom manuellement','Enter a name manually')+'</summary><div class="inventory-manual"><input data-loan-manual maxlength="200" placeholder="'+t('Nom de la carte','Card name')+'"><button type="button" data-manual-add>'+t('Ajouter','Add')+'</button></div></details><h4>'+t('Cartes à enregistrer','Cards to record')+'</h4><div data-loan-basket></div><div class="row"><button type="submit" class="primary" data-submit-loan>'+t('Enregistrer','Save')+'</button><button type="button" data-loan-cancel>'+t('Annuler','Cancel')+'</button></div><small class="muted">'+t('La fiche est partagée avec ton ami. Elle ne modifie aucun inventaire.','The record is shared with your friend. It does not change inventory.')+'</small></form>';
  }
  function loanCard(l){
    const total=l.items.reduce((n,i)=>n+left(i),0),all=l.items.reduce((n,i)=>n+i.quantity,0);
    return '<article class="inventory-loan"><div class="inventory-loan-head"><div><strong>'+t('Propriétaire : ','Owner: ')+e(l.ownerName)+'</strong><small>'+t('Emprunteur : ','Borrower: ')+e(l.borrowerName)+'</small><small>'+date(l.created)+' · '+t('Enregistré par ','Recorded by ')+e(l.createdByName)+(l.due?' · '+t('Retour prévu','Due')+' '+e(l.due):'')+(l.returnedAt?' · '+t('Retourné le','Returned')+' '+date(l.returnedAt):'')+'</small></div><span class="inventory-state '+(l.active?'active':'done')+'">'+(l.active?total+'/'+all+' '+t('à rendre','remaining'):t('Retourné','Returned'))+'</span></div>'+l.items.map(i=>'<div class="inventory-row">'+rowName(i)+'<div class="inventory-count"><strong>'+left(i)+'/'+i.quantity+'</strong><small>'+t('à rendre','remaining')+'</small></div>'+(left(i)>0?'<form data-return-form data-id="'+e(l.id)+'" data-item="'+e(i.itemId)+'"><input type="number" name="quantity" aria-label="'+t('Quantité retournée','Return quantity')+'" min="1" max="'+left(i)+'" value="'+left(i)+'" required><button type="submit">'+t('Retour','Return')+'</button></form>':'')+'</div>').join('')+(l.active?'<button type="button" class="primary" data-return-all="'+e(l.id)+'">'+t('Tout retourner','Return all')+'</button>':'')+(l.updated!==l.created?'<small class="muted">'+t('Dernière mise à jour par ','Last updated by ')+e(l.updatedByName)+'</small>':'')+'</article>';
  }
  function render(){
    if(!root.isConnected)return;
    root.innerHTML='<div class="inventory-title"><h2>'+t('Inventaire et prêts','Inventory & loans')+'</h2><button type="button" data-inv-refresh>'+t('Actualiser','Refresh')+'</button></div><div class="inventory-tabs">'+tabs.map(([k,label])=>'<button type="button" data-inv-tab="'+k+'" class="'+(tab===k?'primary':'')+'" aria-pressed="'+(tab===k)+'">'+label+'</button>').join('')+'</div><div data-inv-message role="status" class="inventory-message">'+e(message)+'</div>';
    if(tab==='stock'){
      root.insertAdjacentHTML('beforeend',stockPanel());renderStockRows();
      mountCardPicker(root,t,p=>{
        if(saving)return;
        const card=cardDetails(p);
        // No rarity is chosen at this stage. The list is editable immediately.
        const existing=data.inventory.find(r=>String(r.cardId)===String(card.cardId)&&String(r.imageId)===String(card.imageId)&&!r.rarity);
        if(existing&&drafts.has(existing.id)){say(t('Enregistre d’abord la rareté et la quantité de cette carte dans ta liste.','Save this card’s rarity and quantity in the list first.'));return;}
        save({type:'inventory-save',...card,quantity:1},()=>{
          const r=data.inventory.find(r=>String(r.cardId)===String(card.cardId)&&String(r.imageId)===String(card.imageId)&&!r.rarity);
          newRow=r?.id||'';page=1;filter='';root.querySelector('[data-stock-filter]').value='';
        },true,t('Carte ajoutée. Précise sa rareté dans ta liste.','Card added. Set its rarity in your list.'));
      });
      root.querySelector('.inventory-add-cards').addEventListener('toggle',ev=>searchOpen=ev.target.open);
    }else{
      if(tab!=='history'){
        root.insertAdjacentHTML('beforeend',composer===tab?loanForm():'<button type="button" class="primary" data-loan-new>'+t(tab==='borrowed'?'+ Nouvel emprunt':'+ Nouveau prêt',tab==='borrowed'?'+ New borrowing':'+ New loan')+'</button>');
        if(composer===tab){mountCardPicker(root,t,p=>addBasket(cardDetails(p)));renderBasket();}
      }
      const selected=data.loans.filter(l=>tab==='history'?!l.active:l.active&&l.direction===tab);
      root.insertAdjacentHTML('beforeend','<div class="inventory-loans">'+(selected.map(loanCard).join('')||'<p class="muted">'+t('Aucun prêt dans cette section.','No loans in this section.')+'</p>')+'</div>');
    }
  }
  function say(s){message=s;const el=root.querySelector('[data-inv-message]');if(el)el.textContent=s;}
  async function save(op,done,keepPicker=false,success=''){
    if(saving)return;saving=true;
    const controls=[...root.querySelectorAll('button,input,select')].filter(x=>!x.disabled);controls.forEach(x=>x.disabled=true);
    try{
      data=await api(op);done?.();message=success||(op?t('Enregistré','Saved'):t('Actualisé','Refreshed'));
      if(keepPicker&&root.isConnected){say(message);renderStockRows();}else render();
    }catch(err){say(err.message||t('Erreur de connexion','Connection error'));}
    finally{saving=false;controls.forEach(x=>{if(x.isConnected)x.disabled=false;});updateLoanButton();}
  }
  root.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&ev.target.matches('input[type=search],[data-loan-manual]'))ev.preventDefault();});
  root.addEventListener('input',ev=>{
    const x=ev.target;
    if(x.matches('[data-stock-filter]')){filter=x.value;page=1;renderStockRows();}
    const f=x.closest('[data-stock-row]');
    if(f&&['rarity','quantity'].includes(x.name)){
      const r=data.inventory.find(r=>r.id===f.dataset.stockRow);if(!r)return;
      const rarity=f.elements.rarity.value,quantity=f.elements.quantity.value;
      if(rarity===r.rarity&&Number(quantity)===r.quantity)drafts.delete(r.id);
      else drafts.set(r.id,{rarity,quantity,rev:drafts.get(r.id)?.rev??r.rev});
      f.querySelector('[type=submit]').disabled=!drafts.has(r.id);
    }
    if(x.matches('[data-basket-qty]')){const r=basket.get(x.dataset.basketQty);if(r)r.quantity=x.value;}
    if(x.matches('[data-basket-rarity]')){const r=basket.get(x.dataset.basketRarity);if(r)r.rarity=x.value;}
    if(x.name==='due'&&x.closest('[data-loan-form]'))due=x.value;
  });
  root.addEventListener('change',ev=>{if(ev.target.name==='friendId'&&ev.target.closest('[data-loan-form]')){friendId=ev.target.value;updateLoanButton();}});
  root.addEventListener('click',ev=>{
    const b=ev.target.closest('button');if(!b||saving)return;const d=b.dataset;
    if(d.invTab){tab=d.invTab;message='';render();return;}
    if('invRefresh'in d){if(drafts.size&&!confirm(t('Abandonner les modifications non enregistrées ?','Discard unsaved changes?')))return;save(null,()=>drafts.clear());return;}
    if(d.invDelete){const r=data.inventory.find(r=>r.id===d.invDelete);if(r&&confirm(t('Supprimer cette carte de ton inventaire ?','Remove this card from your inventory?')))save({type:'inventory-delete',id:r.id,rev:r.rev},()=>drafts.delete(r.id),true);return;}
    if(d.invPage){page=Number(d.invPage);renderStockRows();return;}
    if('loanNew'in d){if(composer&&basket.size&&!confirm(t('Abandonner la fiche non enregistrée ?','Discard the unsaved record?')))return;composer=tab;requestId=crypto.randomUUID();basket.clear();friendId='';due='';message='';render();return;}
    if('loanCancel'in d){composer='';basket.clear();message='';render();return;}
    if('manualAdd'in d){const x=root.querySelector('[data-loan-manual]'),name=x.value.trim();if(!name){say(t('Indique le nom de la carte.','Enter a card name.'));return;}addBasket({cardId:'',imageId:'',name,rarity:'',rarities:[]});x.value='';return;}
    if(d.basketRemove){basket.delete(d.basketRemove);renderBasket();return;}
    if(d.returnAll){const l=data.loans.find(l=>l.id===d.returnAll);if(l&&confirm(t('Toutes les cartes de cette fiche ont-elles été rendues ?','Have all cards in this record been returned?')))save({type:'loan-return',id:l.id,rev:l.rev,all:true});}
  });
  root.addEventListener('submit',ev=>{
    const f=ev.target;if(!f.matches('[data-stock-row],[data-loan-form],[data-return-form]'))return;ev.preventDefault();if(saving)return;
    if(f.matches('[data-stock-row]')){
      const r=data.inventory.find(r=>r.id===f.dataset.stockRow),d=drafts.get(r?.id);if(!r||!d)return;
      const duplicate=data.inventory.find(x=>x.id!==r.id&&x.cardId===r.cardId&&x.imageId===r.imageId&&searchable(x.rarity.trim())===searchable(d.rarity.trim()));
      if(duplicate&&drafts.has(duplicate.id)){say(t('Enregistre d’abord l’autre ligne de cette rareté.','Save the other row of this rarity first.'));return;}
      save({type:'inventory-save',id:r.id,rev:d.rev,cardId:r.cardId,imageId:r.imageId,name:r.name,rarity:d.rarity,quantity:Number(d.quantity)},()=>{drafts.delete(r.id);newRow=duplicate?.id||r.id;},true);
    }else if(f.matches('[data-loan-form]')){
      if(!basket.size||!friendId)return;
      save({type:'loan-create',requestId,direction:composer,friendId,due,items:[...basket.values()].map(({rarities,...r})=>({...r,quantity:Number(r.quantity)}))},()=>{composer='';basket.clear();});
    }else{
      const l=data.loans.find(l=>l.id===f.dataset.id);if(l)save({type:'loan-return',id:l.id,rev:l.rev,itemId:f.dataset.item,quantity:Number(f.elements.quantity.value)});
    }
  });
  try{data=await api();render();}catch(err){root.textContent=err.message;}
}
