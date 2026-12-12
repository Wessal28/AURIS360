const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {runtime}=require('./helpers/audit_review_runtime.cjs');
const core=fs.readFileSync('auris-core.js','utf8'),workspace=fs.readFileSync('auris-work-schedule-workspace.js','utf8'),workId='a2700000-0000-4000-8000-000000000044';
const until=async predicate=>{for(let i=0;!predicate()&&i<100;i++)await Promise.resolve();assert.equal(predicate(),true,'The actual Work return must reach its awaited record boundary');};
function harness(options={}){
 const h=runtime(),c=h.c,start=workspace.indexOf('/* Work Schedule register and read-only record windows. */'),end=workspace.indexOf('})(typeof window',start),ending=workspace.indexOf(';',end)+1;
 assert.equal(start>=0&&end>start&&ending>end,true);vm.runInContext(workspace.slice(start,ending),c);
 const from=core.indexOf('function wsRecordReturnMatches(kind){'),to=core.indexOf('async function wsFormOpenReference(',from);assert.equal(from>=0&&to>from,true);vm.runInContext(core.slice(from,to),c);
 const page=h.doc.getElementById('page-workschedule');page.innerHTML='<section id="ws-detail-view"><div id="ws-act-siteinsp"><button>Start site inspection</button><button data-ws-browse="site">Browse register</button></div><div id="ws-act-prestart"><button>Start pre-start checklist</button><button data-ws-browse="prestart">Browse register</button></div></section>';
 const current=c.AurisWorkScheduleWorkspace.session(),context={kind:options.kind||'site',workOrderId:workId,companyId:current.companyId,current,mode:options.mode||'manage',register:null,form:null};c.wsRecordReturnContext=context;c.wsLinkedNavigationGeneration=0;c.wsCurrentId=workId;let resolve,opens=0;
 c.wsRecordWindow=(id,mode)=>{assert.equal(id,workId);assert.equal(mode,context.mode==='manage'?'manage':context.mode==='edit'?'edit':'view');opens++;return new Promise(done=>resolve=done);};c.toastActionError=(_action,_module,error)=>h.messages.push([error.message,false]);h.doc.activeElement=h.doc.body;
 return {...h,context,page,opens:()=>opens,ready:()=>!!resolve,resolve:value=>resolve(value),target:()=>page.querySelector('#'+(context.kind==='site'?'ws-act-siteinsp':'ws-act-prestart')+' button:not([data-ws-browse])')};
}

test('the actual settled Audits Work return focuses its connected primary origin after the exact Manage opens',async()=>{
 for(const kind of ['site','prestart']){const h=harness({kind});try{const old=h.target();assert.equal(h.c.wsReturnToWork(kind),true);await until(h.ready);assert.equal(h.doc.activeElement===h.doc.body,true);old.parentElement.innerHTML='<button>Current primary origin</button><button data-ws-browse="'+kind+'">Browse register</button>';assert.equal(old.isConnected,false);h.resolve(true);await h.c.wsReturnPending;assert.equal(h.c.wsCurrentId,workId);assert.equal(h.doc.activeElement===h.target(),true);assert.equal(h.doc.activeElement.isConnected,true);assert.equal(h.opens(),1);assert.equal(h.requests.length,0);}finally{h.dispose();}}
});
test('an unconfirmed Work open and non-Audits or non-Manage returns do not force focus',async()=>{
 for(const options of [{opened:false},{kind:'tbt'},{mode:'view'},{mode:'edit'}]){const h=harness(options);try{assert.equal(h.c.wsReturnToWork(options.kind||'site'),true);await until(h.ready);h.resolve(options.opened!==false);await h.c.wsReturnPending;assert.equal(h.doc.activeElement===h.doc.body,true,JSON.stringify(options));assert.equal(h.requests.length,0);}finally{h.dispose();}}
});
test('late Work return cannot focus after a changed tenant, actor, role, access, navigation, page or exact Work ID',async()=>{
 for(const change of ['company','actor','role','access','generation','page','work-id','hidden','disabled','detached']){const h=harness();try{h.c.wsReturnToWork('site');await until(h.ready);if(change==='company')h.state.companyId='company-b';if(change==='actor')h.state.userId='other-actor';if(change==='role')h.state.role='employee';if(change==='access')h.state.blocked.add('workschedule.view');if(change==='generation')h.c.wsLinkedNavigationGeneration++;if(change==='page')h.page.classList.remove('active');if(change==='work-id')h.c.wsCurrentId='other-work';if(change==='hidden')h.target().style.display='none';if(change==='disabled')h.target().disabled=true;if(change==='detached')h.target().remove();h.resolve(true);await h.c.wsReturnPending;assert.equal(h.doc.activeElement===h.doc.body,true,change);assert.equal(h.requests.length,0,change);}finally{h.dispose();}}
});
test('a repeated contextual Back request shares the current return and opens one saved Work order',async t=>{
 const h=harness();t.after(()=>h.dispose());assert.equal(h.c.wsReturnToWork('site'),true);const pending=h.c.wsReturnPending;assert.equal(h.c.wsReturnToWork('site'),true);assert.equal(h.c.wsReturnPending===pending,true);await until(h.ready);h.resolve(true);await pending;assert.equal(h.opens(),1);assert.equal(h.doc.activeElement===h.target(),true);
});
