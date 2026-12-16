const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=fs.readFileSync('auris-core.js','utf8'),editor=fs.readFileSync('auris-action-editor.js','utf8');
// Reuse the small DOM/history fixture, not its tests. It executes the actual
// router, navigation trail and module runtime used by the application.
const fixtureSource=fs.readFileSync('tests/navigation_trail.test.cjs','utf8').split('const settle=')[0],fixtureModule={exports:{}};
vm.runInNewContext(fixtureSource+'\nmodule.exports=runtime;', {require,module:fixtureModule,setImmediate,console});
function part(start,end){const at=core.indexOf(start),to=core.indexOf(end,at);assert(at>=0&&to>at);return core.slice(at,to);}
function runtime(){
 const h=fixtureModule.exports(),c=h.c,requests=[],messages=[],events={};h.visit('actions',true);
 c.document.removeEventListener=(type,handler)=>{if(events[type]===handler)delete events[type];};const add=c.document.addEventListener;c.document.addEventListener=(type,handler,...rest)=>{events[type]=handler;add(type,handler,...rest);};c.document.dispatchEvent=event=>events[event.type]?.(event);
 const Node=h.pages.actions.filter.constructor;
 function field(id,value,type='text'){const node=new Node('input');node.id=id;node.value=value;node.type=type;node.style={display:'block'};node.classList={toggle(){},add(){},remove(){}};node.isConnected=true;node.focus=()=>{c.document.activeElement=node;};h.pages.actions.appendChild(node);return node;}
 const title=field('mf-title','Saved title'),progress=field('mf-progress','25'),check=field('mf-req-verif','', 'checkbox'),form=field('map-form3view','');check.checked=true;form.style.display='block';
 const saved={id:'action-a',company_id:'company-a',action_ref:'MAP-CA-2026-001',title:'Saved title',status:'open',progress_pct:25,target_date:'2026-12-20',source_module:'meeting',source_id:'meeting-a',verification_status:'pending'};
 c.mapClosureControlIds=()=>[];c.navigator={onLine:true};c.api=async(path,options)=>{requests.push({path,options});return [saved];};c.mapAllData=[saved];c.mapSourceAdapter=()=>({key:'meeting',page:'people'});c.mapOpenExactSource=async(adapter,row,valid)=>{valid();return row.source_id==='meeting-a';};c.mapStatusLabel=v=>String(v||'').replace(/_/g,' ');c.mapEvidenceDraft=()=>false;c.mapUpdateProgress=v=>progress.value=String(v);c.mapEvidenceMount=()=>{};c.mapReadinessRender=()=>{};c.mapEditorRefresh=()=>{};c.toast=message=>messages.push(message);c.appConfirmAction=async()=>true;
 vm.runInContext(editor,c);c.mapEditorRefresh=()=>{};c.mapEvidenceDraft=()=>false;c.mapEvidenceMount=()=>{};c.mapUpdateProgress=v=>progress.value=String(v);c.mapEditorMessage=(message,error)=>messages.push({message,error});c.mapEditorInitial=c.mapEditorForm();c.mapEditorSession={record:()=>saved,assertCurrent(){const ctx=c.mapEditorContext();assert.equal(ctx.companyId,'company-a');assert.equal(ctx.userId,'user-a');assert.equal(ctx.role,'manager');}};
 vm.runInContext(part('var mapSourceNavigation=0;','function mapAudit('),c);
 return {...h,c,requests,messages,events,title,progress,check,form,saved,field};
}
test('discard before opening an origin restores saved fields and a live editor when contextual Back reuses the page',async()=>{
 const h=runtime(),session=h.c.mapEditorSession;let evidenceDirty=true,resets=0;h.c.mapEvidenceDraft=()=>evidenceDirty;h.c.mapEvidenceMount=record=>{assert.equal(record.id,'action-a');evidenceDirty=false;resets++;};h.pages.actions.setSection('Pending Verification','verify');h.pages.actions.filter.value='Guard actions';h.main.scrollTop=425;h.main.scrollLeft=55;h.title.value='DISCARDED unsaved title';h.progress.value='75';h.check.checked=false;
 assert.equal(h.c.mapEditorDirty(),true);assert.equal(await h.c.mapOpenSourceRecord('action-a'),true);assert.equal(h.active(),'people');assert.equal(h.title.value,'Saved title');assert.equal(h.progress.value,'25');assert.equal(h.check.checked,true);assert.equal(h.c.mapEditorSession,session);assert.equal(h.c.mapEditorDirty(),false);
 assert.equal(await h.c.AurisNavigationTrail.back(),true);assert.equal(h.active(),'actions');assert.equal(h.pages.actions.section,'Pending Verification');assert.equal(h.pages.actions.filter.value,'Guard actions');assert.equal(h.main.scrollTop,425);assert.equal(h.main.scrollLeft,55);assert.equal(h.form.style.display,'block');assert.equal(h.c.mapEditorSession,session);assert.equal(h.title.value,'Saved title');assert.equal(h.c.mapEditorDirty(),false);assert.equal(resets,1);assert.equal(evidenceDirty,false);assert.equal(h.requests.filter(r=>r.options).length,0);
});
test('Keep editing abandons source navigation without a transition, lost draft or history entry',async()=>{
 const h=runtime(),session=h.c.mapEditorSession;h.title.value='Retain this draft';let confirmed=0;h.c.appConfirmAction=async options=>{confirmed++;assert.equal(options.cancelText,'Keep editing');return false;};assert.equal(await h.c.mapOpenSourceRecord('action-a'),false);assert.equal(h.active(),'actions');assert.equal(h.title.value,'Retain this draft');assert.equal(h.c.mapEditorSession,session);assert.equal(h.c.mapEditorDirty(),true);assert.equal(confirmed,1);assert.equal(h.c.AurisNavigationTrail.diagnostics().depth,0);assert.equal(h.requests.filter(r=>r.options).length,0);
});
test('source opening rejects company changes and an abandoned route even if its module becomes active again',async()=>{
 const h=runtime();let resolve;h.c.api=()=>new Promise(done=>resolve=done);const opening=h.c.mapOpenSourceRecord('action-a');await h.c.showPage('people');await h.c.showPage('actions');resolve([h.saved]);assert.equal(await opening,false);assert.equal(h.active(),'actions');assert.equal(h.c.AurisNavigationTrail.diagnostics().modules.filter(x=>x==='people').length,1);
 const changed=runtime();changed.c.api=async()=>{changed.company('company-b');return [changed.saved];};await assert.rejects(()=>changed.c.mapOpenSourceRecord('action-a'),/account or company changed/);assert.equal(changed.active(),'actions');
});
test('exact source callbacks cannot continue after navigation away and back or a later source request',async()=>{
 const h=runtime();let release,opened=0;const first=h.c.mapSourceNavigate('people',h.c.mapSourceContext(),async valid=>{await new Promise(done=>release=done);valid();opened++;return true;});await new Promise(done=>setImmediate(done));h.events['auris:module-before-enter']({detail:{key:'actions'}});await h.c.showPage('actions');await h.c.showPage('people');release();assert.equal(await first,false);assert.equal(opened,0);
 const newer=runtime();let oldDone,accepted=0;const old=newer.c.mapSourceNavigate('people',newer.c.mapSourceContext(),async valid=>{await new Promise(done=>oldDone=done);valid();accepted++;return true;});await new Promise(done=>setImmediate(done));assert.equal(await newer.c.mapSourceNavigate('people',newer.c.mapSourceContext(),async valid=>{valid();accepted++;return true;}),true);oldDone();assert.equal(await old,false);assert.equal(accepted,1);
});
test('a trusted click during a pending source read cancels the old callback',async()=>{
 const h=runtime();let release,opened=0;const pending=h.c.mapSourceNavigate('people',h.c.mapSourceContext(),async valid=>{await new Promise(done=>release=done);valid();opened++;return true;});await new Promise(done=>setImmediate(done));h.events.click({isTrusted:true});release();assert.equal(await pending,false);assert.equal(opened,0);
});
test('source absence and an inaccessible exact origin have different outcomes and never search references',async()=>{
 const none=runtime();none.saved.source_module='manual';none.saved.source_id=null;none.saved.source_ref=null;assert.equal(await none.c.mapOpenSourceRecord('action-a'),false);assert.match(none.messages[0],/No source relationship/);assert.equal(none.active(),'actions');
 const hidden=runtime();hidden.c.mapOpenExactSource=async()=>false;assert.equal(await hidden.c.mapOpenSourceRecord('action-a'),false);assert.match(hidden.messages[0],/unavailable or outside your access/);assert(hidden.requests.every(r=>r.path.includes('id=eq.action-a')&&!r.path.includes('source_ref=')));
});
test('a mismatched exact Action response cannot launch a source or use its supplied reference as a search',async()=>{
 const h=runtime();h.c.api=async(path,options)=>{h.requests.push({path,options});return [{...h.saved,id:'another-action',source_ref:'Misleading reference'}];};await assert.rejects(()=>h.c.mapOpenSourceRecord('action-a'),/action is unavailable/);assert.equal(h.active(),'actions');assert.equal(h.requests.length,1);assert.equal(h.c.AurisNavigationTrail.diagnostics().depth,0);
});
test('the actual action register paginates past 1,000 rows and ignores a response after scope changes',async()=>{
 const h=runtime(),host=h.field('actions-list','');h.c.mapListLoadGeneration=0;h.c.mapRefreshMetrics=()=>{};let rendered=0;h.c.mapRenderList=()=>rendered++;h.c.cf=()=> '&company_id=eq.company-a';h.c.escH=v=>String(v);h.c.toastMessageForUser=v=>v;h.c.console={error(){}};
 vm.runInContext(part('async function apiAllRows(path){','// Shared reciprocal relationship service'),h.c);vm.runInContext(part('async function mapLoadList(){','function mapActionTypeCode('),h.c);
 const rows=Array.from({length:1201},(_,n)=>({id:'action-'+n,company_id:'company-a',status:'open'}));const pages=[];h.c.api=async path=>{const q=new URL(path,'https://fixture.invalid').searchParams;pages.push({offset:Number(q.get('offset')),limit:Number(q.get('limit')),order:q.get('order'),company:q.get('company_id')});return rows.slice(Number(q.get('offset')),Number(q.get('offset'))+Number(q.get('limit')));};await h.c.mapLoadList();assert.equal(h.c.mapAllData.length,1201);assert.equal(h.c.mapAllData.at(-1).id,'action-1200');assert.deepEqual(pages.map(x=>x.offset),[0,500,1000]);assert(pages.every(x=>x.limit===500&&x.company==='eq.company-a'&&x.order.endsWith('id.asc')));assert.equal(rendered,1);
 h.c.api=async()=>{h.company('company-b');return rows.slice(0,2);};await h.c.mapLoadList();assert.equal(rendered,1);assert.equal(h.c.mapAllData.length,1201,'A late read cannot replace the retained register of the prior context');assert.match(host.innerHTML,/Loading/);
});
test('workflow transition Keep editing writes nothing and leaves all entered tabs recoverable',async()=>{
 const h=runtime();let saves=0,review;h.c.workflowCanMutate=()=>true;h.c.coreWorkflowRequireTransition=()=>true;h.c.mapEditorLoadWorkflow=async()=>{};h.c.mapEditorRead=()=>({title:'New title',description:'New progress notes',target_date:'2026-12-20',progress_pct:25});h.c.mapEditorSession.save=async()=>{saves++;throw Error('Unexpected save');};h.title.value='New title';h.c.appConfirmAction=async options=>{review=options;return false;};assert.equal(await h.c.mapEditorCommit('start'),false);assert.equal(saves,0);assert.equal(h.c.mapEditorBusy,false);assert.equal(h.title.value,'New title');assert.equal(h.c.mapEditorDirty(),true);assert.match(review.message,/Open to In progress|open to in progress/i);assert.match(review.detail,/Changes across all tabs/);assert.match(review.detail,/Saved title → New title/);assert.equal(h.requests.length,0);
});
test('a 503 after transition review retains the editor and reports only the separately read recorded state',async()=>{
 const h=runtime(),session=h.c.mapEditorSession;let saves=0;h.c.workflowCanMutate=()=>true;h.c.coreWorkflowRequireTransition=()=>true;h.c.mapEditorLoadWorkflow=async()=>{};h.c.mapEditorRead=()=>({title:'Keep my correction',target_date:'2026-12-20',progress_pct:25});h.c.mapEditorSession.save=async()=>{saves++;throw Error('503 service unavailable after save request');};h.title.value='Keep my correction';assert.equal(await h.c.mapEditorCommit('start'),false);assert.equal(saves,1);assert.equal(h.c.mapEditorSession,session);assert.equal(h.c.mapEditorBusy,false);assert.equal(h.title.value,'Keep my correction');assert.equal(h.c.mapEditorDirty(),true);assert.equal(h.requests.length,1);assert.match(h.requests[0].path,/id=eq.action-a/);assert.match(h.requests[0].path,/company_id=eq.company-a/);assert.equal(h.requests[0].options,undefined);assert.match(h.messages.at(-1).message,/Save confirmation failed.*Last recorded state: open, 25% complete/i);assert.match(h.messages.at(-1).message,/Your entered changes remain/);
});

