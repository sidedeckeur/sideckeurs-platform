import assert from 'node:assert/strict';
import {collection,official} from './public/overlay-collection.js';
import {sample} from './public/dynamic-sources.js';
import {renderScene} from './public/broadcast-render.js';
import {duelMarkup,duelValue,matchingDuel} from './public/live-duel.js';
import {initial,apply} from './public/duel/core.mjs';
import {readFileSync} from 'node:fs';
let d={...initial(),mode:'free',players:[{name:'Alpha',deck:'A',lp:8000,wins:0},{name:'Beta',deck:'B',lp:8000,wins:0}]};
assert.equal(collection.length,11);for(const c of collection){const m=official(c.id);const a=renderScene(m,sample);assert.ok(a.html);assert.equal(a.html,renderScene(m,sample).html,c.id)}
for(const k of ['duelcoin','dueldice','duelwinner']){assert.match(duelMarkup({},k,d),/live-original/);assert.equal(duelMarkup({},k,null),'')}
d=apply(d,{type:'setting',key:'starter',n:0});assert.match(duelValue('duelstarter',d,0),/Alpha.*COMMENCE/);assert.equal(matchingDuel(d,{id:'other'},null),null);
for(const path of ['coin-face.png','coin-pile.png','sideckeurs-die.webp'])assert.ok(readFileSync('public/duel/'+path).length>1000);
console.log('V5.3.1 official 11 models, animation bindings, starter, isolation and original assets OK');
