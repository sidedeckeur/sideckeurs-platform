import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {deleteAccount} from './security.mjs';

const marker=/^deleted-[a-f0-9]{64}$/;
const sentinel='ledger-v1';
const contents='sideckeurs-deletion-v1\n';
export const deletionMarker=id=>'deleted-'+createHash('sha256').update(id).digest('hex');
const options={timeout:20000,maxBuffer:8*1024*1024,encoding:'utf8',windowsHide:true};
const flags=['--contimeout','5s','--timeout','10s','--retries','1','--low-level-retries','1'];
function syncDirectory(dir){const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
function store(dir,name){
  if(!marker.test(name))throw Error('Invalid deletion marker');
  const file=path.join(dir,name);
  let fd;
  try{fd=fs.openSync(file,'wx',0o600)}catch(e){if(e.code!=='EEXIST')throw e;}
  if(fd!==undefined){try{fs.writeFileSync(fd,contents);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
  if(fs.readFileSync(file,'utf8')!==contents)throw Error('Invalid local deletion marker');
  syncDirectory(dir);
}
// Replaying a deletion against an older snapshot may find tournaments that were
// deleted before the original account deletion. Remove those old tournaments too.
export function applyDeletions(db,names){
  const set=new Set(names);let changed=false;
  for(const a of Object.values(db._accounts||{})){
    if(!set.has(deletionMarker(a.id)))continue;
    const p=db._profiles?.[a.profile];
    if(!p)throw Error('Deleted account profile missing; manual recovery required');
    const owned=new Set((p.events||[]).filter(l=>db[l.event]?.key===l.key).map(l=>l.event));
    for(const id of owned)delete db[id];
    for(const q of Object.values(db._profiles||{}))q.events=(q.events||[]).filter(l=>!owned.has(l.event));
    deleteAccount(db,a);changed=true;
  }
  return changed;
}
// Broker mode never falls back to direct access to remote storage.
function brokerTransport(socket){
  if(!path.isAbsolute(socket))throw Error('Invalid deletion ledger socket');
  const client=fileURLToPath(new URL('./ledger_client.py',import.meta.url));
  const args=(...a)=>['-B',client,socket,...a];
  const opt={...options,timeout:70000};
  const run=(...a)=>execFileSync('/usr/bin/python3',args(...a),opt);
  const runAsync=(...a)=>promisify(execFile)('/usr/bin/python3',args(...a),opt);
  return {list(){return JSON.parse(run('list'))},putSync(n){run('put',n)},async put(n){await runAsync('put',n)}};
}
export function openDeletionLedger({dir=process.env.STM_DELETION_LEDGER_DIR,remote=process.env.STM_DELETION_LEDGER_REMOTE,required=process.env.STM_MODE==='staging',socket=process.env.STM_DELETION_LEDGER_SOCKET,transport}={}){
  if(!dir&&!remote&&!socket&&!required&&!transport)return null;
  if(socket&&(remote||transport))throw Error('Ambiguous deletion ledger transport');
  if(!dir||!path.isAbsolute(dir)||(!remote&&!socket&&!transport))throw Error('Deletion ledger configuration required');
  if(remote&&!/^[\w-]+:[\w/-]+$/.test(remote))throw Error('Invalid deletion ledger remote');
  // Directory is provisioned separately, not silently recreated on startup.
  const stat=fs.lstatSync(dir);
  if(!stat.isDirectory()||(stat.mode&0o077))throw Error('Deletion ledger requires a private directory');
  const call=args=>execFileSync('rclone',[...args,...flags],options);
  const asyncCall=args=>promisify(execFile)('rclone',[...args,...flags],options).then(r=>r.stdout);
  const target=n=>remote+'/'+n;
  const t=transport||(socket?brokerTransport(socket):null)||{
    list(){if(call(['cat',target(sentinel)])!==contents)throw Error('Deletion ledger sentinel invalid');return call(['lsf',remote,'--files-only','--max-depth','1']).trim().split('\n').filter(Boolean)},
    putSync(n){call(['copyto',path.join(dir,n),target(n),'--immutable']);if(call(['cat',target(n)])!==contents)throw Error('Deletion marker verification failed')},
    async put(n){await asyncCall(['copyto',path.join(dir,n),target(n),'--immutable']);if(await asyncCall(['cat',target(n)])!==contents)throw Error('Deletion marker verification failed')}
  };
  const local=fs.readdirSync(dir);if(local.some(n=>!marker.test(n)))throw Error('Unexpected local deletion ledger entry');
  for(const n of local)store(dir,n);
  const listed=t.list();if(new Set(listed).size!==listed.length||!listed.includes(sentinel)||listed.some(n=>n!==sentinel&&!marker.test(n)))throw Error('Unexpected remote deletion ledger entry');
  const names=new Set(listed.filter(n=>marker.test(n)));
  for(const n of names)store(dir,n);
  for(const n of local)if(!names.has(n)){t.putSync(n);names.add(n)}
  const pending=new Set();let flushing=null;
  function record(id){const n=deletionMarker(id);store(dir,n);if(!names.has(n))pending.add(n);return n;}
  async function flush(){
    if(flushing)return flushing;
    flushing=(async()=>{for(const n of [...pending]){await t.put(n);names.add(n);pending.delete(n)}})();
    try{await flushing}finally{flushing=null}
  }
  return {record,flush,async confirm(n){await flush();if(!names.has(n))await flush();if(!names.has(n))throw Error('Deletion confirmation pending')},reconcile(db){return applyDeletions(db,[...names,...pending])},pending:()=>pending.size};
}
