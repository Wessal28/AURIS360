'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const{verify,SOURCES,CHILDREN}=require('../scripts/verify-audits-review-staging.cjs');
const company='fa000000-0000-4000-8000-000000000001',user='fa000000-0000-4000-8000-000000000002',parent='fa000000-0000-4000-8000-000000000003',child='fa000000-0000-4000-8000-000000000004';
const env={STAGING_APP_URL:'https://audits-local-fixture.vercel.app',STAGING_SUPABASE_URL:'https://beoutmqttgfyyzndcdxu.supabase.co',STAGING_SUPABASE_ANON_KEY:'sb_publishable_fictional',STAGING_TEST_EMAIL:'fictional@example.test',STAGING_TEST_PASSWORD:'private-fictional-password',VERCEL_AUTOMATION_BYPASS_SECRET:'private-fictional-bypass'};
const response=(status,body)=>({ok:status>=200&&status<300,status,text:async()=>typeof body==='string'?body:JSON.stringify(body)});
function harness(options={}){const calls=[];return{calls,run:()=>verify({env:{...env,...options.env},reportPath:'',fetch:async(value,request={})=>{
 const url=new URL(value),method=request.method||'GET';calls.push({url,method,request});assert.equal(request.redirect,'error');
 if(url.origin===env.STAGING_APP_URL)return response(200,'window.AURIS_RUNTIME=Object.freeze('+JSON.stringify({environment:options.production?'production':'preview',supabaseUrl:options.wrongRuntime?'https://iarfxjhahzbhncsaohbg.supabase.co':env.STAGING_SUPABASE_URL})+');');
 if(url.pathname.startsWith('/auth/'))return response(200,{access_token:'private-fictional-token',user:{id:options.noIdentity?'':user}});
 if(url.pathname==='/rest/v1/profiles')return response(200,[{id:user,company_id:company,role:options.restricted?'employee':'admin',status:options.inactive?'inactive':'active',companies:{id:company,name:options.realTenant?'Real company':'AURIS360 Staging Test'}}]);
 if(url.pathname==='/rest/v1/rpc/list_inspection_reviewers'){
  assert.equal(method,'POST');assert.deepEqual(JSON.parse(request.body),{p_company_id:company});
  return response(200,options.badReviewer?[{id:'bad',enabled:true}]:[{id:user,enabled:false,full_name:'PRIVATE NAME'}]);
 }
 const name=url.pathname.replace('/rest/v1/',''),authenticated=Boolean(request.headers.Authorization),isChild=Object.hasOwn(CHILDREN,name),policy=name==='inspection_escalation_policy';
 assert.equal(method,'GET');assert.ok(SOURCES[name]||CHILDREN[name]);
 assert.equal(url.searchParams.get('select'),authenticated?(SOURCES[name]||CHILDREN[name]):policy?'company_id':'id');
 if(isChild){assert.equal(url.searchParams.get('company_id'),null);assert.equal(url.searchParams.get('inspection_id'),'in.('+(options.populated?parent:'00000000-0000-0000-0000-000000000000')+')');}
 else assert.equal(url.searchParams.get('company_id'),'eq.'+company);
 if(!authenticated)return response(options.anonDenied?403:200,options.anonDenied?{code:'42501',message:'private response'}:options.anonLeak?[{id:user}]:[]);
 if(options.abort)throw Error('Private network detail '+env.STAGING_TEST_PASSWORD);
 if(options.missing)return response(400,{code:'42703',message:'Private missing column '+env.STAGING_TEST_PASSWORD});
 if(options.unknown500)return response(500,{code:'XX000',message:'private server detail'});
 if(options.invalidJson)return response(200,'not json');if(options.nullResult)return response(200,null);
 if(isChild)return response(200,options.foreignChild?[{id:child,inspection_id:user}]:options.populated?[{id:child,inspection_id:parent}]:[]);
 return response(200,options.foreign?[{id:user,company_id:'fb000000-0000-4000-8000-000000000001'}]:options.badId&&!policy?[{id:'bad',company_id:company}]:options.populated?[{id:name==='inspections'?parent:user,company_id:company}]:[]);
}})};}
test('Audits API checks scope every source and parent, use only the read-only reviewer RPC and retain no secret or business identity',async()=>{
 for(const options of[{}, {populated:true}, {anonDenied:true}]){
  const h=harness(options),report=await h.run();assert.equal(report.status,'passed_with_limitations');assert.equal(report.checks.length,21);assert.deepEqual(report.cleanup,{status:'not_required',remaining:[]});assert.ok(report.checks.every(c=>c.read_only===true));
  assert.ok(h.calls.every(c=>c.method==='GET'||c.method==='POST'&&['/auth/v1/token','/rest/v1/rpc/list_inspection_reviewers'].includes(c.url.pathname)));
  for(const secret of[env.STAGING_TEST_PASSWORD,env.VERCEL_AUTOMATION_BYPASS_SECRET,'private-fictional-token','PRIVATE NAME',company,user,parent,child])assert.ok(!JSON.stringify(report).includes(secret));
 }
});
test('Audits API checks reject wrong boundary, real tenant, inactive identity or restricted role before source reads',async()=>{
 for(const options of[{production:true},{wrongRuntime:true},{realTenant:true},{restricted:true},{inactive:true},{noIdentity:true},{env:{STAGING_SUPABASE_URL:'https://iarfxjhahzbhncsaohbg.supabase.co'}}]){
  const h=harness(options);assert.equal((await h.run()).status,'failed');assert.ok(!h.calls.some(c=>Object.keys(SOURCES).some(t=>c.url.pathname==='/rest/v1/'+t)));
 }
});
test('Audits API checks fail on missing setup, foreign parents, malformed replies, server failure and anonymous visibility',async()=>{
 for(const options of[{missing:true},{foreign:true},{badId:true},{foreignChild:true},{abort:true},{unknown500:true},{anonLeak:true},{invalidJson:true},{nullResult:true},{badReviewer:true}]){
  const h=harness(options),report=await h.run();assert.equal(report.status,'failed',JSON.stringify(options));assert.deepEqual(report.cleanup.remaining,[]);assert.ok(!JSON.stringify(report).includes(env.STAGING_TEST_PASSWORD));assert.ok(!h.calls.some(c=>['PATCH','DELETE','PUT'].includes(c.method)));
 }
});
