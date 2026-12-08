import {view} from './duel/view.mjs';
import {initial} from './duel/core.mjs';
// Original V3.6 animation renderer, with audio disabled: Program owns audio.
export function syncOriginal(node, incoming=node){
 let root=node.querySelector('.live-original'), next=incoming.querySelector('.live-original');
 if(!root||!next)return false;
 let d;try{d=JSON.parse(next.dataset.state)}catch{return false}
 const key=JSON.stringify([d.mode,d.context?.event,d.context?.match,d.context?.players]);
 if(root._render&&root._match!==key){const replacement=root.cloneNode(false);root.replaceWith(replacement);root=replacement;}
 if(!root._render){root._render=view(root,{audio:false,recentDice:root.dataset.fx==='dueldice'});root._match=key;root._state=null;}
 if(root._state!==next.dataset.state){root._state=next.dataset.state;root._render({...initial(),...d,players:d.players.map(p=>({...p})),sound:false});}
 return true;
}
