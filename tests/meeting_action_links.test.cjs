const test=require('node:test'),assert=require('node:assert/strict');
const {harness,action,flush}=require('./helpers/meeting_action_ui_fixture.cjs');
const recommendation=(extra={})=>({desc:'Recorded follow-up',resp:'Owner',date:'2026-12-01',status:'closed',...extra});

test('each same-description minutes row displays its own exact MAP status and manages the matching record',async()=>{
 const recs=[recommendation({key:'key-first',action_id:'first'}),recommendation({key:'key-second',action_id:'second'})];
 const h=harness(recs,[action('second',{meeting_recommendation_key:'key-second',status:'pending_closure'}),action('first',{meeting_recommendation_key:'key-first',status:'open'})]);await h.attach();
 assert.match(h.requests[0].url,/company_id=eq\.company-a/);assert.match(h.requests[0].url,/source_id=eq\.minutes-a/);
 assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Open');assert.equal(h.rows[1].fields['.meeting-map-state'].textContent,'Pending closure');
 await h.manageViewer(h.rows[0]);assert.equal(h.calls.at(-1)[1],'first');h.restore();await flush();await h.manageViewer(h.rows[1]);assert.equal(h.calls.at(-1)[1],'second');assert.equal(recs[0].status,'closed');assert.equal(recs[1].status,'closed');
});

test('legacy links require a unique full match and never fall back from missing or conflicting persisted identities',async()=>{
 const recs=[recommendation({desc:'Unique legacy'}),recommendation({desc:'Missing action',action_id:'missing'}),recommendation({desc:'Keyed missing',key:'missing-key'}),recommendation({desc:'Conflicting key',action_id:'conflict',key:'correct-key'}),recommendation({desc:'Ambiguous'})];
 const h=harness(recs,[action('legacy',{description:'Unique legacy',meeting_recommendation_key:null,status:'closed'}),action('other-owner',{description:'Unique legacy',meeting_recommendation_key:null,responsible:'Other',assigned_to_name:'Other'}),action('unrelated',{description:'Missing action',meeting_recommendation_key:null}),action('keyed-unrelated',{description:'Keyed missing',meeting_recommendation_key:'another-key'}),action('conflict',{description:'Conflicting key',meeting_recommendation_key:'different-key'}),action('amb-1',{description:'Ambiguous',meeting_recommendation_key:null}),action('amb-2',{description:'Ambiguous',meeting_recommendation_key:null})]);
 await h.attach();assert.equal(h.rows[0].dataset.linkedActionId,'legacy');assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Closed');
 for(let i=1;i<h.rows.length;i++){assert.equal(h.rows[i].dataset.linkedActionId,'');assert.equal(h.rows[i].fields['.meeting-manage-action'].disabled,true);assert.equal(h.rows[i].fields['.meeting-map-state'].textContent,'No verified link');}
});

test('older action rows without the optional recommendation key still support exact saved IDs and unique legacy matches',async()=>{
 const h=harness([recommendation({desc:'Legacy'}),recommendation({desc:'Saved ID',key:'saved-key',action_id:'stored'})],[action('legacy',{description:'Legacy',meeting_recommendation_key:undefined}),action('stored',{description:'Saved ID',meeting_recommendation_key:undefined,status:'closed'})]);await h.attach();assert.equal(h.rows[0].dataset.linkedActionId,'legacy');assert.equal(h.rows[1].dataset.linkedActionId,'stored');assert.equal(h.rows[1].fields['.meeting-map-state'].textContent,'Closed');
});

test('foreign-company and wrong-source responses never publish a linked status or management target',async()=>{
 for(const invalid of [{company_id:'company-b'},{source_id:'other-minutes'},{source_module:'investigation'}]){
  const h=harness([recommendation({action_id:'action-a',key:'key-a'})],[action('action-a',invalid)]);await h.attach();assert.equal(h.rows[0].dataset.linkedActionId,'');assert.equal(h.rows[0].fields['.meeting-manage-action'].disabled,true);assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Status unavailable');
 }
});

test('company, account, role and disconnected-modal changes prevent stale rendering and action navigation',async()=>{
 for(const change of [h=>h.changeCompany('company-b'),h=>h.changeUser('user-b'),h=>h.changeRole('employee'),h=>h.modal.isConnected=false]){
  let release;const h=harness([recommendation({action_id:'action-a',key:'key-a'})],[action()],{request:()=>new Promise(resolve=>release=resolve)}),pending=h.attach();change(h);release([action('action-a',{status:'closed'})]);await pending;assert.notEqual(h.rows[0].fields['.meeting-map-state'].textContent,'Closed');
  const opened=harness([recommendation({action_id:'action-a',key:'key-a'})],[action()]);await opened.attach();change(opened);await opened.manageViewer();assert.deepEqual(opened.calls,[]);
 }
});

test('failed lookups preserve recorded minutes and expose unavailable status without a misleading Open fallback',async()=>{
 const h=harness([recommendation({action_id:'action-a'})],[],{request:()=>{throw Error('offline');}});await h.attach();assert.equal(h.rows[0].fields['.mom3rec-status'].value,'closed');assert.equal(h.rows[0].fields['.meeting-map-state'].textContent,'Status unavailable');assert.match(h.rows[0].fields['.meeting-action-issue'].textContent,/offline/);assert.equal(h.rows[0].fields['.meeting-manage-action'].disabled,true);
});
