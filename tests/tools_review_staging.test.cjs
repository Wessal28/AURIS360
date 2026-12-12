'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const{verify,SOURCES}=require('../scripts/verify-tools-review-staging.cjs');
const company='fa000000-0000-4000-8000-000000000001',user='fa000000-0000-4000-8000-000000000002';
const env={STAGING_APP_URL:'https://tools-local-fixture.vercel.app',STAGING_SUPABASE_URL:'https://beoutmqttgfyyzndcdxu.supabase.co',STAGING_SUPABASE_ANON_KEY:'sb_publishable_fictional',STAGING_TEST_EMAIL:'fictional@example.test',STAGING_TEST_PASSWORD:'private-fictional-password',VERCEL_AUTOMATION_BYPASS_SECRET:'private-fictional-bypass'};
const response=(status,body)=>({ok:status>=200&&status<300,status,text:async()=>typeof body==='string'?body:JSON.stringify(body)});
function harness(options={}){const calls=[];return{calls,run:()=>verify({env:{...env,...options.env},reportPath:'',fetch:async(value,request={})=>{
 const url=new URL(value),method=request.method||'GET';calls.push({url,method,request});assert.equal(request.redirect,'error');
 if(url.origin===env.STAGING_APP_URL)return response(200,'window.AURIS_RUNTIME=Object.freeze('+JSON.stringify({environment:options.production?'production':'preview',supabaseUrl:options.wrongRuntime?'https://iarfxjhahzbhncsaohbg.supabase.co':env.STAGING_SUPABASE_URL})+');');
 if(url.pathname.startsWith('/auth/'))return response(200,{access_token:'private-fictional-token',user:{id:options.noIdentity?'':user}});
 if(url.pathname==='/rest/v1/profiles')return response(200,[{id:user,company_id:company,role:options.restricted?'employee':'admin',status:options.inactive?'inactive':'active',companies:{id:company,name:options.realTenant?'Real company':'AURIS360 Staging Test'}}]);
 const name=url.pathname.replace('/rest/v1/',''),authenticated=Boolean(request.headers.Authorization);
 assert.equal(method,'GET');assert.ok(SOURCES[name]);assert.equal(url.searchParams.get('company_id'),'eq.'+company);assert.equal(url.searchParams.get('select'),authenticated?SOURCES[name]:'id');assert.equal(url.searchParams.get('limit'),authenticated?'2':'1');
 if(!authenticated)return response(options.anonDenied?403:200,options.anonDenied?{code:'42501',message:'private response'}:options.anonLeak?[{id:user}]:[]);
 if(options.abort)throw Error('Private network detail '+env.STAGING_TEST_PASSWORD);
 if(options.missing)return response(400,{code:'42703',message:'Private missing column '+env.STAGING_TEST_PASSWORD});
 if(options.unknown500)return response(500,{code:'XX000',message:'private server detail'});
 if(options.invalidJson)return response(200,'not json');
 if(options.nullResult)return response(200,null);
 return response(200,options.foreign?[{id:user,company_id:'fb000000-0000-4000-8000-000000000001'}]:options.badId?[{id:'bad',company_id:company}]:options.populated?[{id:user,company_id:company}]:[]);
}})};}
test('Tools HTTP acceptance performs scoped GETs only, with no persistent fixtures or secret receipt',async()=>{
 for(const options of[{}, {populated:true}, {anonDenied:true}]){
  const h=harness(options),report=await h.run();assert.equal(report.status,'passed_with_limitations');assert.equal(report.checks.length,26);assert.deepEqual(report.cleanup,{status:'not_required',remaining:[]});assert.ok(report.checks.every(c=>c.read_only===true));
  assert.ok(h.calls.every(c=>c.method==='GET'||c.method==='POST'&&c.url.pathname==='/auth/v1/token'));assert.ok(!h.calls.some(c=>c.url.pathname.includes('/rpc/')));
  for(const secret of[env.STAGING_TEST_PASSWORD,env.VERCEL_AUTOMATION_BYPASS_SECRET,'private-fictional-token',company,user])assert.ok(!JSON.stringify(report).includes(secret));
 }
});
test('Tools HTTP checks reject wrong boundary, tenant, identity or role before business reads',async()=>{
 for(const options of[{production:true},{wrongRuntime:true},{realTenant:true},{restricted:true},{inactive:true},{noIdentity:true},{env:{STAGING_SUPABASE_URL:'https://iarfxjhahzbhncsaohbg.supabase.co'}}]){
  const h=harness(options);assert.equal((await h.run()).status,'failed');assert.ok(!h.calls.some(c=>Object.keys(SOURCES).some(t=>c.url.pathname==='/rest/v1/'+t)));
 }
});
test('Tools HTTP checks fail on missing columns, foreign scope, malformed data, timeout, server error and anonymous visibility',async()=>{
 for(const options of[{missing:true},{foreign:true},{badId:true},{abort:true},{unknown500:true},{anonLeak:true},{invalidJson:true},{nullResult:true}]){
  const h=harness(options),report=await h.run();assert.equal(report.status,'failed',JSON.stringify(options));assert.deepEqual(report.cleanup.remaining,[]);assert.ok(!JSON.stringify(report).includes(env.STAGING_TEST_PASSWORD));assert.ok(!h.calls.some(c=>['PATCH','DELETE'].includes(c.method)));
 }
});
