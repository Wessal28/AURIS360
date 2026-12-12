const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=fs.readFileSync('auris-core.js','utf8');
const start=core.indexOf('function assetPrintSaved('),end=core.indexOf('\nfunction printRegisterView(',start);
function harness(reports){const messages=[],c={window:reports,Promise,toast:message=>messages.push(message)};vm.createContext(c);vm.runInContext(core.slice(start,end),c);return {c,messages};}

test('saved asset printing invokes the exact builder synchronously while user activation is available',async()=>{
 const calls=[],h=harness({AurisFleetPrint:{service:(id,vehicle)=>{calls.push([id,vehicle]);return Promise.resolve('preview');}}});
 const result=h.c.assetPrintSaved('fleet','service','saved-service','saved-vehicle');
 assert.deepEqual(calls,[['saved-service','saved-vehicle']]);assert.equal(await result,'preview');assert.deepEqual(h.messages,[]);
});

test('saved asset printing reports unavailable builders and fresh read errors without falling back to screen content',async()=>{
 const h=harness({});assert.equal(await h.c.assetPrintSaved('tools','inspection','saved-inspection'),null);assert.match(h.messages[0],/loading/);
 h.c.window.AurisToolsPrint={inspection:async()=>{throw Error('The saved inspection is unavailable.');}};
 assert.equal(await h.c.assetPrintSaved('tools','inspection','saved-inspection'),null);assert.equal(h.messages.at(-1),'The saved inspection is unavailable.');
});

test('asset readers and lazy loaders route to the intended saved reports',()=>{
 const toolsRecords=fs.readFileSync('auris-tools-records.js','utf8');
 assert.ok(toolsRecords.includes('AurisToolsPrint?.inspection(row.id)'));
 assert.ok(toolsRecords.includes('AurisToolsPrint?.record(asset.id,ticket.context)'));
 assert.equal(/function fleetOpenInspectionRecord\(id\)\{return fleetInspectionRecordWindow\(id\);\}/.test(core),true,'Fleet inspection View delegates to the fresh saved-record route');
 assert.match(core,/assetPrintSaved\('fleet','service',service.id,vehicle.id\)/);
 const registry=fs.readFileSync('auris-module-registry.js','utf8'),index=fs.readFileSync('index.html','utf8');
 for(const key of ['tools','fleet']){
  const entry=registry.split('\n').find(line=>line.trim().startsWith(key+':{group:'));
  assert.match(entry,/module-report-preview.js/);assert.ok(entry.includes(key+'-print-reports.js'));assert.ok(index.includes('href="'+key+'-print-reports.js?'));
 }
 assert.match(index,/id="fleet-print-btn"[^\n]+Print preview \/ reports/);
});

test('Tools saved record print buttons use the exact fresh identity and reject a stale company',async()=>{
 const{runtime,ids}=require('./helpers/tools_review_runtime.cjs');
 for(const kind of['record','inspection']){
  const h=runtime(),calls=[];try{
   await h.load();h.c.AurisToolsPrint[kind]=id=>{calls.push(id);return Promise.resolve('saved preview');};
   if(kind==='inspection')await h.c.toolsInspectionRecordWindow(ids.inspection);else await h.c.toolsRecordWindow(ids.equipment,'view');
   const button=h.get('[data-equipment-print]');assert.equal(!!button,true);await button.trigger('click');assert.deepEqual(calls,[kind==='inspection'?ids.inspection:ids.equipment]);
   h.state.companyId='another-company';await assert.rejects(button.trigger('click'),/company|account|changed/i);assert.equal(calls.length,1);assert.equal(h.requests.some(r=>['POST','PATCH','DELETE'].includes(r.request.m)),false);
  }finally{h.dispose();}
 }
});

test('Fleet saved inspection printing uses the guarded current drawer and exact saved inspection ID',async()=>{
 const {runtime,inspectionId}=require('./helpers/fleet_review_runtime.cjs'),h=runtime(),calls=[];
 try{
  h.c.AurisFleetPrint.inspection=id=>{calls.push(id);return Promise.resolve('saved preview');};
  await h.view();const host=h.doc.getElementById('fleet-inspection-modal'),button=host?.querySelector('[data-fleet-print]');assert.equal(!!button,true);
  await button.trigger('click');assert.deepEqual(calls,[inspectionId]);
  h.state.companyId='another-company';await assert.rejects(button.trigger('click'),/account|company|changed/i);assert.deepEqual(calls,[inspectionId],'A stale drawer cannot print another source context');
 }finally{h.dispose();}
});
