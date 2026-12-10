const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('risk-assessment-upgrade.js','utf8');
function between(a,b){const start=source.indexOf(a),end=source.indexOf(b,start+a.length);assert.ok(start>=0&&end>start);return source.slice(start,end);}
function runtime(){
 const values={'rax-r-type':'Control failure','rax-r-source':'inspection-1','rax-r-module':'inspection','rax-r-due':'2026-12-20','rax-r-notes':'Recheck the changed control'};
 const record={id:'risk-1',company_id:'company-1',status:'active',updated_at:'2026-12-10T10:00:00Z'},calls=[],messages=[];
 const c={RX:{schemaReady:true,records:[]},currentId:()=>record.id,data:()=>[record],getVal:id=>values[id]||'',toast:(...x)=>messages.push(x),raLocalDate:()=> '2026-12-17',Date,
  raWorkflowCommand:async(...args)=>{calls.push(['command',...args]);return {record:{...record,status:'review',updated_at:'2026-12-10T11:00:00Z'}};},loadOperational:async()=>calls.push(['reload']),raxCloseDrawer:()=>calls.push(['close']),renderAssurance(){},renderDashboard(){},renderMyWork(){},api(){throw Error('Review creation must use the atomic command, not direct REST writes');}};
 c.window=c;vm.createContext(c);vm.runInContext(between('window.raxSaveReviewTrigger=','async function raxQueueDueReviewReminders('),c);return {c,record,calls,messages,values};
}
test('manual review sends the event and lifecycle together, applying only the confirmed saved record',async()=>{
 const r=runtime();await r.c.raxSaveReviewTrigger();const call=r.calls[0];assert.equal(call[0],'command');assert.equal(call[1],'request_review');assert.equal(call[2],r.record);assert.equal(call[3]._review_event.payload.source_ref,'inspection-1');assert.equal(call[3]._review_event.due_at,'2026-12-20');assert.equal(call[4],r.values['rax-r-notes']);assert.equal(r.record.status,'review');assert.equal(r.record.updated_at,'2026-12-10T11:00:00Z');assert.deepEqual(r.calls.slice(1),[['reload'],['close']]);
});
test('a denied or uncertain review leaves the original record and open input intact for recovery',async()=>{
 for(const message of ['AURIS_RISK_CONFLICT','The server did not confirm the saved assessment']){const r=runtime(),before=JSON.stringify(r.record);r.c.raWorkflowCommand=async()=>{throw Error(message);};await r.c.raxSaveReviewTrigger();assert.equal(JSON.stringify(r.record),before);assert.deepEqual(r.calls,[]);assert.equal(r.values['rax-r-notes'],'Recheck the changed control');assert.match(r.messages[0][0],new RegExp(message));}
});
test('linked review uses the same command and stable event key; missing source never sends a write',async()=>{
 const r=runtime();assert.equal(await r.c.raxEnsureTriggeredReview('risk-1','Failed control','risk_control','verification-1','Observed failure'),true);const call=r.calls[0];assert.equal(call[1],'request_review');assert.equal(call[3]._review_event.idempotency_key,'linked-review:risk-1:risk_control:verification-1');assert.equal(r.record.status,'review');assert.deepEqual(r.calls.slice(1),[['reload']]);const count=r.calls.length;assert.equal(await r.c.raxEnsureTriggeredReview('risk-1','No source','risk_control','','Reason'),false);assert.equal(r.calls.length,count);
});
test('governance capture belongs to the exact editor and is no longer persisted after the assessment command',()=>{
 let id='risk-1',reads=0;const c={window:{},currentId:()=>id,document:{getElementById:()=>({})},profilePayload:()=>{reads++;return {rating_rationale:'Captured basis',tolerability:'monitor'};}};vm.createContext(c);vm.runInContext(between('window.raxGovernancePayload=','function setProfile('),c);assert.equal(c.window.raxGovernancePayload('risk-1').rating_rationale,'Captured basis');id='risk-2';assert.throws(()=>c.window.raxGovernancePayload('risk-1'),/assessment changed/);assert.equal(reads,1);assert.doesNotMatch(source,/async function persistProfile\(|await persistProfile\(/);
});
