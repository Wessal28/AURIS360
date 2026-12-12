'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const followup=fs.readFileSync('auris-esg-followup.js','utf8'),moduleSource=fs.readFileSync('auris-esg-module.js','utf8');
const entry=moduleSource.slice(moduleSource.indexOf('function esgFuelNew('),moduleSource.indexOf('\nfunction esgFuelEdit('));
function runtime(){
  const nodes=new Map(),calls=[];let company='co-a',current=true,read=async()=>[{id:'v1',company_id:'co-a',is_vehicle:true,name:'Vehicle one',registration_number:'AB12'}];
  class Element{constructor(){this.value='';this.hidden=false;this.style={display:'block'};this.options=[];this.textContent='';}replaceChildren(...options){this.options=options;this.value='';}add(option){this.options.push(option);}remove(){}}
  ['ff-vehicle','ff-equipment','ff-equipment-open','ff-date','ff-qty','ff-document-ref','esg-fuel-form3title','esg-fuel-form'].forEach(id=>nodes.set(id,new Element()));
  const context={console,URL,Blob,Option:class{constructor(text,value){this.text=text;this.value=value;}},document:{getElementById:id=>nodes.get(id)||null},ccid:()=>company,cf:()=>`&company_id=eq.${company}`,prof:{id:'user-a'},isMgr:()=>true,apiAllRows:async q=>{calls.push(q);return read();},esgResetForm:()=>{},esgLocalDate:()=> '2026-12-12',deepLinkRecordUrl:()=> '#vehicle'};
  vm.createContext(context);vm.runInContext(followup,context);
  context.esgInitFuelFactor=()=>{};
  context.esgShowForm=()=>{context.esgCaptureContext();nodes.get('esg-fuel-form').style.display='block';};
  vm.runInContext(entry,context);
  return {context,nodes,calls,setRead:fn=>read=fn,switchCompany:()=>company='co-b',stale:()=>current=false,options:equipmentId=>({equipmentId,isCurrent:()=>current})};
}
test('Fleet fuel entry loads once and selects the exact saved vehicle, independent of similar labels',async()=>{
  const r=runtime();r.setRead(async()=>[{id:'foreign',company_id:'co-b',is_vehicle:true,name:'Vehicle one',registration_number:'AB12'},{id:'v1',company_id:'co-a',is_vehicle:true,name:'Vehicle one',registration_number:'AB12'},{id:'v2',company_id:'co-a',is_vehicle:true,name:'Vehicle one',registration_number:'AB12'}]);
  assert.equal(await r.context.esgFuelNew(r.options('v1')),true);assert.equal(r.calls.length,1);assert.equal(r.nodes.get('ff-equipment').value,'v1');assert.equal(r.nodes.get('ff-vehicle').value,'AB12');assert.equal(r.nodes.get('ff-equipment-open').hidden,false);
});
test('Fleet entry refuses missing, foreign or nonvehicle identity without adopting text matches',async()=>{
  for(const row of [null,{id:'v1',company_id:'co-b',is_vehicle:true,name:'Matching name'},{id:'v1',company_id:'co-a',is_vehicle:false,name:'Matching name'}]){const r=runtime();r.setRead(async()=>row?[row]:[]);await assert.rejects(r.context.esgFuelNew(r.options('v1')),/unavailable in this company/);assert.equal(r.nodes.get('ff-equipment').value,'');}
});
test('leaving the Fleet fuel entry during an asset read cannot update the replacement form',async()=>{
  const r=runtime();let resolve;r.setRead(()=>new Promise(done=>resolve=done));const pending=r.context.esgFuelNew(r.options('v1'));r.stale();r.nodes.get('ff-equipment').value='replacement';resolve([{id:'v1',company_id:'co-a',is_vehicle:true,name:'Old vehicle'}]);assert.equal(await pending,false);assert.equal(r.nodes.get('ff-equipment').value,'replacement');
});
test('company change or a new ESG editor fences a pending asset response',async()=>{
  for(const change of [r=>r.switchCompany(),r=>r.context.esgCaptureContext()]){const r=runtime();let resolve;r.setRead(()=>new Promise(done=>resolve=done));const pending=r.context.esgFuelNew(r.options('v1'));change(r);r.nodes.get('ff-equipment').value='current';resolve([{id:'v1',company_id:'co-a',is_vehicle:true,name:'Old vehicle'}]);assert.equal(await pending,false);assert.equal(r.nodes.get('ff-equipment').value,'current');}
});
test('current Fleet asset errors are actionable while ordinary ESG entry keeps its manual path',async()=>{
  const r=runtime();r.setRead(async()=>{throw Error('Asset read unavailable');});await assert.rejects(r.context.esgFuelNew(r.options('v1')),/Asset read unavailable/);assert.equal(r.calls.length,1);
  assert.equal(await r.context.esgFuelNew(),false);assert.equal(r.nodes.get('esg-fuel-form').style.display,'block');assert.ok(r.nodes.get('ff-equipment').options.some(x=>/unavailable/.test(x.text)));
});
