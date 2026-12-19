// Discord interactions are opt-in and authenticated with Ed25519 signatures.
// No bot token is needed by the running website, and no private profile route
// is exposed. Every reply is read-only.
import {createPublicKey,verify} from 'node:crypto';
import {searchCards,catalogStatus} from './card-catalog.mjs';
import {sharedWish} from './wishlist.mjs';
import {limiter} from './security.mjs';
const commandsLimit=limiter(12,60000,5000);
const SPKI=Buffer.from('302a300506032b6570032100','hex');
const idOK=x=>/^\d{16,22}$/.test(String(x||''));
const safe=(v,max)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max);
export const commands=[
  {name:'carte',description:'Afficher des cartes Yu-Gi-Oh! par nom et rareté',type:1,options:[{name:'nom',description:'Nom français ou anglais',type:3,required:true,max_length:100},{name:'rarete',description:'Rareté (ex. Ultra Rare)',type:3,required:false,max_length:100}]},
  {name:'liste',description:'Afficher les cartes manquantes d’une liste Sideckeurs partagée',type:1,options:[{name:'lien',description:'Lien de partage Sideckeurs ou code de partage',type:3,required:true,max_length:400},{name:'page',description:'Page de 6 cartes (si la liste est longue)',type:4,required:false,min_value:1,max_value:84}]}
];
function config(env=process.env){
  const appId=env.STM_DISCORD_APPLICATION_ID,key=env.STM_DISCORD_PUBLIC_KEY,origin=env.STM_ORIGIN;
  if(!idOK(appId)||!/^([a-f0-9]{64})$/i.test(key||'')||!/^https:\/\/[^/?#]+$/i.test(origin||''))return null;
  try{return {appId,origin:new URL(origin).origin,key:createPublicKey({key:Buffer.concat([SPKI,Buffer.from(key,'hex')]),format:'der',type:'spki'})};}catch{return null;}
}
export function verifyDiscord(raw,headers,cfg,now=Date.now()){
  const stamp=headers['x-signature-timestamp'],sig=headers['x-signature-ed25519'];
  if(typeof stamp!=='string'||!/^\d{10,13}$/.test(stamp)||typeof sig!=='string'||!/^\p{ASCII}{128}$/u.test(sig)||!/^[a-f0-9]{128}$/i.test(sig))return false;
  const time=Number(stamp)*1000;if(Math.abs(now-time)>300000)return false;
  try{return verify(null,Buffer.concat([Buffer.from(stamp),raw]),cfg.key,Buffer.from(sig,'hex'));}catch{return false;}
}
function reply(content,embeds=[],privateReply=false){return {type:4,data:{content:safe(content,1900),embeds,allowed_mentions:{parse:[]},...(privateReply?{flags:64}:{})}};}
function thumb(origin,id){return /^\d{1,10}$/.test(String(id||''))?{thumbnail:{url:origin+'/card-images/cards/'+id+'.jpg'}}:{};}
function shareKey(value,origin){
  if(/^[a-f0-9]{48}$/.test(value))return value;
  try{const u=new URL(value);const key=u.searchParams.get('wishlist');return u.origin===origin&&u.pathname==='/'&&/^[a-f0-9]{48}$/.test(key)?key:'';}catch{return '';}
}
export function discordReply(interaction,db,origin){
  if(interaction.type===1)return {type:1};
  if(interaction.type!==2)return reply('Commande non prise en charge.',[],true);
  const opts=Object.fromEntries((Array.isArray(interaction.data?.options)?interaction.data.options:[]).map(o=>[o.name,o.value]));
  if(interaction.data?.name==='carte'){
    const q=safe(opts.nom,100),rarity=safe(opts.rarete,100);
    if(q.length<2)return reply('Saisis au moins deux lettres.',[],true);
    if(!catalogStatus().ready)return reply('Le catalogue Sideckeurs est temporairement indisponible.',[],true);
    const result=searchCards({query:q,rarity,limit:6});
    if(!result.total)return reply('Aucune carte trouvée.',[],true);
    return reply('Cartes trouvées : '+result.total+(result.total>6?' · 6 premiers résultats':''),result.data.map(c=>({title:safe(c.nameFr||c.name,200),description:safe([c.nameFr&&c.nameFr!==c.name?c.name:'',c.rarities.slice(0,6).join(' · ')].filter(Boolean).join(' — '),450)||'Yu-Gi-Oh!',color:0xD4AF37,...thumb(origin,c.images[0]||c.id)})));
  }
  if(interaction.data?.name==='liste'){
    const key=shareKey(safe(opts.lien,400),origin),p=key?sharedWish(db,key):null;
    if(!p)return reply('Liste indisponible. Vérifie que son partage est activé.',[],true);
    const page=Number(opts.page||1),pages=Math.max(1,Math.ceil(p.rows.length/6));
    if(!Number.isInteger(page)||page<1||page>pages)return reply('Page invalide. Pages disponibles : '+pages,[],true);
    if(!p.rows.length)return reply('Cette liste ne contient plus de carte recherchée.',[],true);
    return reply('Cartes recherchées · '+safe(p.name,100)+' · Page '+page+'/'+pages,p.rows.slice((page-1)*6,page*6).map(r=>({
      title:safe((r.target-r.found)+' × '+r.name,240),
      description:safe([r.rarity,r.edition,r.language,r.condition].filter(Boolean).join(' · '),450)||'Rareté non spécifiée',
      color:0xD4AF37,...thumb(origin,r.imageId||r.cardId)
    })));
  }
  return reply('Commande inconnue.',[],true);
}
export async function handleDiscord(req,res,db,env=process.env){
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  const cfg=config(env);
  if(!cfg)return send(404,{error:'Not found'});
  if(req.method!=='POST')return send(405,{error:'Method not allowed'});
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,{error:'JSON required'});
  if(Number(req.headers['content-length'])>65536)return send(413,{error:'Too large'});
  try{
    const chunks=[];let bytes=0;
    for await(const part of req){const b=Buffer.from(part);bytes+=b.length;if(bytes>65536)return send(413,{error:'Too large'});chunks.push(b);}
    const raw=Buffer.concat(chunks);
    if(!verifyDiscord(raw,req.headers,cfg))return send(401,{error:'Invalid signature'});
    let ix;try{ix=JSON.parse(raw.toString('utf8'));}catch{return send(400,{error:'Invalid JSON'});}
    if(ix?.application_id!==cfg.appId&&!(ix?.type===1&&ix.application_id==null))return send(401,{error:'Wrong application'});
    if(ix.type===1)return send(200,{type:1});
    const uid=ix.member?.user?.id||ix.user?.id;
    if(!idOK(uid)||!commandsLimit(uid))return send(200,reply('Réessaie dans quelques instants.',[],true));
    return send(200,discordReply(ix,db,cfg.origin));
  }catch{return send(400,{error:'Invalid interaction'});}
}
