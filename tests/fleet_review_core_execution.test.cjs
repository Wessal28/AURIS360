const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {runtime,savedInspection,inspectionId}=require('./helpers/fleet_review_runtime.cjs');
const vehicleId='f2400000-0000-4000-8000-000000000010',serviceId='f2400000-0000-4000-8000-000000000020';
const writes=h=>h.requests.filter(call=>['POST','PATCH'].includes(call.request.m));
const setup=(t,options={})=>{const h=runtime(options);t.after(()=>h.dispose());return h;};
const vehicleForm=h=>h.doc.getElementById('fleet-vehicle-modal');
const saveVehicle=h=>vehicleForm(h).querySelector('.fleet-vehicle-save').trigger('click');
test('real module runtime loader context enters Fleet while actual refresh tickets remain bound and stale tickets reject',async t=>{
  const h=setup(t,{realLoad:true}),manifest={key:'fleet',name:'Fleet Management',loader:'loadFleet',dependencies:[]};let entry;
  h.c.AurisModuleRegistry={get:key=>key==='fleet'?manifest:null,missingDependencies:()=>[]};vm.runInContext(fs.readFileSync('auris-module-runtime.js','utf8'),h.c);
  h.c.AurisModuleRuntime.register('fleet',{beforeEnter:context=>entry=context});
  const result=await h.c.AurisModuleRuntime.activate('fleet');assert.equal(result.ok,true);assert.equal(entry.key,'fleet');assert.equal(entry.services===h.c.AurisPlatformServices,true);assert.equal(h.c.fleetSourceState.vehicles.loaded,true);assert.equal(h.c.fleetVehicles.length,1);
  const ticket=h.c.AurisFleetRecords.beginIntent();assert.equal(await h.c.loadFleet(ticket),true);assert.equal(h.c.AurisFleetRecords.assertIntent(ticket)===ticket,true,'A write refresh must retain its supplied exact ticket');
  const stale=h.c.AurisFleetRecords.beginIntent();h.c.AurisFleetRecords.invalidate();const reads=h.requests.length;await assert.rejects(h.c.loadFleet(stale),/changed|replaced/);assert.equal(h.requests.length,reads);
  await assert.rejects(h.c.loadFleet({revision:1,navigation:0,section:'vehicles'}),/refresh context is invalid/);assert.equal(h.requests.length,reads);
});
test('duplicate New cannot destroy the current unsaved monthly host or its entered answers',t=>{
  const h=setup(t);h.open();h.fill();const host=h.modal(),entered=h.entries();assert.throws(()=>h.open(),/Close the current Fleet editor/);
  assert.equal(h.modal()===host,true);assert.equal(host.isConnected,true);assert.deepEqual(h.entries(),entered);assert.equal(writes(h).length,0);
});
test('saved inspection Cancel restores its connected Edit opener when Chrome blurs the disabled button during the read',async t=>{
  let blur=false,blurred=false,opener;const h=setup(t,{api:async(path,request,next)=>{
    if(blur&&!blurred&&path.startsWith('/tool_inspections?')&&new URL(path,'https://example.test').searchParams.get('id')==='eq.'+inspectionId){assert.equal(opener.disabled,true);h.doc.activeElement=h.doc.body;blurred=true;}
    return next(path,request);
  }});
  await h.view();const original=h.doc.getElementById('fleet-inspection-modal');original.querySelector('.r5-record-dialog').scrollTop=173;opener=original.querySelector('[data-fleet-edit]');opener.focus();blur=true;
  await h.edit();assert.equal(blurred,true);assert.ok(h.modal());await h.modal().querySelector('.fleet-check-close').trigger('click');h.flushFrames();
  const restored=h.doc.getElementById('fleet-inspection-modal'),edit=restored?.querySelector('[data-fleet-edit]');assert.equal(!!edit,true);assert.equal(opener!==edit,true);assert.equal(opener.isConnected,false);assert.equal(h.doc.activeElement===edit,true);assert.equal(edit.isConnected,true);assert.equal(restored.querySelector('.r5-record-dialog').scrollTop,173);assert.equal(writes(h).length,0);
});

