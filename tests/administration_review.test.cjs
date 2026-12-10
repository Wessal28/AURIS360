'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('static Audit controls remain safe while the first lazy asset is pending',async()=>{
  const source=read('auris-core.js'),start=source.indexOf('function auditWorkspacePending()'),end=source.indexOf('function auditLabel(',start),messages=[];
  assert.ok(start>=0&&end>start);const c={toast:message=>messages.push(message),Promise};c.window=c;vm.createContext(c);vm.runInContext(source.slice(start,end),c);
  await c.loadAudit();c.auditRender();c.auditExportCsv();c.auditCopyDetails();assert.equal(messages.length,4);
  let loaded=0;c.AurisAuditTrail={load:()=>{loaded++;return Promise.resolve();}};await c.loadAudit();assert.equal(loaded,1);
});

function auditRuntime(){
  const nodes={},events={},modals=[],logs=[];
  const c={console:{warn:(...args)=>logs.push(args)},Date,Intl,Set,JSON,Promise,_authSessionGeneration:1,prof:{id:'actor',role:'admin'},co:{name:'Fixture company'},auditRows:[],AUDIT_EVENT_CONTRACT:{mandatory:['create','update']},toast(){},company:'a',activeRole:()=>c.prof.role,auditCanView:()=>c.prof.role==='admin',auditCompanyFilter:()=>c.company,isSA:()=>false,escH:value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])),auditLabel:value=>String(value||'').replace(/_/g,' '),AurisModuleRegistry:{get:key=>({events:{name:'Incident Management'},training:{name:'Training'}}[key])},navigator:{clipboard:{writeText:async()=>{}}}};
  function control(){return {value:'',textContent:'',options:[],dataset:{},isConnected:true,handlers:{},getClientRects:()=>[{}],addEventListener(name,fn){this.handlers[name]=fn;},focus(){c.document.activeElement=this;},replaceChildren(){this.options=[];this.value='';},appendChild(option){this.options.push(option);}};}
  const close=control(),done=control(),copy=control(),summary=control();
  for(const id of ['audit-count','audit-today-count','audit-shown-count','audit-filter-action','audit-filter-module','auditlog-search','audit-table-body','audit-scope-label'])nodes[id]=control();
  nodes['audit-table-body'].querySelectorAll=()=>[];nodes['audit-table-body'].querySelector=()=>control();
  c.document={activeElement:control(),getElementById:id=>nodes[id],addEventListener:(name,fn)=>events[name]=fn,removeEventListener:name=>delete events[name],createElement:tag=>tag==='option'?control():{className:'',innerHTML:'',handlers:{},querySelector:selector=>selector==='[data-audit-copy]'?copy:close,querySelectorAll:selector=>selector==='[data-audit-close]'?[close,done]:[close,summary,copy,done],addEventListener(name,fn){this.handlers[name]=fn;},remove(){this.removed=true;}},body:{appendChild:modal=>modals.push(modal)}};
  c.window=c;vm.createContext(c);vm.runInContext(read('auris-source-recovery.js'),c);vm.runInContext(read('audit-trail-workspace.js'),c);
  return {c,nodes,logs,events,modals,close,done};
}

test('audit module choices use stable distinct keys and compose search and action filters',async()=>{
  const h=auditRuntime();
  h.c.api=async()=>[
    {id:'a1',company_id:'a',module_name:'events',action:'create',summary:'Created first incident',actor_name:'Ada'},
    {id:'a2',company_id:'a',module_name:'training',action:'update',summary:'Reviewed training',actor_name:'Sam'},
    {id:'a3',company_id:'a',module_name:'events',action:'update',summary:'Updated incident',actor_name:'Ada'},
    {id:'a4',company_id:'a',related_table:null,action:'update',summary:'Legacy entry'}
  ];
  await h.c.AurisAuditTrail.load();
  assert.deepEqual(h.nodes['audit-filter-module'].options.map(option=>option.value),['','events','__unrecorded__','training']);
  assert.doesNotMatch(h.nodes['audit-table-body'].innerHTML,/Object Set/);
  h.nodes['audit-filter-module'].value='events';h.nodes['audit-filter-action'].value='update';h.nodes['auditlog-search'].value='ada';
  assert.deepEqual(Array.from(h.c.auditFilteredRows(),row=>row.id),['a3']);
  h.nodes['audit-filter-action'].value='';h.nodes['auditlog-search'].value='';h.nodes['audit-filter-module'].value='';
  assert.equal(h.c.auditFilteredRows().length,4);
  assert.match(h.c.AurisAuditTrail.timestamp('2026-12-10T09:30:00Z'),/10 Dec 2026/);
});

