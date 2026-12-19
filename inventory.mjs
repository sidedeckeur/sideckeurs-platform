import {token} from './core.mjs';
import {findCards,catalogStatus} from './card-catalog.mjs';

const clean=(v,n=100)=>String(v??'').trim().slice(0,n);
const norm=v=>clean(v,200).normalize('NFKD').replace(/\p{M}/gu,'').replace(/[’‘]/g,"'").toLowerCase();
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const requireAccount=(db,a)=>{if(!a?.verified||!db._profiles?.[a.profile])fail('Connexion requise / Sign in required',403);return db._profiles[a.profile];};
const user=(db,id)=>db._accounts?.[id]?.verified&&db._profiles?.[db._accounts[id].profile]?db._accounts[id]:null;
const profile=(db,id)=>{const a=user(db,id);return a?db._profiles[a.profile]:null;};
const nameOf=(db,id)=>profile(db,id)?.name|| (id?'Joueur / Player':'Compte supprimé / Deleted account');
const rows=p=>p?.inventory||[];
const loans=db=>Object.values(db._cardLoans||{});
const remaining=i=>i.quantity-i.returned;
const active=l=>l.items.some(i=>remaining(i)>0);
const quantity=(v,min=1)=>{const n=Number(v);if(!Number.isInteger(n)||n<min||n>9999)fail('Quantité invalide / Invalid quantity');return n;};
const idString=v=>/^\d{1,10}$/.test(String(v??''))?String(Number(v)):'';
const friendOf=(db,a,id)=>id!==a.id&&user(db,id)&&profile(db,a.id)?.community?.friends?.includes(id)&&profile(db,id)?.community?.friends?.includes(a.id);
const friends=(db,a)=>(profile(db,a.id)?.community?.friends||[]).filter(id=>friendOf(db,a,id));
const canonical=(id,name)=>{const valid=idString(id),card=findCards(valid?{id:valid}:{name:clean(name,200)})[0];return card?String(card.id):valid;};
const variant=r=>[r.cardId,r.imageId,norm(r.rarity)].join(':');

