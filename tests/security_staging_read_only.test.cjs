'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {main,verifyReadOnlyStaging}=require('../scripts/verify-staging-acceptance.cjs');
const origin='https://auris-360-jsaj87pgi-salomon-wesley-s-projects.vercel.app';
function fixture(options={}){
 const requests=[],env={STAGING_APP_URL:origin,STAGING_SUPABASE_URL:'https://beoutmqttgfyyzndcdxu.supabase.co',VERCEL_AUTOMATION_BYPASS_SECRET:'synthetic-preview-bypass'};
 for(const name of ['STAGING_TEST_EMAIL','STAGING_TEST_PASSWORD','STAGING_SUPABASE_ANON_KEY'])Object.defineProperty(env,name,{get(){throw Error('Read-only mode must not read '+name);}});
 const runtime={environment:'preview',supabaseUrl:env.STAGING_SUPABASE_URL,supabaseAnonKey:'sb_publishable_fixture',releaseSha:'f'.repeat(40),error:'',...options.runtime};
 const fetchImpl=async(url,init={})=>{
  const parsed=new URL(url),request={url,pathname:parsed.pathname,method:init.method||'GET',headers:init.headers,body:init.body?JSON.parse(init.headers['Content-Type']==='application/json'?init.body:'null'):null};requests.push(request);
  assert.equal(parsed.origin,origin);assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');assert.equal(init.headers['x-vercel-protection-bypass'],'synthetic-preview-bypass');assert.equal(init.headers.Authorization,undefined);assert.equal(init.headers.Cookie,undefined);
  if(options.redirect)return new Response(null,{status:302,headers:{Location:'https://other.example'}});
  if(parsed.pathname==='/api/runtime-config')return new Response('window.__AURIS_RUNTIME_CONFIG__ = Object.freeze('+JSON.stringify(runtime)+');',{headers:{'Content-Type':'application/javascript','Cache-Control':'no-store'}});
  if(parsed.pathname==='/')return new Response(fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),{headers:{'Content-Type':'text/html','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"frame-ancestors 'none'"}});
  if(parsed.pathname.endsWith('.js'))return new Response(fs.readFileSync(path.join(__dirname,'..',parsed.pathname.slice(1)),'utf8')+(options.alteredAsset?'\n// altered asset':''),{headers:{'Content-Type':'application/javascript'}});
  let status=401;
  if(parsed.pathname==='/api/auth-session'){
   if(request.method==='GET')status=405;
   else if(init.headers['Content-Type']!=='application/json'||init.headers.Origin!==origin)status=403;
   else if(request.body.action==='unknown_probe')status=400;
  }
  return new Response(JSON.stringify(options.credentialResponse?{error:'denied',access_token:'synthetic-unexpected-token'}:{error:'denied'}),{status:options.badApiStatus||status,headers:{'Content-Type':'application/json'}});
 };
 return {env,requests,fetchImpl};
}
test('the default workflow path requires no account credentials and performs only isolated read-only security smoke',async()=>{
 const f=fixture(),report=await main({env:f.env,fetchImpl:f.fetchImpl,args:['node','verify-staging-acceptance.cjs'],report:false,log:false});
 assert.equal(report.mode,'read_only_security_smoke');assert.equal(report.status,'passed');assert.equal(report.checks.length,15);assert.ok(report.checks.every(c=>c.read_only===true));assert.equal(report.preview_host,new URL(origin).hostname);assert.equal(report.deployed_release_sha,'f'.repeat(40));
 assert.ok(f.requests.every(r=>new URL(r.url).origin===origin));assert.ok(!f.requests.some(r=>/\/auth\/v1|\/rest\/v1|\/storage\/v1/.test(r.pathname)));assert.ok(f.requests.every(r=>r.method==='GET'||r.method==='POST'));assert.ok(f.requests.filter(r=>r.method==='POST').every(r=>r.pathname.startsWith('/api/')));assert.ok(!f.requests.some(r=>['clear','establish','set_password','invite_user','create_user'].includes(r.body?.action)));
 assert.ok(!JSON.stringify(report).includes('synthetic-preview-bypass'));assert.ok(!JSON.stringify(report).includes('sb_publishable_fixture'));assert.match(report.mutation_scope,/No sign-in/);
});
test('untrusted, canonical production and observed production-deployment URLs fail before sending the bypass header',async()=>{
 for(const url of ['https://auris360.app','https://auris-360.vercel.app','https://auris-360-gdo6m18c6-salomon-wesley-s-projects.vercel.app','https://auris-360-fixture-other-team.vercel.app','https://evil.example','http://auris-360-fixture-salomon-wesley-s-projects.vercel.app','https://user:pass@auris-360-fixture-salomon-wesley-s-projects.vercel.app',origin+'/unsafe-path']){
  const f=fixture();f.env.STAGING_APP_URL=url;await assert.rejects(verifyReadOnlyStaging(f),/approved AURIS360/);assert.equal(f.requests.length,0);
 }
});
test('runtime Production or a foreign data project stops before any API smoke POST',async()=>{
 for(const runtime of [{environment:'production'},{supabaseUrl:'https://iarfxjhahzbhncsaohbg.supabase.co'},{error:'configuration rejected'}]){
  const f=fixture({runtime});await assert.rejects(verifyReadOnlyStaging(f),/exclusively/);assert.equal(f.requests.length,1);assert.ok(f.requests.every(r=>r.method==='GET'));
 }
 const f=fixture();f.env.STAGING_SUPABASE_URL='https://iarfxjhahzbhncsaohbg.supabase.co';await assert.rejects(verifyReadOnlyStaging(f),/isolated staging/);assert.equal(f.requests.length,0);
});
test('security assets must match the reviewed checkout and redirects cannot carry the bypass credential elsewhere',async()=>{
 const altered=fixture({alteredAsset:true});await assert.rejects(verifyReadOnlyStaging(altered),/does not match/);assert.ok(altered.requests.every(r=>r.method==='GET'));
 const redirected=fixture({redirect:true});await assert.rejects(verifyReadOnlyStaging(redirected),/redirected unexpectedly/);assert.equal(redirected.requests.length,1);
});
test('negative smoke cannot pass an unexpected successful API or credential-bearing denial response',async()=>{
 for(const options of [{badApiStatus:200},{credentialResponse:true}]){
  const f=fixture(options);await assert.rejects(verifyReadOnlyStaging(f),/expected|unexpected session data/);assert.ok(!f.requests.some(r=>r.method==='PATCH'||r.method==='DELETE'));
 }
});
test('an explicitly expected release and a safe public runtime key are verified without exposing key values',async()=>{
 const mismatch=fixture();mismatch.env.EXPECTED_DEPLOYMENT_SHA='a'.repeat(40);await assert.rejects(verifyReadOnlyStaging(mismatch),/release commit/);assert.equal(mismatch.requests.length,1);
 const privateKey=fixture({runtime:{supabaseAnonKey:'sb_secret_fixture'}});await assert.rejects(verifyReadOnlyStaging(privateKey),/safe public key/);assert.equal(privateKey.requests.length,1);
 const valid=fixture();valid.env.EXPECTED_DEPLOYMENT_SHA='f'.repeat(7);assert.equal((await verifyReadOnlyStaging(valid)).status,'passed');
});
