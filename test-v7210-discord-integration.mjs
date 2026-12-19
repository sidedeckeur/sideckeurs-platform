import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {randomBytes,createHash} from 'node:crypto';

const dir=await mkdtemp(path.join(tmpdir(),'sideckeurs-discord-'));
const id=()=>randomBytes(24).toString('hex');
const hash=s=>createHash('sha256').update(s).digest('hex');
const db={_profiles:{},_accounts:{},_sessions:{}};
const legal={
  minimumAgeConfirmed:16,
  termsVersion:'2026-12-09',
  privacyVersion:'2026-12-09',
  acceptedAt:'2026-12-19T00:00:00Z'
};

function member(name){
  const p={
    id:id(),key:id(),name,decks:[],events:[],
    wishlist:[{
      id:id(),name:'Dragon Blanc',cardId:'89631139',
      target:3,found:1,rarity:'Ultra Rare'
    }]
  };
  const a={
    id:id(),profile:p.id,verified:true,
    email:name+'@example.test',legal,role:'user'
  };
  const session=randomBytes(32).toString('hex');
  db._profiles[p.id]=p;
  db._accounts[a.id]=a;
  db._sessions[hash(session)]={
    id:a.id,expires:Date.now()+3600000
  };
  return {session};
}

const alice=member('Alice');
const bob=member('Bob');

let server;
let logs='';

try {
  await writeFile(
    path.join(dir,'local-data.json'),
    JSON.stringify(db)
  );

  const probe=net.createServer();
  await new Promise(r=>probe.listen(0,'127.0.0.1',r));
  const port=probe.address().port;
  await new Promise(r=>probe.close(r));

  const origin='http://127.0.0.1:'+port;

  server=spawn(process.execPath,['--import','./test-v7210-mock-fetch.mjs','local.mjs'],{
    cwd:process.cwd(),
    env:{
      ...process.env,
      STM_MODE:'local',
      STM_DATA_DIR:dir,
      STM_DISABLE_LAN:'1',
      STM_CARD_SYNC:'0',
      STM_HTTP_PORT:String(port),
      STM_DISCORD_BOT_TOKEN:'FAUX_TOKEN_TEST',
      STM_DISCORD_CHANNEL_ID:'1583956539792957470',
      STM_ORIGIN:'https://sideckeurs.duckdns.org'
    },
    stdio:['ignore','pipe','pipe']
  });

  server.stdout.on('data',b=>logs+=b);
  server.stderr.on('data',b=>logs+=b);

  for(let i=0;i<100;i++){
    if(logs.includes(origin))break;
    if(server.exitCode!==null)break;
    await new Promise(r=>setTimeout(r,50));
  }

  assert(logs.includes(origin),'Serveur non démarré : '+logs);

  async function publish(member){
    const response=await fetch(
      origin+'/api/discord/publish-wishlist',
      {
        method:'POST',
        headers:{
          'Content-Type':'application/json',
          Origin:origin,
          ...(member?{
            Cookie:'stm_session='+member.session
          }:{})
        },
        body:'{}'
      }
    );
    return {
      status:response.status,
      body:await response.json()
    };
  }

  const anonymous=await publish(null);
  assert.equal(anonymous.status,403);
  console.log('PASS - Visiteur non connecté refusé');

  const results=await Promise.all([
    publish(alice),
    publish(alice)
  ]);

  assert(results.some(r=>r.status===429));
  console.log('PASS - Publications simultanées limitées');

  const retry=await publish(alice);
  assert.equal(retry.status,429);
  console.log('PASS - Délai de cinq minutes appliqué');

  const other=await publish(bob);
  assert.notEqual(other.status,429);
  console.log('PASS - Limitation indépendante par membre');

  console.log('\n4/4 TESTS INTÉGRATION RÉUSSIS');
} finally {
  if(server && server.exitCode===null){
    const stopped=new Promise(r=>server.once('exit',r));
    server.kill();
    await stopped;
  }
  await rm(dir,{recursive:true,force:true});
}
