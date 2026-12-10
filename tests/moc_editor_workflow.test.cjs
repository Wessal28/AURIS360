const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
const model=read('tests/header_report_integration.test.cjs').split('class Node{')[1].split('\nfunction runtime(){')[0];
const core=read('auris-core.js');

function runtime(record,options={}){
  const Node=vm.runInNewContext('class Node{'+model+';Node',{assert});
  const matches=Node.prototype.matches;
  Node.prototype.matches=function(selector){return (!selector.includes(':checked')||this.checked)&&matches.call(this,selector.replace(':checked',''));};
  Node.prototype.scrollIntoView=function(){};
  Node.prototype.focus=function(){document.activeElement=this;};
  const document=new Node('document'),body=document.appendChild(new Node('body'));
  document.body=body;document.createElement=tag=>new Node(tag);document.getElementById=id=>body.querySelector('#'+id);document.readyState='complete';
  const html=read('index.html'),start=html.indexOf('<div id="page-moc"'),end=html.indexOf('<!-- end page-moc -->',start);
  body.innerHTML=html.slice(start,end);
  const get=id=>document.getElementById(id);
  for(const id of ['moc-form-fields','moc-delete-btn','moc-save-btn'])assert.ok(get(id),'Host markup must expose '+id);
  const calls=[],messages=[],confirmations=[],observers=[];
  let company='A',stored=record&&structuredClone(record),manager=true,access=true;
  const context={console,document,prof:{id:'user',company_id:'A',full_name:'Reviewer',role:'manager'},activeRole:()=>context.prof.role,ccid:()=>company,isMgr:()=>manager,canAccessPage:()=>access,
    personFullName:person=>person?.full_name||'',personFromValue:()=>null,fillPersonSelect:(id,value)=>{get(id).value=value||'';},connectedRecordsMount(){},relationshipEndpoint:()=>({}),displayRecordRef:row=>row.moc_ref||'MOC-DRAFT',
    toast:message=>messages.push(message),toastActionError:(_action,_module,error)=>messages.push(error.message),nextCompanyRef:async()=> 'MOC-2026-001',
    appConfirmAction:async args=>{confirmations.push(args);return true;},appConfirmDelete:async()=>{confirmations.push('delete');return true;},
    MutationObserver:class{constructor(fn){this.fn=fn;observers.push(this);}observe(target,config){this.target=target;this.config=config;}},
    api:async(url,request={})=>{
      calls.push({url,request:structuredClone(request)});
      if(options.request)return options.request(url,request);
      if(!request.m)return stored?[structuredClone(stored)]:[];
      if(request.m==='POST'){stored={...structuredClone(request.b),id:'new',updated_at:'2026-12-10T13:00:00Z'};return [structuredClone(stored)];}
      const query=new URL(url,'https://fixture.invalid').searchParams;
      const status=options.legacy?'status':'lifecycle_status';
      if(query.get(status)!=='eq.'+stored[status]||query.get('updated_at')!=='eq.'+stored.updated_at)return [];
      if(request.m==='DELETE'){const deleted=stored;stored=null;return [deleted];}
      stored={...stored,...structuredClone(request.b),updated_at:'2026-12-10T13:00:00Z'};return [structuredClone(stored)];
    }};
  context.window=context;context.fixtureRecord=record;vm.createContext(context);
  for(const file of ['auris-module-registry.js','auris-workflow-service.js','auris-moc-list-workspace.js'])vm.runInContext(read(file),context);
  const a=core.indexOf('let mocData=[]'),b=core.indexOf('function mocOpenMap()',a);
  vm.runInContext(core.slice(a,b),context);
  vm.runInContext('mocData=fixtureRecord?[fixtureRecord]:[];mocLegacyMode='+Boolean(options.legacy)+';',context);
  context.loadMOC=()=>{};
  return {context,get,body,document,Node,calls,messages,confirmations,observers,stored:()=>stored,changeCompany:()=>{company='B';},deny:()=>{access=false;},demote:()=>{manager=false;},setStored:value=>{stored=value;},
    open(){if(record)context.mocEdit(record.id);else context.mocNew();},values:()=>Array.from(get('moc-status').options,node=>node.value),writes:()=>calls.filter(call=>call.request.m)};
}
function saved(stage='screening',extra={}){return {id:'saved',company_id:'A',moc_ref:'MOC-001',title:'Replace process',change_type:'process',lifecycle_status:stage,priority:'high',reason:'Reduce exposure',current_situation:'Current process',proposed_change:'Proposed process',risk_review:'Retain controls',pre_implementation_actions:'Train workers',post_change_verification:'Verify controls',impacted_areas:['Training'],updated_at:'2026-12-09T12:00:00Z',...extra};}

