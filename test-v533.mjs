import assert from 'node:assert/strict';
import {initial,apply} from './public/duel/core.mjs';
import {liveDuel} from './live-projection.mjs';
import {duelMarkup} from './public/live-duel.js';
import {renderScene} from './public/broadcast-render.js';
import {normalize} from './public/overlay-model.js';
let s={...initial(),mode:'free'},at=Date.now();s=apply(s,{type:'dice',values:[1,6]},at);assert.equal(s.diceAt,at);assert.equal(s.diceRev,1);let db={_duels:{p:{state:s}}},a={profile:'p',verified:true};let d=liveDuel(db,a);assert.equal(d.diceAt,at);assert.deepEqual(d.dice,[1,6]);let m=normalize({simulation:false,transparent:true,sources:[{id:'dice',kind:'dueldice'}]});let html=renderScene(m,{freeDuel:d}).html;assert.match(html,/data-fx="dueldice"/);assert.match(html,/diceAt/);assert.match(html,/background:transparent/);s=apply(s,{type:'lp',i:0,n:-1000},at+1);assert.equal(s.diceRev,1);assert.equal(s.diceAt,at);s=apply(s,{type:'dice',values:[1,6]},at+2);assert.equal(s.diceRev,3);assert.equal(s.diceAt,at+2);assert.equal(duelMarkup({},'dueldice',null),'');console.log('V5.3.3 dice event, repeat roll, source projection and transparency OK');
