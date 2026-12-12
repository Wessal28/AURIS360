'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8'),core=read('auris-core.js');
function part(start,end){const a=core.indexOf(start),b=core.indexOf(end,a);assert.ok(a>=0&&b>a,start);return core.slice(a,b);}
const defer=()=>{let resolve;return {promise:new Promise(done=>resolve=done),resolve};},tick=()=>new Promise(done=>setImmediate(done));
function runtime(){
 const identity={company:{id:'co-a'},profile:{id:'user-a',company_id:'co-a'},role:'manager'},nodes={},calls=[],messages=[],confirmations=[],state={rendered:0,checkScores:0};let apiHook,confirmHook;
 function node(id=''){return {id,value:'',textContent:'',innerHTML:'',disabled:false,isConnected:true,style:{display:'none'},attrs:{},children:[],setAttribute(key,value){this.attrs[key]=value;},getAttribute(key){return this.attrs[key]||null;},addEventListener(){},remove(){this.isConnected=false;},appendChild(child){this.children.push(child);return child;},querySelector(selector){return selector==='[data-auris-onclick="h0182"]'?nodes.saveInspection:null;},querySelectorAll(){return [];},focus(){},classList:{contains:()=>true,add(){},remove(){}}};}
 for(const id of ['page-workschedule','ws-list-view','ws-week-view','ws-gantt-view','ws-detail-view','ws-form3view','ws-tbt-form','ws-te-form','ws-te-checklist-view','saveInspection'])nodes[id]=node(id);
 const document={activeElement:null,getElementById:id=>nodes[id]||=(node(id)),createElement:()=>node(),querySelectorAll:()=>[],addEventListener(){},removeEventListener(){}};
 const row={id:'work-a',company_id:'co-a',title:'Fictional pump service',ref_number:'WO-001',status:'planned',updated_at:'2026-12-12T08:00:00Z',priority:'high',risk_level:'medium',requires_ra:false,prestart_id:'pre-a',team_members:'Fictional Ada',supervisor_id:'person-a',supervisor_name:'Fictional Ada'};
 const c={window:null,document,URL,URLSearchParams,Date,console:{error(){}},location:{search:''},setTimeout:()=>1,clearTimeout(){},wsAllData:[row],wsCurrentId:row.id,wsEditingId:null,wsScheduleView:'list',wsWeekOffset:0,prof:identity.profile,
   ccid:()=>identity.company.id,isMgr:()=>identity.role==='manager',canAccessPage:()=>true,tenantPeople:()=>c.people.filter(person=>person.company_id===identity.company.id),people:[{id:'person-a',company_id:'co-a',first_name:'Fictional',last_name:'Ada'},{id:'foreign',company_id:'co-b',first_name:'Private',last_name:'Worker'}],
   escH:value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])),deepLinkRecordUrl:()=> 'https://example.test/',wsRestEqValue:encodeURIComponent,
   toast:message=>messages.push(message),toastActionError:(_a,_m,error)=>messages.push(error.message),appConfirmAction:async options=>{confirmations.push(options);return confirmHook?confirmHook(options):true;},
   WS_STATUS_CFG:Object.fromEntries(['planned','approved','in_progress','on_hold','completed','cancelled'].map(status=>[status,[status,status,status]])),WS_PRIORITY_CFG:{high:['',''],medium:['','']},WS_RISK_CFG:{medium:['','']},WS_TYPE_LABELS:{},
   wsBadge:status=>String(status),wsDateLabel:value=>value||'Not recorded',wsLinkedRefButton:()=>'',wsRenderLinkedRecords(){},wsRenderActionStatuses(){},wsGetCurrent:()=>c.wsAllData.find(item=>item.id===c.wsCurrentId)||{},wsTbtRenderAttendees(){},
   wsTEItems:[],wsTELoadError:'',toolsAllData:[],wsChkToolId:null,wsChkToolName:'',wsChkToolCat:'',wsChkItemIdx:0,wsTbtSavedId:null,wsTbtAttendees:[],wsTERenderItems:()=>state.rendered++,wsChkScore:()=>state.checkScores++,
   AurisPlatformServices:{ready:()=>true,auth:{isAuthenticated:()=>true,current:()=>identity},rbac:{requireAccess(){}}},
   api:async(url,options)=>{calls.push({url,options});if(apiHook){const value=await apiHook(url,options);if(value!==undefined)return value;}if(options?.m==='PATCH')return [{...row,...options.b}];if(url.startsWith('/tools_register?'))return [{id:'tool-a',company_id:'co-a',name:'Fictional ladder',category:'access',ref_number:'EQ-001'}];if(url.startsWith('/work_schedule_links?'))return [{company_id:'co-a',work_order_id:row.id,record_id:'tool-a',record_ref:'EQ-001'}];if(url.startsWith('/tool_checklist_templates?'))return [{check_item:'Fictional visual check'}];return [];}
 };c.window=c;vm.createContext(c);vm.runInContext(read('auris-work-schedule-workspace.js'),c);
 for(const [start,end] of [['async function wsShowDetail(','function wsRenderActionStatuses('],['var wsStatusPending=','function wsEditCurrent('],['function wsOpenToolboxTalk(','async function wsOpenPreStart('],['async function wsBackToDetail(','// -- TOOLBOX TALK FORM'],['function wsTEErrorMessage(','function wsTEPickerClose('],['async function wsTEOpenChecklist(','var wsChkItemIdx='],['var wsChkSavePending=','function wsBackToTEForm('],['function wsBackToTEForm(','function wsLinkedRefButton(']])vm.runInContext(part(start,end),c);
 return {c,nodes,row,calls,messages,confirmations,state,identity,api:hook=>apiHook=hook,confirm:hook=>confirmHook=hook,manage:async()=>{const surface=c.wsSurfaceStart('manage',{recordId:row.id});await c.wsShowDetail(row.id,{surface});return surface;}};
}
test('status updates retain soft HSE confirmation and accept only an exact timestamp-scoped saved record',async()=>{
 const h=runtime();await h.manage();h.row.requires_ra=true;h.row.prestart_id=null;h.confirm(()=>false);assert.equal(await h.c.wsUpdateStatus('in_progress'),false);assert.equal(h.calls.length,0);assert.match(h.confirmations[0].message,/risk assessment.*pre-start/);assert.equal(h.nodes['ws-quick-status'].value,'planned');
 h.confirm(()=>true);assert.equal(await h.c.wsUpdateStatus('in_progress'),true);assert.equal(h.calls.length,1);assert.match(h.calls[0].url,/id=eq.work-a&company_id=eq.co-a&updated_at=eq./);assert.equal(h.calls[0].options.p,'return=representation');assert.equal(h.row.status,'in_progress');assert.match(h.nodes['ws-detail-work-header'].innerHTML,/In progress/);assert.doesNotMatch(h.nodes['ws-detail-work-header'].innerHTML,/Read only/);
});
test('duplicate status clicks do not duplicate writes; empty and wrong-record responses cannot update local status',async()=>{
 const h=runtime(),gate=defer();await h.manage();h.api((_url,options)=>options?.m==='PATCH'?gate.promise:undefined);const first=h.c.wsUpdateStatus('in_progress');await tick();assert.equal(await h.c.wsUpdateStatus('completed'),false);assert.equal(h.calls.length,1);gate.resolve([{...h.row,status:'in_progress',updated_at:'2026-12-12T08:01:00Z'}]);assert.equal(await first,true);
 for(const response of [[],[{...h.row,id:'another',status:'completed'}]]){h.api(()=>response);assert.equal(await h.c.wsUpdateStatus('completed'),false);assert.equal(h.row.status,'in_progress');assert.match(h.messages.at(-1),/changed or access was lost/);}
});
test('status prompt and response races retain the new surface and never overwrite another company cache',async()=>{
 const prompt=runtime(),permission=defer();await prompt.manage();prompt.row.requires_ra=true;prompt.confirm(()=>permission.promise);const pending=prompt.c.wsUpdateStatus('approved');await tick();prompt.c.wsSurfaceStart('create');prompt.nodes['ws-form3view'].style.display='block';permission.resolve(true);assert.equal(await pending,false);assert.equal(prompt.calls.length,0);assert.equal(prompt.nodes['ws-form3view'].style.display,'block');
 const ack=runtime(),network=defer();await ack.manage();ack.api(()=>network.promise);const saving=ack.c.wsUpdateStatus('in_progress');await tick();ack.identity.company.id='co-b';ack.c.wsSurfaceStart('register');network.resolve([{...ack.row,status:'in_progress'}]);assert.equal(await saving,false);assert.equal(ack.row.status,'planned');assert.match(ack.messages.at(-1),/status was saved.*Reopen/);
 const denied=runtime();await denied.manage();denied.identity.role='employee';assert.equal(await denied.c.wsUpdateStatus('approved'),false);assert.equal(denied.calls.length,0);
});
test('status confirmation retains its original version and invalid cached timestamps cannot bypass version matching',async()=>{
 const h=runtime(),prompt=defer();await h.manage();h.row.requires_ra=true;h.confirm(()=>prompt.promise);h.api(()=>[]);const pending=h.c.wsUpdateStatus('approved');await tick();h.row.updated_at='2026-12-12T08:05:00Z';prompt.resolve(true);assert.equal(await pending,false);assert.match(h.calls[0].url,/updated_at=eq.2026-12-12T08%3A00%3A00Z/);
 const invalid=runtime();await invalid.manage();invalid.row.updated_at=undefined;assert.equal(await invalid.c.wsUpdateStatus('approved'),false);assert.equal(invalid.calls.length,0);assert.match(invalid.messages.at(-1),/current saved version/);
});
test('equipment register and link responses cannot repopulate a newer Create surface',async()=>{
 for(const endpoint of ['tools_register','work_schedule_links']){const h=runtime(),gate=defer();await h.manage();h.api(url=>url.startsWith('/'+endpoint+'?')?gate.promise:undefined);const opening=h.c.wsOpenToolsCheck();await tick();h.c.wsSurfaceStart('create');h.nodes['ws-form3view'].style.display='block';const renders=h.state.rendered;gate.resolve(endpoint==='tools_register'?[{id:'old',company_id:'co-a'}]:[{company_id:'co-a',work_order_id:'work-a',record_id:'old'}]);assert.equal(await opening,false);assert.equal(h.state.rendered,renders);assert.equal(h.c.wsTEItems.length,0);assert.equal(h.nodes['ws-form3view'].style.display,'block');assert.equal(h.nodes['ws-te-form'].style.display,'none');}
});
test('checklist loading and both child Back controls respect exclusive tickets and return to the same work order',async()=>{
 const h=runtime();await h.manage();assert.equal(await h.c.wsOpenToolsCheck(),true);assert.equal(h.c.wsTEItems[0].tool_id,'tool-a');const gate=defer();h.api(url=>url.startsWith('/tool_checklist_templates?')?gate.promise:undefined);const loading=h.c.wsTEOpenChecklist(0);await tick();assert.equal(h.nodes.saveInspection.disabled,true);assert.match(h.nodes['ws-chk-body'].innerHTML,/Loading equipment checklist/);h.c.wsSurfaceStart('create');h.nodes['ws-form3view'].style.display='block';gate.resolve([{check_item:'Late old check'}]);assert.equal(await loading,false);assert.equal(h.nodes['ws-chk-body'].children.length,0);assert.equal(h.nodes.saveInspection.disabled,true);
 h.api(null);await h.manage();await h.c.wsOpenToolsCheck();assert.equal(await h.c.wsTEOpenChecklist(0),true);assert.equal(h.nodes.saveInspection.disabled,false);assert.equal(h.c.wsSurfaceCurrent.mode,'checklist');assert.equal(h.c.wsBackToTEForm(),true);assert.equal(h.c.wsSurfaceCurrent.mode,'equipment');assert.equal(h.nodes['ws-te-checklist-view'].style.display,'none');assert.equal(await h.c.wsBackToDetail(),true);assert.equal(h.c.wsSurfaceCurrent.mode,'manage');assert.equal(h.c.wsCurrentId,'work-a');assert.equal(h.nodes['ws-detail-view'].style.display,'block');
});
test('toolbox opening preserves current company people and returns through the shared Manage header',async()=>{
 const h=runtime();await h.manage();h.c.wsOpenToolboxTalk();assert.equal(h.c.wsSurfaceCurrent.mode,'toolbox');assert.equal(h.nodes['ws-tbt-form'].style.display,'block');assert.equal(h.nodes['ws-detail-view'].style.display,'none');assert.deepEqual(h.nodes['tbt-by'].children.map(option=>option.value),['person-a']);assert.equal(h.nodes['tbt-date'].value,h.c.AurisWorkScheduleWorkspace.localDay(new Date()));assert.equal(await h.c.wsBackToDetail(),true);assert.match(h.nodes['ws-detail-work-header'].innerHTML,/Fictional pump service/);
 const html=read('index.html');assert.equal((html.match(/data-auris-onclick="h0174"><i[^>]*><\/i>Back to Work Schedule/g)||[]).length,2);assert.match(html,/id="ws-detail-work-header"/);assert.match(html,/id="ws-status-bar"[^>]*hidden/);
});

