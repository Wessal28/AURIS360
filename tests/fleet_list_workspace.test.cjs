const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const current={companyId:'co-a',userId:'user-a',name:'Reviewer',role:'manager'};
const vehicles=[
  {id:'veh-1',company_id:'co-a',registration_number:'DXB-001',ref_number:'FLEET-1',name:'Site pickup',brand:'Toyota',model:'Hilux',vehicle_type:'Light vehicle',assigned_to_name:'Alice',location:'Main site',status:'active',updated_at:'2026-09-10T10:00:00Z'},
  {id:'veh-2',company_id:'co-a',registration_number:'DXB-002',name:'Delivery van',brand:'Ford',model:'Transit',vehicle_type:'Van',location:'Warehouse',status:'maintenance'},
  {id:'veh-3',company_id:'co-a',registration_number:'DXB-003',name:'Mobile crane',vehicle_type:'Plant',status:'out_of_service'},
  {id:'foreign',company_id:'co-b',registration_number:'SECRET',name:'Other company vehicle',status:'active'},
  {id:'unscoped',registration_number:'NONE',name:'Unscoped vehicle',status:'active'}
];
vehicles.forEach(row=>{row.is_vehicle=true;});
const sourceState=Object.fromEntries(['inspections','services','defects','audits','fuel','events'].map(name=>[name,{loaded:true}]));
const project=(api,rows,options,now)=>api.project(rows,current,{sourceState,...options},now);
const inspections=[{id:'monthly-1',company_id:'co-a',tool_id:'veh-1',inspection_type:'periodic',notes:'Fleet monthly check',inspection_date:'2026-08-01',next_inspection_date:'2026-08-31',overall_result:'pass'},{id:'monthly-2',company_id:'co-a',tool_id:'veh-2',inspection_type:'periodic',notes:'Fleet monthly check',inspection_date:'2026-08-20',next_inspection_date:'2026-09-19',overall_result:'pass'}];
const fuel=[{company_id:'co-a',vehicle_equipment:'DXB-001',quantity:40,unit:'litres',record_date:'2026-09-01'},{company_id:'co-a',vehicle_equipment:'DXB-001',quantity:12.5,unit:'litres',record_date:'2026-09-02'},{company_id:'co-a',vehicle_equipment:'DXB-002',quantity:8,unit:'litres',record_date:'2026-09-03'}];
const incidents=[{company_id:'co-a',event_type:'vehicle_incident',vehicle_reg:'DXB-001',description:'Mirror damaged'},{company_id:'co-a',event_type:'general_observation',description:'DXB-002 mentioned'}];
function runtime(){
  const identity={company:{id:'co-a'},profile:{id:'user-a',full_name:'Reviewer'},role:'manager'};let mounted,allowed=true,authenticated=true;
  const window={Date,navigator:{onLine:true},AurisPlatformServices:{ready:()=>true,auth:{isAuthenticated:()=>authenticated,current:()=>identity},rbac:{requireAccess:key=>{assert.equal(key,'fleet');if(!allowed)throw Error('Access denied');}}},AurisViewEngine:{mount:(host,data,options)=>{mounted={data,options};return mounted;}}};
  vm.runInNewContext(read('auris-fleet-list-workspace.js'),window);
  return {api:window.AurisFleetListWorkspace,identity,mounted:()=>mounted,deny:()=>{allowed=false;},signOut:()=>{authenticated=false;},window};
}
test('projection is tenant scoped and preserves vehicle, check, fuel and incident meaning',()=>{
  const r=runtime(),before=JSON.stringify(vehicles),data=project(r.api,vehicles,{inspections,fuel,incidents},new Date('2026-09-15T12:00:00Z'));
  assert.deepEqual(data.map(x=>x.id),['veh-1','veh-2','veh-3']);assert.equal(data[0].reference,'DXB-001');assert.equal(data[0].check,'Overdue');assert.equal(data[0].fuel_total,52.5);assert.equal(data[0].fuel_entries,2);assert.equal(data[0].incidents,1);assert.equal(data[1].check,'Scheduled');assert.equal(data[2].check,'Never monthly checked');assert.equal(JSON.stringify(vehicles),before);
});
test('fleet filters combine search, status and check state',()=>{
  const r=runtime(),select=filters=>project(r.api,vehicles,{filters,inspections,fuel,incidents},new Date('2026-09-15T12:00:00Z')).map(x=>x.id);
  assert.deepEqual(select({status:'maintenance'}),['veh-2']);assert.deepEqual(select({check:'overdue'}),['veh-1']);assert.deepEqual(select({check:'due_soon'}),['veh-2']);assert.deepEqual(select({check:'with_incidents'}),['veh-1']);assert.deepEqual(select({search:'hilux',status:'active'}),['veh-1']);
});
test('unknown vehicle status remains visible without unsafe relabelling',()=>{const r=runtime(),data=r.api.project([{id:'x',is_vehicle:true,company_id:'co-a',registration_number:'X',status:'awaiting_service'}],current,{});assert.equal(data.length,1);assert.equal(data[0].status,'awaiting service');});
test('a recent failed check stays restricted until a later authorised release',()=>{
  const r=runtime(),failed=[{id:'failed',company_id:'co-a',tool_id:'veh-1',inspection_type:'periodic',notes:'Fleet monthly check',inspection_date:'2026-10-12',next_inspection_date:'2026-11-11',created_at:'2026-10-12T08:00:00Z',overall_result:'fail'}];
  const before=project(r.api,vehicles,{inspections:failed},new Date('2026-10-12T12:00:00Z'))[0];
  assert.equal(before.check,'Scheduled');assert.equal(before.check_result,'Fail');assert.equal(before.status,'Restricted - failed check');
  const released=project(r.api,vehicles,{inspections:failed,services:[{company_id:'co-a',equipment_id:'veh-1',release_status:'released',updated_at:'2026-10-12T10:00:00Z'}]},new Date('2026-10-12T12:00:00Z'))[0];
  assert.equal(released.status,'Active');
});
test('a completed service exposes its next due date and overdue attention',()=>{
  const r=runtime(),data=project(r.api,[vehicles[0]],{services:[{company_id:'co-a',equipment_id:'veh-1',status:'completed',completed_date:'2026-09-01',next_due_date:'2026-10-01'}]},new Date('2026-10-12T12:00:00Z'));
  assert.equal(data[0].next_service,'2026-10-01');assert.equal(data[0].service_attention,'Overdue');
});
test('meter due, recorded fuel efficiency and later incidents create review attention without inventing data',()=>{
  const r=runtime(),rows=[vehicles[0]],history=[{id:'monthly',company_id:'co-a',tool_id:'veh-1',inspection_type:'periodic',notes:'Fleet monthly check',inspection_date:'2026-10-01',next_inspection_date:'2026-10-31',overall_result:'pass'}];
  const fuelRows=[
    {company_id:'co-a',vehicle_equipment:'DXB-001',record_date:'2026-08-01',quantity:40,unit:'litres',meter_reading_start:1000,meter_reading_end:1500},
    {company_id:'co-a',vehicle_equipment:'DXB-001',record_date:'2026-08-15',quantity:40,unit:'litres',meter_reading_start:1500,meter_reading_end:2000},
    {company_id:'co-a',vehicle_equipment:'DXB-001',record_date:'2026-09-01',quantity:40,unit:'litres',meter_reading_start:2000,meter_reading_end:2500},
    {company_id:'co-a',vehicle_equipment:'DXB-001',record_date:'2026-10-10',quantity:100,unit:'litres',meter_reading_start:2500,meter_reading_end:3000}
  ];
  const data=project(r.api,rows,{inspections:history,fuel:fuelRows,services:[{company_id:'co-a',equipment_id:'veh-1',status:'completed',completed_date:'2026-09-01',next_due_meter:2900}],incidents:[{company_id:'co-a',event_type:'vehicle_incident',vehicle_reg:'DXB-001',incident_date:'2026-10-05'}]},new Date('2026-10-12T12:00:00Z'))[0];
  assert.equal(data.service_attention,'Meter unit review required');assert.equal(data.fuel_rate,null);assert.equal(data.fuel_attention,'Meter unit review required');assert.equal(data.incident_review,'Inspection review required');
  const sparse=project(r.api,rows,{fuel:[{company_id:'co-a',vehicle_equipment:'DXB-001',quantity:5}]},new Date('2026-10-12T12:00:00Z'))[0];
  assert.equal(sparse.fuel_rate,null);assert.equal(sparse.fuel_attention,'Meter unit review required');
});
test('shared fleet register exposes guarded open, check and edit actions',async()=>{
  const r=runtime(),calls=[];r.api.mount({},vehicles,{inspections,fuel,incidents,canEdit:true,openRecord:(id,c)=>calls.push(['open',id,c.companyId]),checkRecord:(id,c)=>calls.push(['check',id,c.companyId]),editRecord:(id,c)=>calls.push(['edit',id,c.companyId])});const m=r.mounted();assert.equal(m.options.moduleKey,'fleet-management');assert.deepEqual(Array.from(m.options.actions,x=>x.key),['open','check','edit']);assert.deepEqual(Array.from(m.options.actions,x=>x.icon),['ti-eye','ti-clipboard-check','ti-edit']);assert.ok(m.options.actions.every(action=>!action.href),'fleet actions must stay in the current app');await m.options.onAction('open',m.data[0]);await m.options.onAction('check',m.data[0]);await m.options.onAction('edit',m.data[0]);assert.deepEqual(calls,[['open','veh-1','co-a'],['check','veh-1','co-a'],['edit','veh-1','co-a']]);
  for(const change of [x=>x.identity.company.id='co-b',x=>x.identity.profile.id='other',x=>x.identity.role='viewer',x=>x.deny(),x=>x.signOut()]){const x=runtime();x.api.mount({},vehicles,{inspections,fuel,incidents,canEdit:true,openRecord:()=>assert.fail('stale action')});const view=x.mounted();change(x);await assert.rejects(view.options.onAction('open',view.data[0]),/changed|denied|Sign in/);}
});
test('release wiring publishes the fleet register before the core loader',()=>{const html=read('index.html'),core=read('auris-core.js');assert.ok(html.indexOf('auris-fleet-list-workspace.js?')<html.indexOf('auris-core.js?'));assert.ok(/apiModel\.mount\(host,fleetVehicles/.test(core),'Fleet renderer delegates to the shared list workspace');assert.match(read('sw-assets.js'),/auris-fleet-list-workspace\.js/);assert.match(read('scripts/verify-production-smoke.cjs'),/auris-fleet-list-workspace\.js/);assert.match(read('scripts/verify-staging-acceptance.cjs'),/auris-fleet-list-workspace\.js/);assert.doesNotMatch(read('auris-fleet-list-workspace.js'),/\bfetch\(|\bapi\.request\(|\bPOST|\bPATCH|\bDELETE/);});
test('vehicle details open servicing and editing inside the current app',()=>{const core=read('auris-core.js');const records=read('auris-fleet-records.js');assert.match(records,/data-fleet-add-service/);assert.match(records,/data-fleet-edit/);assert.match(records,/fleetOpenVehicleForm\(row.id\)/);assert.doesNotMatch(core,/Add servicing record in new window|Edit vehicle in new window/);});
