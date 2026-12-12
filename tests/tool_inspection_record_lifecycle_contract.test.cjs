const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {runtime,ids,inspection}=require('./helpers/tools_review_runtime.cjs');

const root=path.resolve(__dirname,'..');
const core=fs.readFileSync(path.join(root,'auris-core.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const sql=fs.readFileSync(path.join(root,'supabase','migrations','20260911030000_tool_inspection_record_lifecycle.sql'),'utf8');

test('equipment inspection register exposes active, archived and all record views',()=>{
  assert.match(html,/id="tools-insp-status-filter"/);
  assert.match(html,/value="active">Active records/);
  assert.match(html,/value="archived">Archived records/);
  assert.equal(/statusMatches=status==='all'\|\|recordStatus===status/.test(core),true);
});

test('inspection removal follows the actual archive-first lifecycle and retains exact source evidence',async()=>{
  const h=runtime({prompt:async()=> '  Fictional duplicate  '});try{await h.load();await h.c.teuSwitch('pre-use-inspection');await h.c.toolsDeleteInspectionPermanently(ids.inspection);assert.equal(h.requests.some(call=>call.request.m==='DELETE'),false);await h.c.toolsArchiveInspection(ids.inspection);const patch=h.requests.find(call=>call.request.m==='PATCH'&&call.path.startsWith('/tool_inspections?'));assert.equal(!!patch,true);assert.equal(patch.path.includes('id=eq.'+ids.inspection),true);assert.equal(patch.path.includes('company_id=eq.company-a'),true);assert.equal(patch.request.p,'return=representation');assert.equal(patch.request.b.status,'archived');assert.equal(patch.request.b.archive_reason,'Fictional duplicate');assert.equal(h.data.tool_inspections[0].id,ids.inspection);assert.equal(h.data.tool_inspections[0].tool_id,ids.equipment);assert.equal(h.c.toolsCurrentSection,'inspection');assert.equal(h.get('#tools-insp-list').textContent.includes(h.data.tools_register[0].name),false);h.get('#tools-insp-status-filter').value='archived';h.c.toolsRenderInspections();assert.equal(h.get('#tools-insp-list').textContent.includes(h.data.tools_register[0].name),true);}finally{h.dispose();}
});

test('administrator permanent deletion confirms the exact archived inspection and company',async()=>{
  const h=runtime({inspection:{status:'archived',archive_reason:'Fictional duplicate',archived_at:'2026-12-10T10:00:00Z'}});try{await h.load();await h.c.teuSwitch('pre-use-inspection');await h.c.toolsDeleteInspectionPermanently(ids.inspection);assert.equal(h.requests.some(call=>call.request.m==='DELETE'),false,'Manager is not a permanent-delete administrator');h.state.role='admin';await h.c.toolsDeleteInspectionPermanently(ids.inspection);const deleted=h.requests.find(call=>call.request.m==='DELETE');assert.equal(!!deleted,true);assert.equal(deleted.path.includes('id=eq.'+ids.inspection),true);assert.equal(deleted.path.includes('company_id=eq.company-a'),true);assert.equal(deleted.path.includes('status=eq.archived'),true);assert.equal(deleted.request.p,'return=representation');assert.equal(h.data.tool_inspections.length,0);}finally{h.dispose();}
});

test('only administrator roles receive permanent-delete UI access',()=>{
  const helper=core.match(/function toolsCanPermanentlyDeleteInspection\(\)\{[\s\S]*?\n\}/)?.[0]||'';
  assert.match(helper,/sephs_admin/);
  assert.match(helper,/company_admin/);
  assert.doesNotMatch(helper,/supervisor|auditor|inspector/);
});

test('Tools active display and archived failure evidence stay independent, alongside the unchanged Fleet monthly contract',async()=>{
  const activeCheck=inspection({inspection_date:'2026-12-10',next_inspection_date:'2027-01-10',overall_result:'pass'}),failedCheck=inspection({id:'f2600000-0000-4000-8000-000000000092',inspection_date:'2026-11-01',created_at:'2026-11-01T09:00:00Z',overall_result:'fail',status:'archived',archived_at:'2026-11-02T09:00:00Z',tools_failure_requires_release:true,tools_failure_recorded_at:'2026-11-01T09:00:00Z'}),h=runtime({data:{tool_inspections:[activeCheck,failedCheck]}});
  try{await h.load();assert.equal(h.c.toolsLastInspectionByTool[ids.equipment].id,activeCheck.id);assert.equal(h.c.toolsReadinessInspections.length,2);assert.match(h.c.teuReadinessSummary(ids.equipment).reason,/recorded inspection failure/i);const historyRequest=h.requests.find(call=>call.path.startsWith('/tool_inspections?select=*'));assert.equal(historyRequest.path.includes('status=eq.active'),false,'Readiness must retain archived failure evidence');h.data.tool_inspections=[failedCheck];await h.load();assert.equal(h.c.toolsInspectionState(h.c.toolsAllData[0],new Date()).key,'never');assert.match(h.c.teuReadinessSummary(ids.equipment).reason,/recorded inspection failure/i);}finally{h.dispose();}
  const start=core.indexOf('async function loadFleet('),finish=core.indexOf('function fleetRender(',start),loader=core.slice(start,finish);
  assert.equal(/read\('inspections','\/tool_inspections\?select=\*&order=/.test(loader),true,'Fleet loads all saved inspection evidence for restriction history');
  assert.equal(/status=eq\.active/.test(loader),false,'An archive filter must not discard unresolved Fleet failure evidence');
  const context={Date,Map,Set,Intl};context.window=context;vm.runInNewContext(fs.readFileSync(path.join(root,'auris-fleet-list-workspace.js'),'utf8'),context);
  const vehicle={id:'vehicle-a',company_id:'company-a',is_vehicle:true,status:'active'},monthly=(id,date,next,status,result)=>({id,company_id:'company-a',tool_id:'vehicle-a',inspection_type:'periodic',notes:'Fleet monthly check',inspection_date:date,next_inspection_date:next,status,overall_result:result,created_at:date+'T09:00:00Z'});
  const active=monthly('active-monthly','2026-12-01','2027-01-01','active','pass'),archived=monthly('newer-archived','2026-12-10','2027-01-09','archived','pass'),failure=monthly('archived-unreleased-failure','2026-11-01','2026-12-01','archived','fail');
  const options={inspections:[active,archived,failure],services:[],defects:[],audits:[],sourceState:Object.fromEntries(['inspections','services','defects','audits'].map(name=>[name,{loaded:true}])),now:new Date('2026-12-12T12:00:00Z')};
  const model=context.AurisFleetListWorkspace.describeVehicle(vehicle,options);assert.equal(model.monthly.id,active.id);assert.equal(model.freshness.dueDate,'2027-01-01');assert.equal(model.restriction.key,'restricted');assert.equal(model.restriction.sourceInspectionId,failure.id,'Archiving a failed inspection does not authorise release');
  const onlyArchived=context.AurisFleetListWorkspace.describeVehicle(vehicle,{...options,inspections:[archived,failure]});assert.equal(onlyArchived.monthly.record===null,true);assert.equal(onlyArchived.freshness.key,'never');assert.equal(onlyArchived.restriction.key,'restricted');
});

test('database policy restricts permanent deletion to archived records and administrators',()=>{
  assert.match(sql,/add column if not exists status text not null default 'active'/i);
  assert.match(sql,/add column if not exists archive_reason text/i);
  assert.match(sql,/drop policy if exists tenant_all on public\.tool_inspections/i);
  assert.match(sql,/create policy tool_inspections_admin_delete_archived[\s\S]*for delete[\s\S]*status='archived'/i);
  const deletePolicy=sql.match(/create policy tool_inspections_admin_delete_archived[\s\S]*?\n\);/i)?.[0]||'';
  assert.match(deletePolicy,/sephs_admin/);
  assert.match(deletePolicy,/company_admin/);
  assert.doesNotMatch(deletePolicy,/supervisor|auditor|inspector/);
});
