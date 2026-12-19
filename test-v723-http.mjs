import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,cp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

const dir=await mkdtemp(path.join(tmpdir(),'stm723-'));

await cp(process.cwd(),dir,{
  recursive:true,
  filter:p=>!p.includes('local-data.json') &&
    !p.includes('node_modules') &&
    !p.includes('local-backups') &&
    !p.endsWith('/.git')
});

let server,logs='';

const wait=async(fn)=>{
  for(let i=0;i<150;i++){
    const r=fn();
    if(r)return r;
    await new Promise(r=>setTimeout(r,50));
  }
  throw Error('Timeout '+logs);
};

const start=async()=>{
  logs='';
  server=spawn(process.execPath,['local.mjs'],{
    cwd:dir,stdio:['ignore','pipe','pipe']
  });
  server.stdout.on('data',b=>logs+=b);
  server.stderr.on('data',b=>logs+=b);
  await wait(()=>logs.includes('8766'));
};

const stop=async()=>{
  if(server && server.exitCode===null &&
     server.signalCode===null){
    const end=new Promise(r=>server.once('exit',r));
    server.kill();
    await end;
  }
};

const client=()=>{
  let cookie='';
  return async(p,b)=>{
    const r=await fetch('http://127.0.0.1:8766'+p,{
      method:b?'POST':'GET',
      headers:{
        'Content-Type':'application/json',
        Cookie:cookie
      },
      ...(b?{body:JSON.stringify(b)}:{})
    });
    const c=r.headers.get('set-cookie');
    if(c)cookie=c.split(';')[0];
    const v=await r.json();
    if(!r.ok)throw Error(v.error);
    return v;
  };
};

const a=client(),b=client(),c=client(),anon=client();
const pw='Audit password 123!';

async function account(x,email){
  await x('/api/account',{
    type:'register',email,name:email,password:pw,
    ageConfirmed:true,
    termsAccepted:true,
    privacyRead:true
  });

  const code=await wait(()=>logs.match(
    new RegExp('verify '+email+': ([a-f0-9]+)')
  )?.[1]);

  await x('/api/account',{type:'verify',email,code});
  return x('/api/account',{
    type:'login',email,password:pw
  });
}

try{
  await start();

  const aa=await account(a,'legacy-a@example.org');
  const bb=await account(b,'legacy-b@example.org');
  const cc=await account(c,'legacy-c@example.org');

  const ev=await b('/api/create',{
    name:'Audit tournament',
    registration:'auto'
  });

  await stop();

  const file=path.join(dir,'local-data.json');
  const db=JSON.parse(await readFile(file,'utf8'));

  assert.equal(db._accounts[bb.id].legal.termsVersion,'2026-12-19');
  assert.equal(db._accounts[bb.id].legal.privacyVersion,'2026-12-19');
  db._accounts[bb.id].legal.termsVersion='2026-12-09';
  db._accounts[bb.id].legal.privacyVersion='2026-12-09';
  const previousAcceptance=structuredClone(db._accounts[bb.id].legal);
  delete db._accounts[aa.id].legal;
  delete db._accounts[cc.id].legal;

  await writeFile(file,JSON.stringify(db));

  await start();

  assert.equal((await a('/api/account')).legalRequired,true);
  console.log('OK 1 - Ancienne session detectee');

  await assert.rejects(a('/api/create',{name:'Blocked'}));
  console.log('OK 2 - Creation de tournoi bloquee');

  await assert.rejects(a('/api/me/profile'));
  console.log('OK 3 - Profil prive bloque');

  await assert.rejects(a('/api/duel'));
  console.log('OK 4 - Duel Manager bloque');

  const exported=await a('/api/account',{type:'export'});
  assert.equal(exported.account.id,aa.id);
  console.log('OK 5 - Export personnel accessible');

  await assert.rejects(a('/api/account',{
    type:'acceptLegal',
    ageConfirmed:true,
    termsAccepted:false,
    privacyRead:true
  }));
  console.log('OK 6 - Acceptation incomplete refusee');

  assert.equal((await a('/api/account')).legalRequired,true);
  console.log('OK 7 - Restrictions maintenues');

  assert.ok(await anon('/api/event/'+ev.id+'?view=public'));
  console.log('OK 8 - Consultation publique preservee');

  assert.equal((await b('/api/account')).legalRequired,false);
  assert.ok(await b('/api/me/profile'));
  assert.equal((await b('/api/account')).legalUpdate,true);
  assert.deepEqual((await b('/api/account',{type:'export'})).account.legal,previousAcceptance);
  console.log('OK 9 - Ancienne acceptation valide et non modifiee');

  await a('/api/account',{
    type:'acceptLegal',
    ageConfirmed:true,
    termsAccepted:true,
    privacyRead:true
  });

  assert.equal((await a('/api/account')).legalRequired,false);
  assert.ok(await a('/api/me/profile'));
  assert.ok(await a('/api/duel'));
  console.log('OK 10 - Acces retabli apres acceptation');

  await stop();
  await start();

  assert.equal((await a('/api/account')).legalRequired,false);
  console.log('OK 11 - Acceptation conservee apres redemarrage');

  
  assert.equal((await c('/api/account')).legalRequired,true);

  await assert.rejects(c('/api/account',{
    type:'delete',
    password:'wrong password 123!',
    confirm:'DELETE'
  }));
  console.log('OK 12 - Mauvais mot de passe refuse');

  await assert.rejects(c('/api/account',{
    type:'delete',
    password:pw,
    confirm:'NO'
  }));
  console.log('OK 13 - Confirmation invalide refusee');

  const deleted=await c('/api/account',{
    type:'delete',
    password:pw,
    confirm:'DELETE'
  });

  assert.equal(deleted.deleted,true);
  console.log('OK 14 - Compte supprime sans acceptation');

  assert.equal(await c('/api/account'),null);
  console.log('OK 15 - Session revoquee');

  await stop();
  const finalDb=JSON.parse(await readFile(file,'utf8'));
  assert.equal(finalDb._accounts[cc.id],undefined);
  assert.equal(finalDb._accounts[aa.id].legal.termsVersion,'2026-12-19');
  assert.deepEqual(finalDb._accounts[bb.id].legal,previousAcceptance);
  console.log('OK 16 - Suppression persistante');

  console.log('16/16 TESTS REUSSIS');

}finally{
  await stop();
  await rm(dir,{recursive:true,force:true});
}
