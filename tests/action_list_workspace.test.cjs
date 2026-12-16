const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const current={companyId:'co-a',userId:'user-a',name:'Reviewer',role:'manager'};
const rows=[
  {id:'a',company_id:'co-a',action_ref:'MAP-CA-2026-001',title:'Inspect guard',description:'Machine evidence',source_ref:'INC-1',source_type:'incident',priority:'high',status:'pending_verification',action_type:'corrective',assigned_to_name:'Reviewer',target_date:'2026-08-01',progress_pct:120,escalated:true},
  {id:'b',company_id:'co-a',title:'New training',priority:'low',status:'pending_closure',action_type:'preventive',assigned_to_id:'user-a',target_date:'2026-12-01'},
  {id:'c',company_id:'co-a',title:'Other work',priority:'medium',status:'closed',assigned_to_name:'Other'},
  {id:'secret',company_id:'co-b',title:'Secret'},{id:'missing',title:'Unscoped'}
];
function runtime(){
  const identity={company:{id:'co-a'},profile:{id:'user-a',full_name:'Reviewer'},role:'manager'};let mounted,allowed=true;
  const window={Date,AurisPlatformServices:{ready:()=>true,auth:{isAuthenticated:()=>true,current:()=>identity},rbac:{requireAccess:()=>{if(!allowed)throw Error('Access denied');}}},
    AurisViewEngine:{mount:(host,data,options)=>{mounted={data,options};return mounted;}}};
  vm.runInNewContext(read('auris-action-list-workspace.js'),window);
  return {api:window.AurisActionListWorkspace,identity,mounted:()=>mounted,deny:()=>{allowed=false;},window};
}
test('projection preserves source identity, semantic labels, dates, progress and attention without mutating records',()=>{
  const r=runtime(),before=JSON.stringify(rows),data=r.api.project(rows,current,{sources:{incident:{label:'Incident'}},statuses:{pending_verification:{label:'Pending Verification'}},reference:row=>row.action_ref||row.id},new Date('2026-09-08T12:00:00'));
  assert.equal(data.length,3);assert.equal(data[0].source_ref,'INC-1');assert.equal(data[0].id,'a');assert.equal(data[0].source,'Incident');
  assert.equal(data[0].status,'Pending Verification');assert.equal(data[0].progress,100);assert.match(data[0].attention,/overdue.*Escalated/);assert.equal(JSON.stringify(rows),before);
});
test('every existing scope and combinable filter still affects the shared rows',()=>{
  const r=runtime(),select=filters=>Array.from(r.api.project(rows,current,{filters},new Date('2026-09-08')),x=>x.id);
  assert.deepEqual(select({scope:'mine'}),['a','b']);assert.deepEqual(select({scope:'overdue'}),['a']);
  assert.deepEqual(select({scope:'verify'}),['a']);assert.deepEqual(select({scope:'closure'}),['b']);
  assert.deepEqual(select({search:'INC-1',source:'incident',priority:'high',status:'pending_verification',type:'corrective'}),['a']);
  assert.deepEqual(select({search:'machine evidence'}),['a']);assert.deepEqual(select({type:'preventive',priority:'high'}),[]);
});
test('missing user name never makes Assigned to Me match every action',()=>{
  const r=runtime(),data=r.api.project(rows,{...current,name:''},{filters:{scope:'mine'}});
  assert.deepEqual(Array.from(data,x=>x.id),['b']);
});
test('open actions and source links call only the explicit legacy bridges with exact identity',async()=>{
  const r=runtime(),calls=[];r.api.mount({},rows,{openRecord:(id,context)=>calls.push(['open',id,context.companyId]),openSource:(id,context)=>calls.push(['source',id,context.companyId])});
  const m=r.mounted();await m.options.onAction('open',m.data[0]);await m.options.onAction('source',m.data[0]);
  assert.deepEqual(calls,[['open','a','co-a'],['source','a','co-a']]);
  assert.equal(m.options.actions[1].when(m.data[1]),false);
  await assert.rejects(m.options.onAction('approve',m.data[0]),/unavailable/);
});

