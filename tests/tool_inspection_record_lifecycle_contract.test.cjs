const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
const core=fs.readFileSync(path.join(root,'auris-core.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const sql=fs.readFileSync(path.join(root,'supabase','migrations','20260911030000_tool_inspection_record_lifecycle.sql'),'utf8');

test('equipment inspection register exposes active, archived and all record views',()=>{
  assert.match(html,/id="tools-insp-status-filter"/);
  assert.match(html,/value="active">Active records/);
  assert.match(html,/value="archived">Archived records/);
  assert.match(core,/statusMatches=status==='all'\|\|recordStatus===status/);
});

test('inspection removal follows archive-first lifecycle',()=>{
  assert.match(core,/async function toolsArchiveInspection\(id\)/);
  assert.match(core,/archive_reason:String\(reason\)\.trim\(\)/);
  assert.match(core,/async function toolsDeleteInspectionPermanently\(id\)/);
  assert.match(core,/Archive the inspection before permanently deleting it/);
  assert.match(core,/appConfirmDelete\('archived equipment inspection'/);
  assert.match(core,/status=eq\.archived/);
});

test('only administrator roles receive permanent-delete UI access',()=>{
  const helper=core.match(/function toolsCanPermanentlyDeleteInspection\(\)\{[\s\S]*?\n\}/)?.[0]||'';
  assert.match(helper,/sephs_admin/);
  assert.match(helper,/company_admin/);
  assert.doesNotMatch(helper,/supervisor|auditor|inspector/);
});

test('Tools due reads exclude archives while Fleet monthly freshness and retained restriction evidence stay independent',()=>{
  for(const [begin,end] of [
    ['async function toolsLoadRegister(', 'function toolsFilterRegister('],
    ['async function toolsOpenEquipmentDetailLegacy(', 'function toolsNew('],
    ['async function toolsLoadLiftingAccessories(', 'function toolsMiniMetric('],
    ['async function toolsLoadRCD(', 'function toolsRCDPrintShell('],
    ['async function toolsLoadVehicles(', 'function toolsNewVehicle(']
  ]){
    const start=core.indexOf(begin),finish=core.indexOf(end,start);assert.equal(start>=0&&finish>start,true,begin);
    assert.equal(/\/tool_inspections\?[^\n]*status=eq\.active/.test(core.slice(start,finish)),true,begin+' retains its active-only operational inspection read');
  }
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
