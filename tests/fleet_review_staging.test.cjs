'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const{verify,SOURCES}=require('../scripts/verify-fleet-review-staging.cjs');
const company='fa000000-0000-4000-8000-000000000001',user='fa000000-0000-4000-8000-000000000002';
const env={STAGING_APP_URL:'https://fleet-local-fixture.vercel.app',STAGING_SUPABASE_URL:'https://beoutmqttgfyyzndcdxu.supabase.co',STAGING_SUPABASE_ANON_KEY:'sb_publishable_fictional',STAGING_TEST_EMAIL:'fictional@example.test',STAGING_TEST_PASSWORD:'private-fictional-password',VERCEL_AUTOMATION_BYPASS_SECRET:'private-fictional-bypass'};
const response=(status,body)=>({ok:status>=200&&status<300,status,text:async()=>typeof body==='string'?body:JSON.stringify(body)});
function harness(options={}){const calls=[];return{calls,run:()=>verify({env,reportPath:'',fetch:async(value,request={})=>{
 const url=new URL(value),method=request.method||'GET';calls.push({url,method,request});assert.equal(request.redirect,'error');
 if(url.origin===env.STAGING_APP_URL)return response(200,'window.AURIS_RUNTIME=Object.freeze('+JSON.stringify({environment:options.production?'production':'preview',supabaseUrl:env.STAGING_SUPABASE_URL})+');');
 if(url.pathname.startsWith('/auth/'))return response(200,{access_token:'private-fictional-token',user:{id:user}});
 if(url.pathname==='/rest/v1/profiles')return response(200,[{id:user,company_id:company,role:'admin',status:'active',companies:{id:company,name:options.realTenant?'Real company':'AURIS360 Staging Test'}}]);
 const name=url.pathname.replace('/rest/v1/',''),authenticated=Boolean(request.headers.Authorization);
 if(name.startsWith('rpc/')){
  const body=JSON.parse(request.body);assert.equal(body.p_company_id,company);assert.equal(body.p_inspection_date,null);assert.equal(body.p_checklist,null);assert.ok(body.p_vehicle_id===null||body.p_id===null);assert.equal(Object.keys(body).length,name.endsWith('record_fleet_monthly_check')?7:8);
  if(options.abort)throw Error('Private network detail '+env.STAGING_TEST_PASSWORD);
  if(options.acceptRpc)return response(200,'fa000000-0000-4000-8000-000000000099');
  return response(options.unknown500?500:authenticated&&name.endsWith('record_fleet_monthly_check')?400:403,{code:options.unknown500?'XX000':!authenticated||name.endsWith('update_fleet_monthly_check')?'42501':'P0001',message:env.STAGING_TEST_PASSWORD+' private-fictional-token'});
 }
 assert.ok(SOURCES[name]);assert.equal(url.searchParams.get('company_id'),'eq.'+company);assert.ok(['1','2'].includes(url.searchParams.get('limit')));
 if(!authenticated)return response(200,options.anonLeak?[{id:user}]:[]);
 if(options.missing)return response(400,{code:'42703',message:'private missing column'});
 return response(200,options.foreign?[{id:user,company_id:'fb000000-0000-4000-8000-000000000001'}]:[]);
}})};}
test('Fleet HTTP acceptance uses only scoped reads and null-target named probes, with no persistent or secret receipt',async()=>{
 const h=harness(),report=await h.run();assert.equal(report.status,'passed_with_limitations');assert.equal(report.checks.length,24);assert.deepEqual(report.cleanup,{status:'not_required',remaining:[]});
 assert.ok(h.calls.every(c=>c.method==='GET'||c.url.pathname.startsWith('/auth/')||c.url.pathname.startsWith('/rest/v1/rpc/')));assert.ok(h.calls.filter(c=>c.url.pathname.startsWith('/rest/v1/rpc/')).every(c=>c.method==='POST'));
 for(const secret of[env.STAGING_TEST_PASSWORD,env.VERCEL_AUTOMATION_BYPASS_SECRET,'private-fictional-token',company,user])assert.ok(!JSON.stringify(report).includes(secret));
});
test('Fleet HTTP checks fail closed on wrong boundary or tenant before any RPC',async()=>{for(const options of[{production:true},{realTenant:true}]){const h=harness(options);assert.equal((await h.run()).status,'failed');assert.ok(!h.calls.some(c=>c.url.pathname.includes('/rpc/')));}});
test('Fleet HTTP source missing/foreign scope, accepted probe, timeout, unknown500 and anonymous leak are failures',async()=>{for(const options of[{missing:true},{foreign:true},{acceptRpc:true},{abort:true},{unknown500:true},{anonLeak:true}]){const h=harness(options),report=await h.run();assert.equal(report.status,'failed',JSON.stringify(options));assert.deepEqual(report.cleanup.remaining,[]);assert.ok(!JSON.stringify(report).includes(env.STAGING_TEST_PASSWORD));assert.ok(!h.calls.some(c=>['PATCH','DELETE'].includes(c.method)));}});