test('action-column controls use labelled compact icons while references and source references remain readable links',()=>{
  const r=runtime();r.api.mount({},rows,{});const mounted=r.mounted();vm.runInNewContext(read('auris-view-engine.js'),r.window);
  const host={classList:{add(){}},querySelector:()=>null,querySelectorAll:()=>[],innerHTML:''};r.window.AurisViewEngine.mount(host,mounted.data,mounted.options);
  for(const [key,label,icon] of [['open','Open action','ti-eye'],['source','Open source','ti-link']]){
    const control=host.innerHTML.match(new RegExp('<button[^>]*class="ave-icon-action"[^>]*data-view-action="'+key+'"[^>]*data-view-row="a"[^>]*>(.*?)</button>'));
    assert.ok(control);assert.ok(control[0].includes('aria-label="'+label+'"'));assert.ok(control[0].includes('title="'+label+'"'));assert.equal(control[1],'<i class="ti '+icon+'" aria-hidden="true"></i>');
  }
  assert.match(host.innerHTML,/<button[^>]*class="ave-link"[^>]*data-view-action="source"[^>]*>INC-1<\/button>/);
  assert.match(host.innerHTML,/<button[^>]*class="ave-link"[^>]*data-view-action="open"[^>]*>MAP-CA-2026-001<\/button>/);
  assert.doesNotMatch(host.innerHTML,/<button[^>]*class="ave-icon-action"[^>]*data-view-action="source"[^>]*data-view-row="b"/);
});
test('company, profile, role or permissions changed after mount block all callbacks',async()=>{
  for(const change of [r=>r.identity.company.id='co-b',r=>r.identity.profile.id='other',r=>r.identity.role='viewer',r=>r.deny()]){
    const r=runtime();let calls=0;r.api.mount({},rows,{openRecord:()=>calls++,onApplyFilters:()=>calls++});const m=r.mounted();change(r);
    await assert.rejects(m.options.onAction('open',m.data[0]),/changed|denied/);
    assert.throws(()=>m.options.onApplyFilters({}),/changed|denied/);assert.equal(calls,0);
  }
});
test('action loader ignores switched-company responses and never rewrites legacy references on read',async()=>{
  const core=read('auris-core.js'),code=core.slice(core.indexOf('function mapRefreshMetrics(){'),core.indexOf('function mapActionTypeCode('));
  let release,company='co-a',rendered=0,backfilled=0;
  const context={mapListLoadGeneration:0,mapAllData:[],ccid:()=>company,prof:{id:'user-a'},activeRole:()=> 'manager',canAccessPage:()=>true,
    document:{getElementById:()=>({innerHTML:'',style:{}})},cf:()=>'',apiAllRows:()=>new Promise(resolve=>{release=resolve;}),api:()=>{backfilled++;throw Error('Loading must not write');},mapRenderList:()=>rendered++,MAP_PRIORITY_CFG:{medium:{bg:'white',tc:'black'},high:{bg:'white',tc:'black'}},mapDisplayRef:row=>row.action_ref||row.id,escH:v=>String(v),actionErrorMessage:(op,module,message)=>message,console};
  context.window=context;vm.runInNewContext(read('auris-action-list-workspace.js'),context);
  vm.runInNewContext(code,context);
  const load=context.mapLoadList();company='co-b';release(rows);await load;assert.equal(rendered,0);assert.equal(backfilled,0);assert.deepEqual(context.mapAllData,[]);
  company='co-a';const load2=context.mapLoadList();release([]);await load2;assert.equal(rendered,1);assert.equal(backfilled,0);
  const old=JSON.parse(JSON.stringify(rows));const load3=context.mapLoadList();release(rows);await load3;assert.equal(rendered,2);assert.equal(backfilled,0);assert.deepEqual(rows,old);
});
test('source identity without a reference still has an exact source control',async()=>{
  const h=runtime(),calls=[];h.api.mount({},[{id:'exact',company_id:'co-a',source_id:'record-only',source_module:'inspection',status:'open'}],{openSource:id=>calls.push(id)});const mounted=h.mounted();
  assert.equal(mounted.options.actions[1].when(mounted.data[0]),true);await mounted.options.onAction('source',mounted.data[0]);assert.deepEqual(calls,['exact']);
  vm.runInNewContext(read('auris-view-engine.js'),h.window);const host={classList:{add(){}},querySelector:()=>null,querySelectorAll:()=>[],innerHTML:''};h.window.AurisViewEngine.mount(host,mounted.data,mounted.options);
  assert.match(host.innerHTML,/<button[^>]*class="ave-link"[^>]*data-view-action="source"[^>]*>Open source<\/button>/);
  assert.equal(mounted.data[0].source_ref,'');
});
test('date-only due dates remain current for their full local day and agree across queues',()=>{
  const h=runtime(),now=new Date(2026,11,16,23,59),record={id:'today',company_id:'co-a',target_date:'2026-12-16',status:'open'};
  assert.equal(h.api.overdueDays(record,now),0);assert.equal(h.api.project([record],current,{filters:{scope:'overdue'}},now).length,0);
  assert.equal(h.api.overdueDays(record,new Date(2026,11,17,0,0)),1);assert.equal(h.api.overdueDays({...record,status:'closed'},new Date(2026,11,20)),0);
  assert.equal(h.api.overdueDays({...record,target_date:'2026-02-31'},now),0);
});
test('progress has one accessible percentage and attention stays adjacent to its due date',()=>{
  const h=runtime();h.api.mount({},[{id:'one',company_id:'co-a',progress_pct:75,status:'in_progress'}],{});const mounted=h.mounted();vm.runInNewContext(read('auris-view-engine.js'),h.window);const host={classList:{add(){}},querySelector:()=>null,querySelectorAll:()=>[],innerHTML:''};h.window.AurisViewEngine.mount(host,mounted.data,mounted.options);
  assert.match(host.innerHTML,/<progress[^>]*aria-label="Progress"[^>]*aria-valuetext="75%"[^>]*><\/progress><span aria-hidden="true">75%<\/span>/);
  const keys=h.api.definition().fields.map(x=>x.key);assert.equal(keys.indexOf('attention'),keys.indexOf('due_date')+1);
});
test('load wiring, semantic record actions, shared scope navigation and release gates are present',()=>{
  const html=read('index.html'),core=read('auris-core.js');
  assert.ok(html.indexOf('src="auris-view-engine.js?')<html.indexOf('src="auris-action-list-workspace.js?'));
  assert.ok(html.indexOf('src="auris-action-list-workspace.js?')<html.indexOf('src="auris-core.js?'));
  assert.match(core,/AurisActionListWorkspace\.mount\(el,mapAllData/);
  assert.match(core,/openRecord:function\(id\)\{return mapOpenDetail\(id\);\}/);
  assert.match(core,/return mapOpenSourceRecord\(id,expected\)/);
  assert.match(core,/AurisModuleLayout\.setView\('actions',view\)/);
  assert.match(read('sw-assets.js'),/auris-action-list-workspace\.js/);
  assert.match(read('scripts/verify-production-smoke.cjs'),/auris-action-list-workspace\.js/);
  assert.doesNotThrow(()=>new vm.Script(read('scripts/release-readiness.cjs')));
  assert.doesNotMatch(read('auris-action-list-workspace.js'),/\bfetch\(|\bapi\.request\(|\bmapEdit\(|\bmapAllData\b/);
});
