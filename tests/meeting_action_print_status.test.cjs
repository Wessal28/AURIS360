const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('module-report-preview.js','utf8');
function harness(){
  let company='co-a',role='manager',canRead=true,fail=false,onRead=null;
  const requests=[],record={id:'meeting-a',company_id:'co-a',title:'Saved minutes',status:'completed',recommendations:[{key:'key-a',action_id:'action-a',desc:'Retain <guard>',status:'closed'}]},actions=[{id:'action-a',company_id:'co-a',source_module:'meeting',source_id:'meeting-a',meeting_recommendation_key:'key-a',status:'open'}];
  const c={console,Date,Intl,Map,Set,URL,document:{},window:null};c.window=c;c.root=c;vm.createContext(c);
  vm.runInContext(source,c);c.minutesBody=c.AurisModuleReports.minutesBody;
  vm.runInContext(fs.readFileSync('meeting-action-status.js','utf8'),c);
  c.context=key=>{if(key==='actions'&&!canRead)throw Error('Action access denied');return {company,user:'user-a',role};};
  c.check=expected=>{const now=c.context('meetings');if(Object.keys(expected).some(k=>now[k]!==expected[k]))throw Error('Account, role or company changed');};
  c.read=async()=>[structuredClone(record)];c.preview=async spec=>spec;
  c.reserve=()=>({closed:false,close(){this.closed=true;}});
  c.api=async path=>{requests.push(path);if(onRead)onRead();if(fail)throw Error('Offline');return structuredClone(actions);};
  vm.runInContext(source.slice(source.indexOf('async function minutes(id,'),source.indexOf('\nfunction talkBody(')),c);
  return {c,record,actions,requests,print:()=>c.minutes('meeting-a'),company:v=>company=v,role:v=>role=v,access:v=>canRead=v,fail:v=>fail=v,onRead:fn=>onRead=fn};
}
test('minutes printing shows exact live MAP status beside the historical closed claim without changing either record',async()=>{
  const h=harness(),before=JSON.stringify(h.record),result=await h.print();
  assert.match(result.html,/Current MAP status/);assert.match(result.html,/Historical recorded status/);
  assert.match(result.html,/<td>Open<\/td><td>Closed<\/td>/);assert.match(result.html,/Retain &lt;guard&gt;/);
  assert.equal(JSON.stringify(h.record),before);assert.equal(h.actions[0].status,'open');assert.equal(h.requests.length,1);
  assert.match(h.requests[0],/company_id=eq.co-a/);assert.match(h.requests[0],/source_id=eq.meeting-a/);
});
test('each new print refreshes status from the linked MAP action rather than a prior preview',async()=>{
  const h=harness();await h.print();h.actions[0].status='closed';const current=await h.print();assert.match(current.html,/<td>Closed<\/td><td>Closed<\/td>/);assert.equal(h.requests.length,2);
});
test('legacy metadata rows cannot take another recommendation’s current MAP status in the printed table',async()=>{
  const h=harness();h.record.recommendations.unshift({_kind:'__meta',recorder:'Retained metadata'},{__meta:true,desc:'Metadata is not an action'});
  const result=await h.print();assert.match(result.html,/<td>Open<\/td><td>Closed<\/td>/);assert.doesNotMatch(result.html,/Metadata is not an action|Retained metadata/);
});
test('missing or ambiguous links never present the recorded closed claim as the current status',async()=>{
  for(const change of [h=>h.actions.length=0,h=>h.actions.push({...h.actions[0],id:'other'})]){
    const h=harness();change(h);const result=await h.print();assert.doesNotMatch(result.html,/<td>Closed<\/td><td>Closed<\/td>/);assert.match(result.html,/Historical recorded status/);assert.match(result.html,/<td>Closed<\/td>/);
  }
});
test('offline or denied MAP reads print an explicit unavailable state while preserving saved minutes',async()=>{
  for(const change of [h=>h.fail(true),h=>h.access(false),h=>{h.c.AurisMeetingActions=null;}]){
    const h=harness();change(h);const result=await h.print();assert.match(result.html,/Current status unavailable/);assert.match(result.html,/<td>Closed<\/td>/);
  }
});
test('a company or role change during action lookup closes the prepared preview instead of publishing stale statuses',async()=>{
  for(const change of [h=>h.company('co-b'),h=>h.role('employee')]){const h=harness();h.onRead(()=>change(h));await assert.rejects(h.print(),/changed/);}
});
test('actions access revoked after loading discards the current-status snapshot before publication',async()=>{
  const h=harness(),load=h.c.AurisMeetingActions.load;h.c.AurisMeetingActions={load:async(...args)=>{const state=await load(...args);h.access(false);return state;}};
  const result=await h.print();assert.match(result.html,/Current status unavailable/);assert.doesNotMatch(result.html,/<td>Open<\/td>/);
});
