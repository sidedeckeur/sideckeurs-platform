import assert from 'node:assert/strict';
import {accountAction,accountFor} from './accounts.mjs';
const db={},codes={},save=()=>{},pw='strong password 123!';
const log=console.log;console.log=line=>{let m=String(line).match(/\] (verify|reset) (.*): ([a-f0-9]+)/);if(m)codes[m[1]+m[2]]=m[3]};
function client(){let req={headers:{},socket:{remoteAddress:Math.random().toString()}},res={setHeader(k,v){req.headers.cookie=v.split(';')[0]}};return {req,run:(type,email,extra={})=>accountAction(db,req,res,{type,email,...extra},save),get:()=>accountFor(db,req)}}
let a=client(),b=client(),c=client(),ma='alice@example.org',mb='bob@example.org';
for(let [x,m] of [[a,ma],[b,mb]]){await x.run('register',m,{
name:m,
password:pw,
ageConfirmed:true,
termsAccepted:true,
privacyRead:true
});await x.run('verify',m,{code:codes['verify'+m]});await x.run('login',m,{password:pw});}
assert.equal(a.get().email,ma);assert.equal(b.get().email,mb);let old=a.req.headers.cookie;await a.run('login',mb,{password:pw});assert.equal(a.get().email,mb);assert(!accountFor(db,{headers:{cookie:old}}));assert.equal(b.get().email,mb);
let stolen=a.req.headers.cookie;await a.run('logout');assert(!a.get());assert(!accountFor(db,{headers:{cookie:stolen}}));assert.equal(b.get().email,mb);
await c.run('login',mb,{password:pw});await b.run('forgot',mb);await b.run('reset',mb,{code:codes['reset'+mb],password:'new strong password 123!'});assert(!b.get());assert(!c.get());await assert.rejects(c.run('login',mb,{password:pw}));await c.run('login',mb,{password:'new strong password 123!'});assert.equal(c.get().email,mb);await assert.rejects(b.run('reset',mb,{code:codes['reset'+mb],password:pw}));
console.log=log;console.log('Session rotation, separate cookie jars, logout revocation, password reset revocation OK');
