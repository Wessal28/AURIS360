(function(root){
'use strict';
function zone(){return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}
function wall(value,tz){if(!value)return '';var d=new Date(value);if(Number.isNaN(d.getTime()))return '';var p={};new Intl.DateTimeFormat('en-GB',{timeZone:tz||zone(),year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).forEach(function(x){p[x.type]=x.value;});return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;}
function instant(value,tz){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value||''))throw new Error('Enter a valid meeting date and time.');tz=tz||zone();var desired=Date.parse(value+'Z'),candidate=desired;for(var i=0;i<4;i++){candidate+=desired-Date.parse(wall(new Date(candidate).toISOString(),tz)+'Z');}if(!Number.isFinite(candidate)||wall(new Date(candidate).toISOString(),tz)!==value)throw new Error('This local time does not exist in '+tz+'. Choose another time.');if([-120,-90,-60,-30,30,60,90,120].some(function(n){return wall(new Date(candidate+n*60000).toISOString(),tz)===value;}))throw new Error('This local time occurs twice in '+tz+'. Choose an unambiguous meeting time.');return new Date(candidate).toISOString();}
function display(value,tz){var w=wall(value,tz);return w?w.slice(8,10)+'/'+w.slice(5,7)+'/'+w.slice(0,4)+' '+w.slice(11)+' ('+(tz||zone())+')':'Date not recorded';}
function date(value){return String(value||'').slice(0,10);}
function localDate(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function addMonths(value,months){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return '';var a=value.split('-').map(Number),d=new Date(Date.UTC(a[0],a[1]-1+months,1)),last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(a[2],last));return d.toISOString().slice(0,10);}
function next(value,recurrence){var n=({monthly:1,bimonthly:2,quarterly:3,triannual:4,biannual:6,annual:12})[recurrence];return n?addMonths(date(value),n):'';}
function occurrences(series,year){var anchor=date(series.agenda_anchor_date||series.next_date);if(!anchor)return [];var result=[],step=({monthly:1,bimonthly:2,quarterly:3,triannual:4,biannual:6,annual:12})[series.recurrence]||3;var offset=(year-Number(anchor.slice(0,4)))*12;for(var n=Math.floor(offset/step)-13;n<=Math.ceil(offset/step)+13;n++){var value=addMonths(anchor,n*step);if(Number(value.slice(0,4))===year)result.push(value);}return Array.from(new Set(result)).sort();}
root.AurisMeetingTime=Object.freeze({zone:zone,wall:wall,instant:instant,display:display,localDate:localDate,addMonths:addMonths,next:next,occurrences:occurrences});
root.mtgParseArray=function(value){try{var arr=JSON.parse(value||'[]');return Array.isArray(arr)?arr:[];}catch(_){return [];}};
root.mtgMergeMinutes=function(rows,complete){var c=String(ccid()||''),existing=new Map((mtgMinutesData||[]).filter(function(x){return String(x.company_id||'')===c&&(!complete||(rows||[]).some(function(r){return String(r.id)===String(x.id);}));}).map(function(x){return [String(x.id),x];}));(rows||[]).forEach(function(row){if(String(row.company_id||'')!==c)return;existing.set(String(row.id),Object.assign({},existing.get(String(row.id))||{},row));});mtgMinutesData=Array.from(existing.values());};
root.mtgActionOwner=function(tr){var el=tr.querySelector('.mom3rec-resp'),value=el?.value||'';if(!value)return {id:null,name:null};if(!el.dataset?.peopleSelector)return {id:null,name:value};var person=(people||[]).find(function(p){return p.id===value&&String(p.company_id||'')===String(ccid()||'');});return {id:person?.id||null,name:person?momPersonName(person):(el.selectedOptions?.[0]?.textContent||value.replace(/^legacy:/,''))};};
root.mtgRecordedStatusOptions=function(value){
 var status=String(value||'open'),options=[['open','Open'],['in_progress','In progress'],['closed','Closed']];
 if(!options.some(function(option){return option[0]===status;}))options.push([status,status.replace(/_/g,' ')+' (recorded)']);
 return options.map(function(option){return '<option value="'+escH2(option[0])+'"'+(option[0]===status?' selected':'')+'>'+escH2(option[1])+'</option>';}).join('');
};
var actionEditor=null,actionViewer=null;
function actionSession(){return {companyId:String(ccid()||''),userId:String(prof?.id||''),role:String(typeof activeRole==='function'?activeRole():prof?.role||'')};}
function sameSession(expected){var now=actionSession();return ['companyId','userId','role'].every(function(key){return now[key]===expected[key];});}
function canReadActions(){return typeof canAccessPage==='function'&&!!canAccessPage('actions');}
function safe(value){return String(value==null?'':value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function statusLabel(value){return String(value||'').replace(/_/g,' ').replace(/^./,function(c){return c.toUpperCase();});}
function signature(rec){return JSON.stringify([String(rec.desc||'').trim().replace(/\s+/g,' '),String(rec.resp||'').trim().replace(/\s+/g,' '),date(rec.date)]);}
function recorded(rec){return rec.status==null||rec.status===''?'open':String(rec.status);}
function legacyMetadata(row){return row&&typeof row==='object'&&(row._kind==='__meta'||Object.prototype.hasOwnProperty.call(row,'__meta'));}
root.mtgVisibleActionRecommendations=function(rows){return (rows||[]).filter(function(row){return row&&row._kind!=='mom_meta'&&!legacyMetadata(row);});};
root.mtgAssertActionMetadata=function(){if(actionEditor&&stateCurrent(actionEditor)&&mtgSplitRecommendationPayload(actionEditor.minutes.recommendations).recs.some(legacyMetadata))throw Error('These minutes contain legacy supporting metadata that the saving service cannot preserve yet. Your entries are retained. Ask an administrator to review that record before saving.');};
root.mtgActionStatusCell=function(rec,editable){
  return (editable?'<input type="hidden" class="mom3rec-status" value="'+safe(recorded(rec))+'">':'')+'<div class="meeting-action-status"><span class="meeting-map-label">Current MAP status</span><strong class="meeting-map-state">'+(rec.action_id||rec.key?'Loading…':'Save to link')+'</strong><small class="meeting-recorded-state">Recorded in minutes: '+safe(statusLabel(recorded(rec)))+'</small><small class="meeting-action-issue">'+(rec.action_id||rec.key?'Checking the linked Master Action.':'Save these minutes to create a linked Master Action.')+'</small><button type="button" class="btn btn-sm meeting-manage-action" disabled>Manage linked action</button></div>';
};
root.mtgSetActionRowIdentity=function(row,rec){
  row.dataset.meetingActionRow=crypto.randomUUID();row.dataset.recommendationKey=rec.key||crypto.randomUUID();row.dataset.actionId=rec.action_id||'';row.dataset.sourceActionId=rec.action_id||'';row.dataset.sourceRecommendationKey=rec.key||'';row.dataset.sourceActionSignature=signature(rec);row.dataset.recordedStatus=recorded(rec);row.dataset.savedActionRow=String(!!String(rec.desc||'').trim());
};
root.mtgActionViewRows=function(recs){
  return '<div class="table-scroll"><table class="data-table"><thead><tr><th>Action</th><th>Responsible</th><th>Due</th><th>Priority</th><th>Current MAP status</th></tr></thead><tbody>'+(recs||[]).map(function(rec){return '<tr data-meeting-action-row="'+safe(crypto.randomUUID())+'" data-recommendation-key="'+safe(rec.key||'')+'" data-source-recommendation-key="'+safe(rec.key||'')+'" data-source-action-id="'+safe(rec.action_id||'')+'" data-source-action-signature="'+safe(signature(rec))+'" data-recorded-status="'+safe(recorded(rec))+'">'+['desc','resp','date','prio'].map(function(key){return '<td>'+safe(rec[key]||'—')+'</td>';}).join('')+'<td>'+mtgActionStatusCell(rec,false)+'</td></tr>';}).join('')+'</tbody></table></div>';
};
function rowIdentity(row){return JSON.stringify([row.dataset.meetingActionRow,row.dataset.recommendationKey,row.dataset.sourceActionId,row.dataset.sourceRecommendationKey,row.dataset.sourceActionSignature]);}
function editorFingerprint(form){return JSON.stringify({fields:Array.from(form.querySelectorAll('input,select,textarea')).filter(function(input){return 'value' in input;}).map(function(input){return [input.id||input.className,input.type==='checkbox'?!!input.checked:input.value];}),rows:Array.from(form.querySelectorAll('[data-meeting-action-row]')).map(function(row){return row.dataset?.recommendationKey||'';}),attendees:typeof momGetAttendees==='function'?momGetAttendees():'',apologies:typeof momGetApologies==='function'?momGetApologies():'',series:form.dataset.seriesId||'',scheduled:form.dataset.scheduledDate||'',timezone:form.dataset.timezone||''});}
function sourceEntry(row,entries){
  var matches=(entries||[]).filter(function(entry){var source=entry.source||{};if(row.dataset.sourceActionId)return String(source.action_id||'')===row.dataset.sourceActionId;if(row.dataset.sourceRecommendationKey)return String(source.key||'')===row.dataset.sourceRecommendationKey;return !source.action_id&&!source.key&&signature(source)===row.dataset.sourceActionSignature;});return matches.length===1?matches[0]:null;
}
function paintAction(row,entry,message){
  var status=row.querySelector('.meeting-map-state'),note=row.querySelector('.meeting-action-issue'),button=row.querySelector('.meeting-manage-action');
  if(status){status.textContent=entry?.status?statusLabel(entry.status):entry?.linked?'Status unavailable':entry?'No verified link':/^Refreshing/.test(message||'')?'Loading…':'Status unavailable';if(status.dataset)status.dataset.status=entry?.status||'unknown';}
  row.dataset.linkedActionId=entry?.linked?entry.action_id||'':'';row.dataset.currentMapStatus=entry?.status||'';
  if(entry?.linked&&entry.action_id)row.dataset.actionId=entry.action_id;
  if(button)button.disabled=!entry?.linked||!entry.action_id||!canReadActions();
  var report=row.dataset.recordedStatus||'open',normal=report==='completed'?'closed':report;
  if(note)note.textContent=message||entry?.issue||(entry?.linked&&entry.status&&normal!==entry.status?'Recorded '+statusLabel(report)+'; current MAP '+statusLabel(entry.status)+'. Use Manage linked action for evidence, verification and closure approval.':entry?.linked?'Completion and approval are managed in Master Action Plan.':'No verified Master Action link is available. Retain this recommendation and review its link.');
}
function stateCurrent(state){
  if(!state||!sameSession(state.session)||String(state.minutes.company_id||'')!==state.session.companyId)return false;
  if(state.kind==='viewer')return actionViewer===state&&state.host.isConnected!==false;
  return actionEditor===state&&document.getElementById('mtg-mom3form')===state.host&&String(mtgEditingMomId||'')===String(state.minutes.id)&&state.host.dataset.editVersion===state.version;
}
function actionRows(state){return Array.from((state.kind==='editor'?document.getElementById('mom3rec-body'):state.host)?.querySelectorAll('[data-meeting-action-row]')||[]);}
async function refreshActions(state,knownActions){
  if(!stateCurrent(state))return;var ticket=++state.generation,rows=actionRows(state).map(function(row){return {row:row,identity:rowIdentity(row)};});
  rows.forEach(function(item){paintAction(item.row,null,'Refreshing the linked Master Action status…');});
  try{
    if(!root.AurisMeetingActions)throw Error('Current MAP status is unavailable. Reload the app and retry.');
    var result=await root.AurisMeetingActions.load(state.minutes,{api:knownActions?async function(){return knownActions;}:api,session:actionSession,canRead:canReadActions});
    if(!stateCurrent(state)||ticket!==state.generation)return;
    if(!canReadActions())throw Error('Access to current Master Action status is unavailable. Reopen these minutes after access is restored.');
    rows.forEach(function(item){if(item.row.isConnected===false||item.identity!==rowIdentity(item.row))return;var entry=sourceEntry(item.row,result.recommendations);paintAction(item.row,entry,null);});
    state.loaded=true;return result;
  }catch(error){if(stateCurrent(state)&&ticket===state.generation)rows.forEach(function(item){if(item.row.isConnected!==false&&item.identity===rowIdentity(item.row))paintAction(item.row,null,error.message||'Current MAP status could not load.');});}
}
async function manageAction(state,row){
  if(!stateCurrent(state)||!canReadActions())throw Error('The account, company or minutes changed. Reopen these minutes before managing an action.');
  if(typeof mtgSavingMom!=='undefined'&&mtgSavingMom)throw Error('Wait for these minutes to finish saving.');
  if(state.kind==='editor'&&editorFingerprint(state.host)!==state.savedFingerprint)throw Error('Save the minutes first. Your entered changes are retained before managing the linked action.');
  var expectedId=row.dataset.linkedActionId,identity=rowIdentity(row);if(!expectedId)throw Error('Confirm the exact Master Action link before managing this action.');
  // Recheck the exact link and current access immediately before navigation.
  var fresh=await root.AurisMeetingActions.load(state.minutes,{api:api,session:actionSession,canRead:canReadActions});
  if(!stateCurrent(state)||identity!==rowIdentity(row))throw Error('The minutes or action row changed. Reopen it before managing the action.');
  if(state.kind==='editor'&&editorFingerprint(state.host)!==state.savedFingerprint)throw Error('Save the minutes first. Your entered changes are retained before managing the linked action.');
  var entry=sourceEntry(row,fresh.recommendations);if(!entry?.linked||entry.action_id!==expectedId)throw Error('The exact Master Action link could not be confirmed. Refresh these minutes.');
  if(typeof showPage!=='function'||typeof mapEdit!=='function')throw Error('The Master Action editor is unavailable. Reload the app.');
  if(state.kind==='viewer'){state.returnPending=true;state.host.style.display='none';}
  try{
    var navigation=await showPage('actions',null),active=document.querySelector?.('#app .page.active');
    if(navigation===false||navigation?.cancelled||navigation?.failed||navigation?.error||!active||active.id!=='page-actions')throw Error('Master Action Plan did not open. Your minutes are retained; retry opening the linked action.');
    if(!stateCurrent(state)||!canReadActions()||identity!==rowIdentity(row))throw Error('The account, company, access or minutes changed. Reopen the linked action.');
    if(state.kind==='editor'&&editorFingerprint(state.host)!==state.savedFingerprint)throw Error('Save the minutes first. Your entered changes are retained.');
    await mapEdit(entry.action_id,state.session);
  }catch(error){if(state.kind==='viewer'&&stateCurrent(state)&&document.querySelector?.('#app .page.active')?.id==='page-meetings'){state.returnPending=false;state.host.style.display='';}throw error;}
}
function bindActionManagement(state){
  if(state.host.dataset.meetingActionManagementBound)return;state.host.dataset.meetingActionManagementBound='true';
  state.host.addEventListener('click',function(event){var button=event.target?.closest?.('.meeting-manage-action');if(!button)return;var currentState=state.kind==='viewer'?actionViewer:actionEditor,row=button.closest('[data-meeting-action-row]');if(!row||currentState?.host!==state.host)return;event.preventDefault();return manageAction(currentState,row).catch(function(error){if(typeof toast==='function')toast(error.message,false);});});
}
root.mtgStartActionEditor=function(m){
  var form=document.getElementById('mtg-mom3form');if(!form)return;
  actionEditor={kind:'editor',host:form,minutes:m,session:actionSession(),version:form.dataset.editVersion,generation:0,loaded:false,savedFingerprint:editorFingerprint(form)};bindActionManagement(actionEditor);return refreshActions(actionEditor);
};
root.mtgSavedActionStatus=function(m,actions){
  if(!actionEditor||!stateCurrent(actionEditor)||String(actionEditor.minutes.id)!==String(m.id))return;
  var recs=mtgSplitRecommendationPayload(m.recommendations).recs||[];
  actionRows(actionEditor).forEach(function(row){var matches=recs.filter(function(rec){return String(rec.key||'')===row.dataset.recommendationKey;});if(matches.length!==1)return;var rec=matches[0];row.dataset.sourceRecommendationKey=rec.key||'';row.dataset.sourceActionId=rec.action_id||'';row.dataset.actionId=rec.action_id||'';row.dataset.sourceActionSignature=signature(rec);row.dataset.savedActionRow='true';});
  actionEditor.minutes=m;actionEditor.savedFingerprint=editorFingerprint(actionEditor.host);return refreshActions(actionEditor,actions);
};
root.mtgVerifyActionSave=function(version){
  var state=actionEditor;if(!state){if(typeof mtgEditingMomId!=='undefined'&&mtgEditingMomId)throw Error('The saved minutes editor could not be verified. Your entries are retained. Reopen these minutes before saving.');return null;}
  if(!stateCurrent(state)||state.version!==version)throw Error('The minutes or account changed. Your entries are retained; reopen the saved record.');
  var rows=actionRows(state).filter(function(row){return row.dataset.savedActionRow==='true';}).map(function(row){return {row:row,identity:rowIdentity(row)};});if(!rows.length)return null;
  ++state.generation;
  return (async function(){
    if(!root.AurisMeetingActions)throw Error('Exact Master Action links are unavailable. Your entries are retained. Reload and review these minutes before saving.');
    var result=await root.AurisMeetingActions.load(state.minutes,{api:api,session:actionSession,canRead:canReadActions});
    if(!stateCurrent(state)||!canReadActions()||state.host.style.display==='none'||document.querySelector?.('#app .page.active')?.id!=='page-meetings')throw Error('The minutes, account or access changed. Your entries are retained; reopen the record.');
    var confirmed=rows.map(function(item){if(item.row.isConnected===false)return null;if(item.identity!==rowIdentity(item.row))throw Error('An action row changed while checking its exact link. Your entries are retained; retry after reviewing that row.');var entry=sourceEntry(item.row,result.recommendations);if(!entry?.linked||!entry.action_id)throw Error('An existing recommendation has no verified Master Action link. Your entries are retained. Review its exact saved link before saving these minutes.');return {row:item.row,entry:entry};});
    confirmed.filter(Boolean).forEach(function(item){
      item.row.dataset.actionId=item.entry.action_id;
      if(!item.row.dataset.sourceRecommendationKey){var exact=(result.actions||[]).filter(function(action){return String(action.id)===item.entry.action_id;});if(exact.length===1&&exact[0].meeting_recommendation_key)item.row.dataset.recommendationKey=String(exact[0].meeting_recommendation_key);}
      paintAction(item.row,item.entry,null);
    });return result;
  })();
};
root.mtgAttachActions=function(m,modal,companyId,userId){
  if(String(m.company_id||'')!==companyId||String(prof?.id||'')!==userId)return;
  if(!modal.dataset)modal.dataset={};
  actionViewer={kind:'viewer',host:modal,minutes:m,session:actionSession(),generation:0,loaded:false};bindActionManagement(actionViewer);return refreshActions(actionViewer);
};
function refreshVisibleActions(event){
  if(event?.type==='visibilitychange'&&document.visibilityState==='hidden')return;
  var restored=event?.type==='auris:navigation-restored'&&event.detail?.module==='meetings',visible=restored||!!document.querySelector?.('#page-meetings.active');if(!visible)return;
  if(actionViewer&&stateCurrent(actionViewer)){if(restored&&actionViewer.returnPending){actionViewer.returnPending=false;actionViewer.host.style.display='';}if(actionViewer.host.style.display!=='none')refreshActions(actionViewer);}
  if(actionEditor&&stateCurrent(actionEditor)&&actionEditor.host.style.display!=='none')refreshActions(actionEditor);
}
if(typeof root.addEventListener==='function')root.addEventListener('focus',refreshVisibleActions);
if(typeof document!=='undefined'){document.addEventListener('visibilitychange',refreshVisibleActions);document.addEventListener('auris:navigation-restored',refreshVisibleActions);}
root.mtgPreparePrint=function(m,modal,companyId,userId){
 var button=modal.querySelector('.r5-print');if(!button)return;
 function current(){return modal.isConnected&&String(ccid()||'')===companyId&&String(prof?.id||'')===userId;}
 async function prepare(){button.disabled=true;button.textContent='Loading print preview…';try{if(!root.AurisModuleReports)await root.AurisModuleExtraction.prepare('meetings',{});if(current())button.textContent='Preview / print minutes';}catch(e){if(current()){button.textContent='Retry print preview';if(typeof toast==='function')toast(e.message,false);}}finally{if(current())button.disabled=false;}}
 button.addEventListener('click',function(){if(!current()){if(typeof toast==='function')toast('Reopen these minutes after the account or company changed.',false);return;}if(!root.AurisModuleReports){prepare();return;}root.AurisModuleReports.minutes(m.id).catch(function(e){if(current()&&typeof toast==='function')toast(e.message,false);});});prepare();
};
root.mtgBindActionOwners=function(){var c=String(ccid()||'');document.querySelectorAll('#mom3rec-body tr').forEach(function(tr){if(!tr.dataset.recommendationKey)tr.dataset.recommendationKey=crypto.randomUUID();var input=tr.querySelector('.mom3rec-resp');if(!input||input.dataset.peopleSelector)return;var selected=input.value||'',select=document.createElement('select');select.className='mom3rec-resp';select.setAttribute('aria-label','Action owner');select.dataset.peopleSelector='true';select.add(new Option('Unassigned',''));var found=false;(people||[]).filter(function(p){return String(p.company_id||'')===c;}).forEach(function(p){var name=momPersonName(p);if(!name)return;var o=new Option(name,p.id);if(p.id===selected||name===selected){o.selected=true;found=true;}select.add(o);});if(selected&&!found)select.add(new Option(selected,'legacy:'+selected,true,true));input.replaceWith(select);});};
root.mtgTimeLabel=function(tz,legacy){var input=document.getElementById('mom3date');if(!input)return;var label=document.getElementById('mom3-timezone-note');if(!label){label=document.createElement('small');label.id='mom3-timezone-note';input.after(label);}label.textContent='Meeting timezone: '+(tz||AurisMeetingTime.zone())+(legacy?' · original timezone was not recorded.':'');};
root.mtgInitEditor=function(tz,legacy){var form=document.getElementById('mtg-mom3form');if(!form)return;actionEditor=null;form.dataset.editCompany=String(ccid()||'');form.dataset.editUser=String(prof?.id||'');form.dataset.editVersion=crypto.randomUUID();form.dataset.timezone=tz||AurisMeetingTime.zone();delete form.dataset.pendingMinutesId;delete form.dataset.savedUpdatedAt;mtgTimeLabel(form.dataset.timezone,legacy);document.getElementById('mtg-save-error')?.remove();};
root.mtgAssertEditor=function(expected){var form=document.getElementById('mtg-mom3form');if(!form||form.dataset.editCompany!==String(ccid()||'')||form.dataset.editUser!==String(prof?.id||'')||(expected&&expected!==form.dataset.editVersion)||!isMgr())throw new Error('The company, account or minutes being edited changed. Reopen these minutes.');return form;};
root.mtgSaveError=function(message){var form=document.getElementById('mtg-mom3form'),el=document.getElementById('mtg-save-error');if(!el&&form){el=document.createElement('p');el.id='mtg-save-error';el.setAttribute('role','alert');form.prepend(el);}if(el)el.textContent=message+' Your entries are retained.';};
root.mtgSaveFailure=function(error){
 var message=String(error?.message||'Minutes could not be saved.'),missing=/save_hse_minutes/i.test(message)&&/schema cache|could not find|does not exist|PGRST202/i.test(message);
 if(missing){message='Minutes could not be saved because the meeting service needs a database update. Ask your administrator to restore the minutes saving service, then retry.';mtgSaveError(message);toast(message+' Your entries are retained.',false);}
 else{mtgSaveError(message);toastActionError('Save meeting minutes','HSE Meetings',error);}
};
root.mtgBindStatusActions=function(){[['tbt-form','tbtf-status','completed','Mark completed and save',function(){return tbtSave();}],['alert-form','alertf-status','active','Activate record and save',function(){return alertSave();}],['bulletin-form','bullf-status','published','Publish record and save',function(){return bulletinSave();}]].forEach(function(x){var form=document.getElementById(x[0]);if(!form||form.dataset.statusActionBound)return;var save=Array.from(form.querySelectorAll('button')).find(function(b){return b.textContent.trim()==='Save';});if(!save)return;form.dataset.statusActionBound='true';var button=document.createElement('button');button.type='button';button.className='btn btn-primary';button.textContent=x[3];button.addEventListener('click',function(){if(!isMgr())return;document.getElementById(x[1]).value=x[2];x[4]();});save.after(button);});};
if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',mtgBindStatusActions);
})(typeof window!=='undefined'?window:globalThis);
