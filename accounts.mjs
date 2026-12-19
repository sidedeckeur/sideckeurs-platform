import {createMailGuard,clientIP,cookieFlags,sendCode,limiter,staging,exportAccount,deleteAccount} from './security.mjs';
import {canLink} from './membership.mjs';
import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {newProfile} from './profile.mjs';
const derive=promisify(scrypt), rand=()=>randomBytes(32).toString('hex'), hash=x=>createHash('sha256').update(x).digest('hex');
const email=x=>String(x||'').trim().toLowerCase();
const password=x=>{if(typeof x!=='string'||x.length<12||x.length>128)throw Error('Password: 12–128 characters');return x};
async function secret(x){let salt=rand();return {salt,digest:(await derive(password(x),salt,64)).toString('hex')}}
const sessionToken=req=>(req.headers.cookie||'').match(/(?:^|;\s*)stm_session=([a-f0-9]{64})(?:;|$)/)?.[1];
const clearCookie=res=>res.setHeader('Set-Cookie',`stm_session=; ${cookieFlags()}; Max-Age=0`);
export function accountFor(db,req){let token=sessionToken(req),session=token&&db._sessions?.[hash(token)];return session&&session.expires>Date.now()?db._accounts?.[session.id]:null}

const legalVersion = '2026-12-19';
// Policy update is informational for already-accepted accounts. Never rewrite
// their previous acceptance to claim they accepted the new text.
const legacyLegalVersion = '2026-12-09';

export function legalAccepted(a) {
  return Boolean(
    a?.legal?.minimumAgeConfirmed === 16 &&
    a.legal.termsVersion === a.legal.privacyVersion &&
    [legalVersion,legacyLegalVersion].includes(a.legal.termsVersion) &&
    Number.isFinite(Date.parse(a.legal.acceptedAt))
  );
}

export function accountPublic(a){return a?{id:a.id,email:a.email,verified:a.verified,role:a.role,
legalRequired:!legalAccepted(a),legalUpdate:legalAccepted(a)&&a.legal.termsVersion!==legalVersion,legalVersion}:null}
const reserveMail=createMailGuard();
const attempts=limiter(35,60000), perMail=limiter(20,60000);
export async function accountAction(db,req,res,a,save,ledger=null){db._accounts??={};db._profiles??={};db._sessions??={};let current=accountFor(db,req),op=a.type,mail=email(a.email),now=Date.now();if(op==='logout'){let raw=sessionToken(req);if(raw)delete db._sessions[hash(raw)];clearCookie(res);save();return {}}
let bucket=clientIP(req);if(!attempts(bucket)||(['login','forgot','resend','verify','reset','register'].includes(op)&&!perMail(mail)))throw Error('Too many attempts');const find=()=>Object.values(db._accounts).find(x=>x.email===mail);const code=async(u,purpose)=>{
if(staging&&!reserveMail(db,save,u.email,clientIP(req))){
  if(op==='forgot'||op==='resend')return;
  throw Error('Mail temporarily unavailable');
}
let raw=rand();await sendCode(u.email,purpose,raw);u[purpose]={hash:hash(raw),expires:now+1800000}};const session=u=>{let old=sessionToken(req);if(old)delete db._sessions[hash(old)];for(let [k,v] of Object.entries(db._sessions))if(v.expires<=now)delete db._sessions[k];let raw=rand();db._sessions[hash(raw)]={id:u.id,expires:now+7*86400000};res.setHeader('Set-Cookie',`stm_session=${raw}; ${cookieFlags()}; Max-Age=604800`);save();return accountPublic(u)};
if(op==='register'){
if(a.ageConfirmed!==true)
  throw Error('Minimum age confirmation required (16+)');
if(a.termsAccepted!==true)
  throw Error('Terms of use acceptance required');
if(a.privacyRead!==true)
  throw Error('Privacy policy acknowledgement required');
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)||mail.length>254)throw Error('Invalid email');if(find())throw Error('Email already registered');let pw=await secret(a.password);if(find())throw Error('Email already registered');let p=newProfile();p.name=String(a.name||'').trim().slice(0,100);if(!p.name)throw Error('Name required');let u={id:rand(),email:mail,role:'user',verified:false,profile:p.id,
legal:{
  minimumAgeConfirmed:16,
  termsVersion:legalVersion,
  privacyVersion:legalVersion,
  acceptedAt:new Date().toISOString()
},
...pw};await code(u,'verify');if(find())throw Error('Email already registered');db._profiles[p.id]=p;db._accounts[u.id]=u;save();return {message:staging?'Check your email':'Verification code in local server console'}}
if(op==='verify'||op==='reset'){let u=find(),purpose=op==='verify'?'verify':'reset',c=u?.[purpose];if(!c||c.expires<now||typeof a.code!=='string'||hash(a.code)!==c.hash)throw Error('Invalid or expired code');if(op==='verify')u.verified=true;else{let next=await secret(a.password);if(u[purpose]!==c||c.expires<Date.now())throw Error('Invalid or expired code');Object.assign(u,next);if(current?.id===u.id)clearCookie(res);for(let [k,v] of Object.entries(db._sessions))if(v.id===u.id)delete db._sessions[k]}delete u[purpose];save();return {message:'OK'}}
if(op==='forgot'||op==='resend'){let u=find();if(u&&(op==='forgot'||!u.verified))await code(u,op==='forgot'?'reset':'verify');save();return {message:staging?'If eligible, check your email':'If eligible, code is in local server console'}}
if(op==='login'){let u=find();let candidate=await derive(password(a.password),u?.salt||'dummy',64);if(!u||!timingSafeEqual(candidate,Buffer.from(u.digest,'hex'))||!u.verified||db._accounts[u.id]!==u)throw Error('Invalid credentials or unverified email');return session(u)}