// This independent markup fixture executes the actual shared record engine and
// Action adapter. Loading through the actual core entry proves the source guard
// reaches the deferred read's presentation boundary, rather than testing a stub.
const recordFixtureModule={exports:{}};
vm.runInNewContext(fs.readFileSync('tests/record_workspace_interaction.test.cjs','utf8').split("test('explicit-only")[0]+'\nmodule.exports=runtime;', {require,module:recordFixtureModule,__dirname:require('node:path').join(process.cwd(),'tests'),console,URL,setTimeout,clearTimeout});
function recordRuntime(){
 const r=recordFixtureModule.exports(),c=r.window,calls=[],errors=[];let valid=true,release,reject;
 const row={id:'action-1',company_id:'co-a',title:'Deferred legal action',status:'open',progress_pct:25};
 c.window=c;c.AurisPlatformServices.ready=()=>true;c.AurisPlatformServices.auth.isAuthenticated=()=>true;c.AurisPlatformServices.rbac={requireAccess:()=>{}};c.AurisPlatformServices.api={request:path=>{calls.push(path);return path.startsWith('/action_tracker?')?new Promise((resolve,fail)=>{release=resolve;reject=fail;}):Promise.resolve([]);}};
 c.navigator={onLine:true};c.mapEditorLeave=async()=>true;c.mapAllData=[];c.ccid=()=>r.identity.company.id;c.prof=r.identity.profile;c.activeRole=()=>r.identity.role;c.canAccessPage=()=>true;c.mapOpenSourceRecord=()=>{};c.mapOpenLegalOrigins=()=>{};c.toastActionError=(...args)=>errors.push(args);
 vm.runInNewContext(fs.readFileSync('auris-action-record-workspace.js','utf8'),c);vm.runInNewContext(part('async function mapOpenDetail(','async function mapEdit('),c);
 return {...r,c,calls,errors,row,guard(){if(!valid){const error=Error('Source navigation cancelled');error.code='AURIS_MAP_NAV_CANCELLED';throw error;}},cancel(){valid=false;},resolve(){release([row]);},reject(){reject(Error('Deferred source failed'));}};
}
test('an abandoned Legal to Action opening cannot present a deferred Action or steal focus after cancellation',async()=>{
 const r=recordRuntime();const opening=r.c.mapOpenDetail('action-1',{guard:r.guard});await new Promise(done=>setImmediate(done));assert.equal(r.api.diagnostics().loading,true);assert.match(r.host.innerHTML,/Loading exact record workspace/);
 r.cancel();const nextFocus={isConnected:true,focus(){r.document.activeElement=this;}};nextFocus.focus();r.resolve();assert.equal(await opening,null);assert.equal(r.api.diagnostics().open,false);assert.equal(r.host.innerHTML,'');assert.equal(r.document.activeElement,nextFocus);assert.equal(r.errors.length,0);assert(r.calls.every(path=>!path.includes('POST')));
});
test('an invalid Legal source guard preserves an existing workspace before any new Action read begins',async()=>{
 const r=recordRuntime();await r.open({record:{id:'action-1',company_id:'co-a',title:'Already open record'}});const previous=r.host.innerHTML,focus=r.document.activeElement;r.cancel();await assert.rejects(()=>r.c.mapOpenDetail('action-1',{guard:r.guard}),/Source navigation cancelled/);assert.equal(r.host.innerHTML,previous);assert.equal(r.document.activeElement,focus);assert.equal(r.api.diagnostics().source.id,'action-1');assert.equal(r.calls.length,0);
});
test('an obsolete Legal to Action load cannot close, overwrite or refocus a newer workspace on success or failure',async()=>{
 for(const outcome of ['resolve','reject']){
  const r=recordRuntime();const opening=r.c.mapOpenDetail('action-1',{guard:r.guard});await new Promise(done=>setImmediate(done));r.cancel();await r.open({source:{module:'actions',table:'action_tracker',id:'action-2',company_id:'co-a'},record:{id:'action-2',company_id:'co-a',title:'Newer chosen record',status:'open'}});const newer=r.host.innerHTML,focus=r.document.activeElement;r[outcome]();assert.equal(await opening,null);assert.equal(r.api.diagnostics().source.id,'action-2');assert.equal(r.host.innerHTML,newer);assert.equal(r.document.activeElement,focus);assert.match(newer,/Newer chosen record/);assert.equal(r.errors.length,0);
 }
});
