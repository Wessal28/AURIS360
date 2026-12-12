const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
function picker(){
 const state={companyId:'a',userId:'u',role:'manager'},started=[],messages=[],nodes={},events={},trigger={isConnected:true,focus(){this.focused=true;}},host={isConnected:true,innerHTML:'',querySelector:key=>nodes[key],querySelectorAll:()=>Object.values(nodes),addEventListener:(key,fn)=>events[key]=fn,remove(){this.isConnected=false;}};
 function node(){return {value:'',disabled:false,options:[],events:{},replaceChildren(o){this.options=[o];this.value='';},add(o){this.options.push(o);},focus(){this.focused=true;},addEventListener(key,fn){this.events[key]=fn;}};}
 for(const key of ['input','select','[role="status"]','[data-picker-start]','[data-picker-close]','[data-picker-cancel]'])nodes[key]=node();
 const c={document:{activeElement:trigger,getElementById:()=>null,createElement:()=>host,body:{appendChild(){}}},toolsAllData:[{id:'1',company_id:'a',ref_number:'EQ-1',name:'Same drill',status:'active'},{id:'2',company_id:'a',ref_number:'EQ-2',name:'Same drill',status:'out_of_service'},{id:'foreign',company_id:'b',name:'Same drill'},{id:'vehicle',company_id:'a',is_vehicle:true,name:'Car'}],Option:function(label,value){this.label=label;this.value=value;},AurisToolsListWorkspace:{session:()=>({...state}),assertSession:current=>{if(JSON.stringify(current)!==JSON.stringify(state))throw Error('Session changed');}},toolsStartInspection:async(id,tab)=>{started.push([id,tab]);return true;},toast:(m)=>messages.push(m)};c.window=c;vm.createContext(c);vm.runInContext(read('equipment-inspection-picker.js'),c);return {c,state,started,messages,nodes,host,trigger,events};
}
test('search displays authorised identities and statuses, never chooses an ambiguous typed name',async()=>{
 const r=picker(),before=JSON.stringify(r.c.toolsAllData);r.c.toolsNewInspection();assert.equal(r.nodes.select.options.length,3);assert.match(r.nodes.select.options[2].label,/EQ-2.*out_of_service/);r.nodes.input.value='Same drill';r.nodes.input.events.input();assert.equal(r.nodes.select.options.length,3);assert.equal(r.nodes['[data-picker-start]'].disabled,true);await r.nodes['[data-picker-start]'].events.click();assert.equal(r.started.length,0);r.nodes.select.value='2';r.nodes.select.events.change();await r.nodes['[data-picker-start]'].events.click();assert.deepEqual(r.started,[['2','inspection']]);assert.equal(r.host.isConnected,false);assert.equal(r.trigger.focused,true);assert.equal(JSON.stringify(r.c.toolsAllData),before);
});
test('cancel, escape and stale account context never start an inspection',async()=>{
 for(const action of ['cancel','escape','companyId','userId','role']){const r=picker();r.c.toolsNewInspection();r.nodes.select.value='1';if(action==='cancel')r.nodes['[data-picker-cancel]'].events.click();else if(action==='escape')r.events.keydown({key:'Escape',preventDefault(){}});else{r.state[action]='changed';await r.nodes['[data-picker-start]'].events.click();assert.match(r.messages[0],/Session changed/);}assert.equal(r.started.length,0);assert.equal(r.host.isConnected,false);}
});
test('failed start retains the exact selection and does not report a successful opening',async()=>{const r=picker();r.c.toolsStartInspection=async()=>false;r.c.toolsNewInspection();r.nodes.select.value='2';await r.nodes['[data-picker-start]'].events.click();assert.equal(r.host.isConnected,true);assert.equal(r.nodes.select.value,'2');assert.equal(r.nodes['[data-picker-start]'].disabled,false);});
test('actual readiness summary distinguishes blockers and unavailable evidence without approving issue',async t=>{
 const{runtime,ids}=require('./helpers/tools_review_runtime.cjs');
 for(const kind of['ready','failed','unavailable']){
  const h=runtime({inspection:{overall_result:kind==='failed'?'fail':'pass',next_inspection_date:'2100-01-01'},api:async(path,request,next)=>{if(kind==='unavailable'&&path.startsWith('/equipment_assurance_profiles?'))throw Error('Fictional unavailable assurance');return next(path,request);}});t.after(()=>h.dispose());
  assert.equal(h.c.teuReadinessSummary(ids.equipment).label,'Readiness unavailable');await h.load();const summary=h.c.teuReadinessSummary(ids.equipment);
  assert.equal(summary.label,kind==='ready'?'No loaded readiness blockers':kind==='failed'?'Blocked for use':'Readiness unavailable');assert.equal(Object.hasOwn(summary,'ready'),false);
  if(kind==='failed')assert.match(summary.reason,/failure|failed/i);assert.equal(h.requests.some(r=>['POST','PATCH','DELETE'].includes(r.request.m)),false);
 }
});
test('duplicate creation controls were equivalent and retain one contextual action per workflow',()=>{const s=read('tools-equipment-upgrade.js'),handlers=read('auris-module-event-handlers-batch-3.js');assert.match(s,/maintenance-release.*open:function\(\)\{return teuOpenMaintenance\(\);\}/);assert.match(s,/defects-quarantine.*open:function\(\)\{return teuOpenDefect\(\);\}/);assert.match(handlers,/"d0068"[\s\S]*?teuOpenMaintenance\(\)/);assert.match(handlers,/"d0070"[\s\S]*?teuOpenDefect\(\)/);assert.match(s,/!\[[^\]]*'maintenance-release'[^\]]*'pre-use-inspection'[^\]]*\]\.includes\(M\.route\)/);assert.match(s,/data-auris-module-onclick="d0068"/);assert.match(s,/data-auris-module-onclick="d0070"/);});

test('inspection start scopes fallback lookup to exact company and rejects a late account change',async()=>{
 const{runtime,ids}=require('./helpers/tools_review_runtime.cjs');
 for(const change of['foreign','company','late-role','none']){
  let h,checking=false;h=runtime({api:async(path,request,next)=>{const rows=await next(path,request);if(checking&&path.startsWith('/tools_register?')&&new URL(path,'https://example.test').searchParams.get('id')==='eq.'+ids.equipment){if(change==='company')h.state.companyId='other-company';if(change==='late-role')h.state.role='employee';if(change==='foreign')rows[0].company_id='other-company';}return rows;}});
  try{await h.load();checking=true;assert.equal(await h.c.toolsStartInspection(ids.equipment),change==='none');const lookup=h.requests.findLast(r=>r.path.startsWith('/tools_register?')&&r.path.includes('id=eq.'));assert.match(lookup.path,/company_id=eq.company-a/);assert.equal(h.get('#tools-insp-form').style.display==='block',change==='none');assert.equal(h.requests.some(r=>['POST','PATCH','DELETE'].includes(r.request.m)),false);}finally{h.dispose();}
 }
});
