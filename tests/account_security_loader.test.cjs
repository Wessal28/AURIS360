'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('auris-account-security-loader.js','utf8'),core=fs.readFileSync('auris-core.js','utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const scripts=[],timers=[],messages=[],context={location:{origin:'https://auris.fixture.test'},document:{createElement(){return {remove(){this.removed=true;}};},head:{appendChild(script){scripts.push(script);}}},setTimeout(callback){const timer={callback};timers.push(timer);return timer;},clearTimeout(timer){if(timer)timer.cleared=true;},toast:(...args)=>messages.push(args)};context.window=context;vm.createContext(context);vm.runInContext(source,context);return {c:context,scripts,timers,messages};
}
test('initial boundary exists synchronously and concurrent verification/status requests load one fixed same-origin module',async()=>{
 const f=fixture(),stub=f.c.AurisAccountSecurity,session={access_token:'fixture-token'},calls=[];assert.equal(typeof stub.ensure,'function');assert.equal(f.scripts.length,0);
 const ensure=stub.ensure(session),status=stub.status(session);assert.equal(f.scripts.length,1);assert.equal(f.scripts[0].src,'https://auris.fixture.test/auris-account-security.js?v=20261216-1');
 f.c.AurisAccountSecurity={ensure:async s=>{calls.push('ensure');return s;},status:async s=>{calls.push('status');return {session:s};},manage:async()=>{calls.push('manage');}};f.scripts[0].onload();assert.equal(await ensure,session);assert.equal((await status).session,session);assert.deepEqual(calls,['ensure','status']);assert.equal(f.timers[0].cleared,true);await stub.manage();assert.equal(f.scripts.length,1);assert.equal(calls.at(-1),'manage');
});
test('failed download or missing module readiness rejects verification and keeps a retryable boundary',async()=>{
 for(const failure of ['error','empty','timeout']){
  const f=fixture(),stub=f.c.AurisAccountSecurity,pending=stub.ensure({}),handled=pending.catch(e=>e);
  if(failure==='error')f.scripts[0].onerror();else if(failure==='empty')f.scripts[0].onload();else f.timers[0].callback();
  const error=await handled;assert.match(error.message,/verification could not load/);assert.equal(f.c.AurisAccountSecurity,stub);assert.equal(f.scripts[0].removed,true);
  const retry=stub.ensure({});assert.equal(f.scripts.length,2);f.c.AurisAccountSecurity={ensure:async()=>true,status:async()=>({}),manage:async()=>{}};f.scripts[1].onload();assert.equal(await retry,true);
  f.scripts[0].onerror();assert.notEqual(f.c.AurisAccountSecurity,stub,'Late old events cannot erase the ready module');
 }
});
test('failed optional management shows guidance without claiming setup or producing an unhandled rejection',async()=>{
 const f=fixture(),manage=f.c.AurisAccountSecurity.manage();f.scripts[0].onerror();await manage;assert.equal(f.messages.length,1);assert.match(f.messages[0][0],/verification could not load/);assert.equal(f.messages[0][1],false);
});
function extract(name){const start=core.indexOf('async function '+name+'('),end=core.indexOf('\n}\n',start)+2;assert.ok(start>=0&&end>start);return core.slice(start,end);}
test('real sign-in cannot open or load a profile when the mandatory account module fails',async()=>{
 const f=fixture();let profiles=0,opened=0,failure;
 Object.assign(f.c,{_authSessionGeneration:0,_authRefreshTimer:null,_authRefreshPromise:null,tok:null,prof:null,co:null,rolePreview:null,_authSession:null,authSaveSession:async value=>value,authScheduleRefresh(){},aurisSetDisplay(target,value){if(target==='app'&&value==='block')opened++;},authShowLoading(){},authWorkspaceFailure(error){failure=error;},authLoadWorkspaceProfile:async()=>{profiles++;}});
 vm.runInContext(extract('authOnSignIn'),f.c);const signin=f.c.authOnSignIn({access_token:'fixture-token'});await tick();assert.equal(f.scripts.length,1);f.scripts[0].onerror();assert.equal(await signin,false);assert.equal(profiles,0);assert.equal(opened,0);assert.match(failure.workspaceMessage,/Account verification/);assert.equal(typeof f.c.AurisAccountSecurity.ensure,'function');
});
test('initial shell keeps security CSS and the loader before core, while deferring the actual module',()=>{
 const html=fs.readFileSync('index.html','utf8');assert.match(html,/auris-account-security\.css\?v=20261216-1/);assert.match(html,/<link[^>]+rel="prefetch"[^>]+href="auris-account-security\.js\?v=20261216-1"/);assert.doesNotMatch(html,/<script[^>]+src="auris-account-security\.js/);assert.ok(html.indexOf('auris-account-security-loader.js?v=20261216-1')<html.indexOf('id="auris-core-runtime"'));
});