if(!current?.verified)throw Error('Sign in required');
if(op==='acceptLegal'){
  if(a.ageConfirmed!==true ||
     a.termsAccepted!==true ||
     a.privacyRead!==true)
    throw Error('Legal confirmations required');

  current.legal={
    minimumAgeConfirmed:16,
    termsVersion:legalVersion,
    privacyVersion:legalVersion,
    acceptedAt:new Date().toISOString()
  };

  save();
  return accountPublic(current);
}
if(op==='export')return exportAccount(db,current);
if(op==='delete'){const candidate=await derive(password(a.password),current.salt,64);if(!timingSafeEqual(candidate,Buffer.from(current.digest,'hex'))||a.confirm!=='DELETE')throw Error('Password and confirmation required');if(accountFor(db,req)!==current)throw Error('Session expired');const profile=db._profiles[current.profile];if((profile.events||[]).some(l=>db[l.event]?.key===l.key))throw Error('Delete owned tournaments before deleting account');const marker=ledger?.record(current.id);deleteAccount(db,current);clearCookie(res);save();if(ledger){try{await ledger.confirm(marker)}catch{throw Error('Account removed locally; external deletion confirmation pending. Contact support.')}}return {deleted:true}}
if(!legalAccepted(current))
  throw Error('Legal confirmations required');

if(op==='migrate'){let old=db._profiles[a.id],p=db._profiles[current.profile];if(!old||old.key!==a.key||Object.values(db._accounts).some(u=>u.profile===old.id))throw Error('Invalid legacy profile');for(let d of old.decks)if(!p.decks.some(x=>x.id===d.id))p.decks.push(d);for(let ev of old.events)if(!p.events.some(x=>x.event===ev.event&&x.key===ev.key)&&canLink({...db,_profiles:Object.fromEntries(Object.entries(db._profiles).filter(([id])=>id!==old.id))},p,db[ev.event],ev.key))p.events.push(ev);delete db._profiles[old.id];save();return {message:'Migrated'}}
throw Error('Unknown action')}
export function grantSuperadmin(db,mail){let u=Object.values(db._accounts||{}).find(x=>x.email===email(mail)&&x.verified);if(!u)throw Error('Verified account required');u.role='superadmin';}
