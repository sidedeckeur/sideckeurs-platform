import {limiter} from './security.mjs';
// Separate shared-IP ceilings, anonymous budgets, and authenticated identities.
// Authentication/mail endpoints retain their stricter existing limits.
export function requestBudget(){
  const ip=limiter(3600,60000),anon=limiter(2400,60000),user=limiter(600,60000);
  const cip=limiter(480,60000),canon=limiter(240,60000),cuser=limiter(240,60000);
  return {
    general:(addr,id,now)=>ip(addr,now)&&(id?user(id,now):anon(addr,now)),
    cards:(addr,id,now)=>cip(addr,now)&&(id?cuser(id,now):canon(addr,now))
  };
}
