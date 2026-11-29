const test=require('node:test'),assert=require('node:assert/strict'),service=require('../meeting-action-status.js');
const clone=value=>JSON.parse(JSON.stringify(value));
const meeting=(recommendations=[])=>({id:'minutes-a',company_id:'company-a',recommendations});
const action=(id='action-a',extra={})=>({id,company_id:'company-a',source_module:'meeting',source_type:'meeting',source_id:'minutes-a',meeting_recommendation_key:'key-a',description:'Inspect guard',responsible:'Saved owner',assigned_to_name:'Saved owner',target_date:'2026-12-01',status:'open',...extra});
function harness(record,actions){
  const state={companyId:'company-a',userId:'user-a',role:'manager'},requests=[];let readable=true;
  const options={session:()=>({...state}),canRead:()=>readable,api:async(path,request)=>{requests.push({path,request});return clone(actions);}};
  return {state,requests,options,deny:()=>readable=false,load:()=>service.load(record,options)};
}
test('current status comes from the exact saved action ID and preserves the minutes status and source identity',async()=>{
  const source={desc:'Inspect guard',action_id:'action-a',key:'key-a',status:'closed',resp:'Saved owner',date:'2026-12-01'},saved=meeting([source]),before=clone(saved),h=harness(saved,[action()]);
  const result=await h.load(),row=result.recommendations[0];assert.equal(row.status,'open');assert.equal(row.recorded_status,'closed');assert.equal(row.action_id,'action-a');assert.equal(row.linked,true);assert.equal(row.issue,null);assert.deepEqual(row.source,source);assert.deepEqual(saved,before);
  assert.deepEqual(result.context,h.state);assert.equal(h.requests.length,1);assert.equal(h.requests[0].request,undefined);const q=new URL(h.requests[0].path,'https://fixture.invalid').searchParams;assert.equal(q.get('company_id'),'eq.company-a');assert.equal(q.get('source_id'),'eq.minutes-a');assert.equal(q.get('source_module'),'eq.meeting');assert.equal(q.get('limit'),'1001');
});
test('all canonical lifecycle states remain distinct from recorded source claims',()=>{
  for(const status of ['open','in_progress','overdue','pending_verification','pending_closure','closed','cancelled']){
    const row=service.project(meeting([{action_id:'action-a',status:'closed'}]),[action('action-a',{status})]).recommendations[0];assert.equal(row.status,status);assert.equal(row.recorded_status,'closed');
  }
});
test('array, JSON text and JSON-wrapped text payloads retain all real recommendations and exclude metadata',()=>{
  const input=[{_kind:'mom_meta',recorder:'Saved recorder'},{__meta:{signoff:'Retained elsewhere'}},{desc:'Inspect guard',key:'key-a',status:'completed'}];
  for(const payload of [input,JSON.stringify(input),JSON.stringify(JSON.stringify(input))]){
    const row=service.project(meeting(payload),[action()]).recommendations;assert.equal(row.length,1);assert.equal(row[0].source.desc,'Inspect guard');assert.equal(row[0].recorded_status,'completed');assert.equal(row[0].status,'open');
  }
  assert.throws(()=>service.project(meeting('Unreadable legacy content'),[]),/could not be read/);assert.throws(()=>service.project(meeting({unexpected:true}),[]),/recommendations are unavailable/);
});
test('a missing exact ID never falls back to a matching key or description',()=>{
  const row=service.project(meeting([{action_id:'missing',key:'key-a',desc:'Inspect guard',resp:'Saved owner',date:'2026-12-01',status:'closed'}]),[action()]).recommendations[0];assert.equal(row.linked,false);assert.equal(row.status,null);assert.equal(row.action_id,null);assert.match(row.issue,/saved Master Action ID/);
});
test('conflicting persisted IDs and keys are unverified even when either identity separately matches',()=>{
  for(const actions of [[action('action-a',{meeting_recommendation_key:'other-key'})],[action('action-a',{meeting_recommendation_key:null}),action('action-b')],[action(),action('action-b')]]){
    const row=service.project(meeting([{action_id:'action-a',key:'key-a',status:'closed'}]),actions).recommendations[0];assert.equal(row.status,null);assert.equal(row.linked,false);assert.match(row.issue,/conflict/);
  }
});
test('key-only rows require exactly one canonical key match with no text fallback',()=>{
  assert.equal(service.project(meeting([{key:'key-a',status:'closed'}]),[action()]).recommendations[0].status,'open');
  for(const actions of [[],[action('action-a',{meeting_recommendation_key:null})],[action(),action('action-b')]]){
    const row=service.project(meeting([{key:'key-a',desc:'Inspect guard',resp:'Saved owner',date:'2026-12-01'}]),actions).recommendations[0];assert.equal(row.linked,false);assert.equal(row.status,null);assert.match(row.issue,/unique Master Action/);
  }
});
test('legacy matching uses the full exact description, owner and date and refuses ambiguity or keyed records',()=>{
  const source={desc:'Inspect guard',resp:'Saved owner',date:'2026-12-01'},legacy=action('legacy',{meeting_recommendation_key:null});
  assert.equal(service.project(meeting([source]),[legacy]).recommendations[0].action_id,'legacy');
  for(const actions of [[{...legacy,description:'Inspect guards'}],[{...legacy,responsible:'Another',assigned_to_name:'Another'}],[{...legacy,target_date:'2026-12-02'}],[legacy,{...legacy,id:'another'}],[action()]]){
    const row=service.project(meeting([source]),actions).recommendations[0];assert.equal(row.linked,false);assert.equal(row.status,null);assert.match(row.issue,/legacy/);
  }
});
test('duplicate source claims invalidate every claimant rather than displaying one arbitrary match',()=>{
  const result=service.project(meeting([{action_id:'action-a'},{key:'key-a'}]),[action()]);for(const row of result.recommendations){assert.equal(row.linked,false);assert.equal(row.status,null);assert.equal(row.action_id,null);assert.match(row.issue,/Multiple saved recommendations/);}
  const legacy=action('legacy',{meeting_recommendation_key:null});assert.ok(service.project(meeting([{desc:'Inspect guard',resp:'Saved owner',date:'2026-12-01'},{desc:'Inspect guard',resp:'Saved owner',date:'2026-12-01'}]),[legacy]).recommendations.every(row=>!row.linked));
});
test('unrecognized canonical statuses remain unknown while retaining a verified exact record link',()=>{
  const row=service.project(meeting([{action_id:'action-a',status:'closed'}]),[action('action-a',{status:'completed'})]).recommendations[0];assert.equal(row.linked,true);assert.equal(row.action_id,'action-a');assert.equal(row.status,null);assert.equal(row.recorded_status,'closed');assert.match(row.issue,/unrecognized/);
});
test('foreign company, source or module responses fail closed, and foreign minutes never start a request',async()=>{
  for(const extra of [{company_id:'company-b'},{source_id:'minutes-b'},{source_module:'inspection'},{source_type:'manual'}])await assert.rejects(harness(meeting([{key:'key-a'}]),[action('action-a',extra)]).load(),/does not match/);
  const h=harness({...meeting([]),company_id:'company-b'},[]);await assert.rejects(h.load(),/selected company/);assert.equal(h.requests.length,0);
});
test('company, user, role and viewing-permission changes before or during a request prevent status delivery',async()=>{
  for(const change of [h=>h.state.companyId='company-b',h=>h.state.userId='user-b',h=>h.state.role='viewer',h=>h.deny()]){
    const h=harness(meeting([{key:'key-a'}]),[action()]);h.options.api=async path=>{h.requests.push({path});change(h);return [action()];};await assert.rejects(h.load(),/changed|access/);assert.equal(h.requests.length,1);
  }
  const denied=harness(meeting([]),[]);denied.deny();await assert.rejects(denied.load(),/access/);assert.equal(denied.requests.length,0);
});
test('pending requests use a captured source snapshot without reading unsaved mutations after the await',async()=>{
  const saved=meeting([{action_id:'action-a',key:'key-a',status:'closed'}]),h=harness(saved,[action()]);let finish;h.options.api=()=>new Promise(resolve=>finish=resolve);const loading=h.load();saved.recommendations[0].action_id='other';saved.recommendations[0].status='cancelled';finish([action()]);const row=(await loading).recommendations[0];assert.equal(row.action_id,'action-a');assert.equal(row.recorded_status,'closed');
});
test('oversized and server-capped action lists cannot silently present incomplete matching results',async()=>{
  const many=Array.from({length:1001},(_,i)=>action('action-'+i,{meeting_recommendation_key:'key-'+i}));await assert.rejects(harness(meeting([]),many).load(),/complete linked Master Action/);
  const h=harness(meeting([]),many.slice(0,1000));h.options.api=async path=>{h.requests.push({path});return path.includes('offset=1000')?[many[1000]]:many.slice(0,1000);};await assert.rejects(h.load(),/incomplete/);assert.equal(h.requests.length,2);
  h.requests.length=0;h.options.api=async path=>{h.requests.push({path});return path.includes('offset=1000')?[]:many.slice(0,1000);};assert.equal((await h.load()).actions.length,1000);assert.equal(h.requests.length,2);
});