test('audit details identify Close, contain focus and restore the opener without changing evidence',async()=>{
  const h=auditRuntime(),row={id:'a1',company_id:'a',module_name:'events',details:{changed_fields:['target_date']},created_at:'2026-12-10T09:00:00Z'};
  h.c.api=async()=>[row];await h.c.AurisAuditTrail.load();
  const before=JSON.stringify(row),origin=h.c.document.activeElement;h.c.auditCopyDetails('a1');
  assert.match(h.modals[0].innerHTML,/aria-label="Close audit details"/);
  assert.match(h.modals[0].innerHTML,/<details><summary>Technical evidence<\/summary>/);
  assert.equal(h.c.document.activeElement,h.close);
  let prevented=false;h.events.keydown({key:'Tab',shiftKey:true,preventDefault(){prevented=true;}});
  assert.equal(prevented,true);assert.equal(h.c.document.activeElement,h.done);
  h.events.keydown({key:'Escape',preventDefault(){}});
  assert.equal(h.modals[0].removed,true);assert.equal(h.c.document.activeElement,origin);assert.equal(JSON.stringify(row),before);
});

test('audit loading errors are recoverable and foreign-company responses cannot be displayed',async()=>{
  const h=auditRuntime();h.c.api=async()=>{throw Error("Could not find table public.private_audit_table, token=very-secret");};await h.c.AurisAuditTrail.load();
  assert.match(h.nodes['audit-table-body'].innerHTML,/Retry|Support reference/);assert.doesNotMatch(h.nodes['audit-table-body'].innerHTML,/private_audit_table|very-secret/);
  h.c.api=async()=>[{id:'foreign',company_id:'b',summary:'Other company secret'}];await h.c.AurisAuditTrail.load();
  assert.doesNotMatch(h.nodes['audit-table-body'].innerHTML,/Other company secret/);assert.equal(h.c.auditFilteredRows().length,0);
});

test('late audit responses cannot populate a newly selected company',async()=>{
  const h=auditRuntime();let resolve;h.c.api=()=>new Promise(done=>resolve=done);const first=h.c.AurisAuditTrail.load();h.c.company='b';h.c.api=async()=>[];await h.c.AurisAuditTrail.load();resolve([{id:'old',company_id:'a',summary:'Old private audit'}]);await first;
  assert.doesNotMatch(h.nodes['audit-table-body'].innerHTML,/Old private audit/);assert.equal(h.c.auditFilteredRows().length,0);
});

function integrationRuntime(){
  const notices=[],requests=[],logs=[],handlers={};let company='a',role='admin';
  const host={innerHTML:'',querySelectorAll:()=>[],querySelector:()=>({addEventListener:(name,fn)=>handlers.retry=fn})};
  const c={console:{warn:(...args)=>logs.push(args)},Date,Promise,URL,Set,Map};c.window=c;vm.createContext(c);for(const file of ['auris-source-recovery.js','auris-integration-engine.js','auris-integration-centre.js'])vm.runInContext(read(file),c);
  const options={companyId:()=>company,role:()=>role,userId:()=> 'actor',request:async(path,options)=>{requests.push({path,options});return [];},notify:value=>notices.push(value)};
  return {c,host,options,requests,handlers,logs,notices,company:value=>company=value,role:value=>role=value};
}

test('unavailable integration dependencies show safe diagnostics and retry before allowing operations',async()=>{
  const h=integrationRuntime();h.options.request=async()=>{throw Error("Could not find public.data_exchange_runs at https://secret.example/?token=credential");};
  await h.c.AurisIntegrationCentre.mount(h.host,h.options);
  assert.match(h.host.innerHTML,/Integration services unavailable|Support reference|Retry services/);assert.doesNotMatch(h.host.innerHTML,/public\.|secret.example|credential|Save draft|Approve & activate/);
  h.options.request=async()=>[];await h.handlers.retry();assert.match(h.host.innerHTML,/Save draft/);
});

test('integration centre honours its existing role gate and ignores stale company data',async()=>{
  const h=integrationRuntime();h.role('employee');await h.c.AurisIntegrationCentre.mount(h.host,h.options);assert.equal(h.requests.length,0);assert.match(h.host.innerHTML,/restricted/);
  h.role('admin');const pending=[];h.options.request=()=>new Promise(done=>pending.push(done));const first=h.c.AurisIntegrationCentre.mount(h.host,h.options);await tick();h.company('b');h.options.request=async()=>[];await h.c.AurisIntegrationCentre.mount(h.host,h.options);const current=h.host.innerHTML;pending.forEach(resolve=>resolve([]));await first;assert.equal(h.host.innerHTML,current);
});