test('inspection save keeps its existing factual payload and duplicate clicks issue only one backend request',async()=>{
 const h=runtime();await h.manage();await h.c.wsOpenToolsCheck();await h.c.wsTEOpenChecklist(0);
 const fields={'ws-chk-inspector':'person-a','ws-chk-result':'fail','ws-chk-type':'pre_use','ws-chk-date':'2026-12-12','ws-chk-defects':'Fictional split rung'};
 Object.entries(fields).forEach(([id,value])=>h.c.document.getElementById(id).value=value);
 h.c.document.querySelectorAll=selector=>selector==='#ws-chk-body tr'?[{querySelector:selector=>selector==='td'?{textContent:'Fictional visual check'}:{value:'Replace before use'}}]:[];
 h.c.document.getElementById('wsc-fail-0').checked=true;
 const gate=defer();h.api((url)=>url==='/tool_inspections'?gate.promise:undefined);const saving=h.c.wsChkSave();await tick();assert.equal(h.nodes.saveInspection.disabled,true);assert.equal(await h.c.wsChkSave(),false);
 const writes=h.calls.filter(call=>call.url==='/tool_inspections');assert.equal(writes.length,1);assert.equal(writes[0].options.m,'POST');assert.equal(writes[0].options.p,'return=minimal');
 assert.deepEqual(JSON.parse(JSON.stringify(writes[0].options.b)),{company_id:'co-a',tool_id:'tool-a',inspection_type:'pre_use',inspection_date:'2026-12-12',inspected_by:'person-a',inspected_by_name:'Ada, Fictional',overall_result:'fail',checklist_results:[{item:'Fictional visual check',result:'fail',note:'Replace before use'}],defects_found:'Fictional split rung',created_by:'user-a'});
 gate.resolve(null);assert.equal(await saving,true);assert.equal(h.c.wsTEItems[0].inspected,true);assert.equal(h.c.wsTEItems[0].result,'fail');assert.equal(h.c.wsSurfaceCurrent.mode,'equipment');
});

