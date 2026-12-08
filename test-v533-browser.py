from pathlib import Path
from playwright.sync_api import sync_playwright
import json, subprocess, base64, re
p=Path.cwd()/'public'
# Real broadcast HTML and real renderer, no external network or server needed.
js=subprocess.check_output(['node','--input-type=module','-e', '''import {renderScene} from './public/broadcast-render.js';import {normalize} from './public/overlay-model.js';import {initial,apply} from './public/duel/core.mjs';let m=normalize({simulation:false,transparent:true,sources:[{id:'dice',kind:'dueldice',x:510,y:300,w:900,h:480}]});let s={...initial(),mode:'free'};let pack=s=>({...renderScene(m,{freeDuel:s}),width:1920,height:1080,sceneId:'dice'});console.log(JSON.stringify([pack(s),pack(apply(s,{type:'dice',values:[1,6]},Date.now())),pack(apply(s,{type:'dice',values:[3,4]},Date.now()-10000))]));'''],text=True)
frames=json.loads(js)
source='\n'.join(re.sub(r'^import .*?;\s*','', (p/f).read_text(), flags=re.M).replace('export ','') for f in ['duel/view.mjs','duel/core.mjs','original-fx.js','animation-runtime.js'])
source=source.replace('/duel/sideckeurs-die.webp','data:image/webp;base64,'+base64.b64encode((p/'duel/sideckeurs-die.webp').read_bytes()).decode())
css=(p/'overlay-designer.css').read_text().replace('@import url("./original-fx.css");',(p/'original-fx.css').read_text())
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage']); page=b.new_page(viewport={'width':1200,'height':750});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<style>'+css+'</style><div class="od-stage" id="output" style="width:1000px"></div><div class="od-stage" id="second" style="width:500px"></div>'); page.add_script_tag(content=source+'\nwindow.paint=paintAnimated;');
 page.evaluate('(d)=>paint(document.querySelector("#output"),d)',frames[0]); assert page.locator('#output .dicefx.active').count()==0
 page.evaluate('(d)=>paint(document.querySelector("#output"),d)',frames[1]); assert page.locator('#output .die-cube').count()==2; assert page.locator('#output .die-face').count()==12
 page.wait_for_timeout(500); assert page.locator('#output .die-cube').first.evaluate('(e)=>e.getAnimations().length')>0
 page.evaluate('window.cube=document.querySelector("#output .die-cube")');
 for _ in range(5): page.evaluate('(d)=>paint(document.querySelector("#output"),d)',frames[1]); page.wait_for_timeout(100)
 assert page.evaluate('cube===document.querySelector("#output .die-cube")')
 page.wait_for_timeout(1500); assert page.locator('#output .die-result').all_text_contents()==['1','6']; assert page.locator('#output .die-face img').first.evaluate('(e)=>e.complete&&e.naturalWidth>0')
 page.screenshot(path='dice-v533-verification.png');
 page.wait_for_timeout(3200); assert page.locator('#output .dicefx.active').count()==0
 page.evaluate('(d)=>paint(document.querySelector("#second"),d)',frames[2]); assert page.locator('#second .dicefx.active').count()==0
 # New surface receives a fresh roll on first load (refresh timestamp in markup).
 fresh=frames[1].copy(); fresh['html']=re.sub(r'(&quot;diceAt&quot;:)\d+',lambda m:m[1]+str(page.evaluate('Date.now()')),fresh['html']); page.evaluate('()=>{let el=document.querySelector("#second");el.replaceChildren();el._paintInitialized=false;el._broadcastHTML=undefined;}');page.evaluate('(d)=>paint(document.querySelector("#second"),d)',fresh);assert page.locator('#second .dicefx.active').count()==1
 assert not errors,errors
 print('Chromium: actual broadcast render; two cubes, 12 faces, animation running, original logo, results, repeated polls, timed hide, stale event ignored, recent first snapshot OK'); b.close()
