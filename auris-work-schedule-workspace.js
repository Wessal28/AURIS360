/* Keep authenticated record navigation behind one loading screen. */
var wsWindowLoadingTimer;
function wsFinishWindowLoading(){
  document.documentElement.classList.remove('ws-window-loading');
  clearTimeout(wsWindowLoadingTimer);
}
if(typeof location!=='undefined'&&typeof document!=='undefined'&&new URLSearchParams(location.search).has('wsMode')){
  document.documentElement.classList.add('ws-window-loading');
  // Fail open to the normal sign-in/error UI if startup cannot finish.
  wsWindowLoadingTimer=setTimeout(wsFinishWindowLoading,30000);
}
/* Work Schedule register and read-only record windows. */
(function(root){
'use strict';
var statuses={planned:'Planned',approved:'Approved',in_progress:'In progress',on_hold:'On hold',completed:'Completed',cancelled:'Cancelled'};
function label(value){return String(value||'Not recorded').replace(/_/g,' ').replace(/^./,function(c){return c.toUpperCase();});}
function session(){
  var s=root.AurisPlatformServices;
  if(!s||!s.ready(['auth','rbac'])||!s.auth.isAuthenticated())throw Error('Sign in and select a company to open work orders.');
  s.rbac.requireAccess('workschedule');
  var user=s.auth.current(),profile=user.profile||{},company=user.company&&user.company.id||profile.company_id;
  if(!company||!profile.id)throw Error('Select a company to open work orders.');
  return {companyId:String(company),userId:String(profile.id),role:String(user.role||'')};
}
function assertSession(expected){var current=session();if(current.companyId!==expected.companyId||current.userId!==expected.userId||current.role!==expected.role)throw Error('Account, company or access changed. Reopen the work order.');return current;}
function filters(value){value=value||{};return {search:String(value.search||'').slice(0,300),status:String(value.status||'').slice(0,80),priority:String(value.priority||'').slice(0,80)};}
function dateKey(value){var match=String(value||'').match(/^\d{4}-\d{2}-\d{2}/);return match?match[0]:'';}
function localDay(date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');}
function overdue(row,now){return ['planned','approved','in_progress'].includes(row.status)&&!!dateKey(row.planned_end)&&dateKey(row.planned_end)<localDay(now||new Date());}
function onDay(row,day){var start=dateKey(row.planned_start),end=dateKey(row.planned_end)||start;return !!start&&day>=start&&day<=end;}
function project(rows,current,options,now){
  var f=filters(options&&options.filters),search=f.search.toLowerCase();
  return (rows||[]).filter(function(row){return row&&row.id&&String(row.company_id||'')===current.companyId;}).filter(function(row){
    return (!f.status||row.status===f.status)&&(!f.priority||row.priority===f.priority)&&(!search||[row.ref_number,row.title,row.location,row.supervisor_name,row.team_members,row.department,row.work_type].join(' ').toLowerCase().includes(search));
  }).map(function(row){return {id:String(row.id),company_id:String(row.company_id),reference:row.ref_number||'Draft',title:row.title||'Untitled work order',location:row.location||'Not recorded',supervisor:row.supervisor_name||'Not assigned',department:row.department||'Not recorded',type:label(row.work_type),planned_start:dateKey(row.planned_start),planned_end:dateKey(row.planned_end),priority:label(row.priority),risk:label(row.risk_level),status:statuses[row.status]||label(row.status),timing:overdue(row,now)?'Overdue':'—',updated_at:row.updated_at||row.created_at||''};});
}
function definition(){return {rowKey:'id',views:['list','card','board'],defaultView:'list',defaultSort:'planned_start',titleField:'title',subtitleField:'reference',groupField:'status',dateField:'planned_start',activityField:'updated_at',fields:[
  {key:'reference',label:'Reference',required:true,groupable:false,action:'view'},{key:'title',label:'Work order',required:true,groupable:false,action:'view'},
  {key:'planned_start',label:'Schedule',type:'date-range',endKey:'planned_end',dateDisplay:'long',groupable:false},
  {key:'status',label:'Status',type:'badge',tones:{Planned:'info',Approved:'info','In progress':'warning',Completed:'success','On hold':'warning',Cancelled:'neutral'}},
  {key:'timing',label:'Timing',type:'badge',tones:{Overdue:'warning'}},
  {key:'planned_end',label:'Planned end',type:'date',dateDisplay:'long',hidden:true,compact:false,groupable:false},
  {key:'priority',label:'Priority',type:'badge',hidden:true,compact:false,tones:{Critical:'danger',High:'warning',Medium:'info',Low:'neutral'}},{key:'risk',label:'Risk',hidden:true,compact:false},
  {key:'location',label:'Location',hidden:true,compact:false},{key:'supervisor',label:'Supervisor',hidden:true,compact:false},
  {key:'department',label:'Department',hidden:true,compact:false},{key:'type',label:'Work type',hidden:true,compact:false},{key:'updated_at',label:'Updated',type:'datetime',hidden:true,compact:false,groupable:false}
]};}
function href(id,mode,company,linked){
  var url=new URL(deepLinkRecordUrl({module:'workschedule',id:id,table:'work_schedule',company_id:company||ccid()}));
  url.searchParams.set('wsMode',['edit','manage'].includes(mode)?mode:'view');
  if(linked){url.searchParams.set('wsLinkedKind',linked.kind);url.searchParams.set('wsLinkedValue',linked.value);}
  return url.toString();
}
function mount(host,rows,options){
  options=options||{};var current=session(),data=project(rows,current,options);
  return root.AurisViewEngine.mount(host,data,{moduleKey:'work-schedule',label:'Work Schedule',toolbarStyle:'work-schedule',definition:definition(),context:function(){return assertSession(current);},filters:filters(options.filters),
    actions:['view','edit','manage'].map(function(key){return {key:key,label:{view:'View work order',edit:'Edit work order',manage:'Manage work'}[key],icon:{view:'ti-eye',edit:'ti-pencil',manage:'ti-clipboard-check'}[key],when:function(){return key==='view'||options.canEdit===true;}};}),
    onAction:async function(key,row,origin){assertSession(current);await wsRecordWindow(row.id,key,{origin:origin,returnFocus:origin});},
    onApplyFilters:function(value){assertSession(current);options.onApplyFilters(filters(value));}
  });
}
root.AurisWorkScheduleWorkspace=Object.freeze({mount:mount,project:project,definition:definition,filters:filters,session:session,assertSession:assertSession,href:href,overdue:overdue,onDay:onDay,localDay:localDay});
})(typeof window!=='undefined'?window:globalThis);

function wsDateKey(value){
  var raw=String(value||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(raw))return '';
  var year=Number(raw.slice(0,4)),month=Number(raw.slice(5,7)),day=Number(raw.slice(8,10)),date=new Date(0);
  date.setUTCFullYear(year,month-1,day);date.setUTCHours(0,0,0,0);
  return year>0&&date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?raw:'';
}
function wsDateLabel(value){var day=wsDateKey(value);return day?Number(day.slice(8,10))+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(day.slice(5,7))-1]+' '+day.slice(0,4):value?'Invalid recorded date':'Not scheduled';}
function wsCurrentFilters(){return {search:document.getElementById('ws-search')?.value||'',status:document.getElementById('ws-filter-status')?.value||'',priority:document.getElementById('ws-filter-priority')?.value||''};}
function wsFilteredOrders(){var current=AurisWorkScheduleWorkspace.session(),ids=new Set(AurisWorkScheduleWorkspace.project(wsAllData,current,{filters:wsCurrentFilters()}).map(function(row){return String(row.id);}));return wsAllData.filter(function(row){return String(row.company_id)===current.companyId&&ids.has(String(row.id));});}
function wsFormValues(){var result={};document.querySelectorAll('#ws-form3view input[id],#ws-form3view select[id],#ws-form3view textarea[id]').forEach(function(node){result[node.id]=node.type==='checkbox'?node.checked:node.multiple?Array.from(node.selectedOptions).map(function(option){return option.value;}):node.value;});return result;}
function wsFormDirty(){return wsFormBaseline!==null&&JSON.stringify(wsFormValues())!==wsFormBaseline;}
function wsFormVisible(){var form=document.getElementById('ws-form3view');return !!(document.getElementById('page-workschedule')?.classList.contains('active')&&form&&form.style.display!=='none'&&form.getClientRects().length);}
async function wsConfirmFormLeave(){
  if(wsSavePending){toast('Wait for this work order to finish saving.',false);return false;}
  if(!wsFormVisible()||!wsFormDirty())return true;
  var scope=AurisWorkScheduleWorkspace.session(),id=wsEditingId;
  var leave=await appConfirmAction({title:'Discard unsaved work-order changes?',message:'Your entered changes have not been saved.',confirmText:'Discard changes',cancelText:'Keep editing'});
  AurisWorkScheduleWorkspace.assertSession(scope);return !!leave&&id===wsEditingId;
}
function wsFormTab(name){
  var form=document.getElementById('ws-form3view');if(!form)return;name=['details','schedule','hse'].includes(name)?name:'details';form.dataset.tab=name;
  form.querySelectorAll('[data-ws-form-panel]').forEach(function(panel){panel.hidden=panel.dataset.wsFormPanel!==name;});
  form.querySelectorAll('[data-ws-form-tab]').forEach(function(button){var active=button.dataset.wsFormTab===name;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;});
}
function wsFormError(id,message){var node=document.getElementById(id),out=document.getElementById(id+'-error');if(node){node.setAttribute('aria-invalid',String(!!message));if(message){wsFormTab(node.closest('[data-ws-form-panel]')?.dataset.wsFormPanel);node.focus();}}if(out)out.textContent=message||'';var summary=document.getElementById('ws-form-feedback');if(summary){summary.textContent=message||'';summary.hidden=!message;}}
function wsFormDateHints(){['wsf-start','wsf-end'].forEach(function(id){var input=document.getElementById(id),out=document.getElementById(id+'-label');if(out)out.textContent=input?.value?wsDateLabel(input.value):'No date set';});}
function wsInitFormWorkspace(){
  var form=document.getElementById('ws-form3view');if(!form)return;wsFormTab('details');wsFormDateHints();['wsf-title','wsf-start','wsf-end'].forEach(function(id){wsFormError(id,'');});
  var more=document.getElementById('ws-form-more');if(more){more.hidden=!wsEditingId||!isMgr();more.open=false;}
  if(!form.dataset.wsBound){form.dataset.wsBound='true';form.addEventListener('click',function(event){var button=event.target.closest('[data-ws-form-tab]');if(button)wsFormTab(button.dataset.wsFormTab);});form.addEventListener('keydown',function(event){var tab=event.target.closest('[data-ws-form-tab]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();var tabs=Array.from(form.querySelectorAll('[data-ws-form-tab]')),index=tabs.indexOf(tab);index=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:tabs.length-1))%tabs.length;wsFormTab(tabs[index].dataset.wsFormTab);tabs[index].focus();});form.addEventListener('input',wsFormDateHints);form.addEventListener('change',wsFormDateHints);}
  wsFormBaseline=JSON.stringify(wsFormValues());
}
var wsOpeningLinkedRecord=false,wsEditContext=null;
var wsRecordGeneration=0,wsRecordPending=null,wsRecordViewer=null;
var wsSurfaceGeneration=0,wsSurfaceCurrent=null,wsRegisterContext=null;
var WS_SURFACE_IDS=['ws-list-view','ws-week-view','ws-gantt-view','ws-detail-view','ws-form3view','ws-tbt-form','ws-te-form','ws-te-checklist-view'];
function wsCaptureRegisterContext(origin){
  var page=document.getElementById('page-workschedule'),list=document.getElementById('ws-list'),main=page?.closest?.('.main');
  var focus=origin||document.activeElement;
  wsRegisterContext={current:AurisWorkScheduleWorkspace.session(),view:typeof wsScheduleView==='string'?wsScheduleView:'list',weekOffset:typeof wsWeekOffset==='number'?wsWeekOffset:0,
    filters:{},scroll:[['document',document.scrollingElement],['page',page],['main',main],['list',list],['table',list?.querySelector?.('.ave-table-wrap')]].filter(function(pair){return !!pair[1];}).map(function(pair){return {kind:pair[0],node:pair[1],top:pair[1].scrollTop||0,left:pair[1].scrollLeft||0};}),focus:focus,
    focusId:focus?.id||'',row:focus?.getAttribute?.('data-view-row')||'',action:focus?.getAttribute?.('data-view-action')||''};
  ['ws-search','ws-filter-status','ws-filter-priority'].forEach(function(id){var node=document.getElementById(id);if(node)wsRegisterContext.filters[id]=node.value;});
  return wsRegisterContext;
}
function wsRestoreRegisterContext(snapshot,options){
  snapshot=snapshot||wsRegisterContext;options=options||{};if(!snapshot)return 'list';AurisWorkScheduleWorkspace.assertSession(snapshot.current);
  Object.keys(snapshot.filters).forEach(function(id){var node=document.getElementById(id);if(node)node.value=snapshot.filters[id];});
  if(typeof wsScheduleView!=='undefined')wsScheduleView=snapshot.view;if(typeof wsWeekOffset!=='undefined')wsWeekOffset=snapshot.weekOffset;
  snapshot.scroll.forEach(function(value){var node=value.node;if(node.isConnected===false){var page=document.getElementById('page-workschedule'),list=document.getElementById('ws-list');node=value.kind==='document'?document.scrollingElement:value.kind==='table'?list?.querySelector?.('.ave-table-wrap'):value.kind==='main'?page?.closest?.('.main'):value.kind==='page'?page:list;}if(node&&node.isConnected!==false){node.scrollTop=value.top;node.scrollLeft=value.left;}});
  if(options.focus!==false){var focus=snapshot.focus?.isConnected!==false?snapshot.focus:null;
    if(!focus&&snapshot.focusId)focus=document.getElementById(snapshot.focusId);
    if(!focus&&snapshot.row&&document.getElementById('ws-list')?.querySelectorAll)focus=Array.from(document.getElementById('ws-list').querySelectorAll('[data-view-row]')).find(function(node){return node.getAttribute('data-view-row')===snapshot.row&&node.getAttribute('data-view-action')===snapshot.action;});
    if(!focus)focus=document.getElementById('ws-add-btn')||document.getElementById('ws-btn-list');focus?.focus?.({preventScroll:true});
  }
  return snapshot.view;
}
function wsDisposeRecordViewer(){
  var viewer=wsRecordViewer;wsRecordViewer=null;if(viewer){viewer.dispose();viewer.host.remove();}else document.getElementById('ws-record-view')?.remove();
}
function wsSurfaceStart(mode,options){
  options=options||{};mode=mode==='view'?'preview':mode;
  if(!['register','preview','create','edit','manage','toolbox','equipment','checklist'].includes(mode))throw wsRecordFailure('Unsupported work-order screen.');
  var current=AurisWorkScheduleWorkspace.session(),recordId=options.recordId==null?null:String(options.recordId),origin=options.origin||document.activeElement;
  if(options.ticket){options.ticket.check();if(options.ticket.mode!==mode||options.ticket.recordId!==recordId)throw wsRecordFailure('The work-order screen changed.',true);return options.ticket;}
  if(mode!=='register'&&(!wsSurfaceCurrent||wsSurfaceCurrent.mode==='register'||wsSurfaceCurrent.mode==='preview'&&origin&&!wsRecordViewer?.host?.contains?.(origin)))wsCaptureRegisterContext(origin);
  wsSurfaceCurrent?.observer?.disconnect();wsSurfaceGeneration++;wsCancelRecordRequest();wsDisposeRecordViewer();
  WS_SURFACE_IDS.forEach(function(id){var node=document.getElementById(id);if(node?.style)node.style.display='none';});
  var page=document.getElementById('page-workschedule'),wasActive=!!page?.classList?.contains('active');
  var ticket={mode:mode,recordId:recordId,generation:wsSurfaceGeneration,current:current};wsSurfaceCurrent=ticket;
  ticket.check=function(){if(wsSurfaceCurrent!==ticket||ticket.generation!==wsSurfaceGeneration)throw wsRecordFailure('A newer work-order screen replaced this one.',true);AurisWorkScheduleWorkspace.assertSession(current);if(wasActive&&page?.classList&&!page.classList.contains('active'))throw wsRecordFailure('The schedule view changed. Reopen the work order.',true);return current;};
  page?.setAttribute?.('data-ws-surface',mode);
  if(mode==='register'||mode==='preview'){var view=options.view||wsRegisterContext?.view||(typeof wsScheduleView==='string'?wsScheduleView:'list'),node=document.getElementById(({week:'ws-week-view',gantt:'ws-gantt-view'})[view]||'ws-list-view');if(node?.style)node.style.display='block';}
  if(page?.classList&&typeof MutationObserver==='function'){ticket.observer=new MutationObserver(function(){if(page.classList.contains('active')){wasActive=true;return;}if(wasActive&&wsSurfaceCurrent===ticket){wsSurfaceGeneration++;wsCancelRecordRequest();wsDisposeRecordViewer();ticket.observer.disconnect();wsSurfaceCurrent=null;}});ticket.observer.observe(page,{attributes:true,attributeFilter:['class']});}
  return ticket;
}
function wsRecordFailure(message,cancelled){var error=Error(message);error.wsRecordSafe=true;error.wsRecordCancelled=!!cancelled;return error;}
function wsSafeRecordFailure(error){
  if(error&&error.wsRecordSafe)return error;
  var message=String(error&&error.message||''),known=['Sign in and select a company to open work orders.','Select a company to open work orders.','Account, company or access changed. Reopen the work order.','Access denied','Manager access is required to change work orders.','Unsupported work-order record.','Select the company that owns this work order.','This record is no longer linked to the work order.','Access to the linked module is required.','Access to the linked module changed.','Linked record not found or access denied.'];
  return wsRecordFailure(known.includes(message)?message:'The work order could not be opened. Your schedule is unchanged. Retry, or refresh the page.');
}
function wsRecordFeedback(request,message,failed){
  if(!request||request.generation!==wsRecordGeneration||typeof document.createElement!=='function')return;
  var page=document.getElementById('page-workschedule');if(!page||typeof page.appendChild!=='function')return;
  var box=request.feedback;if(!box){box=document.createElement('div');box.id='ws-record-open-status';box.className='card ws-record-open-status';request.feedback=box;page.appendChild(box);}
  box.setAttribute('role',failed?'alert':'status');box.innerHTML='<p>'+escH(message)+'</p><button type="button" class="btn btn-sm">'+(failed?'Dismiss':'Cancel opening')+'</button>';
  box.querySelector('button').addEventListener('click',function(){if(failed)box.remove();else wsCloseRecordViewer(true);});
}
function wsCancelRecordRequest(){
  wsRecordGeneration++;
  var pending=wsRecordPending;wsRecordPending=null;
  if(pending){pending.cancel(wsRecordFailure('Work-order opening cancelled.',true));pending.feedback?.remove();}
}
function wsBeginRecordRequest(options){
  options=options||{};wsCancelRecordRequest();document.getElementById('ws-record-open-status')?.remove();
  var page=document.getElementById('page-workschedule'),origin=options.origin||document.activeElement;
  var pageWasActive=!!(page&&page.classList&&page.classList.contains('active'));
  var request={generation:wsRecordGeneration,current:AurisWorkScheduleWorkspace.session(),surface:options.surface,origin:origin,returnFocus:options.returnFocus||origin,guard:options.guard,feedback:null,cancelled:null};
  request.aborted=new Promise(function(resolve,reject){request.cancel=function(error){if(!request.cancelled){request.cancelled=error;reject(error);}};});
  request.check=function(){
    if(request.cancelled)throw request.cancelled;
    request.surface?.check();
    if(request.generation!==wsRecordGeneration)throw wsRecordFailure('A newer work-order request replaced this one.',true);
    AurisWorkScheduleWorkspace.assertSession(request.current);
    if(origin&&origin.isConnected===false&&!options.allowDetachedOrigin||pageWasActive&&(page.isConnected===false||!page.classList.contains('active')))throw wsRecordFailure('The schedule view changed. Reopen the work order.',true);
    if(typeof request.guard==='function')try{if(request.guard()===false)throw Error('View changed');}catch(_){throw wsRecordFailure('The schedule view changed. Reopen the work order.',true);}
  };
  wsRecordPending=request;
  if(typeof setTimeout==='function')request.timer=setTimeout(function(){request.cancel(wsRecordFailure('Opening the work order took too long. Your schedule is unchanged. Retry when the connection is available.'));},20000);
  if(pageWasActive&&typeof MutationObserver==='function'){request.observer=new MutationObserver(function(){if(!page.classList.contains('active')&&wsRecordPending===request)wsCancelRecordRequest();});request.observer.observe(page,{attributes:true,attributeFilter:['class']});}
  return request;
}
function wsCloseRecordViewer(restoreFocus){
  if(restoreFocus!==false){try{wsSurfaceStart('register',{view:wsRegisterContext?.view});wsRestoreRegisterContext();return;}catch(_){/* A changed account never restores another company's register focus. */}}
  wsSurfaceGeneration++;wsSurfaceCurrent?.observer?.disconnect();wsSurfaceCurrent=null;wsCancelRecordRequest();wsDisposeRecordViewer();
}
function wsMaySave(){
  try{if(!isMgr()||!wsEditContext)throw Error('Reopen the work order with manager access before saving.');AurisWorkScheduleWorkspace.assertSession(wsEditContext);return true;}
  catch(e){toast(e.message,false);return false;}
}
async function wsRecordWindow(id,mode,options){
  try{
    var current=AurisWorkScheduleWorkspace.session();
    return await wsOpenRecordRequest({record:id,table:'work_schedule',company:current.companyId,mode:mode||'view'},options);
  }catch(e){var error=wsSafeRecordFailure(e);if(!error.wsRecordCancelled)toast(error.message,false);return false;}
}
var WS_RECORD_LINKS={tbt:{label:'Toolbox talk',module:'meetings',table:'toolbox_talks',ref:'tbt_ref'},prestart:{label:'Pre-start check',module:'inspection',table:'inspections',ref:'reference_no'},site:{label:'Site inspection',module:'inspection',table:'inspections',ref:'reference_no'},ra:{label:'Risk assessment',module:'risk',table:'risk_assessments',ref:'ra_ref'},ptw:{label:'Permit to work',module:'permit',table:'permits',ref:'permit_number'},event:{label:'Incident / hazard',module:'events',table:'events',ref:'event_ref'},equipment:{label:'Equipment',module:'tools',table:'tools_register',ref:'ref_number'}};
function wsRecordLinks(row,extra){
  var links=[];
  function add(kind,value,ref){if(!WS_RECORD_LINKS[kind]||!value)return;if(!links.some(function(link){return link.kind===kind&&link.value===String(value);}))links.push({kind:kind,value:String(value),ref:ref||(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(String(value))?'Reference unavailable':String(value))});}
  (extra||[]).forEach(function(link){add(link.link_type,link.record_id||link.record_ref,link.record_ref);});
  add('tbt',row.toolbox_talk_id);add('prestart',row.prestart_id);add('site',row.site_inspection_id);add('ra',row.risk_assessment_id||row.ra_ref,row.ra_ref);add('ptw',row.permit_id||row.permit_ref,row.permit_ref);add('event',row.linked_event_ref);
  return links;
}
async function wsReadRecordLinks(row,current,guard){
  var warning='',extra=[];
  function check(){AurisWorkScheduleWorkspace.assertSession(current);if(guard)guard();}
  async function allRows(path){var rows=[],page;do{check();page=await api(path+'&limit=1000&offset='+rows.length);check();if(!Array.isArray(page))throw new Error('Linked record response is invalid.');rows=rows.concat(page);}while(page.length===1000);return rows;}
  try{extra=await allRows('/work_schedule_links?select=*&company_id=eq.'+encodeURIComponent(current.companyId)+'&work_order_id=eq.'+encodeURIComponent(row.id));}
  catch(e){warning='Additional linked records could not be loaded. Direct work-order links are shown. Reload to retry.';}
  check();
  extra=(extra||[]).filter(function(link){return String(link.company_id)===current.companyId&&String(link.work_order_id)===String(row.id);});
  var reverse=await Promise.allSettled(['ra','ptw','tbt'].map(function(kind){var info=WS_RECORD_LINKS[kind],field=kind==='tbt'?'work_schedule_id':'work_order_id';return allRows('/'+info.table+'?select=id,company_id,'+field+','+info.ref+'&company_id=eq.'+encodeURIComponent(current.companyId)+'&'+field+'=eq.'+encodeURIComponent(row.id));}));
  check();
  reverse.forEach(function(result,index){var kind=['ra','ptw','tbt'][index],info=WS_RECORD_LINKS[kind],field=kind==='tbt'?'work_schedule_id':'work_order_id';if(result.status==='rejected'){warning='Some linked records could not be loaded. Reload to retry.';return;}(result.value||[]).forEach(function(record){if(String(record.company_id)===current.companyId&&String(record[field])===String(row.id))extra.push({link_type:kind,record_id:record.id,record_ref:record[info.ref]});});});
  // Standalone talks store their work-order link in notes rather than work_schedule_id.
  try{
    var markerRows=await allRows('/toolbox_talks?select=id,company_id,tbt_ref,notes&company_id=eq.'+encodeURIComponent(current.companyId)+'&notes=ilike.*'+encodeURIComponent(String(row.id))+'*');
    check();
    (markerRows||[]).forEach(function(talk){
      if(String(talk.company_id)!==current.companyId)return;
      var marker=String(talk.notes||'').match(/\[AURIS360_LINKED_WORK:({[^\]]+})\]/);
      if(!marker)return;
      try{if(String(JSON.parse(marker[1]).id)===String(row.id))extra.push({link_type:'tbt',record_id:talk.id,record_ref:talk.tbt_ref});}catch(_){}
    });
  }catch(error){warning=warning||'Some linked talks could not be loaded. Reload to retry.';}
  var links=wsRecordLinks(row,extra);
  await Promise.all(links.map(async function(link){
    var info=WS_RECORD_LINKS[link.kind];
    if(link.ref!=='Reference unavailable'||!canAccessPage(info.module))return;
    try{
      var records=await api('/'+info.table+'?select=*&company_id=eq.'+encodeURIComponent(current.companyId)+'&id=eq.'+encodeURIComponent(link.value)+'&limit=1');
      check();
      var record=(records||[]).find(function(item){return String(item.id)===link.value&&String(item.company_id)===current.companyId;});
      if(record&&canAccessPage(info.module))link.ref=record[info.ref]||record.ref_number||record.reference_no||'Reference unavailable';
    }catch(e){/* Keep the exact link usable even when reference lookup fails. */}
  }));
  check();
  return {links:links,warning:warning};
}
function wsRecordFields(row,fields){
  function readable(value){if(Array.isArray(value))return value.map(readable).filter(Boolean).join(', ');if(value&&typeof value==='object')return value.full_name||value.name||value.person_name||value.employee_name||[value.first_name,value.last_name].filter(Boolean).join(' ')||'Name not recorded';return value;}
  return '<dl class="ws-record-fields">'+fields.map(function(field){var value=readable(row[field[0]]);if(typeof value==='boolean')value=value?'Yes':'No';if(value&&['planned_start','planned_end','talk_date','event_date'].includes(field[0])){var raw=String(value),date=new Date(raw);value=Number.isNaN(date.getTime())?'Invalid recorded date':/^\d{4}-\d{2}-\d{2}$/.test(raw)?typeof wsDateLabel==='function'?wsDateLabel(raw):Number(raw.slice(8,10))+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(raw.slice(5,7))-1]+' '+raw.slice(0,4):date.toLocaleString('en-GB',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});}if(value&&['work_type','status','priority','risk_level','category','permit_type'].includes(field[0]))value=String(value).replace(/_/g,' ').replace(/^./,function(c){return c.toUpperCase();});return '<div><dt>'+escH(field[1])+'</dt><dd>'+escH(value==null||value===''?'Not recorded':String(value))+'</dd></div>';}).join('')+'</dl>';
}
function wsReadOnlyHtml(row){
  return '<section><h3>Work details</h3>'+wsRecordFields(row,[['description','Description'],['location','Location'],['department','Department'],['work_type','Work type'],['notes','Notes']])+'</section><section><h3>Schedule & people</h3>'+wsRecordFields(row,[['planned_start','Planned start'],['planned_end','Planned end'],['estimated_duration','Estimated duration'],['supervisor_name','Supervisor'],['team_members','Team members']])+'</section><section><h3>Planning status</h3>'+wsRecordFields(row,[['status','Status'],['priority','Priority'],['risk_level','Recorded risk']])+'</section>';
}
function wsRecordHeaderHtml(row,options){
  options=options||{};var label=function(value){return String(value||'Not recorded').replace(/_/g,' ').replace(/^./,function(c){return c.toUpperCase();});};
  var overdue=AurisWorkScheduleWorkspace.overdue(row),timing=!row.planned_start?'Unscheduled':overdue?'Overdue':'Scheduled';
  return '<div class="ws-record-heading"><p>'+escH(row.ref_number||'Draft')+' · Work order'+(options.readOnly===false?'':' · Read only')+'</p><h2 id="'+escH(options.titleId||'ws-record-title')+'">'+escH(row.title||'Untitled work order')+'</h2><div class="ws-record-badges"><span>Status: '+escH(label(row.status))+'</span><span class="'+(overdue?'ws-badge-overdue':'')+'">'+timing+'</span><span>Priority: '+escH(label(row.priority))+'</span><span>Recorded risk: '+escH(label(row.risk_level))+'</span></div></div>';
}
function wsHseRequirementsHtml(row,data){
  return '<section class="ws-hse-requirements"><h3>HSE requirements</h3><p>Links identify saved records. A linked record does not by itself confirm completion or authorise work.</p><ul>'+[['ra','Risk assessment',row.requires_ra],['ptw','Permit to work',row.requires_permit],['tbt','Toolbox talk'],['prestart','Pre-start check'],['site','Site inspection'],['equipment','Equipment']].map(function(item){var links=(data.links||[]).filter(function(link){return link.kind===item[0];}),required=item[2]===true?'Required':item[2]===false?'Not required':'Applicability not recorded';return '<li><strong>'+item[1]+'</strong><span class="ws-hse-badge">'+required+'</span><span class="ws-hse-badge '+(links.length?'ws-hse-linked':'')+'">'+(links.length?'Linked · '+links.length:'No linked record')+'</span></li>';}).join('')+'</ul></section>';
}
function wsLinkedRecordHtml(linked){
  var row=linked.row,info=linked.info;
  if(info.table==='inspections')return auditInspectionReportHTML(row);
  if(info.table==='toolbox_talks'){
    var display=Object.assign({},row,{presenter:row.presenter||row.conducted_by_name||row.facilitator,duration:row.duration_mins||row.duration_min,topics:row.key_points||row.topic});
    var html='<section><h3>Toolbox talk</h3>'+wsRecordFields(display,[['tbt_ref','Reference'],['title','Title'],['talk_date','Date'],['location','Location'],['presenter','Presenter'],['duration','Duration (minutes)']])+'</section><section><h3>Briefing</h3>'+wsRecordFields(display,[['topics','Topics discussed'],['hazards_discussed','Hazards'],['controls_discussed','Control measures'],['ppe_required','PPE required'],['emergency_procedures','Emergency procedures']])+'</section><section><h3>Attendance</h3>';
    var attendees=Array.isArray(row.attendees)?row.attendees:[];
    html+=attendees.length?'<div class="ws-linked-table"><table><thead><tr><th>Name</th><th>Department</th><th>Confirmation</th></tr></thead><tbody>'+attendees.map(function(a){return '<tr><td>'+escH(a.name||a.full_name||a.person_name||'Name not recorded')+'</td><td>'+escH(a.department||a.dept||'—')+'</td><td>'+(a.signed===true?'Confirmed':a.signed===false?'Not confirmed':'Not recorded')+'</td></tr>';}).join('')+'</tbody></table></div>':'<p>No attendance recorded.</p>';
    return html+'</section>';
  }
  var fields=info.table==='tools_register'?[['ref_number','Reference'],['name','Equipment'],['category','Category'],['status','Status'],['serial_number','Serial number']]:info.table==='permits'?[['permit_number','Permit number'],['title','Title'],['permit_type','Permit type'],['location','Location'],['status','Status'],['description','Description']]:info.table==='risk_assessments'?[['ra_ref','Reference'],['title','Title'],['activity','Activity'],['location','Location'],['status','Status']]:[['event_ref','Reference'],['title','Title'],['event_date','Event date'],['location','Location'],['description','Description'],['status','Status']];
  return '<section><h3>'+escH(info.label)+'</h3>'+wsRecordFields(row,fields)+'</section>';
}
function wsRelatedRecordsHtml(data,linked){
  var links=data.links||[];
  return '<section class="ws-related-records"><h3>Related HSE records</h3><p>Select Open to view the exact linked record and its recorded status.</p>'+(data.warning?'<p role="alert">'+escH(data.warning)+'</p>':'')+(links.length?'<div class="ws-linked-table"><table><thead><tr><th>Record type</th><th>Reference</th><th>Recorded state</th><th>Action</th></tr></thead><tbody>'+links.map(function(link,index){var active=linked&&linked.info===WS_RECORD_LINKS[link.kind]&&String(linked.row.id)===link.value;return '<tr'+(active?' class="ws-related-active"':'')+'><td>'+escH(WS_RECORD_LINKS[link.kind].label)+'</td><td>'+escH(link.ref)+'</td><td>'+escH(active&&linked.row.status?String(linked.row.status).replace(/_/g,' '):'Linked')+'</td><td>'+(active?'Current record':'<button type="button" class="btn btn-sm" data-ws-related="'+index+'" aria-label="Open '+escH(WS_RECORD_LINKS[link.kind].label+' '+link.ref)+'"><i class="ti ti-eye" aria-hidden="true"></i> Open</button>')+'</td></tr>';}).join('')+'</tbody></table></div>':'<p>No HSE records linked.</p>')+'</section>';
}
function wsShowReadOnly(row,current,linkData,linked,options){
  options=options||{};
  options.surface?.check();
  var opener=options.returnFocus||options.origin||wsRecordViewer?.opener||document.activeElement;
  if(wsRecordViewer)wsRecordViewer.dispose();
  document.getElementById('ws-record-view')?.remove();
  var host=document.createElement('div');host.id='ws-record-view';host.className='ws-record-overlay';
  var title=linked?linked.row.title||linked.row.activity||linked.row.permit_number||linked.info.label:row.title||'Work order';
  var desktop=typeof window.matchMedia==='function'?window.matchMedia('(min-width: 1024px)'):null,modal=function(){return !desktop?.matches;};
  var shortcuts=!linked&&isMgr()?'<nav class="ws-create-actions" aria-label="Create related records">'+[['tbt','Toolbox talk','meetings'],['prestart','Pre-start check','inspection'],['site','Site inspection','inspection'],['tools','Tools and equipment','tools'],['ra','Risk assessment','risk'],['ptw','Permit to work','permit']].filter(function(action){return canAccessPage(action[2]);}).map(function(action){return '<button type="button" class="btn" data-ws-create="'+action[0]+'">'+action[1]+'</button>';}).join('')+'</nav>':'';
  var initialTab=options.tab==='hse'?'hse':'overview',tabs=linked?'':'<nav class="ws-preview-tabs" role="tablist" aria-label="Work order details">'+[['overview','Overview'],['hse','HSE requirements & links']].map(function(tab){return '<button type="button" role="tab" id="ws-preview-tab-'+tab[0]+'" data-ws-tab="'+tab[0]+'" aria-controls="ws-preview-panel-'+tab[0]+'" aria-selected="'+(initialTab===tab[0])+'" tabindex="'+(initialTab===tab[0]?'0':'-1')+'">'+tab[1]+'</button>';}).join('')+'</nav>';
  var content=linked?wsLinkedRecordHtml(linked)+wsRelatedRecordsHtml(linkData,linked):'<div role="tabpanel" id="ws-preview-panel-overview" data-ws-panel="overview" aria-labelledby="ws-preview-tab-overview"'+(initialTab==='overview'?'':' hidden')+'>'+wsReadOnlyHtml(row)+'</div><div role="tabpanel" id="ws-preview-panel-hse" data-ws-panel="hse" aria-labelledby="ws-preview-tab-hse"'+(initialTab==='hse'?'':' hidden')+'>'+wsHseRequirementsHtml(row,linkData)+wsRelatedRecordsHtml(linkData,null)+shortcuts+'</div>';
  host.innerHTML='<section class="ws-record-window" role="dialog" aria-modal="'+modal()+'" aria-labelledby="ws-record-title"><header>'+(linked?'<div><p>Work Schedule · '+escH(linked.info.label)+' · Read only</p><h2 id="ws-record-title">'+escH(title)+'</h2><p>'+escH(linked.row[linked.info.ref]||'Reference unavailable')+'</p></div>':wsRecordHeaderHtml(row))+'<div class="ws-preview-close">'+(linked?'<button type="button" class="btn" data-ws-back>Back to work order</button>':'')+'<button type="button" class="btn" data-ws-close>Close</button></div></header>'+tabs+'<div class="ws-record-content">'+content+'</div>'+(!linked&&isMgr()?'<footer class="ws-preview-actions" aria-label="Work order actions"><a class="btn" data-ws-edit data-ws-mode="edit" href="'+escH(AurisWorkScheduleWorkspace.href(row.id,'edit',current.companyId))+'">Edit work order</a><a class="btn btn-primary" data-ws-manage data-ws-mode="manage" href="'+escH(AurisWorkScheduleWorkspace.href(row.id,'manage',current.companyId))+'">Manage work & HSE checks</a></footer>':'')+'</section>';
  var page=document.getElementById('page-workschedule');page.appendChild(host);
  var pageWasActive=!!page.classList?.contains('active'),viewObserver;
  function viewerCurrent(){if(wsRecordViewer?.host!==host)return false;try{AurisWorkScheduleWorkspace.assertSession(current);options.surface?.check();return true;}catch(_){wsCloseRecordViewer(false);return false;}}
  var focusIn=function(event){if(!viewerCurrent())return;if(pageWasActive&&!page.classList.contains('active')){wsCloseRecordViewer(false);return;}if(modal()&&host.isConnected!==false&&typeof host.contains==='function'&&!host.contains(event.target))host.querySelector('[data-ws-close]').focus({preventScroll:true});};
  if(typeof document.addEventListener==='function')document.addEventListener('focusin',focusIn);
  if(page.classList&&typeof MutationObserver==='function'){viewObserver=new MutationObserver(function(){if(page.classList.contains('active'))pageWasActive=true;else if(pageWasActive&&wsRecordViewer?.host===host)wsCloseRecordViewer(false);});viewObserver.observe(page,{attributes:true,attributeFilter:['class']});}
  var mediaChanged=function(){host.querySelector('.ws-record-window')?.setAttribute('aria-modal',String(modal()));};desktop?.addEventListener?.('change',mediaChanged);
  wsRecordViewer={host:host,opener:opener,tab:initialTab,dispose:function(){viewObserver?.disconnect();desktop?.removeEventListener?.('change',mediaChanged);if(typeof document.removeEventListener==='function')document.removeEventListener('focusin',focusIn);}};
  function requestOptions(origin,transition){return {origin:origin,returnFocus:opener,guard:transition?undefined:options.guard};}
  function setTab(tab,focus){if(!['overview','hse'].includes(tab)||!viewerCurrent())return;host.querySelectorAll('[data-ws-tab]').forEach(function(button){var key=button.getAttribute?.('data-ws-tab');if(!key)return;button.setAttribute('aria-selected',String(key===tab));button.tabIndex=key===tab?0:-1;if(focus&&key===tab)button.focus();});host.querySelectorAll('[data-ws-panel]').forEach(function(panel){var key=panel.getAttribute?.('data-ws-panel');if(key)panel.hidden=key!==tab;});if(wsRecordViewer?.host===host)wsRecordViewer.tab=tab;}
  host.addEventListener('click',function(event){var tab=event.target.closest?.('[data-ws-tab]');if(tab)setTab(tab.getAttribute('data-ws-tab'));});
  var openingRelated=false;
  async function openRelated(event){
    var item=event.target.closest('[data-ws-related]');if(!item||openingRelated)return;
    event.preventDefault();var selected=linkData.links[Number(item.getAttribute('data-ws-related'))];if(!selected)return;
    openingRelated=true;
    try{AurisWorkScheduleWorkspace.assertSession(current);await wsOpenRecordRequest({record:row.id,company:current.companyId,mode:'view',linked:selected},requestOptions(item));}catch(e){var error=wsSafeRecordFailure(e);if(!error.wsRecordCancelled)toast(error.message,false);}finally{openingRelated=false;}
  }
  host.addEventListener('click',async function(event){
    var button=event.target.closest('[data-ws-create]');if(!button)return;
    button.disabled=true;
    try{
      AurisWorkScheduleWorkspace.assertSession(current);
      var action=button.dataset.wsCreate;
      if(!isMgr()||!canAccessPage(({tbt:'meetings',prestart:'inspection',site:'inspection',tools:'tools',ra:'risk',ptw:'permit'})[action]))throw Error('Access to this form changed.');
      await wsOpenRecordRequest({record:row.id,company:current.companyId,mode:'manage'},requestOptions(button,true));
      if(action==='tbt')wsOpenToolboxTalk();else if(action==='prestart')wsOpenPreStart();else if(action==='site')wsOpenSiteInspection();
      else if(action==='tools')await wsOpenToolsCheck();else if(action==='ra')await wsOpenRA();else if(action==='ptw')await wsOpenPTW();
    }catch(error){error=wsSafeRecordFailure(error);if(!error.wsRecordCancelled)toast(error.message,false);}finally{button.disabled=false;}
  });
  host.addEventListener('click',openRelated);
  var back=host.querySelector('[data-ws-back]');
  if(back)back.addEventListener('click',async function(){back.disabled=true;try{AurisWorkScheduleWorkspace.assertSession(current);await wsOpenRecordRequest({record:row.id,company:current.companyId,mode:'view'},Object.assign(requestOptions(back),{tab:'hse'}));}catch(e){var error=wsSafeRecordFailure(e);if(!error.wsRecordCancelled)toast(error.message,false);}finally{back.disabled=false;}});
  host.querySelector('[data-ws-close]').addEventListener('click',function(){wsCloseRecordViewer(true);});
  host.addEventListener('keydown',function(event){var tab=event.target.closest?.('[data-ws-tab]');if(tab&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();setTab(event.key==='Home'?'overview':event.key==='End'?'hse':tab.getAttribute('data-ws-tab')==='overview'?'hse':'overview',true);return;}if(event.key==='Escape'){event.preventDefault();event.stopPropagation?.();wsCloseRecordViewer(true);return;}if(event.key==='Tab'&&modal()){var items=typeof host.querySelectorAll==='function'?Array.from(host.querySelectorAll('button,a[href],input,select,textarea,[tabindex]')).filter(function(item){return !item.disabled&&!item.hidden&&item.getAttribute?.('tabindex')!=='-1'&&(typeof item.getClientRects!=='function'||item.getClientRects().length>0);}):[],first=items[0],last=items[items.length-1];if(!first){event.preventDefault();host.querySelector('[data-ws-close]').focus();}else if(event.shiftKey&&(document.activeElement===first||!host.contains?.(document.activeElement))){event.preventDefault();last.focus();}else if(!event.shiftKey&&(document.activeElement===last||!host.contains?.(document.activeElement))){event.preventDefault();first.focus();}}});
  host.addEventListener('click',async function(event){var anchor=event.target.closest?.('a[data-ws-mode]');if(!anchor)return;event.preventDefault();try{AurisWorkScheduleWorkspace.assertSession(current);await wsOpenRecordRequest({record:row.id,company:current.companyId,mode:anchor.getAttribute('data-ws-mode')},requestOptions(anchor,true));}catch(e){var error=wsSafeRecordFailure(e);if(!error.wsRecordCancelled)toast(error.message,false);}},true);
  host.querySelector('[data-ws-close]').focus({preventScroll:true});
}
async function wsOpenRecordRequest(req,options){
  options=options||{};
  var query=new URLSearchParams(location.search),mode=req.mode||query.get('wsMode')||'view';
  var origin=options.origin||document.activeElement,detachedOrigin=!!wsRecordViewer?.host?.contains?.(origin),returnFocus=options.returnFocus||(detachedOrigin?wsRecordViewer.opener:origin);
  if(typeof options.guard==='function')try{if(options.guard()===false)throw Error('View changed');}catch(_){throw wsRecordFailure('The schedule view changed. Reopen the work order.',true);}
  var surface=wsSurfaceStart(mode==='view'?'preview':mode,{recordId:req.record,origin:origin,ticket:options.surface});
  var request=wsBeginRecordRequest(Object.assign({},options,{surface:surface,origin:origin,returnFocus:returnFocus,allowDetachedOrigin:detachedOrigin})),current=request.current,opened=false;
  try{return await Promise.race([open(),request.aborted]);}
  catch(error){error=wsSafeRecordFailure(error);if(!error.wsRecordCancelled)wsRecordFeedback(request,error.message,true);throw error;}
  finally{if(typeof clearTimeout==='function')clearTimeout(request.timer);request.observer?.disconnect();if(wsRecordPending===request)wsRecordPending=null;if(opened)request.feedback?.remove();}
  async function open(){
  request.check();wsRecordFeedback(request,'Opening saved work order and linked records…',false);
  if(req.table&&req.table!=='work_schedule')throw Error('Unsupported work-order record.');
  if(req.company&&String(req.company)!==current.companyId)throw Error('Select the company that owns this work order.');
  var rows=await api('/work_schedule?select=*&id=eq.'+encodeURIComponent(req.record)+'&company_id=eq.'+encodeURIComponent(current.companyId));
  request.check();
  var row=(rows||[]).find(function(item){return String(item.id)===String(req.record)&&String(item.company_id)===current.companyId;});
  if(!row)throw wsRecordFailure('This work order is unavailable in the selected company. Refresh the schedule and retry.');
  function selectRow(){wsAllData=wsAllData.filter(function(item){return String(item.company_id)===current.companyId&&String(item.id)!==String(row.id);});wsAllData.push(row);wsCurrentId=row.id;}
  if(mode==='edit'||mode==='manage'){
    if(!isMgr())throw Error('Manager access is required to change work orders.');
    request.check();selectRow();
    // Existing editor/manage functions own their loading and save lifecycle.
    if(typeof clearTimeout==='function')clearTimeout(request.timer);
    wsOpeningLinkedRecord=true;
    try{if(mode==='edit')await wsEdit(row.id,{surface:surface});else await wsShowDetail(row.id,{surface:surface});request.check();}finally{wsOpeningLinkedRecord=false;}
    opened=true;return true;
  }
  var data=await wsReadRecordLinks(row,current,request.check),kind=req.mode?(req.linked&&req.linked.kind):query.get('wsLinkedKind'),linked=null;
  request.check();
  if(kind){
    var selected=data.links.find(function(link){return link.kind===kind&&link.value===(req.linked?req.linked.value:query.get('wsLinkedValue'));});
    if(!selected)throw Error('This record is no longer linked to the work order.');
    var info=WS_RECORD_LINKS[kind];if(!canAccessPage(info.module))throw Error('Access to the linked module is required.');
    var field=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selected.value)?'id':info.ref;
    var records=await api('/'+info.table+'?select=*&company_id=eq.'+encodeURIComponent(current.companyId)+'&'+field+'=eq.'+wsRestEqValue(selected.value)+'&limit=1');
    request.check();
    if(!canAccessPage(info.module))throw Error('Access to the linked module changed.');
    if(!records||!records[0]||String(records[0].company_id)!==current.companyId||String(records[0][field])!==selected.value)throw Error('Linked record not found or access denied.');
    if(info.table==='inspections'&&!window.AurisAuditReportMarkup){await window.AurisModuleExtraction.prepare('inspection',{services:window.AurisPlatformServices});request.check();if(!canAccessPage(info.module))throw Error('Access to the linked module changed.');}
    linked={info:info,row:records[0]};
  }
  request.check();selectRow();wsShowReadOnly(row,current,data,linked,{origin:request.origin,returnFocus:request.returnFocus,guard:options.guard,surface:surface,tab:options.tab});opened=true;return true;
  }
}