function stock(r){
  const card=findCards({id:r.cardId})[0];
  const rarities=[...new Set((card?.card_sets||[]).map(set=>clean(set?.set_rarity)).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  return {...r,rarities};
}
function viewLoan(db,l,a){
  const direction=l.lender===a.id?'lent':'borrowed',other=direction==='lent'?l.borrower:l.lender;
  const creator=Object.hasOwn(l,'createdBy')?l.createdBy:l.lender;
  const updater=Object.hasOwn(l,'updatedBy')?l.updatedBy:l.lender;
  return {id:l.id,rev:l.rev,direction,otherName:nameOf(db,other),ownerName:nameOf(db,l.lender),borrowerName:nameOf(db,l.borrower),createdByName:nameOf(db,creator),updatedByName:nameOf(db,updater),created:l.created,updated:l.updated,returnedAt:l.returnedAt||null,due:l.due||'',active:active(l),items:l.items.map(i=>({itemId:i.itemId||i.rowId,cardId:i.cardId,imageId:i.imageId,name:i.name,rarity:i.rarity,quantity:i.quantity,returned:i.returned}))};
}
export function inventoryData(db,a){
  const p=requireAccount(db,a);
  const own=rows(p).map(stock);
  const ownLoans=loans(db).filter(l=>l.lender===a.id||l.borrower===a.id).sort((x,y)=>y.created-x.created);
  return {inventory:own,friends:friends(db,a).map(id=>({id,name:nameOf(db,id)})).sort((x,y)=>x.name.localeCompare(y.name)),loans:ownLoans.map(l=>viewLoan(db,l,a))};
}
// Loans are independent records. Only matching owned quantities are exposed to friends.
export function inventoryMatches(db,a,{cardId,name,rarity,wishlist=false}={}){
  const p=requireAccount(db,a),wanted=wishlist?(p.wishlist||[]).filter(r=>r.target>r.found):[{cardId,name,rarity}];
  const keys=new Set(wanted.map(r=>canonical(r.cardId,r.name)).filter(Boolean));
  const index=new Map();
  if(keys.size)for(const id of friends(db,a)){
    const friendName=nameOf(db,id);
    for(const item of rows(profile(db,id))){
      const key=canonical(item.cardId,item.name);
      if(!keys.has(key))continue;
      const r=item;
      if(!r.quantity)continue;
      if(!index.has(key))index.set(key,[]);
      index.get(key).push({owner:id,name:friendName,rarity:r.rarity,quantity:r.quantity});
    }
  }
  const matches=(card,name,rarity)=>{
    const key=canonical(card,name),r=norm(rarity),found=new Map();
    for(const item of index.get(key)||[]){
      if(r&&r!==norm(item.rarity))continue;
      const k=item.owner+':'+norm(item.rarity),old=found.get(k);
      if(old)old.quantity+=item.quantity;else found.set(k,{...item});
    }
    return [...found.values()].sort((x,y)=>x.name.localeCompare(y.name)||x.rarity.localeCompare(y.rarity)).slice(0,50).map(({owner,...i})=>i);
  };
  if(wishlist)return {matches:Object.fromEntries(wanted.map(r=>[r.id,matches(r.cardId,r.name,r.rarity)]))};
  return {owners:matches(cardId,name,rarity)};
}
function checkedCard(a,old){
  const id=idString(a.cardId),image=idString(a.imageId)||id,card=findCards({id})[0];
  if(!id||!image)fail('Sélectionne une carte / Select a card');
  if(!card){
    if(!old||old.cardId!==id||old.imageId!==image)fail(catalogStatus().ready?'Carte inconnue / Unknown card':'Catalogue indisponible / Catalog unavailable',catalogStatus().ready?400:503);
    return {cardId:id,imageId:image,name:old.name};
  }
  if(image!==String(card.id)&&!(card.card_images||[]).some(x=>String(x.id)===image))fail('Illustration invalide / Invalid artwork');
  const chosen=clean(a.name,200),fromName=findCards({name:chosen})[0];
  return {cardId:String(card.id),imageId:image,name:fromName?.id===card.id?chosen:card.name};
}
function checkRev(found,a){if(a.rev!==found.rev)fail('Données modifiées. Actualise la page / Data changed. Refresh the page',409);}
export function inventoryAction(db,a,op){
  const p=requireAccount(db,a),list=rows(p);
  if(!op||typeof op!=='object')fail('Action invalide / Invalid action');
  if(op.type==='inventory-save'){
    const old=op.id?list.find(r=>r.id===op.id):null;
    if(op.id&&!old)fail('Carte introuvable / Card not found',404);
    if(old)checkRev(old,op);
    const details=checkedCard(op,old),rarity=clean(op.rarity),n=quantity(op.quantity);
    const next={...details,rarity,quantity:n};
    const duplicate=list.find(r=>r.id!==old?.id&&variant(r)===variant(next));
    if(old){
      if(duplicate){
        // Merge quantities when an unspecified entry is assigned an already-owned rarity.
        duplicate.quantity=quantity(duplicate.quantity+n);duplicate.rev++;duplicate.updated=Date.now();
        list.splice(list.indexOf(old),1);
      }else Object.assign(old,next,{rev:old.rev+1,updated:Date.now()});
    }else if(duplicate){
      duplicate.quantity=quantity(duplicate.quantity+n);duplicate.rev++;duplicate.updated=Date.now();
    }else{
      if(list.length>=2000)fail('Limite de 2000 variantes / 2000 variants limit',409);
      p.inventory??=[];p.inventory.push({id:token(),...next,rev:1,updated:Date.now()});
    }
  }else if(op.type==='inventory-delete'){
    const i=list.findIndex(r=>r.id===op.id);
    if(i<0)fail('Carte introuvable / Card not found',404);
    checkRev(list[i],op);
    list.splice(i,1);
  }else if(op.type==='loan-create'){
    // Either participant can record a handoff with a mutual friend, independently of inventory.
    const direction=op.direction,friendId=op.friendId;
    if(!['lent','borrowed'].includes(direction))fail('Type de prêt invalide / Invalid loan direction');
    if(!friendOf(db,a,friendId))fail('Le joueur doit être ton ami / Player must be your friend',403);
    const lender=direction==='lent'?a.id:friendId,borrower=direction==='lent'?friendId:a.id;
    if(typeof op.requestId!=='string'||!/^[a-f0-9-]{36}$/i.test(op.requestId))fail('Identifiant de prêt invalide / Invalid loan ID');
    const prior=loans(db).find(l=>(Object.hasOwn(l,'createdBy')?l.createdBy:l.lender)===a.id&&l.requestId===op.requestId);
    if(prior)return inventoryData(db,a);
    const own=loans(db).filter(l=>l.lender===a.id||l.borrower===a.id);
    const other=loans(db).filter(l=>l.lender===friendId||l.borrower===friendId);
    if([own,other].some(records=>records.length>=2000||records.filter(active).length>=100))fail('Limite de prêts atteinte / Loan limit reached',409);
    if(!Array.isArray(op.items)||!op.items.length||op.items.length>30)fail('Sélectionne de 1 à 30 cartes / Select 1 to 30 cards');
    const items=op.items.map(item=>{
      if(!item||typeof item!=='object')fail('Carte invalide / Invalid card');
      const n=quantity(item.quantity),rarity=clean(item.rarity);
      let details;
      if(item.cardId!==undefined&&item.cardId!==null&&String(item.cardId)!=='')details=checkedCard(item,null);
      else{
        const name=clean(item.name,200);
        if(!name)fail('Nom de carte requis / Card name required');
        details={cardId:'',imageId:'',name};
      }
      return {itemId:token(),...details,rarity,quantity:n,returned:0};
    });
    const due=clean(op.due,10);
    if(due&&(!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due+'T00:00:00Z'))||new Date(due+'T00:00:00Z').toISOString().slice(0,10)!==due))fail('Date invalide / Invalid date');
    const id=token(),created=Date.now();
    db._cardLoans??={};db._cardLoans[id]={id,requestId:op.requestId,lender,borrower,createdBy:a.id,updatedBy:a.id,items,due,created,updated:created,rev:1};
  }else if(op.type==='loan-return'){
    const l=db._cardLoans?.[op.id];
    if(!l||!(l.lender===a.id||l.borrower===a.id))fail('Seuls les deux joueurs concernés peuvent enregistrer un retour / Only participants may record a return',403);
    checkRev(l,op);
    if(!active(l))fail('Prêt déjà retourné / Loan already returned',409);
    // One operation may return all remaining copies, or a partial quantity of a single card.
    if(op.all===true){for(const i of l.items)i.returned=i.quantity;}
    else{
      const i=l.items.find(i=>(i.itemId||i.rowId)===(op.itemId||op.rowId)),n=quantity(op.quantity);
      if(!i||n>remaining(i))fail('Quantité de retour invalide / Invalid return quantity',409);
      i.returned+=n;
    }
    l.rev++;l.updated=Date.now();l.updatedBy=a.id;if(!active(l))l.returnedAt=l.updated;
  }else fail('Action inconnue / Unknown action');
  return inventoryData(db,a);
}
