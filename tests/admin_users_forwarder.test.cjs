'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const modulePromise=import(pathToFileURL(path.resolve('supabase/functions/admin-users/index.ts')).href);
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
function request(body={action:'update_user',user_id:'fixture-user'},extra={}){
 return new Request('https://fixture.supabase.co/functions/v1/admin-users',{method:'POST',headers:{origin:'https://auris360.app',authorization:'Bearer fixture-user-session',apikey:'must-not-forward','Content-Type':'application/json',...extra.headers},body:JSON.stringify(body),...extra});
}
test('legacy account calls forward the original user token and payload only to the protected canonical API',async()=>{
 const {createHandler}=await modulePromise,calls=[],handle=createHandler({appOrigin:'https://auris360.app',fetchImpl:async(url,options)=>{calls.push({url,options});return json({ok:true});}}),payload={action:'reset_password',user_id:'fixture-user'};
 const r=await handle(request(payload));assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});assert.equal(calls[0].url,'https://auris360.app/api/user-administration');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.headers.Authorization,'Bearer fixture-user-session');assert.deepEqual(JSON.parse(calls[0].options.body),payload);assert.deepEqual(Object.keys(calls[0].options.headers).sort(),['Authorization','Content-Type']);assert.ok(calls[0].options.signal instanceof AbortSignal);assert.equal(r.headers.get('Access-Control-Allow-Origin'),'https://auris360.app');assert.equal(r.headers.get('Cache-Control'),'no-store');
});
test('unsafe destinations fail closed and preview destinations require an exact explicit trusted origin',async()=>{
 const {createHandler}=await modulePromise;
 for(const appOrigin of [undefined,'http://auris360.app','https://auris360.app.evil.test','https://user:pass@auris360.app','https://auris360.app/path','https://auris360.app?redirect=bad','https://untrusted.vercel.app']){
  let calls=0;const handle=createHandler({appOrigin,fetchImpl:async()=>{calls++;return json({ok:true});}});assert.equal((await handle(request())).status,503,String(appOrigin));assert.equal(calls,0);
 }
 const origin='https://auris360-security-fixture.vercel.app',calls=[];
 const handle=createHandler({appOrigin:origin,trustedPreviewOrigin:origin,fetchImpl:async(url)=>{calls.push(url);return json({ok:true});}});assert.equal((await handle(request())).status,200);assert.equal(calls[0],origin+'/api/user-administration');
 const nonPreview=createHandler({appOrigin:'https://other.example.test',trustedPreviewOrigin:'https://other.example.test'});assert.equal((await nonPreview(request())).status,503);
});
test('untrusted callers, missing bearer tokens and malformed requests never reach the application API',async()=>{
 const {createHandler}=await modulePromise;let calls=0;const handle=createHandler({appOrigin:'https://auris360.app',fetchImpl:async()=>{calls++;return json({ok:true});}});
 assert.equal((await handle(request({}, {headers:{origin:'https://evil.example.test',authorization:'Bearer fixture','Content-Type':'application/json'}}))).status,403);
 assert.equal((await handle(request({}, {headers:{origin:'https://auris360.app','Content-Type':'application/json'}}))).status,401);
 assert.equal((await handle(request('x'.repeat(17000)))).status,413);
 assert.equal((await handle(request([]))).status,400);
 assert.equal((await handle(new Request('https://fixture.supabase.co',{method:'POST',headers:{origin:'https://auris360.app',authorization:'Bearer fixture','Content-Type':'application/json'},body:'{broken'}))).status,400);
 assert.equal(calls,0);
});
test('compatibility preflight is origin restricted and privileged denial is preserved',async()=>{
 const {createHandler}=await modulePromise;let calls=0;const handle=createHandler({appOrigin:'https://auris360.app',fetchImpl:async()=>{calls++;return json({error:'Two-step verification is required',code:'mfa_required'},403);}});
 const preflight=await handle(new Request('https://fixture.supabase.co',{method:'OPTIONS',headers:{origin:'https://auris360.app'}}));assert.equal(preflight.status,204);assert.equal(calls,0);
 const denied=await handle(request());assert.equal(denied.status,403);assert.equal((await denied.json()).code,'mfa_required');assert.equal(calls,1);
});
test('redirects, invalid responses and upstream failures cannot bypass the protected target',async()=>{
 const {createHandler}=await modulePromise;
 for(const fetchImpl of [async()=>new Response(null,{status:302,headers:{Location:'https://evil.example.test'}}),async()=>new Response('<html>not JSON</html>'),async()=>{throw Error('fixture timeout');}]){
  const handle=createHandler({appOrigin:'https://auris360.app',fetchImpl}),r=await handle(request());assert.equal(r.status,502);assert.ok(!JSON.stringify(await r.json()).includes('fixture timeout'));
 }
});
