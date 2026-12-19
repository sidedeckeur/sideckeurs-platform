import {limiter} from './security.mjs';
// Finite independent reserves for tournament polling, assets and general API
// activity; an aggregate IP ceiling still protects the service during abuse.
// Existing general/card/auth limits remain unchanged.
export function requestBudget(){
  const ip=limiter(3600,60000),anon=limiter(2400,60000),user=limiter(600,60000);
  const cip=limiter(480,60000),canon=limiter(240,60000),cuser=limiter(240,60000);
  const lip=limiter(3600,60000),lanon=limiter(2400,60000),luser=limiter(600,60000);
  const aip=limiter(2400,60000),aanon=limiter(1800,60000),auser=limiter(600,60000);
  const total=limiter(6000,60000);
  return {
    aggregate:(addr,now)=>total(addr,now),
    general:(addr,id,now)=>ip(addr,now)&&(id?user(id,now):anon(addr,now)),
    cards:(addr,id,now)=>cip(addr,now)&&(id?cuser(id,now):canon(addr,now)),
    live:(addr,id,now)=>lip(addr,now)&&(id?luser(id,now):lanon(addr,now)),
    assets:(addr,id,now)=>aip(addr,now)&&(id?auser(id,now):aanon(addr,now))
  };
}
const live=new Set(['/api/duel','/api/duel/table','/api/duel/tables','/api/duel/center','/api/duel/output','/api/broadcast/monitor','/api/broadcast/preview','/api/broadcast/output','/api/broadcast/health','/api/remote/state']);
export function budgetClass(method,path){
  if(method!=='GET')return 'general';
  if(live.has(path)||/^\/api\/event\/[a-f0-9]{48}$/.test(path))return 'live';
  if(/^\/card-images\/(?:cards|cards_small)\/\d{1,10}\.jpg$/.test(path)||(!path.startsWith('/api/')&&/\.(?:js|mjs|css|png|jpeg|jpg|webp|mp3|woff2|svg)$/.test(path)))return 'assets';
  return 'general';
}
// No addresses, tokens, usernames or URL parameters in the logs.
export function rateReporter(log=console.warn,now=Date.now){
  const last=new Map();
  return kind=>{
    const t=now(),prev=last.get(kind);
    if(!prev||t-prev.at>=60000){
      log('[rate-limit] '+kind+' denied'+(prev?' (previous suppressed: '+prev.n+')':''));
      last.set(kind,{at:t,n:0});
    }else prev.n++;
  };
}