test('new change is Draft only, unsaved Delete has no side effects, and stage tampering cannot create approval',async()=>{
  const h=runtime();h.open();assert.deepEqual(h.values(),['draft']);assert.equal(h.get('moc-status').disabled,true);assert.equal(h.get('moc-delete-btn').hidden,true);assert.equal(h.get('moc-delete-btn').disabled,true);
  assert.equal(await h.context.mocDelete(),false);assert.equal(h.confirmations.length,0);assert.equal(h.calls.length,0);
  h.get('moc-title').value='New change';h.get('moc-status').value='approved';assert.equal(await h.context.mocSave(),false);assert.equal(h.writes().length,0);assert.match(h.messages.at(-1),/as Draft/);
  h.get('moc-status').value='draft';assert.equal(await h.context.mocSave(),true);assert.equal(h.writes()[0].request.b.lifecycle_status,'draft');assert.equal(h.stored().title,'New change');
});

test('recorded stage stays editable and only permitted next transitions appear',async()=>{
  const h=runtime(saved('approved'));h.open();assert.deepEqual(h.values(),['approved','implementation']);assert.equal(h.get('moc-delete-btn').hidden,false);
  h.get('moc-reason').value='Edited rationale';assert.equal(await h.context.mocSave(),true);const write=h.writes()[0];assert.equal(Object.hasOwn(write.request.b,'lifecycle_status'),false);assert.match(write.url,/company_id=eq.A&lifecycle_status=eq.approved&updated_at=eq./);assert.equal(h.stored().lifecycle_status,'approved');assert.equal(h.stored().reason,'Edited rationale');assert.equal(h.stored().post_change_verification,'Verify controls');
});

test('approval-required transitions remain blocked at save and cancellation uses the same policy',async()=>{
  const h=runtime(saved('pending_approval'));h.open();assert.deepEqual(h.values(),['pending_approval']);assert.equal(h.context.AurisWorkflowService.canTransition('moc','pending_approval','approved',{companyId:'A'}),true);
  h.get('moc-status').value='approved';assert.equal(await h.context.mocSave(),false);assert.match(h.messages.at(-1),/Approval is required/);assert.equal(h.writes().length,0);
  assert.equal(await h.context.mocDelete(),false);assert.equal(h.confirmations.length,0);assert.equal(h.writes().length,0);
});

test('role and field prerequisites recalculate from entered values and are revalidated at persistence',async()=>{
  const h=runtime(saved('screening',{risk_review:null}));
  h.context.AurisWorkflowService.configure('A','moc',{rules:[{from:'screening',to:'impact_assessment',requiredFields:['risk_review'],roles:['hse_manager']}]});
  h.context.prof.role='hse_manager';h.open();assert.ok(!h.values().includes('impact_assessment'));
  h.get('moc-risk-review').value='Assessment checked';h.context.mocRefreshLifecycle();assert.ok(h.values().includes('impact_assessment'));h.get('moc-status').value='impact_assessment';
  h.context.AurisWorkflowService.configure('A','moc',{transitions:[['draft','screening']]});assert.equal(await h.context.mocSave(),false);assert.equal(h.writes().length,0);assert.match(h.messages.at(-1),/not allowed/);
  const denied=runtime(saved());denied.context.AurisWorkflowService.configure('A','moc',{rules:[{from:'screening',to:'impact_assessment',roles:['hse_manager']}]});denied.open();assert.ok(!denied.values().includes('impact_assessment'));denied.get('moc-status').value='impact_assessment';assert.equal(await denied.context.mocSave(),false);assert.match(denied.messages.at(-1),/role is not permitted/);
});

test('permitted transition saves exact stage and all narrative and relationship fields remain outside the status decision',async()=>{
  const h=runtime(saved());h.open();h.get('moc-status').value='impact_assessment';assert.equal(await h.context.mocSave(),true);assert.equal(h.stored().lifecycle_status,'impact_assessment');assert.equal(h.stored().proposed_change,'Proposed process');assert.equal(h.stored().pre_implementation_actions,'Train workers');
});

test('workflow unavailability allows recorded-stage content edits but blocks lifecycle moves',async()=>{
  const h=runtime(saved());h.context.AurisWorkflowService.configurePersistence({load:async()=>[],saveDraft(){},publish(){},rollback(){}});h.open();assert.deepEqual(h.values(),['screening']);h.get('moc-status').value='impact_assessment';assert.equal(await h.context.mocSave(),false);assert.equal(h.writes().length,0);h.get('moc-status').value='screening';assert.equal(await h.context.mocSave(),true);assert.equal(h.stored().lifecycle_status,'screening');
});

test('legacy content edits preserve the original status and new legacy requests cannot masquerade as Draft',async()=>{
  const record=saved();delete record.lifecycle_status;record.status='open';record.source_module='moc';record.source_id=record.id;
  const h=runtime(record,{legacy:true});h.open();assert.deepEqual(h.values(),['screening']);h.get('moc-reason').value='Retained legacy edit';assert.equal(await h.context.mocSave(),true);assert.equal(h.stored().status,'open');assert.equal(Object.hasOwn(h.writes()[0].request.b,'status'),false);assert.match(h.stored().description,/Retained legacy edit/);
  const fresh=runtime(null,{legacy:true});fresh.open();fresh.get('moc-title').value='New legacy';assert.equal(await fresh.context.mocSave(),false);assert.equal(fresh.writes().length,0);assert.match(fresh.messages.at(-1),/dedicated MOC register/);
});

