const test=require('node:test'),assert=require('node:assert/strict');
const {harness,action,flush}=require('./helpers/meeting_action_ui_fixture.cjs');
const fs=require('node:fs'),vm=require('node:vm'),core=fs.readFileSync('auris-core.js','utf8');
function saveRuntime(h){
 h.form.dataset.editCompany='company-a';h.form.dataset.editUser='user-a';h.c.mtgMinutesData=[h.minutes];h.c.mapAllData=[];h.c.mtgMinutesRemovalPending=false;
 const get=h.c.document.getElementById,extra={mom3date:{value:'2026-11-29T09:00'},mom3status:{value:'completed'}};h.c.document.getElementById=id=>extra[id]||get(id);h.c.document.querySelectorAll=selector=>selector==='#mom3rec-body tr'?h.rows:[];
 Object.assign(h.c,{mtgCollectAgenda:()=>[],mtgCollectSignoff:()=>({}),mtgCollectMeta:()=>({}),mtgBuildAgendaPayload:()=>[],mtgBuildRecommendationPayload:recs=>recs,personFromValue:()=>null,personIdsFromText:()=>[],mtgMomBack:()=>h.calls.push(['back']),toastActionError:(_a,_b,error)=>h.messages.push({message:error.message,ok:false}),mtgSaveError:message=>h.messages.push({message,ok:false})});
 vm.runInContext(core.slice(core.indexOf('function mtgCollectRecs(){'),core.indexOf('function mtgCollectAgenda(){'))+'\nvar mtgSavingMom=false;\n'+core.slice(core.indexOf('async function mtgSaveMom(){'),core.indexOf('async function mtgDeleteMom(){')),h.c);
}
const rec={key:'key-a',action_id:'action-a',desc:'Recorded follow-up',resp:'Owner',date:'2026-12-01',status:'closed'};
test('editor shows current MAP Open beside read-only historical Closed and never transitions either record',async()=>{
 const h=harness([rec],[action()]);await h.open();assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Open');assert.equal(h.rows[0].fields['.mom3rec-status'].value,'closed');assert.match(h.rows[0].fields['.meeting-action-issue'].textContent,/Recorded Closed; current MAP Open/);assert.equal(h.rows[0].fields['.meeting-map-state'].dataset.status,'open');assert.equal(h.rows[0].dataset.actionId,'action-a');assert.equal(h.requests.every(request=>!request.request?.m),true);
 const html=h.c.mtgActionStatusCell(rec,true);assert.match(html,/type="hidden"[^>]*value="closed"/);assert.doesNotMatch(html,/<select/);assert.match(html,/Current MAP status/);
});
test('unsaved minutes block Manage without losing narrative or navigating',async()=>{
 const h=harness([rec],[action()]);await h.open();h.narrative.value='Unsaved discussion amendment';await h.manageEditor();assert.deepEqual(h.calls,[]);assert.equal(h.narrative.value,'Unsaved discussion amendment');assert.match(h.messages[0].message,/Save the minutes first.*retained/);
});
test('fresh exact link opens the established MAP editor in the same window with its source session',async()=>{
 const h=harness([rec],[action()]);await h.open();await h.manageEditor();assert.deepEqual(h.calls,[['page','actions'],['map','action-a',{companyId:'company-a',userId:'user-a',role:'manager'}]]);assert.equal(h.requests.length,2);
});
test('Back to the retained minutes refreshes canonical closure without rewriting the historic recorded value',async()=>{
 const h=harness([{...rec,status:'open'}],[action()]);await h.open();await h.manageEditor();h.actions[0].status='closed';h.restore();await flush();assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Closed');assert.equal(h.rows[0].fields['.mom3rec-status'].value,'open');
});
test('focus refresh uses canonical changes while preserving typed source edits',async()=>{
 const h=harness([rec],[action()]);await h.open();h.narrative.value='Keep this unsaved edit';h.actions[0].status='pending_closure';h.focus();await flush();assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Pending closure');assert.equal(h.narrative.value,'Keep this unsaved edit');await h.manageEditor();assert.deepEqual(h.calls,[]);
});
test('save confirmation refreshes canonical state and establishes a clean source baseline',async()=>{
 const h=harness([rec],[action()]);await h.open();h.narrative.value='Saved edited discussion';h.actions[0].status='in_progress';await h.c.mtgSavedActionStatus(h.minutes,h.actions);assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'In progress');await h.manageEditor();assert.equal(h.calls.at(-1)[1],'action-a');
});
test('late refreshes cannot paint another editor version, company, account, role or replaced row',async()=>{
 for(const change of [h=>h.form.dataset.editVersion='new-version',h=>h.changeCompany('company-b'),h=>h.changeUser('user-b'),h=>h.changeRole('employee'),h=>h.rows[0].dataset.meetingActionRow='new-row']){
  let release;const h=harness([rec],[action()],{request:()=>new Promise(resolve=>release=resolve)}),opening=h.open();change(h);release([action('action-a',{status:'closed'})]);await opening;assert.notEqual(h.rows[0].fields['.meeting-map-state'].textContent,'Closed');assert.equal(h.rows[0].fields['.meeting-manage-action'].disabled,true);
 }
});
test('final access check hides status if access is revoked before publication',async()=>{
 const h=harness([rec],[action()]);h.c.AurisMeetingActions={load:async()=>{h.changeAccess(false);return {recommendations:[{source:rec,action_id:'action-a',linked:true,status:'closed'}]};}};await h.open();assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Status unavailable');assert.equal(h.rows[0].fields['.meeting-manage-action'].disabled,true);
});
test('Manage rechecks cancelled routes, access, session and active destination before opening MAP',async()=>{
 for(const navigation of [async()=>({cancelled:true}),async()=>({failed:true}),async c=>{c.prof.id='other';return {};},async()=>({})]){
  const h=harness([rec],[action()],{navigation});await h.open();await h.manageEditor();assert.equal(h.calls.some(([type])=>type==='map'),false);
 }
 const h=harness([rec],[action()],{navigation:async()=>{h.changePage('page-actions');h.changeAccess(false);return {};}});await h.open();await h.manageEditor();assert.equal(h.calls.some(([type])=>type==='map'),false);
});
test('failed viewer navigation restores its retained window; successful navigation restores it on Back',async()=>{
 const failed=harness([rec],[action()],{navigation:async()=>({cancelled:true})});await failed.attach();await failed.manageViewer();assert.equal(failed.modal.style.display,'');assert.equal(failed.calls.some(([type])=>type==='map'),false);
 const h=harness([rec],[action()]);await h.attach();await h.manageViewer();assert.equal(h.modal.style.display,'none');h.actions[0].status='closed';h.restore();await flush();assert.equal(h.modal.style.display,'');assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Closed');
});
test('unsupported legacy metadata is excluded from action rows and blocks a destructive save with original content retained',async()=>{
 const metadata={__meta:{recorder:'Original supporting value'},desc:'Supporting metadata is not an action'},h=harness([metadata,rec],[action()]);assert.deepEqual(JSON.parse(JSON.stringify(h.c.mtgVisibleActionRecommendations([metadata,rec]))),[rec]);await h.open();assert.throws(()=>h.c.mtgAssertActionMetadata(),/legacy supporting metadata.*entries are retained/);assert.deepEqual(h.minutes.recommendations,[metadata,rec]);assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Open');
});
test('immediate save before the first legacy lookup finishes resolves its original identity before submitting an edited description',async()=>{
 let release;const original={desc:'Recorded follow-up',resp:'Owner',date:'2026-12-01',status:'closed'},h=harness([original],[action('action-a',{meeting_recommendation_key:null})],{request:()=>new Promise(resolve=>release=resolve)}),opening=h.open();saveRuntime(h);h.rows[0].fields['.mom3rec-desc'].value='Edited description while lookup loads';const writes=[];
 h.c.api=async(path,request)=>{if(!request?.m)return h.actions;if(path!=='/rpc/save_hse_minutes_occurrence')throw Error('Unexpected write');writes.push(request);return {minutes:{...request.b.p_minutes,id:h.minutes.id,updated_at:'2026-11-29T10:00:00Z'},actions:h.actions};};
 await h.c.mtgSaveMom();release(h.actions);await opening;assert.equal(writes.length,1);assert.equal(writes[0].b.p_minutes.recommendations[0].action_id,'action-a');assert.equal(writes[0].b.p_minutes.recommendations[0].desc,'Edited description while lookup loads');assert.equal(writes[0].b.p_minutes.recommendations[0].status,'closed');assert.equal(h.actions[0].status,'open');
});
test('missing, ambiguous or unavailable existing action links block minutes RPC and preserve edited legacy input',async()=>{
 for(const records of [[],[action('first',{meeting_recommendation_key:null}),action('second',{meeting_recommendation_key:null})],null]){
  const h=harness([{desc:'Recorded follow-up',resp:'Owner',date:'2026-12-01',status:'closed'}],records||[],{request:records?undefined:async()=>{throw Error('Action lookup unavailable');}});await h.open();saveRuntime(h);h.rows[0].fields['.mom3rec-desc'].value='Keep edited description';const get=h.c.api;let writes=0;h.c.api=async(path,request)=>{if(request?.m)writes++;return get(path,request);};await h.c.mtgSaveMom();assert.equal(writes,0);assert.equal(h.rows[0].fields['.mom3rec-desc'].value,'Keep edited description');assert.equal(h.form.style.display,'block');assert.equal(h.calls.some(([type])=>type==='back'),false);assert.ok(h.messages.some(item=>/verified Master Action link|lookup unavailable/.test(item.message)));
 }
});
test('an absent or stale existing editor cannot bypass exact-link verification',async()=>{
 for(const scenario of [{open:false,change:()=>{}},{open:true,change:h=>h.changeRole('hse_manager')},{open:true,change:h=>h.form.dataset.editVersion='other-version'}]){
  const h=harness([rec],[action()]);if(scenario.open)await h.open();saveRuntime(h);scenario.change(h);let posts=0;const get=h.c.api;h.c.api=async(path,request)=>{if(request?.m)posts++;return get(path,request);};await h.c.mtgSaveMom();assert.equal(posts,0);assert.equal(h.form.style.display,'block');assert.ok(h.messages.some(item=>/editor|minutes or account changed|company, account or minutes/.test(item.message)));
 }
});
test('a saved exact action ID without a source key adopts its verified existing MAP key before saving',async()=>{
 const h=harness([{...rec,key:undefined}],[action()]);await h.open();saveRuntime(h);let submitted;
 h.c.api=async(path,request)=>{if(!request?.m)return h.actions;submitted=request.b.p_minutes;return {minutes:{...submitted,id:h.minutes.id,updated_at:'2026-11-29T10:00:00Z'},actions:h.actions};};
 await h.c.mtgSaveMom();assert.ok(submitted);assert.equal(submitted.recommendations[0].key,'key-a');assert.equal(submitted.recommendations[0].action_id,'action-a');assert.equal(h.actions[0].meeting_recommendation_key,'key-a');
});
