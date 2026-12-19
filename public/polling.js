// Read-only polling never retries a mutation. Honor the server's Retry-After.
export async function fetchJSON(url,options={}){
  const r=await fetch(url,{cache:'no-store',...options});
  if(!r.ok){
    const payload=await r.json().catch(()=>({}));
    const error=Object.assign(Error(payload.error||r.statusText||'HTTP '+r.status),{status:r.status});
    const raw=r.headers.get('Retry-After');
    if(raw){const delay=/^\d+$/.test(raw)?Number(raw)*1000:Date.parse(raw)-Date.now();if(Number.isFinite(delay))error.retryAfter=Math.max(0,delay);}
    throw error;
  }
  return r.json();
}
export function pollDelay(failures,error,normal=1000){
  if(!failures)return normal;
  const backoff=Math.min(30000,1000*2**Math.min(5,failures-1));
  return Math.max(backoff,error?.retryAfter||0,error?.status===429?60000:0);
}
