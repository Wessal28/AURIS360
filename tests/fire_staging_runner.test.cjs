'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {verify}=require('../scripts/verify-fire-review-staging.cjs');
const COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',USER='11111111-1111-4111-8111-111111111111';
const env={STAGING_APP_URL:'https://fire-qa.vercel.app',STAGING_SUPABASE_URL:'https://beoutmqttgfyyzndcdxu.supabase.co',STAGING_SUPABASE_ANON_KEY:'sb_publishable_fictional',STAGING_TEST_EMAIL:'fictional@example.test',STAGING_TEST_PASSWORD:'fictional',VERCEL_AUTOMATION_BYPASS_SECRET:'fictional'};
function mock(options={}){
 const tables=Object.fromEntries(['fire_certificates','fire_equipment','fire_inspections','fire_inspection_findings','fire_layouts','fire_equipment_services','action_tracker'].map(name=>[name,[]])),calls=[];let revision=0,profiles=0,faulted=false;
 const existing={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',company_id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',layout_type:'fire',title:'Existing other company layout',markers:[],updated_at:'2026-01-01T00:00:00Z'};tables.fire_layouts.push(existing);
 const response=(body,status=200)=>({ok:status>=200&&status<300,status,text:async()=>JSON.stringify(body)}),clone=value=>JSON.parse(JSON.stringify(value));
 function matches(row,query,ignoreStamp=false){for(const [key,value]of query){if(['select','order','limit'].includes(key)||ignoreStamp&&key==='updated_at')continue;if(value.startsWith('eq.')&&String(row[key])!==value.slice(3))return false;if(value.startsWith('in.(')&&!value.slice(4,-1).split(',').includes(String(row[key])))return false;}return true;}
 const fetch=async(raw,request={})=>{
  const url=new URL(raw),method=request.method||'GET',body=request.body?JSON.parse(request.body):undefined;calls.push({url,method,body,headers:request.headers});assert.equal(request.redirect,'error');assert.ok(request.signal);
  if(url.pathname==='/api/runtime-config')return {ok:true,status:200,text:async()=> 'window.RUNTIME=Object.freeze('+JSON.stringify({environment:'preview',supabaseUrl:env.STAGING_SUPABASE_URL})+');'};
  if(url.pathname==='/auth/v1/token')return response({access_token:'fictional-token',user:{id:USER}});
  const table=url.pathname.replace('/rest/v1/','');
  if(table==='profiles'){assert.equal(method,'GET','No identity mutation');profiles++;const changed=options.changedCleanup&&profiles>1;return response([{id:USER,company_id:changed?'foreign':COMPANY,role:'admin',status:'active',companies:{id:changed?'foreign':COMPANY,name:options.wrongTenant?'Another tenant':'AURIS360 Staging Test'}}]);}
  assert.ok(tables[table],table+' must be an existing Fire data source; no storage/RPC fallback');
  if(table==='fire_equipment_services')assert.equal(method,'GET','Immutable audit events are never persisted by the REST runner');
  if(table==='action_tracker')assert.ok(['GET','DELETE'].includes(method),'Actions are created by the server finding trigger only');
  if(!request.headers.Authorization)return response([]);
  if(options.missingLayout&&table==='fire_layouts')return response({code:'PGRST205'},404);
  const rows=tables[table].filter(row=>matches(row,url.searchParams,options.acceptStaleLayout&&table==='fire_layouts'&&method==='PATCH'));
  if(method==='GET')return response(clone(rows));
  if(method==='POST'){
   assert.equal(body.company_id,COMPANY);assert.ok(body.id);const saved={...clone(body),created_at:'2026-12-12T00:00:00Z',updated_at:new Date(Date.UTC(2026,11,12)+ ++revision).toISOString()};
   if(table==='fire_inspections')saved.overall_result=body.overall_result||'pending';
   if(table==='fire_inspection_findings'&&body.action_required){assert.equal(body.action_id,undefined);saved.action_id=randomUUID();tables.action_tracker.push({id:saved.action_id,company_id:COMPANY,source_id:body.inspection_id,source_module:'inspection',source_type:'inspection',description:body.action_required,status:'open'});}
   if(options.changedMarker===table)saved.title='Unexpected changed title';tables[table].push(saved);return response([{...clone(saved),...(options.foreignConfirmation===table?{company_id:'foreign'}:{})}]);
  }
  if(method==='PATCH'){
   assert.equal(url.searchParams.get('company_id'),'eq.'+COMPANY);assert.ok(url.searchParams.get('id'));
   if(table==='fire_certificates'&&body.supersedes_certificate_id){
    if(options.denialFault&&!faulted){faulted=true;if(options.denialFault==='abort')throw Error('Aborted fictional transport');return response({code:options.denialFault},500);}
    if(body.supersedes_certificate_id===rows[0]?.id||!tables.fire_certificates.some(row=>row.id===body.supersedes_certificate_id))return response({code:'P0001'},400);
   }
   if(table==='fire_inspections'&&body.status==='closed'&&rows[0]?.overall_result==='pending')return response({code:'23514'},400);
   for(const row of rows){Object.assign(row,clone(body));row.updated_at=new Date(Date.UTC(2026,11,12)+ ++revision).toISOString();if(row.markers)row.markers=row.markers.map(marker=>Object.fromEntries(Object.entries(marker).sort()));}
   return response(clone(rows));
  }
  if(method==='DELETE'){
   assert.equal(url.searchParams.get('company_id'),'eq.'+COMPANY);
   if(table==='action_tracker'){assert.equal(url.searchParams.get('source_module'),'eq.inspection');assert.equal(url.searchParams.get('source_type'),'eq.inspection');assert.ok(url.searchParams.get('source_id'));assert.ok(url.searchParams.get('description'));assert.ok(!tables.fire_inspection_findings.some(f=>rows.some(a=>a.id===f.action_id)),'Delete findings before linked actions');}
   else{assert.ok(url.searchParams.get('id'));assert.ok([...url.searchParams.keys()].some(key=>['cert_number','serial_number','inspector_name','finding','title'].includes(key)),'Exact run marker must constrain cleanup');}
   tables[table]=tables[table].filter(row=>!rows.includes(row));return response(clone(rows));
  }
  assert.fail('Unexpected method '+method);
 };
 return {fetch,calls,tables,existing};
}
const run=async options=>{const h=mock(options);return {h,report:await verify({env,fetch:h.fetch,reportPath:''})};};
function clean(h){for(const [table,rows]of Object.entries(h.tables))assert.deepEqual(rows,table==='fire_layouts'?[h.existing]:[],table+' cleanup must retain only unrelated existing records');}
test('real Fire runner gates exact staging scope, verifies histories/findings/layout CAS and cleans only its own records',async()=>{
 const {h,report}=await run();assert.equal(report.status,'passed_with_limitations',report.error);assert.equal(report.cleanup.status,'pass');assert.ok(report.checks.some(c=>c.label.includes('layout create/read/CAS')));assert.ok(report.checks.some(c=>c.label.includes('Linked and empty')));clean(h);
 assert.equal(h.calls.filter(c=>c.url.pathname.includes('fire_equipment_services')&&c.method!=='GET').length,0);assert.equal(h.calls.filter(c=>c.url.pathname.includes('storage')||c.url.pathname.includes('fire_layout_symbols')).length,0);
});
test('wrong tenant blocks all domain writes before fixtures are registered',async()=>{const {h,report}=await run({wrongTenant:true});assert.equal(report.status,'failed');assert.equal(h.calls.filter(c=>c.url.pathname.includes('/rest/v1/')&&c.method!=='GET').length,0);clean(h);});
test('missing layout source and a foreign create confirmation fail with exact owned fixture cleanup',async()=>{for(const options of [{missingLayout:true},{foreignConfirmation:'fire_layouts'}]){const {h,report}=await run(options);assert.equal(report.status,'failed');assert.equal(report.cleanup.status,'pass',report.error);clean(h);}});
test('an accepted stale layout revision is a failure, never a successful CAS check',async()=>{const {h,report}=await run({acceptStaleLayout:true});assert.equal(report.status,'failed');assert.match(report.error,/stale layout update was not rejected/);assert.equal(report.cleanup.status,'pass');clean(h);});
test('serialization codes, arbitrary HTTP500 errors and unconfirmed transport failures cannot satisfy a denial gate',async()=>{for(const denialFault of ['40001','P0001','unreviewed','abort']){const {h,report}=await run({denialFault});assert.equal(report.status,'failed',denialFault);assert.match(report.error,/expected confirmed denial/);assert.equal(report.cleanup.status,'pass');clean(h);}});
test('identity change before cleanup blocks deletion and retains explicit remaining fixture IDs for review',async()=>{const {h,report}=await run({changedCleanup:true});assert.equal(report.status,'failed');assert.equal(report.cleanup.status,'failed');assert.ok(report.cleanup.remaining.length);assert.equal(h.calls.filter(c=>c.method==='DELETE').length,0);assert.ok(h.tables.fire_layouts.some(row=>row.id===h.existing.id));});
test('a changed saved marker cannot turn an undeleted generated ID into a false cleanup pass',async()=>{const {h,report}=await run({changedMarker:'fire_layouts'});assert.equal(report.status,'failed');assert.equal(report.cleanup.status,'failed');assert.ok(report.cleanup.remaining.some(row=>row.table==='fire_layouts'&&row.exact_filter.includes('title=eq.')));assert.ok(h.tables.fire_layouts.some(row=>row.title==='Unexpected changed title'));});
