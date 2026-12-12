'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {verify}=require('../scripts/verify-ppe-review-staging.cjs');
const COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',USER='11111111-1111-4111-8111-111111111111';
const env={STAGING_APP_URL:'https://ppe-qa.vercel.app',STAGING_SUPABASE_URL:'https://beoutmqttgfyyzndcdxu.supabase.co',STAGING_SUPABASE_ANON_KEY:'sb_publishable_fictional',STAGING_TEST_EMAIL:'fictional@example.test',STAGING_TEST_PASSWORD:'fictional',VERCEL_AUTOMATION_BYPASS_SECRET:'fictional'};
function mock(options={}){
 const calls=[],response=(body,status=200)=>({ok:status>=200&&status<300,status,text:async()=>JSON.stringify(body)});
 const fetch=async(raw,request={})=>{
  const url=new URL(raw),method=request.method||'GET',body=request.body?JSON.parse(request.body):undefined;calls.push({url,method,body,headers:request.headers});
  assert.equal(request.redirect,'error');assert.ok(request.signal);
  if(url.pathname==='/api/runtime-config')return {ok:true,status:200,text:async()=> 'window.RUNTIME=Object.freeze('+JSON.stringify({environment:'preview',supabaseUrl:options.wrongRuntime?'https://iarfxjhahzbhncsaohbg.supabase.co':env.STAGING_SUPABASE_URL})+');'};
  if(url.pathname==='/auth/v1/token')return response({access_token:'fictional-token',user:{id:USER}});
  const table=url.pathname.replace('/rest/v1/','');
  if(table==='profiles'){assert.equal(method,'GET');return response([{id:USER,company_id:COMPANY,status:'active',role:options.wrongRole?'employee':'admin',companies:{id:COMPANY,name:options.wrongTenant?'Other tenant':'AURIS360 Staging Test'}}]);}
  if(table==='rpc/record_ppe_stock_movement'){
   assert.equal(method,'POST');assert.equal(body.p_ppe_id,null);assert.equal(body.p_quantity_delta,0);assert.equal(body.p_company_id,COMPANY);assert.deepEqual(Object.keys(body).sort(),['p_company_id','p_movement_type','p_ppe_id','p_quantity_delta','p_reason','p_source_reference']);
   if(!request.headers.Authorization)return response({code:'42501'},401);
   if(options.probeFault==='abort')throw Error('Fictional abort');
   if(options.probeFault==='accepted')return response({movement_id:'unexpected',available:1,total:1});
   if(options.probeFault)return response({code:options.probeFault},options.probeStatus||500);
   return response({code:'22023'},400);
  }
  assert.ok(['ppe_catalogue','ppe_issuance','ppe_inspections','ppe_replacements','ppe_stock_movements'].includes(table));assert.equal(method,'GET','No persistent PPE mutation is permitted');assert.equal(url.searchParams.get('company_id'),'eq.'+COMPANY);
  if(options.missing===table)return response({code:'PGRST205'},404);
  if(!request.headers.Authorization)return response(options.anonLeak?[{id:USER}]:[]);
  return response(options.populated?[{id:USER,company_id:options.foreign?'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb':COMPANY}]:[]);
 };
 return {calls,fetch};
}
async function run(options){const h=mock(options);return{h,report:await verify({env,fetch:h.fetch,reportPath:''})};}
test('actual PPE runner accepts exact staging metadata and invalid probes with zero persistent fixtures',async()=>{for(const populated of [false,true]){const{h,report}=await run({populated});assert.equal(report.status,'passed_with_limitations',report.error);assert.equal(report.checks.length,14);assert.deepEqual(report.cleanup,{status:'not_required',remaining:[]});assert.equal(h.calls.filter(c=>c.method!=='GET'&&c.url.pathname.startsWith('/rest/v1/')&&!c.url.pathname.startsWith('/rest/v1/rpc/')).length,0);assert.equal(h.calls.filter(c=>c.url.pathname==='/rest/v1/rpc/record_ppe_stock_movement').length,2);assert.ok(!JSON.stringify(report).includes(COMPANY));}});
test('production configuration and wrong runtime/tenant/role abort before any stock probe',async()=>{for(const options of [{wrongRuntime:true},{wrongTenant:true},{wrongRole:true}]){const{h,report}=await run(options);assert.equal(report.status,'failed');assert.equal(h.calls.filter(c=>c.url.pathname.includes('/rpc/')).length,0);}const report=await verify({env:{...env,STAGING_SUPABASE_URL:'https://iarfxjhahzbhncsaohbg.supabase.co'},reportPath:'',fetch:async()=>assert.fail('No request allowed')});assert.equal(report.status,'failed');});
test('missing ledger or foreign scope cannot be mistaken for an empty usable source',async()=>{for(const options of [{missing:'ppe_stock_movements'},{populated:true,foreign:true}]){const{report}=await run(options);assert.equal(report.status,'failed');}});
test('accepted invalid probe, serialization errors, wrong status and unconfirmed transport never satisfy denial',async()=>{for(const options of [{probeFault:'accepted'},{probeFault:'40001'},{probeFault:'PT409'},{probeFault:'P0001',probeStatus:400},{probeFault:'22023',probeStatus:500},{probeFault:'abort'}]){const{report}=await run(options);assert.equal(report.status,'failed',JSON.stringify(options));assert.match(report.error,/exact confirmed denial/);}});
test('anonymous visible rows fail acceptance and no cleanup privilege is attempted',async()=>{const{h,report}=await run({anonLeak:true});assert.equal(report.status,'failed');assert.match(report.error,/Anonymous PPE visibility/);assert.equal(h.calls.filter(c=>['PATCH','DELETE','PUT'].includes(c.method)).length,0);});
