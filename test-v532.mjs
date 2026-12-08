import assert from 'node:assert/strict';
import {paintAnimated} from './public/animation-runtime.js';
import {collection,official} from './public/overlay-collection.js';
import {renderScene} from './public/broadcast-render.js';
import {sample} from './public/dynamic-sources.js';
// Test real paint function with a minimal DOM spy. Identical polls must not parse/rebuild markup.
let parses=0;
globalThis.document={createElement(){parses++;return {innerHTML:'',children:[]}}};
for (const c of collection) {
  for (const takeId of [undefined,'','take-1']) {
    const el={style:{},querySelectorAll(){return []}};
    const d={...renderScene(official(c.id),sample),width:1920,height:1080,sceneId:c.id,takeId};
    const before=parses;
    await paintAnimated(el,d);
    for(let i=0;i<60;i++)await paintAnimated(el,{...d});
    assert.equal(parses-before,1,`${c.id}, takeId ${takeId}: repeated reconstruction`);
    await paintAnimated(el,{...d,html:d.html+'changed'});
    assert.equal(parses-before,2,'changed data must render');
    await paintAnimated(el,{...d,html:d.html+'changed'});
    assert.equal(parses-before,2);
    await paintAnimated(el,{...d,html:d.html+'changed',sceneId:'other'});
    assert.equal(parses-before,3,'scene changes must render');
  }
}
console.log('V5.3.2: 11 models × 3 transition-ID states × 60 unchanged polls; data and scene changes OK');