test('late inspection save success or failure cannot mark a replacement item or reopen a newer surface',async()=>{
 for(const change of ['surface','item','company','role'])for(const fail of [false,true]){
  const h=runtime();await h.manage();await h.c.wsOpenToolsCheck();await h.c.wsTEOpenChecklist(0);const old=h.c.wsTEItems[0];let finish;const network=new Promise((resolve,reject)=>finish=()=>fail?reject(new Error('Fictional unavailable service')):resolve(null));h.api(url=>url==='/tool_inspections'?network:undefined);
  const saving=h.c.wsChkSave();await tick();
  if(change==='surface'){h.c.wsSurfaceStart('create');h.nodes['ws-form3view'].style.display='block';}
  if(change==='company')h.identity.company.id='co-b';
  if(change==='role')h.identity.role='employee';
  const replacement={tool_id:'tool-b',name:'Different equipment'};h.c.wsTEItems[0]=replacement;
  const rendered=h.state.rendered;finish();assert.equal(await saving,false);assert.equal(replacement.inspected,undefined);assert.equal(old.inspected,undefined);assert.equal(h.state.rendered,rendered);assert.equal(h.c.wsChkSavePending,false);
  if(change==='surface'){assert.equal(h.nodes['ws-form3view'].style.display,'block');assert.equal(h.c.wsSurfaceCurrent.mode,'create');}
  else assert.equal(h.c.wsSurfaceCurrent.mode,'checklist');
  if(fail||['company','role'].includes(change))assert.doesNotMatch(h.messages.join(' '),/Fictional unavailable service|Inspection saved|Inspection was saved/);
 }
});

test('current inspection failures retain entered results and loading cannot be bypassed through the save handler',async()=>{
 const h=runtime();await h.manage();await h.c.wsOpenToolsCheck();await h.c.wsTEOpenChecklist(0);h.nodes.saveInspection.disabled=true;assert.equal(await h.c.wsChkSave(),false);assert.equal(h.nodes.saveInspection.disabled,true);assert.equal(h.calls.some(call=>call.url==='/tool_inspections'),false);
 h.nodes.saveInspection.disabled=false;h.api(url=>{if(url==='/tool_inspections')throw Error('Fictional rejected inspection');});assert.equal(await h.c.wsChkSave(),false);assert.equal(h.nodes.saveInspection.disabled,false);assert.equal(h.c.wsTEItems[0].inspected,undefined);assert.equal(h.c.wsSurfaceCurrent.mode,'checklist');assert.match(h.messages.at(-1),/Fictional rejected inspection/);
});