test('stale/company/role changes retain form entries and prevent writes',async()=>{
  for(const change of [h=>h.changeCompany(),h=>h.deny(),h=>h.demote()]){const h=runtime(saved());h.open();h.get('moc-reason').value='Keep this text';change(h);assert.equal(await h.context.mocSave(),false);assert.equal(h.writes().length,0);assert.equal(h.get('moc-reason').value,'Keep this text');}
  const h=runtime(saved());h.open();h.setStored(saved('approved'));assert.equal(await h.context.mocSave(),false);assert.equal(h.writes().length,0);assert.match(h.messages.at(-1),/changed after you opened/);
});

test('pending save prevents duplicate writes and a changed company discards a delayed preflight',async()=>{
  let resolve;
  const h=runtime(saved(),{request:()=>new Promise(done=>{resolve=done;})});h.open();h.get('moc-reason').value='Retain pending edits';
  const pending=h.context.mocSave();assert.equal(await h.context.mocSave(),false);assert.equal(h.calls.length,1);h.changeCompany();resolve([saved()]);assert.equal(await pending,false);assert.equal(h.writes().length,0);assert.equal(h.get('moc-reason').value,'Retain pending edits');assert.equal(h.get('moc-save-btn').disabled,false);
});

test('an optimistic-write conflict keeps the open form and entered values with explicit recovery',async()=>{
  const h=runtime(saved(),{request:async(_url,request)=>request.m?[]:[saved()]});h.open();h.get('moc-reason').value='Keep conflicted changes';
  assert.equal(await h.context.mocSave(),false);assert.equal(h.writes().length,1);assert.equal(h.get('moc-form3view').style.display,'block');assert.equal(h.get('moc-reason').value,'Keep conflicted changes');assert.match(h.messages.at(-1),/entries are retained/);
});

test('cancellation and later deletion require an exact confirmed persisted row',async()=>{
  const h=runtime(saved('draft'));h.open();assert.equal(await h.context.mocDelete(),true);assert.equal(h.stored().lifecycle_status,'cancelled');assert.equal(h.writes()[0].request.m,'PATCH');
  const cancelled=runtime(saved('cancelled'));cancelled.open();assert.equal(await cancelled.context.mocDelete(),true);assert.equal(cancelled.writes()[0].request.m,'DELETE');assert.equal(cancelled.stored(),null);
  const changed=runtime(saved('draft'));changed.open();changed.context.appConfirmAction=async()=>{changed.changeCompany();return true;};assert.equal(await changed.context.mocDelete(),false);assert.equal(changed.writes().length,0);
});

test('form sections and secondary view controls preserve the exact input nodes, relationships, listeners and values',()=>{
  const h=runtime(saved());h.open();const field=h.get('moc-risk-review'),relationships=h.get('moc-connected-records');field.value='Existing draft controls';let calls=0;field.addEventListener('change',()=>calls++);
  h.get('moc-list').innerHTML='<div class="ave-toolbar"><label>View<select data-view-mode><option value="list">List</option><option value="board">Board</option></select></label><label>Group board by<select data-view-group disabled><option>Status</option></select></label><label>View name<input data-view-name value="Saved layout"></label><button data-view-save>Save view</button><label>Saved views<select data-view-saved><option>Existing view</option></select></label></div>';
  const savedView=h.get('moc-list').querySelector('[data-view-saved]');savedView.addEventListener('change',()=>calls++);
  vm.runInContext(read('moc-form-workspace.js'),h.context);
  assert.equal(h.get('moc-risk-review'),field);assert.equal(h.get('moc-connected-records'),relationships);assert.equal(field.value,'Existing draft controls');assert.equal(field.closest('section').id,'moc-phase-controls');assert.equal(relationships.closest('section').id,'moc-phase-verification');
  field.dispatchEvent({type:'change',bubbles:true});assert.equal(calls,1);assert.match(h.get('moc-form-progress').textContent,/of 4 sections/);assert.match(h.get('moc-lifecycle-help').textContent,/permitted next stage|role|requires/);
  const options=h.get('moc-list').querySelector('.moc-view-options');assert.ok(options);assert.equal(savedView.closest('details'),options);assert.equal(h.get('moc-list').querySelector('[data-view-mode]').closest('details'),null);savedView.dispatchEvent({type:'change'});assert.equal(calls,2);h.context.AurisMocFormWorkspace.mount();assert.equal(h.get('moc-form-fields').querySelectorAll('.moc-form-phase').length,4);
});