test('Fleet load reads archived restriction history, reports unavailable sources honestly, and keeps exact tenant parents',async t=>{
  const h=setup(t,{realLoad:true,api:async(path,request,next)=>{
    if(path.startsWith('/equipment_defects?'))return null;
    if(path.startsWith('/events?'))return [{id:'foreign',company_id:'company-b'}];
    if(path.startsWith('/tool_inspections?'))return [savedInspection({status:'archived'}),savedInspection({id:'other',tool_id:'unrelated'})];
    return next(path,request);
  }});
  assert.equal(await h.c.loadFleet(),true);assert.equal(h.c.fleetInspections.length,1);assert.equal(h.c.fleetInspections[0].status,'archived');
  assert.equal(h.c.fleetSourceState.defects.loaded,false);assert.equal(h.c.fleetSourceState.events.loaded,false);assert.equal(h.c.fleetIncidents.length,0);
  assert.equal(h.requests.some(call=>call.path.includes('status=eq.active')),false);
  assert.match(h.doc.getElementById('fleet-source-status').textContent,/defects|events/);assert.match(h.doc.getElementById('fleet-inspection-list').textContent,/No active/);
});
test('newer Fleet load wins and an old response cannot overwrite its tenant or data',async t=>{
  let release,count=0;const h=setup(t,{realLoad:true,api:async(path,request,next)=>{
    if(path.startsWith('/tools_register?')&&++count===1)return new Promise(resolve=>release=()=>resolve([{...h.vehicle,name:'Old response'}]));
    return next(path,request);
  }});
  const old=h.c.loadFleet();assert.equal(await h.c.loadFleet(),true);release();assert.equal(await old,false);assert.equal(h.c.fleetVehicles[0].name,'Fictional vehicle');
});
test('independent KPI definitions use real monthly due dates and keep fuel units and zero estimates separate',t=>{
  const h=setup(t);h.c.fleetInspections=[savedInspection({inspection_date:'2020-01-01',next_inspection_date:'2020-01-31',overall_result:'fail'}),savedInspection({id:'preuse',inspection_type:'pre_use',inspection_date:'2026-11-30',overall_result:'pass'})];
  h.c.fleetDefects=[{id:'defect',company_id:'company-a',equipment_id:'vehicle-a',status:'quarantined'}];
  h.c.fleetFuel=[{id:'fuel1',company_id:'company-a',equipment_id:'vehicle-a',record_date:'2026-11-01',quantity:4,unit:'litres',carbon_kg:0},{id:'fuel2',company_id:'company-a',equipment_id:'vehicle-a',record_date:'2026-11-02',quantity:2,unit:'kg'},{id:'outside',company_id:'company-a',equipment_id:'vehicle-a',record_date:'2026-10-02',quantity:999,unit:'litres'}];
  h.c.fleetRender();assert.equal(h.doc.getElementById('fleet-m3active').textContent,'1');assert.equal(h.doc.getElementById('fleet-m3overdue').textContent,'1');
  assert.match(h.doc.getElementById('fleet-m3fuel').textContent,/4 litres/);assert.match(h.doc.getElementById('fleet-m3fuel').textContent,/2 kg/);assert.doesNotMatch(h.doc.getElementById('fleet-m3fuel').textContent,/999/);assert.equal(h.doc.getElementById('fleet-m3co2').textContent,'0');
  assert.match(h.doc.getElementById('fleet-m3active-note').textContent,/restrictions are separate/);
});
test('unrelated vehicle edits preserve the actual category, frequency, assignment and Fleet membership',async t=>{
  const h=setup(t,{vehicle:{id:vehicleId,category:'forklift',inspection_frequency:'weekly',assigned_to:'person-old',assigned_to_name:'Stores Team'}});
  h.c.fleetOpenVehicleForm(vehicleId);vehicleForm(h).querySelector('#fleet-v-notes').value='Only this note changes';await saveVehicle(h);
  const body=writes(h)[0].request.b;for(const key of ['category','inspection_frequency','assigned_to','assigned_to_name','is_vehicle'])assert.equal(Object.hasOwn(body,key),false,key);
  assert.equal(writes(h)[0].request.m,'PATCH');assert.equal(vehicleForm(h),null);
});
test('limited or denied loaded sources cannot establish a zero attention or fuel total',t=>{
  const h=setup(t);h.c.fleetSourceState.inspections={loaded:true,limited:true};h.c.fleetSourceState.fuel={loaded:true,denied:true};h.c.fleetRender();
  assert.equal(h.doc.getElementById('fleet-m3overdue').textContent,'Unavailable');assert.equal(h.doc.getElementById('fleet-m3fuel').textContent,'Unavailable');assert.equal(h.doc.getElementById('fleet-m3co2').textContent,'Unavailable');assert.match(h.doc.getElementById('fleet-source-status').textContent,/inspections.*fuel/);
});
test('same-ID wrong saved fields retain the receipt and a confirmation click never repeats the write',async t=>{
  let saved;const h=setup(t,{vehicle:{id:vehicleId},api:async(path,request,next)=>{
    if(request.m==='PATCH'){saved={...h.vehicle,...request.b,id:vehicleId};return [{...saved,name:'Wrong saved name'}];}
    if(saved&&path.startsWith('/tools_register?'))return [saved];return next(path,request);
  }});
  h.c.fleetOpenVehicleForm(vehicleId);await saveVehicle(h);assert.ok(vehicleForm(h));assert.equal(writes(h).length,1);assert.match(vehicleForm(h).textContent,/not confirmed|reference/i);
  await saveVehicle(h);assert.equal(writes(h).length,1);assert.equal(vehicleForm(h),null);
});
test('unknown vehicle creation outcome blocks a blind second POST and retains entered fields',async t=>{
  const h=setup(t,{api:async(path,request,next)=>request.m==='POST'?null:next(path,request)});h.c.fleetOpenVehicleForm(null);
  vehicleForm(h).querySelector('#fleet-v-name').value='Unsaved vehicle';vehicleForm(h).querySelector('#fleet-v-reg').value='FIC-NEW';await saveVehicle(h);
  assert.ok(vehicleForm(h));assert.equal(vehicleForm(h).querySelector('#fleet-v-name').value,'Unsaved vehicle');await saveVehicle(h);assert.equal(writes(h).length,1);assert.match(vehicleForm(h).textContent,/unknown|reference/i);
});
test('confirmed new vehicle ID survives refresh failure and the next click confirms by GET without another write',async t=>{
  let fail=true;const h=setup(t,{refresh:async()=>{if(fail)throw Error('Refresh unavailable');}});h.c.fleetOpenVehicleForm(null);vehicleForm(h).querySelector('#fleet-v-name').value='New';vehicleForm(h).querySelector('#fleet-v-reg').value='FIC-N';await saveVehicle(h);assert.ok(vehicleForm(h));
  fail=false;await saveVehicle(h);assert.deepEqual(writes(h).map(call=>call.request.m),['POST']);assert.equal(h.requests.some(call=>!call.request.m&&call.path.includes('id=eq.f2400000-0000-4000-8000-000000000002')),true);assert.equal(vehicleForm(h),null);
});
test('late vehicle save cannot refresh or claim success after actor/company/permission/section intent changes',async t=>{
  for(const change of ['company','actor','permission','section']){
    let release;const h=runtime({vehicle:{id:vehicleId},api:async(path,request,next)=>request.m==='PATCH'?new Promise(resolve=>release=()=>resolve([{...h.vehicle,...request.b}])):next(path,request)});
    h.c.fleetOpenVehicleForm(vehicleId);const pending=saveVehicle(h);if(change==='company')h.state.companyId='company-b';if(change==='actor')h.state.userId='user-b';if(change==='permission')h.state.blocked.add('fleet.edit');if(change==='section')h.c.fleetSwitchSection('inspections');release();await pending;
    assert.equal(h.events.some(event=>event.type==='refresh'),false);assert.equal(h.messages.some(([message])=>/Vehicle updated/.test(message)),false);h.dispose();
  }
});
function service(h){h.c.fleetServices=[{id:serviceId,company_id:'company-a',equipment_id:vehicleId,reference:'FIC-SVC',status:'in_progress',maintenance_type:'corrective'}];h.c.fleetOpenServiceRecord(vehicleId,serviceId);const host=h.doc.getElementById('fleet-service-record-modal');host.querySelector('#fleet-service-work').value='Fictional repair';host.querySelector('#fleet-service-completed').value='2026-11-23';host.querySelector('#fleet-service-evidence').value='Fictional test';host.querySelector('#fleet-service-authority').value='Fictional authority';return host;}
test('freshly recovered exact service data opens without a global cache fallback and rejects a wrong parent',t=>{
  const h=setup(t,{vehicle:{id:vehicleId}}),row={id:serviceId,company_id:'company-a',equipment_id:vehicleId,reference:'Freshly recovered service',status:'planned'};
  h.c.fleetServices=[];h.c.fleetOpenServiceRecord(vehicleId,serviceId,{vehicle:h.vehicle,service:row,origin:h.c.AurisFleetRecords.captureOrigin()});assert.equal(!!h.doc.getElementById('fleet-service-record-modal'),true);assert.match(h.doc.getElementById('fleet-service-record-modal').textContent,/Freshly recovered/);assert.equal(writes(h).length,0);
  const h2=setup(t,{vehicle:{id:vehicleId}});h2.c.fleetServices=[row];h2.c.fleetOpenServiceRecord(vehicleId,serviceId,{vehicle:h2.vehicle,service:{...row,equipment_id:'wrong-parent'}});assert.equal(h2.doc.getElementById('fleet-service-record-modal')===null,true);assert.equal(writes(h2).length,0);
});
test('service release confirmation is retained across failed activation without repeating the service PATCH',async t=>{
  let deny=true;const h=setup(t,{vehicle:{id:vehicleId},api:async(path,request,next)=>{if(path.startsWith('/tools_register?')&&request.m==='PATCH'&&deny)throw Object.assign(Error('Activation denied'),{status:403});return next(path,request);}});
  const host=service(h),release=host.querySelector('.fleet-service-release');await release.trigger('click');assert.equal(host.isConnected,true);assert.match(host.textContent,/Service release is saved/);deny=false;await release.trigger('click');
  assert.equal(writes(h).filter(call=>call.path.startsWith('/equipment_maintenance_events?')).length,1);assert.equal(writes(h).filter(call=>call.path.startsWith('/tools_register?')).length,2);assert.equal(host.isConnected,false);
});
test('ambiguous activation is confirmed by exact vehicle GET without repeating either committed PATCH',async t=>{
  const h=setup(t,{vehicle:{id:vehicleId},api:async(path,request,next)=>{if(path.startsWith('/tools_register?')&&request.m==='PATCH')throw Error('Response lost');if(path.startsWith('/tools_register?')&&!request.m)return [{...h.vehicle,status:'active'}];return next(path,request);}});
  const host=service(h),release=host.querySelector('.fleet-service-release');await release.trigger('click');await release.trigger('click');assert.equal(writes(h).length,2);assert.equal(host.isConnected,false);
});
test('missing or unresolved defect evidence prevents release without inferring a clear vehicle',async t=>{
  for(const result of [null,[{id:'unknown',company_id:'company-a',equipment_id:vehicleId,status:null}]]){
    const h=runtime({vehicle:{id:vehicleId},api:async(path,request,next)=>path.startsWith('/equipment_defects?')?result:next(path,request)});const host=service(h);await host.querySelector('.fleet-service-release').trigger('click');assert.equal(writes(h).length,0);assert.equal(host.isConnected,true);h.dispose();
  }
});
test('Log fuel awaits one guarded ESG initialization and selects the exact saved vehicle ID',async t=>{
  const seen=[];const h=setup(t,{vehicle:{id:vehicleId},esg:async options=>{seen.push(options.equipmentId);assert.equal(options.isCurrent(),true);return true;}});assert.equal(await h.c.fleetFuelNew(vehicleId),true);assert.deepEqual(seen,[vehicleId]);assert.equal(h.requests.length,0);
});
test('late fuel launch and initialization cannot reclaim a leave-return or changed permission context',async t=>{
  let release,called=0;const h=setup(t,{navigation:()=>new Promise(resolve=>release=resolve),esg:async()=>{called++;return true;}});const pending=h.c.fleetFuelNew();h.c.showPage.activeRequest={key:'new-esg-visit'};release({ok:true});assert.equal(await pending,false);assert.equal(called,0);
  let finish;const h2=setup(t,{esg:options=>new Promise(resolve=>finish=()=>resolve(options.isCurrent()))});const pending2=h2.c.fleetFuelNew();await new Promise(resolve=>setImmediate(resolve));h2.state.blocked.add('esg.create');finish();assert.equal(await pending2,false);
});
test('unknown monthly creation receipt blocks duplicate RPC and invalid calendar date never writes',async t=>{
  const h=setup(t,{rpc:async()=>null});h.open();h.fill();await h.save().trigger('click');await h.save().trigger('click');assert.equal(writes(h).length,1);assert.match(h.modal().textContent,/outcome is unknown/);
  const h2=setup(t);h2.open();h2.fill();h2.modal().querySelector('#fleet-check-date').value='2026-02-30';await h2.save().trigger('click');assert.equal(writes(h2).length,0);assert.match(h2.modal().textContent,/valid inspection date/);
});
test('Keep editing during an in-flight check stops its own busy state after settlement but never adopts or repeats the old response',async t=>{
  let release,discard=false;const h=setup(t,{rpc:()=>new Promise(resolve=>release=resolve),confirm:async()=>discard});h.open();h.fill();const host=h.modal(),entered=h.entries(),pending=h.save().trigger('click');
  await host.querySelector('.fleet-check-close').trigger('click');assert.equal(h.modal()===host,true);release(inspectionId);await pending;
  assert.deepEqual(h.entries(),entered);assert.equal(h.save().disabled,true);assert.match(host.textContent,/outcome.*uncertain|outcome.*unknown/i);assert.equal(h.requests.length,1);assert.equal(h.events.length,0);
  await h.save().trigger('click');assert.equal(h.requests.length,1);discard=true;await host.querySelector('.fleet-check-close').trigger('click');assert.equal(h.modal()===null,true);
});
test('existing frontend role gates remain distinct from the wider SQL allowlist',t=>{
  for(const role of ['employee','inspector','hse_manager','site_manager','auditor','hr']){const h=runtime();h.state.role=role;h.open();assert.equal(h.modal(),null);assert.equal(writes(h).length,0);h.dispose();}
  const h=setup(t);h.state.blocked.add('fleet.create');assert.throws(()=>h.open(),/access changed/);assert.equal(h.modal(),null);
});