test('lifecycle failures offer a retry without exposing database diagnostics',async()=>{
  const c={console:{warn(){}},Date,Promise,WeakMap};c.window=c;vm.createContext(c);vm.runInContext(read('auris-module-registry.js'),c);c.AurisModuleRuntime={readiness:()=>({ready:true})};c.AurisPlatformServices={};vm.runInContext(read('auris-source-recovery.js'),c);vm.runInContext(read('auris-application-lifecycle.js'),c);
  const host={innerHTML:'',querySelector:()=>({addEventListener(){}})};c.AurisApplicationLifecycle.configurePersistence({load:async()=>{throw Error('public.application_upgrade_runs not found, secret=private');},beginUpgrade(){},finishUpgrade(){},rollback(){}});
  await assert.rejects(c.AurisApplicationLifecycle.renderOperations(host,'a'));
  assert.match(host.innerHTML,/lifecycle evidence unavailable|Support reference|Retry lifecycle history/);assert.doesNotMatch(host.innerHTML,/application_upgrade_runs|secret=private/);
});

function coreFunction(name){const source=read('auris-core.js'),start=source.search(new RegExp('^(?:async )?function '+name+'\\(','m'));assert.ok(start>=0,name);const tail=source.slice(start),firstLine=tail.split('\n')[0];try{new vm.Script(firstLine);return firstLine;}catch{}for(const end of tail.matchAll(/^}\s*$/gm)){const value=tail.slice(0,end.index+end[0].length);try{new vm.Script(value);return value;}catch{}}throw Error(name);}

test('catalogue sync summary excludes disconnected history and a connector test never writes Connected',async()=>{
  const nodes={},requests=[],c={console,Date,Intl,JSON,Object,Array,prof:{id:'actor'},_authSessionGeneration:1,activeRole:()=> 'admin',ccid:()=> 'a',cf:()=> '&company_id=eq.a',integLoadedScope:JSON.stringify(['actor','admin','a','&company_id=eq.a',1]),integLoadIssue:null,INTEGRATIONS_CATALOGUE:[{key:'known',type:'erp',name:'Fictional ERP',desc:'Fixture description'}],INTEG_TYPE_CFG:{erp:{label:'ERP'}},STATUS_CFG:{disconnected:{label:'Not connected'},pending:{label:'Pending'},connected:{label:'Connected'}},integAllData:[{integration_key:'known',status:'disconnected',last_sync:'2026-01-02T03:04:00Z'}],escH:value=>String(value??''),toast(){},api:async(...args)=>requests.push(args),document:{getElementById:id=>nodes[id]||null}};
  nodes['integ-grid']={innerHTML:'',querySelectorAll:()=>[]};nodes['integ-status-banner']={style:{},innerHTML:'',querySelector:()=>null};for(const id of ['integ-m3connected','integ-m3available','integ-m3errors','integ-m3last-sync','integ-status-text'])nodes[id]={textContent:''};c.window=c;vm.createContext(c);for(const name of ['integScope','integTime','integIcon','integRenderGrid','integTest'])vm.runInContext(coreFunction(name),c);
  c.integRenderGrid('all');assert.equal(nodes['integ-m3connected'].textContent,'0');assert.equal(nodes['integ-m3last-sync'].textContent,'No connected sync recorded');assert.match(nodes['integ-grid'].innerHTML,/Historical sync/);
  await c.integTest();assert.equal(requests.length,0);assert.equal(nodes['integ-status-text'].textContent,'Verification unavailable');
});

test('permission matrix presentation filters one role and module without granting account actions',()=>{
  const nodes={'roles-matrix-head':{},'roles-matrix-body':{},'roles-column-select':{value:'hse_officer'},'roles-module-search':{value:'training'},'roles-show-legacy':{checked:false}},c={document:{getElementById:id=>nodes[id]},ROLE_KEYS:['hse_officer','admin','manager'],AurisModuleRegistry:{list:()=>[{key:'training',name:'Training'},{key:'audit',name:'Audit Trail'}]},usersRoleLabel:key=>key,usersRoleModuleVisible:()=>true,escH:value=>String(value)};
  c.window=c;vm.createContext(c);vm.runInContext(coreFunction('rolesRenderMatrix'),c);c.rolesRenderMatrix();assert.match(nodes['roles-matrix-head'].innerHTML,/hse_officer/);assert.doesNotMatch(nodes['roles-matrix-head'].innerHTML,/admin|manager/);assert.match(nodes['roles-matrix-body'].innerHTML,/Training/);assert.doesNotMatch(nodes['roles-matrix-body'].innerHTML,/Audit Trail|Approve/);
});
