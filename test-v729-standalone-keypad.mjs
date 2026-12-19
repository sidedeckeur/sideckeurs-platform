import assert from 'node:assert/strict';
import {standaloneKeypadHTML,createStandaloneKeypad} from './public/duel/standalone-keypad.mjs';
const t=a=>a;
const html=standaloneKeypadHTML(t);
assert.equal((html.match(/data-sk-player="/g)||[]).length,2);
assert(html.includes('data-sk-key="000"')&&html.includes('data-sk-sign="-1"')&&html.includes('data-sk-sign="1"'));
const elements=new Map();
function el(sel){if(!elements.has(sel))elements.set(sel,{textContent:'',style:{},disabled:false,setAttribute(k,v){this[k]=v;}});return elements.get(sel);}
const root={querySelector:el,querySelectorAll(sel){
 if(sel==='[data-sk-key]')return ['1','2','5','00','000','clear','backspace'].map(k=>button('skKey',k));
 if(sel==='[data-sk-sign]')return ['-1','1'].map(k=>button('skSign',k));
 return [];
}};
function button(k,v){let b=el(k==='skUndo'?'[data-sk-undo]':`[data-${k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())}="${v}"]`);b.dataset={[k]:v};b.matches=()=>true;b.hasAttribute=n=>n==='data-sk-undo'&&k==='skUndo';return b;}
let state={mode:'free',round:1,game:1,players:[{name:'A',lp:8000,wins:0},{name:'B',lp:8000,wins:0}],undo:[]};
let online=false,busy=false,commands=[];
const pad=createStandaloneKeypad({root,t,getState:()=>state,isBlocked:()=>!online||busy,send:async cmd=>{commands.push(cmd);busy=true;if(cmd.type==='lp'){state.players[cmd.i].lp+=cmd.n;state.undo.push(cmd);}await Promise.resolve();busy=false;}});
pad.paint();
pad.click(button('skKey','5'));assert.equal(el('[data-sk-amount]').textContent,'0');
online=true;pad.paint();
pad.click(button('skKey','5'));pad.click(button('skKey','00'));
assert.equal(el('[data-sk-amount]').textContent,'500');assert.equal(commands.length,0);
pad.click(button('skSign','-1'));await Promise.resolve();await Promise.resolve();
assert.deepEqual(commands,[{type:'lp',i:0,n:-500}]);assert.equal(state.players[0].lp,7500);assert.equal(el('[data-sk-amount]').textContent,'0');
pad.click(button('skPlayer','1'));pad.click(button('skKey','2'));pad.click(button('skKey','000'));pad.click(button('skSign','1'));await Promise.resolve();await Promise.resolve();
assert.deepEqual(commands[1],{type:'lp',i:1,n:2000});assert.equal(state.players[1].lp,10000);
pad.click(button('skKey','5'));pad.click(button('skPlayer','0'));assert.equal(el('[data-sk-amount]').textContent,'0');
pad.click(button('skKey','5'));state.game++;pad.paint();assert.equal(el('[data-sk-amount]').textContent,'0');
console.log('PASS - standalone keypad selection, offline guard, no requests on digits, both LP commands and clearing on game change');
