import {fetchJSON,pollDelay} from '../polling.js';
export const params=new URLSearchParams(location.hash.slice(1)),id=params.get('room')||'account',key='account';
const output=location.pathname.endsWith('overlay.html');
export const request=fetchJSON;
export function connect(receive,status=()=>{}){
  let rev=-1,failures=0;
  async function poll(){
    if(!output&&document.hidden){setTimeout(poll,3000);return;}
    let error;
    try{
      const d=await request(output?`/api/duel/output?id=${encodeURIComponent(id)}&rev=${rev}`:`/api/duel?rev=${rev}`,{signal:AbortSignal.timeout(5000)});
      if(!d.unchanged){const s=output?d:d.state;rev=s.rev;receive(s)}
      status(true);failures=0;
    }catch(e){error=e;failures++;status(false);if(!output&&e.status===403){location.replace('/?account=login');return;}}
    setTimeout(poll,pollDelay(failures,error,output?350:750));
  }
  poll();
}
export const send=a=>request('/api/duel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(a)});
