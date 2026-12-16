'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('auris-secure-session.js','utf8'),tick=()=>new Promise(resolve=>setImmediate(resolve));
const session=(id)=>({access_token:'access-'+id,refresh_token:'refresh-'+id,expires_at:Date.now()/1000+3600,user:{id}});
function fixture(legacy){
 const storage=new Map(legacy?[['auris360_session',JSON.stringify(legacy)]]:[]),requests=[];let cookie='',deferred=null,failNext=false;
 const context={atob,localStorage:{getItem:k=>storage.get(k)||null,removeItem:k=>storage.delete(k)},fetch:async(url,init)=>{
  const body=JSON.parse(init.body);requests.push({url,body});
  if(failNext){failNext=false;throw Error('Synthetic network outage');}
  if(body.action==='restore'&&deferred){const waiting=deferred;deferred=null;return waiting.promise;}
  let value;
  if(body.action==='establish'){cookie=body.refresh_token;value={access_token:body.access_token,user_id:body.access_token.replace('access-',''),cookie_session:true,expires_at:Date.now()/1000+3600};}
  else if(body.action==='clear'){cookie='';value={ok:true};}
  else value={access_token:'restored-access',user_id:'restored',cookie_session:true,expires_at:Date.now()/1000+3600};
  return new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
 }};context.window=context;vm.createContext(context);vm.runInContext(source,context);
 return {api:context.AurisSecureSession,storage,requests,get cookie(){return cookie;},fail(){failNext=true;},deferRestore(){let resolve;const promise=new Promise(r=>resolve=r);deferred={promise};return value=>{cookie='refresh-old-rotated';resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));};}};
}
test('legacy refresh credentials are removed only after successful cookie establishment and never retained in memory',async()=>{
 const f=fixture(session('legacy')),restored=await f.api.restore({});assert.equal(restored.access_token,'access-legacy');assert.equal(restored.refresh_token,undefined);assert.equal(f.api.get().refresh_token,undefined);assert.equal(f.storage.has('auris360_session'),false);assert.equal(f.cookie,'refresh-legacy');
 const unavailable=fixture(session('legacy'));unavailable.fail();await assert.rejects(unavailable.api.restore({}),/network outage/);assert.equal(unavailable.api.get(),null);assert.equal(unavailable.storage.has('auris360_session'),true);await unavailable.api.restore({});assert.equal(unavailable.storage.has('auris360_session'),false);
});
test('failed new-login cookie establishment cannot be reused as a secured memory session',async()=>{
 const f=fixture();f.fail();await assert.rejects(f.api.save(session('new')),/network outage/);assert.equal(f.api.get(),null);await f.api.save(session('new'));assert.equal(f.cookie,'refresh-new');assert.equal(f.api.get().user_id,'new');
});
test('a late refresh cannot replace a newer login cookie or in-memory account',async()=>{
 const f=fixture();await f.api.save(session('old'));const finish=f.deferRestore(),refresh=f.api.refresh();await tick();const login=f.api.save(session('new'));await tick();assert.equal(f.requests.filter(r=>r.body.action==='establish').length,1);
 finish({access_token:'access-old-rotated',user_id:'old',expires_at:Date.now()/1000+3600});assert.equal(await refresh,null);await login;assert.equal(f.api.get().user_id,'new');assert.equal(f.api.get().access_token,'access-new');assert.equal(f.cookie,'refresh-new');
 assert.deepEqual(f.requests.map(r=>r.body.action),['establish','restore','establish']);
});
test('logout waits behind an in-flight refresh and the late response cannot resurrect a session',async()=>{
 const f=fixture();await f.api.save(session('old'));const finish=f.deferRestore(),refresh=f.api.refresh();await tick();const logout=f.api.clear();assert.equal(f.api.get(),null);finish({access_token:'access-old-rotated',user_id:'old'});assert.equal(await refresh,null);await logout;assert.equal(f.cookie,'');assert.equal(f.api.get(),null);assert.deepEqual(f.requests.map(r=>r.body.action),['establish','restore','clear']);
});
test('superseded queued login cannot overwrite a later login and clear precedes a new establishment',async()=>{
 const f=fixture(),first=f.api.save(session('first')),second=f.api.save(session('second'));assert.equal(await first,null);await second;assert.equal(f.cookie,'refresh-second');assert.equal(f.requests.length,1);
 const logout=f.api.clear(),third=f.api.save(session('third'));await logout;await third;assert.equal(f.cookie,'refresh-third');assert.deepEqual(f.requests.map(r=>r.body.action),['establish','clear','establish']);
});
test('an in-flight restore cannot overwrite a login queued while its response is pending',async()=>{
 const f=fixture(),finish=f.deferRestore(),restore=f.api.restore({});await tick();const login=f.api.save(session('new'));finish({access_token:'access-old',user_id:'old'});assert.equal(await restore,null);await login;assert.equal(f.cookie,'refresh-new');assert.equal(f.api.get().user_id,'new');
});
test('multiple refreshes are serialized and a failed request does not poison later logout or login',async()=>{
 const f=fixture();await f.api.save(session('old'));const finish=f.deferRestore(),first=f.api.refresh(),second=f.api.refresh();await tick();assert.equal(f.requests.filter(r=>r.body.action==='restore').length,1);finish({access_token:'access-old-refreshed',user_id:'old'});await first;await second;assert.equal(f.requests.filter(r=>r.body.action==='restore').length,2);
 f.fail();await assert.rejects(f.api.refresh(),/network outage/);await f.api.clear();await f.api.save(session('new'));assert.equal(f.cookie,'refresh-new');assert.equal(f.api.get().user_id,'new');
});
test('a provider refresh cannot silently replace a verified AAL2 memory session with AAL1',async()=>{
 const jwt=aal=>'fixture.'+Buffer.from(JSON.stringify({sub:'user-a',aal})).toString('base64url')+'.signature',f=fixture();
 await f.api.save({access_token:jwt('aal2'),refresh_token:'refresh-strong',user:{id:'user-a'}});const finish=f.deferRestore(),refresh=f.api.refresh();await tick();finish({access_token:jwt('aal1'),user_id:'user-a'});await assert.rejects(refresh,error=>error.status===401&&error.code==='assurance_changed');assert.equal(f.api.get().access_token,jwt('aal2'));await f.api.clear();assert.equal(f.cookie,'');
});
