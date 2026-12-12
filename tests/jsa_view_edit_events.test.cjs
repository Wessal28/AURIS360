const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
const core=read('auris-core.js');
const model=read('tests/header_report_integration.test.cjs').split('class Node{')[1].split('\nfunction runtime(){')[0];
function part(start,end){const a=core.indexOf(start),b=core.indexOf(end,a);assert.ok(a>=0&&b>a,start);return core.slice(a,b);}
const rows=[
  {id:'jsa-a',company_id:'A',jsa_ref:'JSA-001',title:'Fictional first task',status:'draft',revision:3,location:'Workshop',job_description:'First task details',work_order_ref:'WO-A',steps:[{task:'Isolate',hazards:['Stored energy'],controls:['Lock out'],ppe:['Gloves']}]},
  {id:'jsa-b',company_id:'A',jsa_ref:'JSA-002',title:'Fictional second task',status:'draft',revision:2,location:'Yard',job_description:'Second task details',work_order_ref:'WO-B',steps:[{task:'Inspect',hazards:['Moving plant'],controls:['Segregate area'],ppe:['Vest']}]},
  {id:'jsa-foreign',company_id:'B',title:'Foreign JSA',status:'draft',steps:[]}
];

function runtime(options={}){
  const Node=vm.runInNewContext('class Node{'+model+';Node',{assert});
  const originalValue=Object.getOwnPropertyDescriptor(Node.prototype,'value');
  Object.defineProperty(Node.prototype,'value',{get(){return this.tagName==='TEXTAREA'&&this._value===undefined?this.textContent:originalValue.get.call(this);},set(value){originalValue.set.call(this,value);}});
  Node.prototype.dispatchEvent=function(event){
    event.target ||= this;
    for(const handler of this.events[event.type]||[])handler.call(this,event);
    if(event.bubbles&&!event.cancelBubble&&this.parentElement)this.parentElement.dispatchEvent(event);
    return !event.defaultPrevented;
  };
  const doc=new Node('document'),body=doc.appendChild(new Node('body'));
  Node.prototype.focus=function(){doc.activeElement=this;};
  doc.body=body;doc.createElement=tag=>new Node(tag);doc.getElementById=id=>body.querySelector('#'+id);
  const html=read('index.html'),start=html.indexOf('<div id="ra-jsa-form"'),end=html.indexOf('<!-- -- HAZARD LIBRARY VIEW',start);
  body.innerHTML='<section id="page-risk" class="page active"><div id="ra-list-view"><button id="ra-ltab-jsa">JSA / JHA</button><div id="ra-list"></div><div id="ra-jsa-list"></div><div id="ra-hira-list"></div></div><div id="ra-new-panel"></div>'+html.slice(start,end)+'</section>';
  doc.getElementById('ra-jsa-form').style.display='none';
  let company='A',manager=true,access=true,admin=false,confirmResult=true;
  const reads=[],writes=[],messages=[],prompts=[];
  const c={document:doc,prof:{id:'reviewer',role:'manager',full_name:'Reviewer'},activeRole:()=>c.prof.role,ccid:()=>company,cf:()=> '&company_id=eq.'+company,isMgr:()=>manager,canAccessPage:()=>access,canAdministerControlledRecord:()=>admin,
    escH:value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])),personFullName:person=>person.full_name,
    fillPersonSelect:(id,value='')=>{const select=doc.getElementById(id);select.replaceChildren();const option=doc.createElement('option');option.value=value;option.textContent=value||'Select person';select.appendChild(option);select.value=value;},
    setSelectValueWithFallback:(id,value)=>{const select=doc.getElementById(id);if(!select.options.some(option=>option.value===value)){const option=doc.createElement('option');option.value=value;option.textContent=value+' (saved)';select.appendChild(option);}select.value=value;},
    displayRecordRef:row=>row.jsa_ref||'READ ONLY',toast:message=>messages.push(message),toastActionError:(_action,_module,error)=>messages.push(error.message),console:{error(){}},
    confirm:message=>{prompts.push(message);return confirmResult;},nextCompanyRef:async()=> 'JSA-NEW',fixtureRows:structuredClone(rows),
    api:(url,request={})=>{if(!request.m){reads.push(url);return options.read?options.read(url):Promise.resolve([]);}writes.push({url,request});if(options.write)return options.write(url,request);return Promise.resolve([{...request.b,id:'jsa-a',company_id:company,updated_at:'2026-12-10T15:00:00Z'}]);}};
  c.window=c;c.escH2=c.escH;vm.createContext(c);
  vm.runInContext(part('let raAllJSA=','let raLegalRefs='),c);vm.runInContext('raAllJSA=fixtureRows;',c);
  vm.runInContext(part('function controlledStatusIsLocked(','function controlledLockMessage('),c);
  vm.runInContext(part('function raRenderJSAList(){','function raRenderHIRAList(){'),c);
  vm.runInContext(part('async function raLoadJSAList(){','function raFilterList(){'),c);
  vm.runInContext(part('// -- JSA / JHA Builder','// -- Bowtie button'),c);
  vm.runInContext(part('function aurisReadOnlyRecordModal(','function aurisRowRecordId('),c);
  vm.runInContext(part('function jsaOpenReadOnly(','async function auditOpenReadOnly('),c);
  c.raListTab=()=>c.raRenderJSAList();
  // Execute both real document delegates. Their ordering must never turn Edit
  // into the row's read-only action, including a click on the nested icon.
  for(const file of options.reverse?['auris-runtime-event-handlers.js','auris-generated-event-handlers.js']:['auris-generated-event-handlers.js','auris-runtime-event-handlers.js'])vm.runInContext(read(file),c);
  vm.runInContext(read('auris-static-event-handlers.js'),c);
  c.raRenderJSAList();
  function button(id,action){return doc.getElementById('ra-jsa-list').querySelectorAll('button').find(node=>node.dataset.id===id&&node.dataset.jsaAction===action);}
  function activate(node,keyboard=false){
    node.focus();const target=keyboard?node:node.querySelector('i')||node;
    target.dispatchEvent({type:'click',bubbles:true,detail:keyboard?0:1,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.cancelBubble=true;}});
  }
  return {c,doc,body,reads,writes,messages,prompts,button,activate,get:id=>doc.getElementById(id),switchCompany:()=>{company='B';},demote:()=>{manager=false;},deny:()=>{access=false;},admin:()=>{admin=true;},confirm:value=>{confirmResult=value;}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('View and Edit each open one intended surface through both real document delegates',()=>{
  for(const reverse of [false,true])for(const id of ['jsa-a','jsa-b']){
    const h=runtime({reverse});const view=h.button(id,'view'),edit=h.button(id,'edit');
    assert.equal(view.getAttribute('type'),'button');assert.equal(edit.getAttribute('type'),'button');assert.equal(edit.closest('tr').getAttribute('data-auris-generated-onclick'),null);
    h.activate(edit);assert.equal(h.get('ra-jsa-form').style.display,'block');assert.equal(h.get('jsa-title').value,rows.find(row=>row.id===id).title);assert.equal(h.get('auris-readonly-record-modal'),null);assert.equal(h.doc.activeElement,h.get('jsa-title'));
    assert.equal(h.c.jsaFormBack(),true);h.activate(h.button(id,'view'));assert.ok(h.get('auris-readonly-record-modal'));assert.equal(h.get('ra-jsa-form').style.display,'none');assert.match(h.get('auris-readonly-record-modal').textContent,new RegExp(rows.find(row=>row.id===id).title));assert.equal(h.writes.length,0);
  }
});

test('native keyboard activation returns focus from Close and Back without saving',()=>{
  const h=runtime();h.activate(h.button('jsa-b','view'),true);const modal=h.get('auris-readonly-record-modal');assert.ok(modal);
  modal.dispatchEvent({type:'keydown',key:'Escape',preventDefault(){},bubbles:true});assert.equal(h.get('auris-readonly-record-modal'),null);assert.equal(h.doc.activeElement,h.button('jsa-b','view'));
  h.activate(h.button('jsa-b','edit'),true);const back=h.get('ra-jsa-form').querySelector('[data-auris-onclick="h0403"]');h.activate(back,true);assert.equal(h.get('ra-jsa-form').style.display,'none');assert.equal(h.doc.activeElement,h.button('jsa-b','edit'));assert.equal(h.prompts.length,0);assert.equal(h.writes.length,0);
});

test('discard cancellation keeps JSA inputs and steps, confirmation returns to its exact row',()=>{
  const h=runtime();h.activate(h.button('jsa-a','edit'));const controls=h.get('jsa-steps-container').querySelector('.jsa-controls');controls.value='Unsaved control review';h.get('jsa-title').value='Unsaved title';
  h.confirm(false);assert.equal(h.c.jsaFormBack(),false);assert.equal(h.get('ra-jsa-form').style.display,'block');assert.equal(controls.value,'Unsaved control review');assert.equal(h.c.jsaEdit('jsa-b'),false);assert.equal(h.get('jsa-title').value,'Unsaved title');assert.equal(h.writes.length,0);
  h.confirm(true);assert.equal(h.c.jsaFormBack(),true);assert.equal(h.doc.activeElement,h.button('jsa-a','edit'));assert.equal(h.writes.length,0);
});

test('current company, role and controlled-record checks guard direct and stale row actions',()=>{
  const h=runtime();assert.equal(h.button('jsa-foreign','view'),undefined);const stale=h.button('jsa-a','edit');h.switchCompany();h.activate(stale);assert.equal(h.get('ra-jsa-form').style.display,'none');assert.equal(h.get('auris-readonly-record-modal'),null);
  const denied=runtime();denied.demote();assert.equal(denied.c.jsaEdit('jsa-a'),false);assert.equal(denied.c.jsaNew(),false);denied.deny();denied.activate(denied.button('jsa-a','view'));assert.equal(denied.get('auris-readonly-record-modal'),null);assert.equal(denied.writes.length,0);
  const locked=runtime();vm.runInContext("raAllJSA[0].status='active';",locked.c);locked.c.raRenderJSAList();assert.equal(locked.button('jsa-a','edit'),undefined);assert.equal(locked.c.jsaEdit('jsa-a'),false);assert.ok(locked.button('jsa-a','view'));
});

test('late work-order reads cannot replace a newer JSA or restore options after Back',async()=>{
  const pending=[];const h=runtime({read:url=>new Promise(resolve=>pending.push({url,resolve}))});h.activate(h.button('jsa-a','edit'));h.activate(h.button('jsa-b','edit'));
  pending[0].resolve([{id:'work-a',company_id:'A',ref_number:'WRONG-A',title:'Earlier work'}]);await settle();assert.equal(h.get('jsa-wo-ref').value,'WO-B');assert.ok(!h.get('jsa-wo-ref').options.some(option=>option.value==='WRONG-A'));
  h.c.jsaFormBack();pending[1].resolve([{id:'work-b',company_id:'A',ref_number:'LATE-B'}]);await settle();assert.ok(!h.get('jsa-wo-ref').options.some(option=>option.value==='LATE-B'));assert.equal(h.writes.length,0);
});

test('new Draft and recorded-stage JSA content rules reject tampering and preserve saved revision',async()=>{
  const fresh=runtime();fresh.c.jsaNew();assert.deepEqual(Array.from(fresh.get('jsa-status').options,node=>node.value),['draft']);fresh.get('jsa-title').value='New example';fresh.get('jsa-status').value='active';assert.equal(await fresh.c.jsaSave(),false);assert.equal(fresh.writes.length,0);
  const h=runtime();h.activate(h.button('jsa-a','edit'));h.get('jsa-title').value='Edited example';assert.equal(await h.c.jsaSave(),true);assert.equal(h.writes.length,1);assert.equal(h.writes[0].request.b.revision,3);assert.equal(h.writes[0].request.b.status,'draft');assert.match(h.writes[0].url,/company_id=eq.A&status=eq.draft/);assert.equal(h.c.jsaCanLeave(),true);
  const approved=runtime();approved.admin();approved.c.prof.role='admin';vm.runInContext("raAllJSA[0].status='active';",approved.c);approved.c.raRenderJSAList();assert.equal(approved.button('jsa-a','edit'),undefined);assert.equal(approved.c.jsaEdit('jsa-a'),false);approved.c.jsaOpenReadOnly('jsa-a');assert.match(approved.get('auris-readonly-record-modal').textContent,/read-only. Create a new Draft/);assert.equal(approved.writes.length,0);assert.equal(approved.c.jsaNew(),true);assert.deepEqual(Array.from(approved.get('jsa-status').options,node=>node.value),['draft']);assert.equal(vm.runInContext("raAllJSA[0].status",approved.c),'active');
});

test('a historical Active JSA cannot be saved from an editor opened before its stage changed',async()=>{
 const h=runtime();h.admin();h.c.prof.role='admin';h.c.jsaEdit('jsa-a');h.get('jsa-title').value='Retain an unsaved correction';vm.runInContext("raAllJSA[0].status='active';",h.c);assert.equal(await h.c.jsaSave(),false);assert.equal(h.writes.length,0);assert.equal(h.get('jsa-title').value,'Retain an unsaved correction');assert.match(h.messages.join(' '),/Historical Active JSAs are read-only. Create a new Draft/);assert.equal(vm.runInContext('raAllJSA[0].revision',h.c),3);
});

test('stale JSA list loads cannot replace a newer response or cross company scope',async()=>{
  const pending=[];const h=runtime({read:url=>new Promise(resolve=>pending.push({url,resolve}))});
  const earlier=h.c.raLoadJSAList(),latest=h.c.raLoadJSAList();pending[1].resolve([rows[1],rows[2]]);await latest;assert.deepEqual(Array.from(vm.runInContext('raAllJSA.map(row=>row.id)',h.c)),['jsa-b']);pending[0].resolve([rows[0]]);await earlier;assert.deepEqual(Array.from(vm.runInContext('raAllJSA.map(row=>row.id)',h.c)),['jsa-b']);
  const changed=h.c.raLoadJSAList();h.switchCompany();pending[2].resolve([rows[0]]);await changed;h.c.raRenderJSAList();assert.equal(h.button('jsa-a','view'),undefined);assert.equal(h.writes.length,0);
});

test('failed or stale save confirmation keeps the JSA builder dirty and scope changes prevent requests',async()=>{
  const h=runtime({write:async()=>[]});h.activate(h.button('jsa-a','edit'));h.get('jsa-title').value='Retain conflicted title';assert.equal(await h.c.jsaSave(),false);assert.equal(h.get('ra-jsa-form').style.display,'block');assert.equal(h.get('jsa-title').value,'Retain conflicted title');h.confirm(false);assert.equal(h.c.jsaCanLeave(),false);assert.match(h.messages.at(-1),/could not be confirmed/);
  const stale=runtime();stale.activate(stale.button('jsa-a','edit'));stale.switchCompany();assert.equal(await stale.c.jsaSave(),false);assert.equal(stale.writes.length,0);
});

// Run the real module layout, risk adapter and dropdown delegates around the
// actual JSA builder. A router-only test misses adapters hiding the form first.
function navigationRuntime(){
  const h=runtime(),page=h.get('page-risk'),header=h.doc.createElement('div'),tabs=h.doc.createElement('nav'),frames=[],calls=[];
  header.className='page-header';tabs.className='module-tabs';page.insertBefore(tabs,page.firstChild);page.insertBefore(header,tabs);
  for(const id of ['ra-form3view','ra-library-view','ra-manual-form','ra-specific-form']){const node=h.doc.createElement('div');node.id=id;node.style.display='none';page.appendChild(node);}
  for(const key of ['ra','hira']){const node=h.doc.createElement('button');node.id='ra-ltab-'+key;node.setAttribute('data-auris-onclick',key==='ra'?'h0334':'h0336');h.get('ra-list-view').appendChild(node);}
  h.get('ra-ltab-jsa').setAttribute('data-auris-onclick','h0335');
  Object.assign(h.c,{AurisModuleRuntime:{register(){}},AurisUserAccess:{currentProfile:()=>null,sectionAllowed:()=>true,requestIssue:()=>null},requestAnimationFrame:fn=>frames.push(fn),MutationObserver:class{observe(){}},RX:{view:'register'},raCurrentListTab:'jsa',
    ensureShell:()=>calls.push('shell'),renderDashboard:()=>calls.push('dashboard'),updateActionMetric(){},renderOverdueActions:()=>calls.push('overdue'),renderMyWork:()=>calls.push('mywork'),raFilterList:()=>calls.push('filter'),raRenderHIRAList:()=>calls.push('hira'),
    raLoadTemplates:()=>calls.push('templates'),libTab:()=>calls.push('library'),wsReturnToWork:()=>{calls.push('work-return');return false;},loadOperational:async()=>calls.push('operational'),raxQueueDueReviewReminders:async()=>calls.push('reminders')});
  vm.runInContext(part('async function loadRA(){','// -- List Tab'),h.c);
  vm.runInContext(part('function raListTab(tab, btn){','async function raLoadList(){'),h.c);
  h.c.raLoadList=()=>calls.push('ra-list');h.c.raLoadJSAList=()=>calls.push('jsa-list');
  for(const name of ['auris-module-registry.js','auris-module-layout.js','auris-priority-module-adapters.js'])vm.runInContext(read(name),h.c);
  const upgrade=read('risk-assessment-upgrade.js');
  vm.runInContext(upgrade.slice(upgrade.indexOf('window.raxSwitch='),upgrade.indexOf('function updateActionMetric()')),h.c);
  h.c.baseLoad=h.c.loadRA;h.c.baseShowList=h.c.raShowList;
  vm.runInContext(upgrade.slice(upgrade.indexOf('window.raShowList='),upgrade.indexOf("try{if(typeof L!==")),h.c);
  h.c.AurisModuleLayout.setView('risk','jsa');
  vm.runInContext(read('auris-section-picker.js'),h.c);
  const flush=()=>{for(let i=0;frames.length&&i<20;i++)frames.shift()();assert.equal(frames.length,0);};flush();
  h.activate(h.button('jsa-a','edit'));h.get('jsa-title').value='Retain this unsaved JSA';h.get('jsa-steps-container').querySelector('.jsa-controls').value='Retain this unsaved step control';
  const picker=page.querySelector('.auris-section-picker select');assert.ok(picker);
  const choose=id=>{picker.value=String(h.c.AurisModuleLayout.get('risk').views.findIndex(view=>view.id===id));picker.dispatchEvent({type:'change',bubbles:true,preventDefault(){},stopPropagation(){this.cancelBubble=true;}});flush();};
  return Object.assign(h,{page,calls,picker,choose,header});
}

test('real risk dropdown cancels before hiding dirty JSA or changing the selected module view',()=>{
  for(const target of ['dashboard','overdue','mywork','register','hira','jsa']){
    const h=navigationRuntime();h.confirm(false);const beforeCalls=h.calls.length;h.choose(target);
    assert.equal(h.get('ra-jsa-form').style.display,'block',target);assert.equal(h.c.AurisModuleLayout.current('risk'),'jsa',target);assert.equal(h.picker.selectedOptions[0].textContent,'JSA / JHA',target);assert.equal(h.calls.length,beforeCalls,target);
    assert.equal(h.get('jsa-title').value,'Retain this unsaved JSA');assert.equal(h.get('jsa-steps-container').querySelector('.jsa-controls').value,'Retain this unsaved step control');assert.equal(h.prompts.length,1,target);assert.equal(h.writes.length,0);
    h.confirm(true);h.choose(target);assert.equal(h.get('ra-jsa-form').style.display,'none',target);assert.equal(h.c.AurisModuleLayout.current('risk'),target,target);assert.equal(h.prompts.length,2,'Confirm once for each navigation attempt');assert.equal(h.writes.length,0);
  }
});

test('header New RA, Libraries, Refresh and direct list routes preserve dirty JSA on cancellation',async()=>{
  for(const route of ['new','library','refresh','list']){
    const h=navigationRuntime();h.confirm(false);const beforeCalls=h.calls.length;
    const invoke=async()=>{if(route==='new')h.header.querySelector('[data-layout-action="primary"]').click();else if(route==='library')h.header.querySelector('[data-layout-command="libraries"]').click();else if(route==='refresh')h.header.querySelector('[data-layout-action="refresh"]').click();else h.c.raShowList();await settle();};
    await invoke();assert.equal(h.get('ra-jsa-form').style.display,'block',route);assert.equal(h.get('jsa-title').value,'Retain this unsaved JSA',route);assert.equal(h.c.AurisModuleLayout.current('risk'),'jsa',route);assert.equal(h.calls.length,beforeCalls,route);assert.equal(h.prompts.length,1,route);assert.equal(h.writes.length,0);
    h.confirm(true);await invoke();assert.equal(h.get('ra-jsa-form').style.display,'none',route);assert.equal(h.prompts.length,2,route);assert.equal(h.writes.length,0);
    if(route==='new')assert.ok(h.calls.includes('templates'));
    if(route==='library')assert.ok(h.calls.includes('library'));
    if(route==='refresh')assert.ok(h.calls.includes('operational'));
    if(route==='list')assert.ok(h.calls.includes('ra-list'));
  }
});

test('legacy risk register tab delegates guard the dirty JSA before changing view and leave only after confirmation',()=>{
  for(const id of ['ra-ltab-ra','ra-ltab-jsa','ra-ltab-hira']){
    const h=navigationRuntime();h.confirm(false);const beforeCalls=h.calls.length;
    h.activate(h.get(id));assert.equal(h.c.AurisModuleLayout.current('risk'),'jsa',id);assert.equal(h.get('ra-jsa-form').style.display,'block',id);assert.equal(h.get('jsa-title').value,'Retain this unsaved JSA');assert.equal(h.calls.length,beforeCalls);assert.equal(h.prompts.length,1);
    h.confirm(true);h.activate(h.get(id));assert.equal(h.get('ra-jsa-form').style.display,'none',id);assert.equal(h.get('ra-list-view').style.display,'block');assert.equal(h.c.AurisModuleLayout.current('risk'),id==='ra-ltab-ra'?'register':id.slice('ra-ltab-'.length));assert.equal(h.prompts.length,2);assert.equal(h.writes.length,0);
  }
});

function sidebarRuntime(){
  const h=navigationRuntime(),target=h.doc.createElement('section'),nav=h.doc.createElement('div');
  target.id='page-training';target.className='page';target.style.getPropertyValue=key=>target.style[key]||'';target.style.removeProperty=key=>delete target.style[key];h.body.appendChild(target);
  nav.className='nav-item';nav.setAttribute('data-auris-onclick','h0050');nav.textContent='Training';h.body.appendChild(nav);
  Object.assign(h.c,{AurisModuleRuntime:null,innerWidth:1440,
    AurisCommandCentre:{recordOpen:name=>h.calls.push('record-open:'+name)},AurisNavigationTrail:{begin:name=>{h.calls.push('navigation-begin:'+name);return {};},commit:()=>h.calls.push('navigation-commit')},AurisModuleHeader:{preparePage:()=>h.calls.push('header-prepare')},
    closeTransientOverlays:()=>h.calls.push('close-overlays'),peopleCloseProfile(){},usersCloseModal(){},peopleFormVisible(){},activatePageNavigation:name=>h.calls.push('sidebar-active:'+name),moduleLoaderFor:()=>{h.calls.push('resolve-loader');return ()=>h.calls.push('training-loader');}});
  h.c.AurisUserAccess.activateSections=()=>h.calls.push('access-sections');
  vm.runInContext(part('function showPage(name,el,navigationOptions){','function toggleForm('),h.c);
  return Object.assign(h,{target,nav});
}

test('actual sidebar document delegate cancels dirty JSA before global navigation, and confirmation leaves without saving',()=>{
  const h=sidebarRuntime();h.confirm(false);const beforeCalls=h.calls.length;
  h.activate(h.nav);assert.equal(h.get('page-risk').classList.contains('active'),true);assert.equal(h.target.classList.contains('active'),false);assert.equal(h.get('ra-jsa-form').style.display,'block');assert.equal(h.get('jsa-title').value,'Retain this unsaved JSA');assert.equal(h.c.AurisModuleLayout.current('risk'),'jsa');assert.equal(h.calls.length,beforeCalls);assert.equal(h.prompts.length,1);assert.equal(h.writes.length,0);
  h.confirm(true);h.activate(h.nav);assert.equal(h.get('page-risk').classList.contains('active'),false);assert.equal(h.target.classList.contains('active'),true);assert.equal(h.get('ra-jsa-form').style.display,'none');assert.ok(h.calls.includes('training-loader'));assert.ok(h.calls.includes('navigation-begin:training'));assert.equal(h.prompts.length,2);assert.equal(h.writes.length,0);
});

test('global JSA leave handling preserves access denial and does not reopen old dirty-state prompts after leaving',()=>{
  const denied=sidebarRuntime();denied.deny();const beforeCalls=denied.calls.length;denied.activate(denied.nav);assert.equal(denied.get('ra-jsa-form').style.display,'block');assert.equal(denied.get('page-risk').classList.contains('active'),true);assert.equal(denied.calls.length,beforeCalls);assert.equal(denied.prompts.length,0);assert.equal(denied.writes.length,0);
  const h=sidebarRuntime();h.confirm(true);h.activate(h.nav);assert.equal(h.prompts.length,1);h.c.showPage('training');assert.equal(h.prompts.length,1,'A hidden JSA from the previous page is not an active editor');assert.equal(h.writes.length,0);
});
