from pathlib import Path
import subprocess,tempfile,shutil,time,re,json,urllib.request,urllib.error,http.cookiejar
from playwright.sync_api import sync_playwright
root=Path.cwd()
with tempfile.TemporaryDirectory() as tmp:
 shutil.copytree(root,tmp,dirs_exist_ok=True,ignore=shutil.ignore_patterns('local-data.json','local-data.json.tmp','node_modules'))
 log=Path(tmp)/'server.log'
 with log.open('w') as output:
  proc=subprocess.Popen(['node','local.mjs'],cwd=tmp,stdout=output,stderr=output)
  try:
   for _ in range(100):
    if '8766' in log.read_text(): break
    time.sleep(.05)
   else: raise RuntimeError(log.read_text())
   client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
   def pc(path,data=None):
    req=urllib.request.Request('http://127.0.0.1:8766'+path,data=json.dumps(data).encode() if data is not None else None,headers={'Content-Type':'application/json'})
    with client.open(req,timeout=5) as r:return json.load(r)
   email='browser@example.org';password='password strong 123'
   pc('/api/account',{'type':'register','email':email,'password':password,'name':'Browser'})
   for _ in range(100):
    m=re.search(r'verify browser@example.org: ([a-f0-9]+)',log.read_text())
    if m:break
    time.sleep(.05)
   pc('/api/account',{'type':'verify','email':email,'code':m[1]});pc('/api/account',{'type':'login','email':email,'password':password})
   addr=pc('/api/remote/manage')['addresses'][0];inv=pc('/api/remote/manage',{'type':'invite','role':'director','base':addr})
   with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    # Use the actual UI code in a sandboxed document; adapt only browser transport/storage.
    def bridge(path,options):
     req=urllib.request.Request('http://127.0.0.1:8767'+path,data=options.get('body','').encode() if options.get('method')=='POST' else None,headers=options.get('headers',{}),method=options.get('method','GET'))
     try:res=urllib.request.urlopen(req,timeout=5)
     except urllib.error.HTTPError as ex:res=ex
     return {'ok':200<=res.code<300,'value':json.load(res)}
    page.expose_function('remoteBridge',bridge)
    html=(root/'public/remote.html').read_text().replace('<script type="module" src="remote.js"></script>','').replace('<link rel="stylesheet" href="remote.css">','<style>'+(root/'public/remote.css').read_text()+'</style>')
    page.set_content(html)
    code=(root/'public/remote.js').read_text().replace('location.hash.slice(1)',json.dumps(inv['link'].split('#')[1])).replace("history.replaceState(null,'',location.pathname)", 'void 0')
    page.add_script_tag(content="const sessionStorage=new Map(),localStorage=new Map();for(const s of [sessionStorage,localStorage]){s.getItem=s.get.bind(s);s.setItem=s.set.bind(s);s.removeItem=s.delete.bind(s)};const fetch=async(p,o)=>{const r=await remoteBridge(p,o);return {ok:r.ok,json:async()=>r.value}};"+code)
    page.locator('#join').click();page.wait_for_function("document.querySelector('#status').textContent.includes('attente')")
    dev=pc('/api/remote/manage')['devices'][0];pc('/api/remote/manage',{'type':'approve','id':dev['id']});page.locator('.lp').first.wait_for();assert page.locator('.lp').first.inner_text()=='8000';page.get_by_role('button',name='− LP',exact=True).first.click();page.wait_for_function("document.querySelector('.lp').textContent==='7000'");assert pc('/api/duel')['state']['players'][0]['lp']==7000
    page.get_by_role('button',name='Annuler LP').click();page.wait_for_function("document.querySelector('.lp').textContent==='8000'")
    page.evaluate('window.scrollTo(0,0)');page.screenshot(path='/mnt/data/Sideckeurs-V5.4-mobile.png',full_page=True);page.locator('[data-tab=broadcast]').click();page.get_by_role('button',name='Feature Match',exact=False).first.click();page.wait_for_function("document.querySelector('#content h3').textContent.includes('Feature Match')");page.get_by_role('button',name='TAKE',exact=True).click();page.wait_for_function("Array.from(document.querySelectorAll('#content h3')).some(x=>x.textContent.includes('PROGRAM · Feature Match'))");assert pc('/api/broadcast')['program']['key']=='official:feature';page.set_viewport_size({'width':844,'height':390});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.locator('#lang').click();page.locator('[data-tab=events]').click();page.get_by_role('button',name='Roll dice').click();page.wait_for_function("document.querySelector('#content p').textContent.match(/[1-6] — [1-6]/)");assert not errors,errors
    pc('/api/remote/manage',{'type':'revoke','id':dev['id']});page.locator('#pair').wait_for(state='visible');browser.close();print('V5.4 Chromium: actual UI code and real server via HTTP bridge (sandbox transport/storage adapted); pairing, approval, LP, undo, scenes, TAKE, landscape, EN, dice, revoke OK')
  finally:
   proc.terminate();proc.wait(timeout=5)
