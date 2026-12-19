import {pollDelay} from './polling.js';
import {paintAnimated} from './animation-runtime.js';
import {retryDelay,failurePolicy} from './broadcast-stability.js';
const el=document.querySelector('#output'),token=new URLSearchParams(location.search).get('token');
let failures=0,lastSuccess=0,timer,active=false,expiry;
function clear(){clearTimeout(expiry);el.replaceChildren();el._broadcastHTML=undefined;el._takeId=undefined;el._paintInitialized=false;el._sceneId=undefined;el._backgroundKey=undefined;el.style.background='transparent';el.dataset.alpha='true'}
async function refresh(){if(active)return;active=true;clearTimeout(timer);let status=0,error;try{let r=await fetch('/api/broadcast/output?token='+encodeURIComponent(token),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(3500)});status=r.status;if(!r.ok){const raw=r.headers.get('Retry-After');throw Object.assign(Error('HTTP '+status),{status,retryAfter:raw&&/^\d+$/.test(raw)?Number(raw)*1000:0});}let d=await r.json();el.dataset.alpha=String(!!d.transparent&&!d.black);await paintAnimated(el,d,true);lastSuccess=Date.now();clearTimeout(expiry);failures=0;el.dataset.connection='connected'}catch(e){error=e;failures++;el.dataset.connection='reconnecting';if(failurePolicy(status,Date.now()-lastSuccess)==='clear')clear();else{clearTimeout(expiry);expiry=setTimeout(clear,Math.max(0,5000-(Date.now()-lastSuccess)))}}finally{active=false;timer=setTimeout(refresh,failures?Math.max(retryDelay(failures),pollDelay(failures,error)):350)}}
window.addEventListener('online',refresh);refresh();
