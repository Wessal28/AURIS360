function ppeReviewDateHtml(value,missing){var state=AurisPpeStatus.dateState(value);return state.missing?'<span class="ppe-date-missing">'+escH(missing||'Not recorded')+'</span>':'<time datetime="'+escH(state.date)+'">'+escH(AurisPpeStatus.dateText(value))+'</time>';}
function ppeReviewFollowupKey(kind,state){return JSON.stringify([state.ticket.context.companyId,state.ticket.context.userId,state.ticket.context.role,kind,String(state.id||'')]);}
function ppeReviewRememberFollowup(kind,state){if(state.id&&state.pendingMap)ppePendingMaps[ppeReviewFollowupKey(kind,state)]={context:state.ticket.context,pendingMap:state.pendingMap,mapUncertain:!!state.mapUncertain};}
function ppeReviewResetLegacy(kind,state){ppeAssertEditor(kind,state);var form=document.getElementById(PPE_EDITOR_CONFIG[kind].form);form.querySelectorAll('[data-ppe-legacy-disabled]').forEach(function(node){node.disabled=false;node.removeAttribute('data-ppe-legacy-disabled');});form.querySelector('[data-ppe-legacy-notice]')?.remove();form.querySelector('[data-ppe-assessment-state]')?.remove();}
function ppeReviewLegacy(kind,state){return !!state?.id&&(kind==='inspections'&&!state.row?.issuance_id||kind==='replacements'&&state.row?.status==='fulfilled'&&!state.row?.new_issuance_id);}
function ppeReviewLegacyDisplay(kind,state){state.legacyBaseline=state.legacyBaseline||JSON.parse(JSON.stringify(state.row));var select=document.getElementById(kind==='inspections'?'piif-ppe-id':'prf-ppe-id');if(select){select.innerHTML='<option value="'+escH(state.row.ppe_id||'')+'">'+escH(state.row.ppe_name||'Saved PPE source not recorded')+'</option>';select.value=state.row.ppe_id||'';}if(kind==='inspections'){var checklist=document.getElementById('piif-checklist');if(checklist)checklist.innerHTML='<p>Saved historical checklist — read only.</p>'+((Array.isArray(state.row.checklist)?state.row.checklist:[]).map(function(item){item=item&&typeof item==='object'?item:{item:String(item||'Unrecorded saved check'),result:null};return '<p>'+escH(item.item||'Saved check')+' · '+escH(item.result||'Not recorded')+'</p>';}).join('')||'<p>No checklist was recorded.</p>');}}
async function ppeReviewOpenFailure(kind,state,error){try{ppeAssertEditor(kind,state);toast('PPE editor unavailable: '+error.message,false);await ppeRequestEditorClose(kind);}catch(_){}return false;}
function ppeReviewDecorateTable(host,fields){var table=host?.querySelector('table');if(!table)return;var headers=Array.from(table.querySelectorAll('thead th'));headers.forEach(function(cell,index){if(fields[index])cell.setAttribute('data-ppe-field',fields[index]);});Array.from(table.querySelectorAll('tbody tr')).forEach(function(row){Array.from(row.cells||[]).forEach(function(cell,index){if(fields[index])cell.setAttribute('data-ppe-field',fields[index]);cell.setAttribute('data-ppe-label',headers[index]?.textContent||'');});});}
function ppeReviewCanonical(value){if(Array.isArray(value))return value.map(ppeReviewCanonical);if(value&&typeof value==='object')return Object.keys(value).sort().reduce(function(result,key){result[key]=ppeReviewCanonical(value[key]);return result;},{});return value;}
function ppeReviewConfirmFields(kind,row,body,state){var derived=['updated_at','created_at'];if(kind==='replacements'&&body.status==='approved')derived=derived.concat(['approved_by','approved_date']);if(kind==='replacements'&&body.status==='fulfilled')derived=derived.concat(['fulfilled_date','new_issuance_ref']);Object.keys(body).forEach(function(field){if(derived.includes(field)||typeof body[field]==='undefined')return;if(JSON.stringify(ppeReviewCanonical(row[field]))!==JSON.stringify(ppeReviewCanonical(body[field])))throw Error('The saved PPE '+field.replace(/_/g,' ')+' was not confirmed.');});if(kind==='replacements'&&body.status==='approved'&&(!String(row.approved_by||'').trim()||!/^\d{4}-\d{2}-\d{2}$/.test(String(row.approved_date||''))))throw Error('The server approval actor and date were not confirmed.');if(kind==='replacements'&&body.status==='fulfilled'&&(!String(row.new_issuance_ref||'').trim()||!/^\d{4}-\d{2}-\d{2}$/.test(String(row.fulfilled_date||''))))throw Error('The server fulfilment reference and date were not confirmed.');if(state?.legacyBaseline){var note=kind==='replacements'?'reason_notes':'notes',reference=kind==='replacements'?'replacement_ref':'inspection_ref';Object.keys(state.legacyBaseline).forEach(function(field){if([note,reference,'updated_at'].includes(field))return;if(JSON.stringify(ppeReviewCanonical(row[field]))!==JSON.stringify(ppeReviewCanonical(state.legacyBaseline[field])))throw Error('The saved historical PPE '+field.replace(/_/g,' ')+' changed unexpectedly.');});}return row;}
var ppeDestructivePending=new Map();
async function ppeReviewDestructive(kind,id){var specs={catalogue:['ppe_catalogue','PPE type','catalogue'],issuance:['ppe_issuance','PPE issuance','issuance'],inspections:['ppe_inspections','PPE inspection','inspections'],replacements:['ppe_replacements','PPE replacement request','replacements']},spec=specs[kind],state,ticket,key,company;try{company=ppeReviewPermit(kind,'delete').companyId;key=company+':'+kind+':'+String(id);if(!id||ppeDestructivePending.has(key))return false;var active=window.ppeActiveEditor?.();state=active?.kind===kind&&String(active.id)===String(id)?ppeAssertEditor(kind,active):null;ticket=state?.ticket||AurisPpeRecordUI.beginIntent();company=ticket.context.companyId;key=company+':'+kind+':'+String(id);if(!id||ppeDestructivePending.has(key)||state?.busy||state?.uncertain)return false;ppeDestructivePending.set(key,ticket);var check=function(){ppeReviewAssert(ticket,kind,'delete');if(state)ppeAssertEditor(kind,state);if(ppeDestructivePending.get(key)!==ticket)throw Error('This PPE operation changed.');};check();var rows=await api('/'+spec[0]+'?select=*&id=eq.'+encodeURIComponent(id)+'&company_id=eq.'+encodeURIComponent(company)+'&limit=2');check();var row=ppeReviewExact(rows,company,id),body,permanent=false,title,message;if(kind==='catalogue'){permanent=['inactive','archived'].includes(String(row.status||'active'));body={status:'inactive',updated_at:new Date().toISOString()};title='Deactivate PPE type?';message='This PPE type will be marked inactive first so historical issuance and inspection records remain traceable.';}else if(kind==='issuance'){if(ohIsArchivedText(row.notes)){toast('Archived issuance history is retained for stock and inspection traceability.',false);return false;}body={status:row.status==='active'?'expired':row.status,notes:ohArchivedText(row.notes),updated_at:new Date().toISOString()};title='Archive PPE issuance?';message='The issuance will remain in the stock and inspection trail. This does not record a physical return.';}else if(kind==='inspections'){permanent=ohIsArchivedText(row.notes);body={notes:ohArchivedText(row.notes)};title='Archive PPE inspection?';message='This inspection will be archived first so the inspection trail is preserved.';}else{permanent=String(row.status)==='cancelled'&&ohIsArchivedText(row.reason_notes);body={status:'cancelled',reason_notes:ohArchivedText(row.reason_notes),updated_at:new Date().toISOString()};title='Cancel PPE replacement?';message='This replacement request will be cancelled first so approval and replacement history remains visible.';}var confirmed=permanent?await appConfirmDelete('archived '+spec[1]+' permanently'):await appConfirmAction({title:title,message:message,confirmText:kind==='catalogue'?'Deactivate':kind==='replacements'?'Cancel request':'Archive',variant:'danger'});check();if(!confirmed){AurisPpeRecordUI.restoreOrigin(ticket.origin);return false;}var path='/'+spec[0]+'?id=eq.'+encodeURIComponent(id)+'&company_id=eq.'+encodeURIComponent(company);if(row.updated_at)path+='&updated_at=eq.'+encodeURIComponent(row.updated_at);rows=await api(path,{m:permanent?'DELETE':'PATCH',p:'return=representation',...(permanent?{}:{b:body})});check();var saved=ppeReviewExact(rows,company,id);if(!permanent&&Object.keys(body).some(function(field){return field!=='updated_at'&&String(saved[field]??'')!==String(body[field]??'');}))throw Error('The exact PPE archive was not confirmed.');toast(permanent?'PPE record deleted.':kind==='catalogue'?'PPE type deactivated. Use delete again if permanent removal is required.':kind==='issuance'?'Issuance archived; stock history retained.':kind==='replacements'?'PPE replacement cancelled. Use delete again if permanent removal is required.':'PPE inspection archived. Use delete again if permanent removal is required.');if(state)return await ppeCompleteEditor(kind,state,{saved:true});return await ppeSwitchTab(ppeCurrentTab,document.getElementById('ppe-tab-'+ppeCurrentTab));}catch(error){try{ppeReviewAssert(ticket,kind,'delete');toast('PPE operation not confirmed: '+error.message,false);}catch(_){}return false;}finally{if(key&&ppeDestructivePending.get(key)===ticket)ppeDestructivePending.delete(key);}}

async function ppePersistEditor(kind,state,body){var spec={catalogue:['ppe_catalogue','ppe_code'],issuance:['ppe_issuance','issuance_ref'],inspections:['ppe_inspections','inspection_ref'],replacements:['ppe_replacements','replacement_ref']}[kind],created=!state.id,row,phase='write';try{ppeAssertEditor(kind,state);if(state.busy||state.uncertain)return false;var remembered=state.id&&ppePendingMaps[ppeReviewFollowupKey(kind,state)];if(remembered){AurisPpeRecordUI.assertContext(remembered.context);state.pendingMap=state.pendingMap||remembered.pendingMap;state.mapUncertain=!!(state.mapUncertain||remembered.mapUncertain);}var inputSnapshot=ppeEditorValues(state);state.operationAction=created?'create':'edit';state.busy=true;ppeSetEditorBusy(kind,state,true);body.company_id=state.ticket.context.companyId;if(created)body.created_by=state.ticket.context.userId;if(kind==='catalogue'&&!created){delete body.quantity_total;delete body.quantity_available;}if(created&&!state.pendingMap&&((kind==='inspections'&&['fail','condemn'].includes(body.overall_result))||(kind==='replacements'&&(['immediate','urgent'].includes(body.urgency)||body.reason==='inspection_fail'))))state.pendingMap={kind:kind,body:JSON.parse(JSON.stringify(body))};var path='/'+spec[0]+(state.id?'?id=eq.'+encodeURIComponent(state.id)+'&company_id=eq.'+encodeURIComponent(body.company_id):'');state.uncertain=true;var rows=await (kind==='issuance'?apiWriteWithMissingColumnFallback(path,{m:state.id?'PATCH':'POST',p:'return=representation',b:body},'PPE issuance'):api(path,{m:state.id?'PATCH':'POST',p:'return=representation',b:body}));ppeAssertEditor(kind,state);row=ppeReviewExact(rows,body.company_id,state.id);state.id=String(row.id);ppeReviewSetId(kind,state.id);state.row=row;ppeReviewConfirmFields(kind,row,body,state);state.baseline=inputSnapshot;ppeReviewRememberFollowup(kind,state);state.uncertain=false;phase='reference';if(!row[spec[1]]){var prefix=kind==='catalogue'?'PPE-'+({head:'HELM',eye_face:'EYE',hearing:'EAR',respiratory:'RESP',hands:'GLOVE',feet:'BOOT',body:'BODY',fall_protection:'FALL',high_visibility:'HIVIS',other:'PPE'}[body.category]||'PPE')+'-':({issuance:'ISS-',inspections:'PPEINSP-',replacements:'REP-'}[kind])+new Date().getFullYear()+'-';state.reference=state.reference||await ppeNextRef(spec[0],spec[1],prefix,state);ppeAssertEditor(kind,state);var referenceBody={};referenceBody[spec[1]]=state.reference;rows=await api('/'+spec[0]+'?id=eq.'+encodeURIComponent(state.id)+'&company_id=eq.'+encodeURIComponent(body.company_id),{m:'PATCH',p:'return=representation',b:referenceBody});ppeAssertEditor(kind,state);row=ppeReviewExact(rows,body.company_id,state.id);if(row[spec[1]]!==state.reference)throw Error('The saved PPE reference was not confirmed.');ppeReviewConfirmFields(kind,row,body,state);state.row=row;}phase='followup';if(state.pendingMap){ppeReviewConfirmFields(kind,row,state.pendingMap.body,state);var pending=state.pendingMap,snapshot=pending.body,description=kind==='inspections'?'PPE inspection '+snapshot.overall_result+': '+snapshot.ppe_name+(snapshot.employee_name?' issued to '+snapshot.employee_name:'')+'. '+(snapshot.defects_found||(snapshot.checklist||[]).filter(function(check){return check.result==='fail';}).map(function(check){return check.item;}).slice(0,4).join('; ')||'Corrective action required.'):'PPE replacement required for '+snapshot.employee_name+': '+snapshot.ppe_name+' ('+String(snapshot.reason||'replacement').replace(/_/g,' ')+'). '+(snapshot.reason_notes||'');await ppeCreateMapAction(row[spec[1]]+' - '+(snapshot.ppe_name||'PPE'),description,snapshot.inspector||snapshot.requested_by||snapshot.approved_by||null,snapshot.overall_result==='condemn'||snapshot.urgency==='immediate'?'high':'medium',state.id,state);ppeAssertEditor(kind,state);state.pendingMap=null;delete ppePendingMaps[ppeReviewFollowupKey(kind,state)];}ppeAssertEditor(kind,state);toast('PPE record saved. '+row[spec[1]]);return await ppeCompleteEditor(kind,state,{saved:true});}catch(error){try{ppeAssertEditor(kind,state);if(phase==='write'&&ppeReviewDefinite(error))state.uncertain=false;if(phase==='reference'&&ppeReviewDefinite(error)&&(error.code==='23505'||Number(error.status)===409))state.reference=null;ppeReviewRememberFollowup(kind,state);toast((state.id?'PPE record '+state.id+' is retained. ':'')+'Save not completed: '+error.message,false);}catch(_){}return false;}finally{try{ppeAssertEditor(kind,state);state.busy=false;ppeSetEditorBusy(kind,state,false);}catch(_){}}}

var ppeChoiceData=[],ppeChoiceScope=null,ppeDataSources={},ppeReadSequence={},ppePendingMaps={};
function ppeReviewSession(){var services=window.AurisPlatformServices;if(!services?.ready(['auth','rbac'])||!services.auth.isAuthenticated())throw Error('Sign in and select a company to view PPE.');services.rbac.requireAccess('ppe');var identity=services.auth.current(),profile=identity.profile||{},company=identity.company?.id||profile.company_id;if(!company||!profile.id)throw Error('Select a company to view PPE.');return {companyId:String(company),userId:String(profile.id),role:String(identity.role||'')};}
function ppeReviewPermit(section,action){var current=ppeReviewSession();if(window.AurisUserAccess){if(!AurisUserAccess.sectionAllowed(prof,'ppe',section))throw Error('You do not have access to this PPE section.');if(!AurisUserAccess.allowed(prof,'ppe',action))throw Error('PPE '+action+' access is required.');if(!['dash','inventory','expiry'].includes(section)&&!AurisUserAccess.allowed(prof,'ppe.'+section,action))throw Error('PPE '+section+' '+action+' access is required.');}if(action!=='view'&&!isMgr())throw Error('Manager access is required to change PPE records.');return current;}
function ppeReviewAssert(ticket,section,action){AurisPpeRecordUI.assertIntent(ticket);var current=ppeReviewPermit(section||ticket.section,action||'view');if(current.companyId!==ticket.context.companyId||current.userId!==ticket.context.userId||current.role!==ticket.context.role)throw Error('Your PPE account or company changed. Reopen this view.');return current;}
function ppeReviewBegin(section){ppeReviewPermit(section,'view');if(ppeCurrentTab!==section)throw Error('Reopen the intended PPE section.');return AurisPpeRecordUI.beginIntent();}
function ppeReviewRows(rows,ticket){if(!Array.isArray(rows)||rows.some(function(row){return !row||!row.id||String(row.company_id)!==ticket.context.companyId;}))throw Error('PPE source response was incomplete or outside the selected company.');return rows;}
async function ppeReviewRead(path,ticket,section){var rows=await api(path);ppeReviewAssert(ticket,section);return ppeReviewRows(rows,ticket);}
function ppeReviewError(ticket,section,element,error){try{ppeReviewAssert(ticket,section);ppeDataSources[section]={loaded:false,error:error.message,denied:error.status===403};if(element)element.innerHTML=registerErrorHtml('PPE '+section,error.message);}catch(_){}return false;}
function ppeReviewCatalogue(){var scope=ppeReviewSession().companyId;return (ppeChoiceScope===scope?ppeChoiceData:[]).concat(ppeCatData||[]).filter(function(row,index,rows){return String(row.company_id)===scope&&rows.findIndex(function(item){return String(item.id)===String(row.id);})===index;});}
function ppeReviewDefinite(error){return Number(error?.status)>=400&&Number(error?.status)<500&&![408,499].includes(Number(error.status));}
function ppeReviewExact(rows,company,id){if(!Array.isArray(rows)||rows.length!==1||!rows[0]?.id||String(rows[0].company_id)!==company||id&&String(rows[0].id)!==String(id))throw Error('The exact PPE save was not confirmed. Reopen saved history before retrying.');return rows[0];}
function ppeReviewSetId(kind,id){if(kind==='catalogue')ppeCatEditId=id;else if(kind==='issuance')ppeIssEditId=id;else if(kind==='inspections')ppeInspEditId=id;else ppeRepEditId=id;}
function ppeReviewEditor(kind,expected){return ppeAssertEditor(kind,expected);}

/* Lazy PPE core: source reads, expiry and editor persistence. */
async function ppeCreateMapAction(sourceRef,description,responsible,priority,sourceId,state){ppeAssertEditor(state.kind,state);if(!sourceId||String(sourceId)!==String(state.id))throw Error('The exact saved PPE source is required.');var company=state.ticket.context.companyId,query='/action_tracker?select=id,company_id,source_module,source_type,source_id&company_id=eq.'+encodeURIComponent(company)+'&source_module=eq.ppe&source_type=eq.ppe&source_id=eq.'+encodeURIComponent(sourceId)+'&limit=2',rows=await api(query);ppeAssertEditor(state.kind,state);ppeReviewRows(rows,state.ticket);if(rows.some(function(row){return row.source_module!=='ppe'||row.source_type!=='ppe'||String(row.source_id)!==String(sourceId);})||rows.length>1)throw Error('The linked PPE Action response was ambiguous.');if(rows.length===1)return true;if(state.mapUncertain)throw Error('PPE Action creation was not confirmed. Reopen exact Action history before retrying.');if(window.AurisUserAccess&&!AurisUserAccess.allowed(prof,'actions','create'))throw Error('Action creation access is required for this follow-up.');state.mapUncertain=true;ppeReviewRememberFollowup(state.kind,state);try{var saved=await api('/action_tracker',{m:'POST',p:'return=representation',b:{company_id:company,source_module:'ppe',source_type:'ppe',source_id:sourceId,source_ref:sourceRef||'PPE',description:description,responsible:responsible||null,priority:priority||'medium',status:'open',created_by:state.ticket.context.userId}});ppeAssertEditor(state.kind,state);var row=ppeReviewExact(saved,company);if(row.source_module!=='ppe'||row.source_type!=='ppe'||String(row.source_id)!==String(sourceId))throw Error('The exact linked PPE Action was not confirmed.');state.mapUncertain=false;return true;}catch(error){if(ppeReviewDefinite(error))state.mapUncertain=false;throw error;}}

async function ppeLoadModule(){var head=document.getElementById('ppe-header-btns');if(head&&!document.getElementById('ppe-print-btn'))head.insertAdjacentHTML('afterbegin','<button class="btn" id="ppe-print-btn" data-auris-generated-onclick="g0212"><i class="ti ti-printer"></i>Print preview / reports</button>');var title=document.getElementById('mobile-page-title');if(title)title.textContent='PPE Management';[['ppe-cat-add-btn','catalogue'],['ppe-inventory-add-btn','catalogue'],['ppe-iss-add-btn','issuance'],['ppe-insp-add-btn','inspections'],['ppe-rep-add-btn','replacements']].forEach(function(pair){var el=document.getElementById(pair[0]),allowed=false;try{ppeReviewPermit(pair[1],'create');allowed=true;}catch(_){}if(el)el.style.display=allowed?'inline-flex':'none';});return ppeSwitchTab(ppeCurrentTab||'dash',document.getElementById('ppe-tab-'+(ppeCurrentTab||'dash')));}

async function ppeSwitchTab(tab,btn){if(window.AurisUserAccess&&!AurisUserAccess.sectionAllowed(prof,'ppe',tab)){var permitted=AurisUserAccess.firstSection(prof,'ppe');if(!permitted)return false;tab=permitted.id;btn=document.getElementById(permitted.button);}try{ppeReviewPermit(tab,'view');var editor=window.ppeActiveEditor?.();if(editor&&!await ppeRequestEditorClose(editor.kind,{restore:false}))return false;AurisPpeRecordUI.sectionChanged(tab);ppeCurrentTab=tab;document.querySelectorAll('[id^="ppe-tab-"]').forEach(function(node){node.classList.remove('active');});(btn||document.getElementById('ppe-tab-'+tab))?.classList.add('active');['dash','catalogue','inventory','issuance','inspections','replacements','expiry'].forEach(function(section){var el=document.getElementById('ppe-view-'+section);if(el)el.style.display=section===tab?'block':'none';});['ppe-cat-form','ppe-iss-form','ppe-insp-form','ppe-rep-form'].forEach(function(id){var el=document.getElementById(id);if(el)el.style.display='none';});var title=document.getElementById('mobile-page-title');if(title)title.textContent='PPE Management';var loaders={dash:ppeLoadDash,catalogue:ppeLoadCatalogue,inventory:ppeLoadInventory,issuance:ppeLoadIssuance,inspections:ppeLoadInspections,replacements:ppeLoadReplacements,expiry:ppeLoadExpiry};var loaded=await loaders[tab]();return loaded!==false;}catch(error){toast(error.message,false);return false;}}

async function ppeLoadDash(capturedTicket){
 var ticket;try{ticket=capturedTicket||ppeReviewBegin('dash');ppeReviewAssert(ticket,'dash');}catch(_){return false;}
 var specs=[['catalogue','ppe_catalogue'],['issuance','ppe_issuance'],['inspections','ppe_inspections'],['replacements','ppe_replacements']],now=new Date(),set=function(id,value){var node=document.getElementById(id);if(node)node.textContent=String(value);};
 ['types','issued','expired','lowstock','replace','insp-due'].forEach(function(key){set('ppe-m3'+key,'Unavailable');});
 try{
  var sources=await Promise.all(specs.map(async function(pair){try{ppeReviewPermit(pair[0],'view');var rows=await api('/'+pair[1]+'?select=*&company_id=eq.'+encodeURIComponent(ticket.context.companyId)+(pair[0]==='issuance'?'&status=eq.active':'')+'&order=created_at.desc');ppeReviewAssert(ticket,'dash');return {loaded:true,rows:ppeReviewRows(rows,ticket)};}catch(error){ppeReviewAssert(ticket,'dash');return {loaded:false,denied:!!(window.AurisUserAccess&&!AurisUserAccess.sectionAllowed(prof,'ppe',pair[0])),error:error.message,rows:[]};}}));
  ppeReviewAssert(ticket,'dash');var cat=sources[0].rows,iss=sources[1].rows.filter(function(row){return row.status==='active'&&!row.returned&&!ohIsArchivedText(row.notes);}),insp=sources[2].rows,rep=sources[3].rows;
  ppeCatData=cat;ppeIssData=iss;ppeInspData=insp;ppeRepData=rep;specs.forEach(function(pair,index){ppeDataSources[pair[0]]=sources[index];});
  var unavailable=function(source){return source.denied?'Not accessible':'Unavailable';},due=iss.filter(function(row){return AurisPpeStatus.expiryMatch(row,30,now);}).length,knownStock=cat.filter(function(row){return row.status==='active'&&row.quantity_available!=null&&row.reorder_level!=null;}),low=knownStock.filter(function(row){return Number(row.quantity_available)<=Number(row.reorder_level);}).length;
  set('ppe-m3types',sources[0].loaded?cat.filter(function(row){return row.status==='active';}).length:unavailable(sources[0]));set('ppe-m3issued',sources[1].loaded?iss.length:unavailable(sources[1]));var issuedLabel=document.getElementById('ppe-m3issued')?.parentElement?.querySelector('.auris-ppe-s-4422804ebb');if(issuedLabel)issuedLabel.textContent='Active issuance records';
  set('ppe-m3expired',sources[1].loaded?due:unavailable(sources[1]));set('ppe-m3lowstock',sources[0].loaded?low:unavailable(sources[0]));set('ppe-m3replace',sources[3].loaded?rep.filter(function(row){return row.status==='pending';}).length:unavailable(sources[3]));set('ppe-m3insp-due',sources[2].loaded?insp.filter(function(row){var date=AurisPpeStatus.dateState(row.next_inspection_date,now);return date.days!==null&&date.days<=30;}).length:unavailable(sources[2]));
  var alerts=document.getElementById('ppe-dash-alerts');if(alerts)alerts.innerHTML=sources.map(function(source,index){return !source.loaded?'<p role="alert">'+escH(specs[index][0]+': '+unavailable(source)+'. '+source.error)+'</p>':'';}).join('')+(sources[1].loaded&&due?'<p>'+due+' active issuance records have service-life expiry or replacement due within30 days, including overdue dates.</p>':'')+(sources[0].loaded&&low?'<p>'+low+' PPE types have a recorded available balance at or below their reorder level.</p>':'')+(sources[0].loaded&&knownStock.length<cat.filter(function(row){return row.status==='active';}).length?'<p>Some stock balances or reorder levels are not recorded; they are excluded from the low-stock count.</p>':'');
  var inventory=document.getElementById('ppe-dash-inventory');if(inventory){var groups=new Map();cat.forEach(function(row){var key=row.category||'other',group=groups.get(key)||{count:0,available:0,missing:false};group.count++;if(row.quantity_available==null||!Number.isFinite(Number(row.quantity_available)))group.missing=true;else group.available+=Number(row.quantity_available);groups.set(key,group);});inventory.innerHTML=!sources[0].loaded?'<p>'+unavailable(sources[0])+'</p>':groups.size?Array.from(groups,function(pair){var cfg=PPE_CAT_CFG[pair[0]]||PPE_CAT_CFG.other,group=pair[1];return '<p><strong>'+escH(cfg.label)+'</strong> · '+group.count+' types · '+(group.missing?'Available balance not recorded':group.available+' recorded available PPE units')+'</p>';}).join(''):'<p>No PPE catalogue entries are recorded.</p>';}
  var expiry=document.getElementById('ppe-dash-expiry');if(expiry){var upcoming=iss.map(function(row){var days=[AurisPpeStatus.dateState(row.expiry_date,now).days,AurisPpeStatus.dateState(row.expected_replacement_date,now).days].filter(function(value){return value!==null;});return {row:row,days:days.length?Math.min.apply(null,days):null};}).filter(function(item){return item.days!==null&&item.days>=0&&item.days<=30;}).slice(0,8);expiry.innerHTML=!sources[1].loaded?'<p>'+unavailable(sources[1])+'</p>':upcoming.length?upcoming.map(function(item){return '<p><strong>'+item.days+'d</strong> · '+escH(item.row.employee_name||'Not recorded')+' · '+escH(item.row.ppe_name||'PPE')+' · '+escH(item.row.issuance_ref||'Not recorded')+'</p>';}).join(''):'<p>No active PPE has a recorded expiry or replacement date due in the next30 days.</p>';}
  var recent=document.getElementById('ppe-dash-recent');if(recent)recent.innerHTML=!sources[1].loaded?'<p>'+unavailable(sources[1])+'</p>':iss.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Reference</th><th>PPE item</th><th>Employee</th><th>Issued</th><th>Service-life expiry</th><th>Actions</th></tr></thead><tbody>'+iss.slice(0,6).map(function(row){return '<tr data-id="'+escH(row.id)+'"><td>'+escH(row.issuance_ref||'Not recorded')+'</td><td>'+escH(row.ppe_name||'PPE')+'</td><td>'+escH(row.employee_name||'Not recorded')+'</td><td>'+escH(AurisPpeStatus.dateText(row.issued_date))+'</td><td>'+escH(AurisPpeStatus.dateText(row.expiry_date))+'</td><td>'+ppeRecordLink('issuance',row.id,'view')+'</td></tr>';}).join('')+'</tbody></table></div>':'<p>No active issuance records.</p>';
  ppeDataSources.dash={loaded:sources.every(function(source){return source.loaded;})};return true;
 }catch(error){return ppeReviewError(ticket,'dash',document.getElementById('ppe-dash-alerts'),error);}
}
async function ppeLoadCatalogue(capturedTicket){
  var ticket;try{ticket=capturedTicket||ppeReviewBegin('catalogue');}catch(_){return false;}

  var el=document.getElementById('ppe-cat-list');if(!el)return;
  el.innerHTML='<div class="loading-msg">Loading...</div>';
  var ft=document.getElementById('ppe-cat-filter')?.value||'';
  try{
    var q='/ppe_catalogue?select=*'+'&company_id=eq.'+encodeURIComponent(ticket.context.companyId)+'&order=category,name';if(ft)q+='&category=eq.'+ft;
    var d=await ppeReviewRead(q,ticket,'catalogue');ppeCatData=d;ppeDataSources.catalogue={loaded:true};
    if(!d||!d.length){
      if(el)el.innerHTML='<div style="text-align:center;padding:40px;color:var(--text2)"><div style="font-size:40px;margin-bottom:12px"><i class="ti ti-circle-dot"></i></div><div style="font-weight:600;margin-bottom:8px">No PPE in catalogue yet</div>'+(isMgr()?'<button class="btn btn-primary" data-auris-generated-onclick="g0213"><i class="ti ti-plus"></i>Add PPE type</button>':'')+'</div>';
      return;
    }
    var h='<div class="table-scroll">'
      +'<table class="data-table" style="min-width:940px">'
      +'<thead><tr>'
      +'<th>Code</th>'
      +'<th>PPE item</th>'
      +'<th>Category</th>'
      +'<th>Standard / protection</th>'
      +'<th>MSB / conformity certificate</th>'
      +'<th>Hazards</th>'
      +'<th style="text-align:center">Status</th>'
      +'<th style="width:70px"></th>'
      +'</tr></thead><tbody>';
    d.forEach(function(x){
      var cfg=PPE_CAT_CFG[x.category]||PPE_CAT_CFG.other;
      var cert=ppeReadCertMeta(x);
      var status=(x.status||'active').replace(/_/g,' ');
      var statusHtml=x.status&&x.status!=='active'
        ? '<span style="background:#f3f4f6;color:#6B7280;padding:3px 8px;border-radius:99px;font-size:10px;font-weight:800;text-transform:capitalize">'+escH(status)+'</span>'
        : '<span style="background:#EAF3DE;color:#3B6D11;padding:3px 8px;border-radius:99px;font-size:10px;font-weight:800">Active</span>';
      h+='<tr style="border-bottom:1px solid var(--border);border-left:5px solid '+cfg.color+';cursor:pointer" data-id="'+x.id+'" data-ppe-kind="catalogue">'
        +'<td style="padding:10px;font-family:monospace;font-weight:800;color:'+cfg.color+'">'+escH(x.ppe_code||'PPE')+'</td>'
        +'<td style="padding:10px;min-width:230px"><div style="display:flex;align-items:center;gap:8px"><span style="font-size:18px">'+cfg.emoji+'</span><div><div style="font-weight:800">'+escH(x.name||'-')+'</div><div style="font-size:11px;color:var(--text2);margin-top:2px">'+escH([x.sub_category,x.brand,x.model].filter(Boolean).join(' - ')||'-')+'</div></div></div></td>'
        +'<td style="padding:10px"><span style="background:'+cfg.color+'18;color:'+cfg.color+';padding:3px 8px;border-radius:99px;font-size:10px;font-weight:800">'+escH(cfg.label||x.category||'Other')+'</span></td>'
        +'<td style="padding:10px;min-width:180px"><div style="font-family:monospace;font-size:11px;color:'+cfg.color+';font-weight:700">'+escH(x.standard||'-')+'</div><div style="font-size:11px;color:var(--text2);margin-top:2px">'+escH(x.protection_level||'-')+'</div></td>'
        +'<td style="padding:10px;min-width:190px">'+ppeCertBadge(cert)+'</td>'
        +'<td style="padding:10px;min-width:180px">'+(x.hazard_types?.length?x.hazard_types.map(function(h){return '<span style="display:inline-flex;margin:1px;background:'+cfg.color+'20;color:'+cfg.color+';padding:2px 7px;border-radius:99px;font-size:10px;font-weight:700">'+escH(String(h).replace(/_/g,' '))+'</span>';}).join(''):'<span style="color:var(--text3)">-</span>')+'</td>'
        +'<td style="padding:10px;text-align:center">'+statusHtml+'</td>'
        +'<td style="padding:10px;text-align:center">'+ppeRecordLink('catalogue',x.id,'view')+''+(isMgr()?''+ppeRecordLink('catalogue',x.id,'edit')+'':'')+'</td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';el.innerHTML=h;ppeReviewDecorateTable(el,["code","name","category","standard","certificate","hazards","status","actions"]);
  }catch(e){return ppeReviewError(ticket,'catalogue',el,e);}
}

async function ppeNextRef(table,column,prefix,state){if(!state)throw Error('Reopen the PPE editor before allocating a reference.');ppeAssertEditor(state.kind,state);var rows=await api('/'+table+'?select=id,company_id,'+column+'&company_id=eq.'+encodeURIComponent(state.ticket.context.companyId)+'&'+column+'=like.'+encodeURIComponent(prefix+'*')+'&order='+column+'.desc&limit=1');ppeAssertEditor(state.kind,state);ppeReviewRows(rows,state.ticket);var sequence=1,match=String(rows[0]?.[column]||'').match(/(\d+)$/);if(match)sequence=Number(match[1])+1;return prefix+String(sequence).padStart(3,'0');}

async function ppeLoadInventory(capturedTicket){
  var ticket;try{ticket=capturedTicket||ppeReviewBegin('inventory');}catch(_){return false;}

  window.ppeInventoryProjection=null;var el=document.getElementById('ppe-inventory-list');if(!el)return;
  el.innerHTML='<div class="loading-msg">Loading...</div>';
  var ft=document.getElementById('ppe-inventory-filter')?.value||'';
  var q='/ppe_catalogue?select=*'+'&company_id=eq.'+encodeURIComponent(ticket.context.companyId)+'&order=category,name';if(ft)q+='&category=eq.'+ft;
  try{
    var d=await ppeReviewRead(q,ticket,'inventory');ppeCatData=d;ppeDataSources.inventory={loaded:true};window.ppeInventoryProjection={ticket:ticket,companyId:ticket.context.companyId,rows:d.slice(),filter:ft};
    if(!d.length){['total','available','issued','low'].forEach(function(key){var node=document.getElementById('ppe-inventory-m3'+key);if(node)node.textContent='0';});
      el.innerHTML='<div style="text-align:center;padding:40px;color:var(--text2)"><div style="font-size:40px;margin-bottom:12px"><i class="ti ti-circle-dot"></i></div><div style="font-weight:600;margin-bottom:8px">No PPE stock records yet</div>'+(isMgr()?'<button class="btn btn-primary" data-auris-generated-onclick="g0213"><i class="ti ti-plus"></i>Add PPE type</button>':'')+'</div>';
      return;
    }
    var total=d.some(function(row){return row.quantity_total==null||!Number.isFinite(Number(row.quantity_total));})?'Not recorded':d.reduce(function(sum,x){return sum+Number(x.quantity_total);},0);
    var available=d.some(function(row){return row.quantity_available==null||!Number.isFinite(Number(row.quantity_available));})?'Not recorded':d.reduce(function(sum,x){return sum+Number(x.quantity_available);},0);
    var issued=d.some(function(row){return row.quantity_issued==null||!Number.isFinite(Number(row.quantity_issued));})?'Not recorded':d.reduce(function(sum,x){return sum+Number(x.quantity_issued);},0);
    var low=d.filter(function(x){return x.quantity_available!=null&&x.reorder_level!=null&&Number.isFinite(Number(x.quantity_available))&&Number.isFinite(Number(x.reorder_level))&&Number(x.quantity_available)<=Number(x.reorder_level);}).length;
    ['total','available','issued','low'].forEach(function(k){
      var node=document.getElementById('ppe-inventory-m3'+k);
      if(node)node.textContent={total:total,available:available,issued:issued,low:low}[k];
    });
    var h='<div class="table-scroll">'
      +'<table class="data-table" style="min-width:1020px">'
      +'<thead><tr>'
      +'<th>Code</th>'
      +'<th>PPE item</th>'
      +'<th style="text-align:center">Total</th>'
      +'<th style="text-align:center">Available</th>'
      +'<th style="text-align:center">Issued</th>'
      +'<th style="text-align:center">Reorder</th>'
      +'<th>Storage location</th>'
      +'<th>Supplier</th>'
      +'<th>Certificate</th>'
      +'<th style="text-align:center">Stock status</th>'
      +'<th style="width:70px"></th>'
      +'</tr></thead><tbody>';
    d.forEach(function(x){
      var cfg=PPE_CAT_CFG[x.category]||PPE_CAT_CFG.other;
      var qty=Number(x.quantity_available||0), reorder=Number(x.reorder_level||0);
      var cert=ppeReadCertMeta(x);
      var stockLabel=x.quantity_available==null||!Number.isFinite(Number(x.quantity_available))?'<span class="badge">Balance not recorded</span>':qty<=0?'<span class="badge br">Out of stock</span>':qty<=reorder?'<span class="badge ba">Low stock</span>':'<span class="badge bg">OK</span>';
      h+='<tr style="border-bottom:1px solid var(--border);border-left:5px solid '+cfg.color+';cursor:pointer" data-id="'+x.id+'" data-ppe-kind="catalogue">'
        +'<td style="padding:10px;font-family:monospace;font-weight:800;color:'+cfg.color+'">'+escH(x.ppe_code||'PPE')+'</td>'
        +'<td style="padding:10px;min-width:240px"><div style="display:flex;align-items:center;gap:8px"><span style="font-size:18px">'+cfg.emoji+'</span><div><div style="font-weight:800">'+escH(x.name||'-')+'</div><div style="font-size:11px;color:var(--text2);margin-top:2px">'+escH(cfg.label||x.category||'Other')+'</div></div></div></td>'
        +'<td style="padding:10px;text-align:center;font-weight:900">'+(x.quantity_total??'Not recorded')+'</td>'
        +'<td style="padding:10px;text-align:center;font-weight:900;color:'+(qty<=0?'#A32D2D':qty<=reorder?'#854F0B':'#1D9E75')+'">'+(x.quantity_available??'Not recorded')+'</td>'
        +'<td style="padding:10px;text-align:center;font-weight:900;color:#185FA5">'+(x.quantity_issued??'Not recorded')+'</td>'
        +'<td style="padding:10px;text-align:center">'+(x.reorder_level??'Not recorded')+'</td>'
        +'<td style="padding:10px">'+escH(x.location||'-')+'</td>'
        +'<td style="padding:10px">'+escH(x.supplier||'-')+'</td>'
        +'<td style="padding:10px;min-width:180px">'+ppeCertBadge(cert)+'</td>'
        +'<td style="padding:10px;text-align:center">'+stockLabel+'</td>'
        +'<td style="padding:10px;text-align:center">'+ppeRecordLink('catalogue',x.id,'view')+''+(isMgr()?''+ppeRecordLink('catalogue',x.id,'edit')+'':'')+'</td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';el.innerHTML=h;ppeReviewDecorateTable(el,["code","name","recorded_total","recorded_available","recorded_issued","reorder","location","supplier","certificate","status","actions"]);
  }catch(e){return ppeReviewError(ticket,'inventory',el,e);}
}

function ppeCatShowForm(){
  ppeCatReturnTab=document.getElementById('ppe-tab-inventory')?.classList.contains('active')?'inventory':'catalogue';
  ['catalogue','inventory'].forEach(function(t){var el=document.getElementById('ppe-view-'+t);if(el)el.style.display='none';});
  document.getElementById('ppe-cat-form').style.display='block';
}
function ppeCatBack(){return ppeRequestEditorClose('catalogue');}

async function ppeCatNew(state){
try{state=state?ppeAssertEditor('catalogue',state):ppeBeginEditor('catalogue',{id:null});}catch(error){toast(error.message,false);return false;}
try{ppeReviewResetLegacy('catalogue',state);

  ppeCatEditId=null;document.getElementById('ppe-cat-form3title').textContent='New PPE Type';document.getElementById('ppe-cat-del-btn').style.display='none';
  ['pcf-name','pcf-subcat','pcf-brand','pcf-model','pcf-standard','pcf-protection','pcf-hazards','pcf-notes','pcf-location','pcf-supplier','pcf-cert-type','pcf-cert-ref','pcf-cert-issuer','pcf-cert-issue','pcf-cert-expiry','pcf-cert-url'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  ['pcf-qty-total','pcf-qty-avail'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='0';});
  ['pcf-service-life','pcf-cost'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  document.getElementById('pcf-reorder').value='5';document.getElementById('pcf-category').value='head';document.getElementById('pcf-status').value='active';document.getElementById('pcf-has-expiry').checked=false;document.getElementById('pcf-insp-interval').value='90';
  ppeCatShowForm();ppeAttachEditor('catalogue',state);return true;
}catch(error){return ppeReviewOpenFailure('catalogue',state,error);}
}

async function ppeCatEdit(id,state){
if(!state&&!ppeOpeningLinkedRecord)return ppeRecordWindow('catalogue',id,'edit');try{state=state?ppeAssertEditor('catalogue',state):ppeBeginEditor('catalogue',{id:id});}catch(error){toast(error.message,false);return false;}
try{ppeReviewResetLegacy('catalogue',state);

  var x=state.row||ppeCatData.find(r=>String(r.id)===String(id)&&String(r.company_id)===state.ticket.context.companyId);if(!x)throw Error('The exact PPE record is unavailable.');state.row=x;
  ppeCatEditId=id;document.getElementById('ppe-cat-form3title').textContent='Edit PPE Type';document.getElementById('ppe-cat-del-btn').style.display=isMgr()?'inline-flex':'none';
  var gf=function(fid,val){var el=document.getElementById(fid);if(el)el.value=val||'';};
  gf('pcf-name',x.name);gf('pcf-subcat',x.sub_category);gf('pcf-brand',x.brand);gf('pcf-model',x.model);gf('pcf-standard',x.standard);gf('pcf-protection',x.protection_level);gf('pcf-notes',ppeStripCertMeta(x.notes));gf('pcf-location',x.location);gf('pcf-supplier',x.supplier);gf('pcf-service-life',x.service_life_months||'');gf('pcf-cost',x.unit_cost||'');
  var cert=ppeReadCertMeta(x);gf('pcf-cert-type',cert.type);gf('pcf-cert-ref',cert.ref);gf('pcf-cert-issuer',cert.issuer);gf('pcf-cert-issue',cert.issueDate);gf('pcf-cert-expiry',cert.expiryDate);gf('pcf-cert-url',cert.url);
  gf('pcf-hazards',(x.hazard_types||[]).join(', '));gf('pcf-qty-total',x.quantity_total??0);gf('pcf-qty-avail',x.quantity_available??0);gf('pcf-reorder',x.reorder_level??5);gf('pcf-insp-interval',x.inspection_interval_days??90);
  document.getElementById('pcf-category').value=x.category||'head';document.getElementById('pcf-status').value=x.status||'active';document.getElementById('pcf-has-expiry').checked=!!x.has_expiry;
  ppeCatShowForm();ppeAttachEditor('catalogue',state);return true;
}catch(error){return ppeReviewOpenFailure('catalogue',state,error);}
}

async function ppeCatSave(){var state;try{state=ppeAssertEditor('catalogue');}catch(error){toast(error.message,false);return false;}if(state.busy||state.uncertain){toast('Reopen saved history before retrying an unconfirmed PPE operation.',false);return false;}
  var name=document.getElementById('pcf-name')?.value?.trim();if(!name){toast('Please enter PPE name',false);return;}
  var g=function(id){var el=document.getElementById(id);return el?el.value||null:null;};
  var certMeta={type:g('pcf-cert-type'),ref:g('pcf-cert-ref'),issuer:g('pcf-cert-issuer'),issueDate:g('pcf-cert-issue'),expiryDate:g('pcf-cert-expiry'),url:g('pcf-cert-url')};
  var body={company_id:ccid(),name:name,category:g('pcf-category')||'head',sub_category:g('pcf-subcat'),brand:g('pcf-brand'),model:g('pcf-model'),standard:g('pcf-standard'),protection_level:g('pcf-protection'),hazard_types:g('pcf-hazards')?g('pcf-hazards').split(',').map(x=>x.trim()).filter(Boolean):[],notes:ppeWriteCertMeta(g('pcf-notes'),certMeta),location:g('pcf-location'),supplier:g('pcf-supplier'),has_expiry:document.getElementById('pcf-has-expiry')?.checked||false,service_life_months:parseInt(g('pcf-service-life'))||null,inspection_interval_days:parseInt(g('pcf-insp-interval'))||90,quantity_total:parseInt(g('pcf-qty-total'))||0,quantity_available:parseInt(g('pcf-qty-avail'))||0,reorder_level:parseInt(g('pcf-reorder'))||5,unit_cost:parseFloat(g('pcf-cost'))||null,status:g('pcf-status')||'active',updated_at:new Date().toISOString()};
return ppePersistEditor('catalogue',state,body);
}

function ppeCatDelete(){return ppeReviewDestructive('catalogue',ppeCatEditId);}

async function ppeLoadIssuance(capturedTicket){
  var ticket;try{ticket=capturedTicket||ppeReviewBegin('issuance');}catch(_){return false;}

  var el=document.getElementById('ppe-iss-list');if(!el)return;el.innerHTML='<div class="loading-msg">Loading...</div>';
  var q_param=document.getElementById('ppe-iss-search')?.value?.trim()||'';
  var fs=document.getElementById('ppe-iss-filter-status')?.value||'';
  var now=new Date();var d30=new Date();d30.setDate(d30.getDate()+30);
  try{
    var q='/ppe_issuance?select=*'+'&company_id=eq.'+encodeURIComponent(ticket.context.companyId)+'&order=issued_date.desc';if(fs)q+='&status=eq.'+fs;
    var d=await ppeReviewRead(q,ticket,'issuance');ppeIssData=d;ppeDataSources.issuance={loaded:true};
    if(window.AurisPpeListWorkspace){
      try{return window.AurisPpeListWorkspace.mount(el,ppeIssData||[],{filters:{search:q_param,status:fs},canEdit:isMgr(),openRecord:function(id,current){var selected=(ppeIssData||[]).find(function(row){return row&&String(row.id)===String(id)&&String(row.company_id||'')===String(current.companyId);});if(!selected)throw new Error('This PPE issuance is unavailable or outside your company access.');return ppeRecordWindow('issuance',selected.id,'view');},editRecord:function(id,current){var selected=(ppeIssData||[]).find(function(row){return row&&String(row.id)===String(id)&&String(row.company_id||'')===String(current.companyId);});if(!selected)throw new Error('This PPE issuance is unavailable or outside your company access.');if(!isMgr())throw new Error('Manager access is required to edit PPE issuance.');return ppeIssEdit(id);},onApplyFilters:function(value){var searchEl=document.getElementById('ppe-iss-search');if(searchEl)searchEl.value=value.search||'';var statusEl=document.getElementById('ppe-iss-filter-status');if(statusEl)statusEl.value=value.status||'';ppeLoadIssuance();}});}
      catch(adapterError){el.innerHTML=registerErrorHtml('PPE issuance register',adapterError.message);return;}
    }
    if(q_param){var ql=q_param.toLowerCase();ppeIssData=ppeIssData.filter(x=>(x.employee_name||'').toLowerCase().includes(ql)||(x.ppe_name||'').toLowerCase().includes(ql)||(x.issuance_ref||'').toLowerCase().includes(ql)||(x.department||'').toLowerCase().includes(ql));}
    if(!ppeIssData.length){el.innerHTML='<div style="text-align:center;padding:40px;color:var(--text2)"><div style="font-size:40px;margin-bottom:12px"><i class="ti ti-circle-dot"></i></div><div style="font-weight:600;margin-bottom:8px">No issuance records</div>'+(isMgr()?'<button class="btn btn-primary" data-auris-generated-onclick="g0215"><i class="ti ti-plus"></i>Issue PPE</button>':'')+'</div>';return;}
    var stCfg={active:['#EAF3DE','#3B6D11'],returned:['#f3f4f6','#6B7280'],expired:['#FCEBEB','#A32D2D'],lost:['#FCEBEB','#A32D2D'],condemned:['#f3f4f6','#6B7280']};
    var h='<div class="table-scroll"><table class="data-table" style="min-width:1080px"><thead><tr><th>Ref</th><th>PPE Item</th><th>Employee</th><th>Dept</th><th>Issued</th><th>Expiry</th><th>Replace by</th><th>Status</th><th style="width:60px"></th></tr></thead><tbody>';
    ppeIssData.forEach(function(x,i){
      var bg=i%2===0?'#fff':'#f9fafb';var sc=stCfg[x.status]||stCfg.active;
      var expiring=x.expiry_date&&new Date(x.expiry_date)<=d30;
      var replaceDue=x.expected_replacement_date&&new Date(x.expected_replacement_date)<=d30;
      h+='<tr style="border-bottom:1px solid #f0f0f0;background:'+bg+'">'
        +'<td style="padding:8px 14px;font-family:monospace;font-size:11px;font-weight:700;color:#1D9E75">'+escH(x.issuance_ref||'-')+'</td>'
        +'<td style="padding:8px;font-weight:600"><div>'+escH(x.ppe_name||'-')+'</div><div style="font-size:10px;color:var(--text2)">'+escH(x.ppe_category?.replace('_',' ')||'')+'</div></td>'
        +'<td style="padding:8px"><div style="font-weight:600">'+escH(x.employee_name||'-')+'</div><div style="font-size:10px;color:var(--text2)">'+escH(x.employee_id||'')+'</div></td>'
        +'<td style="padding:8px;font-size:11px">'+escH(x.department||'-')+'</td>'
        +'<td style="padding:8px;font-size:11px">'+(x.issued_date?AurisPpeStatus.dateText(x.issued_date):'-')+'</td>'
        +'<td style="padding:8px;font-size:11px;font-weight:'+(expiring?'700':'400')+';color:'+(expiring?'var(--red)':'inherit')+'">'+(x.expiry_date?AurisPpeStatus.dateText(x.expiry_date)+(expiring?' Due':''):'-')+'</td>'
        +'<td style="padding:8px;font-size:11px;font-weight:'+(replaceDue?'700':'400')+';color:'+(replaceDue?'#C2410C':'inherit')+'">'+(x.expected_replacement_date?AurisPpeStatus.dateText(x.expected_replacement_date)+(replaceDue?' Due':''):'-')+'</td>'
        +'<td style="padding:8px"><span style="background:'+sc[0]+';color:'+sc[1]+';padding:2px 8px;border-radius:99px;font-size:10px;font-weight:700;text-transform:capitalize">'+x.status+'</span></td>'
        +'<td style="padding:8px"><div style="display:flex;gap:4px"><button class="btn btn-sm" data-id="'+x.id+'" data-auris-generated-onclick="g0216"><i class="ti ti-edit"></i></button>'+(isMgr()?'<button class="btn btn-sm" style="color:var(--red)" data-id="'+x.id+'" data-auris-generated-onclick="g0217"><i class="ti ti-trash"></i></button>':'')+'</div></td></tr>';
    });
    h+='</tbody></table></div>';el.innerHTML=h;
  }catch(e){return ppeReviewError(ticket,'issuance',el,e);}
}

async function ppePopulatePPESelects(state){if(!state)throw Error('Reopen the intended PPE editor.');ppeAssertEditor(state.kind,state);var rows=await api('/ppe_catalogue?select=*&company_id=eq.'+encodeURIComponent(state.ticket.context.companyId)+'&status=eq.active&order=name.asc');ppeAssertEditor(state.kind,state);rows=ppeReviewRows(rows,state.ticket);ppeChoiceData=rows;ppeChoiceScope=state.ticket.context.companyId;var id={issuance:'pif-ppe-id',inspections:'piif-ppe-id',replacements:'prf-ppe-id'}[state.kind],select=document.getElementById(id);if(!select)return true;var selected=select.value,items=rows.slice();var existing=state.row?.ppe_id;if(existing&&!items.some(function(row){return String(row.id)===String(existing);})){var saved=await api('/ppe_catalogue?select=*&id=eq.'+encodeURIComponent(existing)+'&company_id=eq.'+encodeURIComponent(state.ticket.context.companyId)+'&limit=2');ppeAssertEditor(state.kind,state);var linked=ppeReviewExact(saved,state.ticket.context.companyId,existing);items.push(linked);ppeChoiceData=items;}ppeAssertEditor(state.kind,state);select.innerHTML='<option value="">Select PPE from catalogue...</option>'+items.map(function(row){var cfg=PPE_CAT_CFG[row.category]||PPE_CAT_CFG.other;return '<option value="'+escH(row.id)+'" data-svc="'+escH(row.service_life_months||'')+'" data-expiry="'+(row.has_expiry?'1':'0')+'">'+escH(cfg.emoji+' '+row.name)+'</option>';}).join('');select.value=selected||'';return true;}

function ppeIssSelectItem(){try{ppeAssertEditor('issuance');}catch(_){return false;}
  var sel=document.getElementById('pif-ppe-id');if(!sel)return;
  var opt=sel.selectedOptions[0];var ppeId=sel.value;
  var ppe=ppeReviewCatalogue().find(x=>x.id===ppeId);
  var infoEl=document.getElementById('pif-ppe-info');
  if(ppe&&infoEl){
    var cfg=PPE_CAT_CFG[ppe.category]||PPE_CAT_CFG.other;
    infoEl.innerHTML='<div style="display:flex;align-items:center;gap:10px;padding:8px 12px;background:'+cfg.color+'15;border:1px solid '+cfg.color+'40;border-radius:8px;font-size:12px"><span style="font-size:20px">'+cfg.emoji+'</span><div><strong>'+escH(ppe.name)+'</strong>'+(ppe.standard?' - '+escH(ppe.standard):'')+(ppe.protection_level?' - '+escH(ppe.protection_level):'')+'<br><span style="color:var(--text2)">Available: '+( ppe.quantity_available||0)+(ppe.service_life_months?' - Service life: '+ppe.service_life_months+' months':'')+'</span></div></div>';
    // Auto-set replacement date
    var issDt=document.getElementById('pif-issued-date')?.value;
    if(!ppeIssEditId&&ppe.service_life_months&&issDt){
      var rd=new Date(issDt);rd.setMonth(rd.getMonth()+ppe.service_life_months);
      var rdEl=document.getElementById('pif-replace-date');if(rdEl)rdEl.value=rd.toISOString().slice(0,10);
      var hint=document.getElementById('pif-replace-hint');if(hint)hint.textContent='Based on '+ppe.service_life_months+'-month service life';
    }
  }else if(infoEl)infoEl.innerHTML='';
}

function ppeIssShowForm(){document.getElementById('ppe-view-issuance').style.display='none';document.getElementById('ppe-iss-form').style.display='block';}
function ppeIssBack(){return ppeRequestEditorClose('issuance');}

function ppeIssToggleReturn(){try{ppeAssertEditor('issuance');}catch(_){return false;}
  var cb=document.getElementById('pif-returned');
  var rf=document.getElementById('pif-return-fields');
  if(rf)rf.style.display=cb?.checked?'block':'none';
}

async function ppeIssLoadReferenceOptions(selectedWO,selectedRA,state){ppeAssertEditor('issuance',state);for(var config of [['pif-wo-ref','work_schedule','ref_number',selectedWO],['pif-ra-ref','risk_assessments','ra_ref',selectedRA]]){var select=document.getElementById(config[0]);if(!select)continue;var chosen=config[3]||select.value||'',rows;try{rows=await api('/'+config[1]+'?select=id,company_id,'+config[2]+',title,status&company_id=eq.'+encodeURIComponent(state.ticket.context.companyId)+'&order=created_at.desc&limit=500');ppeAssertEditor('issuance',state);rows=ppeReviewRows(rows,state.ticket);select.innerHTML='<option value="">Select linked reference...</option>';rows.forEach(function(row){var ref=row[config[2]]||row.id,option=document.createElement('option');option.value=ref;verifiedReferenceOption(option,row,ref,config[1]);option.textContent=ref+' · '+(row.title||'');select.appendChild(option);});}catch(error){ppeAssertEditor('issuance',state);select.innerHTML='<option value="">Reference choices unavailable</option>';}if(chosen&&!Array.from(select.options).some(function(option){return option.value===chosen;})){var retained=document.createElement('option');retained.value=chosen;retained.textContent=chosen+' (saved text)';select.appendChild(retained);}select.value=chosen;}return true;}

async function ppeIssNew(state){
try{state=state?ppeAssertEditor('issuance',state):ppeBeginEditor('issuance',{id:null});}catch(error){toast(error.message,false);return false;}
try{ppeReviewResetLegacy('issuance',state);
try{await ppeRefreshPeople(state.ticket);}catch(e){return ppeReviewOpenFailure('issuance',state,e);}ppeAssertEditor('issuance',state);
  ppeIssEditId=null;document.getElementById('ppe-iss-form3title').textContent='Issue PPE';document.getElementById('ppe-iss-form3ref').textContent='ISS-AUTO';document.getElementById('ppe-iss-del-btn').style.display='none';
  ['pif-emp-name','pif-emp-id','pif-dept','pif-title','pif-issued-by','pif-size','pif-serial','pif-batch','pif-wo-ref','pif-ra-ref','pif-hazard','pif-notes','pif-return-reason','pif-mfg-date'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  fillPersonSelect('pif-emp-name');fillPersonSelect('pif-issued-by',prof?.full_name||personFullName(prof));
  await ppeIssLoadReferenceOptions(null,null,state);ppeAssertEditor('issuance',state);
  ['pif-expiry-date','pif-replace-date','pif-ack-date','pif-return-date'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  document.getElementById('pif-issued-date').value=new Date().toISOString().slice(0,10);
  document.getElementById('pif-qty').value='1';document.getElementById('pif-condition').value='';document.getElementById('pif-status').value='active';
  document.getElementById('pif-returned').checked=false;document.getElementById('pif-ack').checked=false;document.getElementById('pif-return-fields').style.display='none';
  document.getElementById('pif-ppe-info').innerHTML='';document.getElementById('pif-replace-hint').textContent='Based on service life';
  await ppePopulatePPESelects(state);ppeAssertEditor('issuance',state);document.getElementById('pif-ppe-id').value='';
  ppeIssShowForm();ppeAttachEditor('issuance',state);return true;
}catch(error){return ppeReviewOpenFailure('issuance',state,error);}
}

async function ppeIssEdit(id,state){
if(!state&&!ppeOpeningLinkedRecord)return ppeRecordWindow('issuance',id,'edit');try{state=state?ppeAssertEditor('issuance',state):ppeBeginEditor('issuance',{id:id});}catch(error){toast(error.message,false);return false;}
try{ppeReviewResetLegacy('issuance',state);

  var x=state.row||ppeIssData.find(r=>String(r.id)===String(id)&&String(r.company_id)===state.ticket.context.companyId);if(!x)throw Error('The exact PPE record is unavailable.');state.row=x;
  ppeIssEditId=id;document.getElementById('ppe-iss-form3title').textContent='Edit Issuance';document.getElementById('ppe-iss-form3ref').textContent=x.issuance_ref||'-';document.getElementById('ppe-iss-del-btn').style.display=isMgr()?'inline-flex':'none';
  await ppeIssLoadReferenceOptions(x.work_order_ref,x.ra_ref,state);ppeAssertEditor('issuance',state);
  var gf=function(fid,val){var el=document.getElementById(fid);if(el)el.value=val||'';};
  fillPersonSelect('pif-emp-name',x.employee_name);gf('pif-emp-id',x.employee_id);gf('pif-dept',x.department);gf('pif-title',x.job_title);fillPersonSelect('pif-issued-by',x.issued_by);gf('pif-size',x.size);gf('pif-serial',x.serial_number);gf('pif-batch',x.batch_number);gf('pif-wo-ref',x.work_order_ref);gf('pif-ra-ref',x.ra_ref);gf('pif-hazard',x.hazard_ref);gf('pif-notes',x.notes);gf('pif-issued-date',x.issued_date);gf('pif-mfg-date',x.manufacture_date);gf('pif-expiry-date',x.expiry_date);gf('pif-replace-date',x.expected_replacement_date);gf('pif-ack-date',x.acknowledgement_date);gf('pif-return-date',x.return_date);gf('pif-return-reason',x.return_reason);
  document.getElementById('pif-qty').value=x.quantity||1;document.getElementById('pif-condition').value=x.condition_on_issue||'';document.getElementById('pif-status').value=x.status||'active';document.getElementById('pif-returned').checked=!!x.returned;document.getElementById('pif-ack').checked=!!x.employee_signature;
  var rcEl=document.getElementById('pif-return-condition');if(rcEl&&x.return_condition)rcEl.value=x.return_condition;
  document.getElementById('pif-return-fields').style.display=x.returned?'block':'none';
  await ppePopulatePPESelects(state);ppeAssertEditor('issuance',state);var sel=document.getElementById('pif-ppe-id');if(sel&&x.ppe_id)sel.value=x.ppe_id;ppeIssSelectItem();
  ppeIssShowForm();ppeAttachEditor('issuance',state);return true;
}catch(error){return ppeReviewOpenFailure('issuance',state,error);}
}

async function ppeIssSave(){var state;try{state=ppeAssertEditor('issuance');}catch(error){toast(error.message,false);return false;}if(state.busy||state.uncertain){toast('Reopen saved history before retrying an unconfirmed PPE operation.',false);return false;}
  if(!['new','good','fair'].includes(document.getElementById('pif-condition')?.value)){toast('Select the observed item condition before issuing PPE.',false);return;}
  var emp=document.getElementById('pif-emp-name')?.value?.trim();if(!emp){toast('Please enter employee name',false);return;}
  var ppeSel=document.getElementById('pif-ppe-id');var ppeId=ppeSel?.value||null;
  var ppeName=ppeSel?.selectedOptions[0]?.text?.replace(/^[^ ]+ /,'')||document.getElementById('pif-ppe-name')?.value||'PPE';
  if(ppeId&&ppeSel?.selectedOptions[0]?.text?.includes('Select'))ppeName='PPE';
  var g=function(id){var el=document.getElementById(id);return el?el.value||null:null;};
  var ppe=ppeReviewCatalogue().find(x=>x.id===ppeId);
  var body={company_id:ccid(),ppe_id:ppeId||null,ppe_name:ppe?.name||ppeName,ppe_category:ppe?.category||null,employee_name:emp,employee_id:g('pif-emp-id'),department:g('pif-dept'),job_title:g('pif-title'),issued_date:g('pif-issued-date'),issued_by:g('pif-issued-by'),quantity:parseInt(g('pif-qty'))||1,size:g('pif-size'),serial_number:g('pif-serial'),batch_number:g('pif-batch'),condition_on_issue:g('pif-condition')||'new',manufacture_date:g('pif-mfg-date')||null,expiry_date:g('pif-expiry-date')||null,expected_replacement_date:g('pif-replace-date')||null,work_order_ref:g('pif-wo-ref'),ra_ref:g('pif-ra-ref'),hazard_ref:g('pif-hazard'),employee_signature:document.getElementById('pif-ack')?.checked||false,acknowledgement_date:g('pif-ack-date')||null,returned:document.getElementById('pif-returned')?.checked||false,return_date:g('pif-return-date')||null,return_condition:g('pif-return-condition')||null,return_reason:g('pif-return-reason'),notes:g('pif-notes'),status:g('pif-status')||'active',updated_at:new Date().toISOString()};Object.assign(body,personIdentityPayload(emp));body.issued_by_person_id=personFromValue(body.issued_by)?.id||null;body.work_order_id=verifiedReferenceSelection('pif-wo-ref').id;body.risk_assessment_id=verifiedReferenceSelection('pif-ra-ref').id;
return ppePersistEditor('issuance',state,body);
}

function ppeIssRetired(x){return ['returned','expired','lost','condemned','archived'].includes(String(x?.status||'').toLowerCase())&&ohIsArchivedText(x?.notes);}
function ppeIssArchiveBody(x){var status=String(x?.status||'active').toLowerCase();return {status:status==='active'?'returned':(x?.status||'returned'),returned:true,return_date:x?.return_date||new Date().toISOString().slice(0,10),return_reason:x?.return_reason||'Archived instead of deleted',notes:ohArchivedText(x?.notes),updated_at:new Date().toISOString()};}
function ppeIssDelete(){return ppeReviewDestructive('issuance',ppeIssEditId);}

function ppeIssDeleteRow(id){return ppeReviewDestructive('issuance',id);}

async function ppeLoadInspections(capturedTicket){
  var ticket;try{ticket=capturedTicket||ppeReviewBegin('inspections');}catch(_){return false;}

  var el=document.getElementById('ppe-insp-list');if(!el)return;el.innerHTML='<div class="loading-msg">Loading...</div>';
  var now=new Date();var d30=new Date();d30.setDate(d30.getDate()+30);
  try{
    var d=await ppeReviewRead('/ppe_inspections?select=*'+'&company_id=eq.'+encodeURIComponent(ticket.context.companyId)+'&order=inspection_date.desc',ticket,'inspections');ppeInspData=d;ppeDataSources.inspections={loaded:true};
    var setM=function(id,v){var e=document.getElementById(id);if(e)e.textContent=v;};
    setM('ppe-insp-pass',(d||[]).filter(x=>x.overall_result==='pass').length);
    setM('ppe-insp-fail',(d||[]).filter(x=>x.overall_result==='fail').length);
    setM('ppe-insp-cond',(d||[]).filter(x=>x.overall_result==='condemn').length);
    setM('ppe-insp-due',(d||[]).filter(x=>x.next_inspection_date&&new Date(x.next_inspection_date)<=d30).length);
    if(!d||!d.length){el.innerHTML='<div style="text-align:center;padding:40px;color:var(--text2)"><div style="font-size:40px;margin-bottom:12px"><i class="ti ti-circle-dot"></i></div><div style="font-weight:600;margin-bottom:8px">No PPE inspections recorded</div>'+(isMgr()?'<button class="btn btn-primary" data-auris-generated-onclick="g0218"><i class="ti ti-plus"></i>New inspection</button>':'')+'</div>';return;}
    var resCfg={pass:['#EAF3DE','#3B6D11','Pass'],fail:['#FCEBEB','#A32D2D','Fail'],condemn:['#4C0519','#fff','Condemn'],monitor:['#FEF9EC','#854F0B','Monitor']};
    var h='<div class="table-scroll"><table class="data-table" style="min-width:1080px"><thead><tr><th>Ref</th><th>PPE Item</th><th>Employee</th><th>Inspector</th><th>Date</th><th>Result</th><th>Action taken</th><th>Next insp.</th><th style="width:60px"></th></tr></thead><tbody>';
    d.forEach(function(x,i){
      var bg=i%2===0?'#fff':'#f9fafb';var rc=resCfg[x.overall_result]||['#f3f4f6','#6B7280',x.overall_result?String(x.overall_result).replace(/_/g,' '):'Not assessed'];
      var isDue=x.next_inspection_date&&new Date(x.next_inspection_date)<=d30;
      h+='<tr data-id="'+escH(x.id)+'" data-ppe-kind="inspections" style="border-bottom:1px solid #f0f0f0;background:'+bg+'">'
        +'<td style="padding:8px 14px;font-family:monospace;font-size:11px;font-weight:700;color:#8B5CF6">'+escH(x.inspection_ref||'-')+'</td>'
        +'<td style="padding:8px;font-weight:600">'+escH(x.ppe_name||'-')+'</td>'
        +'<td style="padding:8px;font-size:11px">'+escH(x.employee_name||'-')+'</td>'
        +'<td style="padding:8px;font-size:11px">'+escH(x.inspector||'-')+'</td>'
        +'<td style="padding:8px;font-size:11px">'+(x.inspection_date?AurisPpeStatus.dateText(x.inspection_date):'-')+'</td>'
        +'<td style="padding:8px"><span style="background:'+rc[0]+';color:'+rc[1]+';padding:2px 8px;border-radius:99px;font-size:10px;font-weight:700">'+rc[2]+'</span></td>'
        +'<td style="padding:8px;font-size:11px;text-transform:capitalize">'+escH((x.action_taken||'-').replace(/_/g,' '))+'</td>'
        +'<td style="padding:8px;font-size:11px;font-weight:'+(isDue?'700':'400')+';color:'+(isDue?'var(--red)':'inherit')+'">'+(x.next_inspection_date?AurisPpeStatus.dateText(x.next_inspection_date)+(isDue?' ?':''):'-')+'</td>'
        +'<td style="padding:8px"><div style="display:flex;gap:4px">'+ppeRecordLink('inspections',x.id,'view')+''+(isMgr()?''+ppeRecordLink('inspections',x.id,'edit')+'':'')+''+(isMgr()?'<button class="btn btn-sm" style="color:var(--red)" data-id="'+x.id+'" data-auris-generated-onclick="g0220"><i class="ti ti-trash"></i></button>':'')+'</div></td></tr>';
    });
    h+='</tbody></table></div>';el.innerHTML=h;ppeReviewDecorateTable(el,["reference","ppe","employee","inspector","date","result","action","next_date","actions"]);
  }catch(e){return ppeReviewError(ticket,'inspections',el,e);}
}

function ppeInspSelectItem(){try{ppeAssertEditor('inspections');}catch(_){return false;}
  var sel=document.getElementById('piif-ppe-id');if(!sel)return;
  var ppeId=sel.value;var ppe=ppeReviewCatalogue().find(x=>x.id===ppeId);if(!ppe)return;
  // Build category-specific checklist
  var checklistItems=PPE_INSP_CHECKLISTS[ppe.category]||PPE_INSP_CHECKLISTS.other;
  var el=document.getElementById('piif-checklist');if(!el)return;
  el.innerHTML=checklistItems.map(function(item,i){
    return '<div style="display:flex;align-items:flex-start;gap:10px;padding:8px 6px;border-bottom:1px solid #f5f5f5">'
      +'<div style="display:flex;gap:8px;flex-shrink:0;margin-top:2px">'
      +'<label style="cursor:pointer;display:inline-flex;align-items:center;gap:4px"><input type="radio" name="chk-'+i+'" value="pass" style="width:auto;accent-color:var(--green)"> <span style="font-size:11px;color:#1D9E75;font-weight:600">Pass</span></label>'
      +'<label style="cursor:pointer;display:inline-flex;align-items:center;gap:4px"><input type="radio" name="chk-'+i+'" value="fail" style="width:auto;accent-color:var(--red)"> <span style="font-size:11px;color:var(--red);font-weight:600">Fail</span></label>'
      +'<label style="cursor:pointer;display:inline-flex;align-items:center;gap:4px"><input type="radio" name="chk-'+i+'" value="na" style="width:auto"> <span style="font-size:11px;color:var(--text2);font-weight:600">N/A</span></label>'
      +'</div>'
      +'<div style="flex:1"><div style="font-size:12px">'+escH(item)+'</div></div>'
      +'</div>';
  }).join('');
  // Auto set next inspection date
  var interval=ppe.inspection_interval_days||90;
  var nd=document.getElementById('piif-next-date');if(nd&&!ppeInspEditId){var d=new Date();d.setDate(d.getDate()+interval);nd.value=d.toISOString().slice(0,10);}
}

function ppeInspShowForm(){document.getElementById('ppe-view-inspections').style.display='none';document.getElementById('ppe-insp-form').style.display='block';}
function ppeInspBack(){return ppeRequestEditorClose('inspections');}

async function ppeInspNew(state){
try{state=state?ppeAssertEditor('inspections',state):ppeBeginEditor('inspections',{id:null});}catch(error){toast(error.message,false);return false;}
try{ppeReviewResetLegacy('inspections',state);
try{await ppeRefreshPeople(state.ticket);}catch(e){return ppeReviewOpenFailure('inspections',state,e);}ppeAssertEditor('inspections',state);
  ppeInspEditId=null;document.getElementById('ppe-insp-form3title').textContent='New PPE Inspection';document.getElementById('ppe-insp-form3ref').textContent='PPEINSP-AUTO';document.getElementById('ppe-insp-del-btn').style.display='none';
  ['piif-emp-name','piif-dept','piif-inspector','piif-defects','piif-notes','piif-repl-ref'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  fillPersonSelect('piif-emp-name');fillPersonSelect('piif-inspector',prof?.full_name||personFullName(prof));
  ['piif-date','piif-next-date'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  document.getElementById('piif-date').value=new Date().toISOString().slice(0,10);
  document.getElementById('piif-action').value='none';document.getElementById('piif-result').value='pending';document.getElementById('piif-repl-issued').checked=false;
  document.querySelectorAll('[name^="piif-result-radio"]').forEach(r=>{r.checked=r.value==='pending';});
  document.getElementById('piif-checklist').innerHTML='<div style="color:var(--text2);font-size:12px;padding:10px">Select a PPE item above to load the inspection checklist</div>';
  await ppePopulatePPESelects(state);ppeAssertEditor('inspections',state);document.getElementById('piif-ppe-id').value='';
  ppeInspShowForm();ppeAttachEditor('inspections',state);return true;
}catch(error){return ppeReviewOpenFailure('inspections',state,error);}
}

async function ppeInspEdit(id,state){
if(!state&&!ppeOpeningLinkedRecord)return ppeRecordWindow('inspections',id,'edit');try{state=state?ppeAssertEditor('inspections',state):ppeBeginEditor('inspections',{id:id});}catch(error){toast(error.message,false);return false;}
try{ppeReviewResetLegacy('inspections',state);

  var x=state.row||ppeInspData.find(r=>String(r.id)===String(id)&&String(r.company_id)===state.ticket.context.companyId);if(!x)throw Error('The exact PPE record is unavailable.');state.row=x;
  ppeInspEditId=id;document.getElementById('ppe-insp-form3title').textContent='Edit Inspection';document.getElementById('ppe-insp-form3ref').textContent=x.inspection_ref||'-';document.getElementById('ppe-insp-del-btn').style.display=isMgr()?'inline-flex':'none';
  var gf=function(fid,val){var el=document.getElementById(fid);if(el)el.value=val||'';};
  fillPersonSelect('piif-emp-name',x.employee_name);gf('piif-dept',x.department);fillPersonSelect('piif-inspector',x.inspector);gf('piif-date',x.inspection_date);gf('piif-next-date',x.next_inspection_date);gf('piif-defects',x.defects_found);gf('piif-notes',x.notes);gf('piif-repl-ref',x.replacement_issuance_ref);
  document.getElementById('piif-action').value=x.action_taken||'none';document.getElementById('piif-result').value=x.overall_result||'';document.getElementById('piif-repl-issued').checked=!!x.replacement_issued;
  document.querySelectorAll('[name^="piif-result-radio"]').forEach(r=>{r.checked=r.value===(x.overall_result||'pending');});
  if(ppeReviewLegacy('inspections',state)){ppeReviewLegacyDisplay('inspections',state);ppeInspShowForm();ppeAttachEditor('inspections',state);return true;}await ppePopulatePPESelects(state);ppeAssertEditor('inspections',state);
  if(x.ppe_id){document.getElementById('piif-ppe-id').value=x.ppe_id;ppeInspSelectItem();}
  // Restore checklist state
  if(x.checklist&&Array.isArray(x.checklist)){
    x.checklist.forEach(function(item,i){
      var radios=document.querySelectorAll('[name="chk-'+i+'"]');
      radios.forEach(r=>{r.checked=!!item.result&&r.value===item.result;});
    });
  }
  ppeInspShowForm();ppeAttachEditor('inspections',state);return true;
}catch(error){return ppeReviewOpenFailure('inspections',state,error);}
}

async function ppeInspSave(){var state;try{state=ppeAssertEditor('inspections');}catch(error){toast(error.message,false);return false;}if(state.busy||state.uncertain){toast('Reopen saved history before retrying an unconfirmed PPE operation.',false);return false;}
if(ppeReviewLegacy('inspections',state)){state.legacyBaseline=state.legacyBaseline||JSON.parse(JSON.stringify(state.row));return ppePersistEditor('inspections',state,{company_id:state.ticket.context.companyId,notes:document.getElementById('piif-notes')?.value||null,updated_at:new Date().toISOString()});}
  var inspector=document.getElementById('piif-inspector')?.value?.trim();if(!inspector){toast('Please enter inspector name',false);return;}
  var ppeSel=document.getElementById('piif-ppe-id');var ppeId=ppeSel?.value||null;
  var ppeName=ppeSel?.selectedOptions[0]?.text?.replace(/^[^ ]+ /,'')||'PPE';
  var g=function(id){var el=document.getElementById(id);return el?el.value||null:null;};
  // Collect checklist
  var checklistItems=document.querySelectorAll('#piif-checklist [type="radio"]:checked');
  var checklistMap={};checklistItems.forEach(function(r){checklistMap[r.name]=r.value;});
  var ppe=ppeReviewCatalogue().find(x=>x.id===ppeId);
  var chkItems=PPE_INSP_CHECKLISTS[ppe?.category||'other']||[];
  var checklist=chkItems.map(function(item,i){return {item:item,result:checklistMap['chk-'+i]||null};});
  var body={company_id:ccid(),ppe_id:ppeId||null,ppe_name:ppe?.name||ppeName,issuance_id:g('piif-issuance-id'),employee_name:g('piif-emp-name'),department:g('piif-dept'),inspector:inspector,inspection_date:g('piif-date'),next_inspection_date:g('piif-next-date')||null,checklist:checklist,overall_result:g('piif-result')||null,defects_found:g('piif-defects'),action_taken:g('piif-action')||'none',replacement_issued:document.getElementById('piif-repl-issued')?.checked||false,replacement_issuance_ref:g('piif-repl-ref'),notes:g('piif-notes')};
return ppePersistEditor('inspections',state,body);
}

function ppeInspDelete(){return ppeReviewDestructive('inspections',ppeInspEditId);}

function ppeInspDeleteRow(id){return ppeReviewDestructive('inspections',id);}

async function ppeLoadReplacements(capturedTicket){
  var ticket;try{ticket=capturedTicket||ppeReviewBegin('replacements');}catch(_){return false;}

  var el=document.getElementById('ppe-rep-list');if(!el)return;el.innerHTML='<div class="loading-msg">Loading...</div>';
  try{
    var d=await ppeReviewRead('/ppe_replacements?select=*'+'&company_id=eq.'+encodeURIComponent(ticket.context.companyId)+'&order=created_at.desc',ticket,'replacements');ppeRepData=d;ppeDataSources.replacements={loaded:true};
    if(!d||!d.length){el.innerHTML='<div style="text-align:center;padding:40px;color:var(--text2)"><div style="font-size:40px;margin-bottom:12px"><i class="ti ti-circle-dot"></i></div><div style="font-weight:600;margin-bottom:8px">No replacement requests</div>'+(isMgr()?'<button class="btn btn-primary" data-auris-generated-onclick="g0221"><i class="ti ti-plus"></i>New request</button>':'')+'</div>';return;}
    var urgCfg={immediate:['#FCEBEB','#A32D2D','Immediate'],urgent:['#FEF6E7','#C2410C','Urgent'],normal:['#FEF9EC','#854F0B','Normal'],planned:['#EAF3DE','#3B6D11','Planned']};
    var stCfg={pending:['#FEF9EC','#854F0B'],approved:['#EFF6FF','#185FA5'],fulfilled:['#EAF3DE','#3B6D11'],rejected:['#f3f4f6','#6B7280'],cancelled:['#f3f4f6','#6B7280']};
    var h='<div class="table-scroll"><table class="data-table" style="min-width:980px"><thead><tr><th>Ref</th><th>PPE Item</th><th>Employee</th><th>Reason</th><th>Urgency</th><th>Date</th><th>Status</th><th style="width:60px"></th></tr></thead><tbody>';
    d.forEach(function(x,i){
      var bg=i%2===0?'#fff':'#f9fafb';var uc=urgCfg[x.urgency]||urgCfg.normal;var sc=stCfg[x.status]||stCfg.pending;
      h+='<tr data-id="'+escH(x.id)+'" data-ppe-kind="replacements" style="border-bottom:1px solid #f0f0f0;background:'+bg+'">'
        +'<td style="padding:8px 14px;font-family:monospace;font-size:11px;font-weight:700;color:#B45309">'+escH(x.replacement_ref||'-')+'</td>'
        +'<td style="padding:8px;font-weight:600">'+escH(x.ppe_name||'-')+'</td>'
        +'<td style="padding:8px"><div style="font-weight:600">'+escH(x.employee_name||'-')+'</div><div style="font-size:10px;color:var(--text2)">'+escH(x.department||'')+'</div></td>'
        +'<td style="padding:8px;font-size:11px;text-transform:capitalize">'+escH((x.reason||'-').replace(/_/g,' '))+'</td>'
        +'<td style="padding:8px"><span style="background:'+uc[0]+';color:'+uc[1]+';padding:2px 8px;border-radius:99px;font-size:10px;font-weight:700">'+uc[2]+'</span></td>'
        +'<td style="padding:8px;font-size:11px">'+(x.requested_date?AurisPpeStatus.dateText(x.requested_date):'-')+'</td>'
        +'<td style="padding:8px"><span style="background:'+sc[0]+';color:'+sc[1]+';padding:2px 8px;border-radius:99px;font-size:10px;font-weight:700;text-transform:capitalize">'+x.status+'</span></td>'
        +'<td style="padding:8px"><div style="display:flex;gap:4px">'+ppeRecordLink('replacements',x.id,'view')+''+(isMgr()?''+ppeRecordLink('replacements',x.id,'edit')+'':'')+''+(isMgr()?'<button class="btn btn-sm" style="color:var(--red)" data-id="'+x.id+'" data-auris-generated-onclick="g0223"><i class="ti ti-trash"></i></button>':'')+'</div></td></tr>';
    });
    h+='</tbody></table></div>';el.innerHTML=h;ppeReviewDecorateTable(el,["reference","ppe","employee","reason","urgency","requested","status","actions"]);
  }catch(e){return ppeReviewError(ticket,'replacements',el,e);}
}

function ppeRepShowForm(){document.getElementById('ppe-view-replacements').style.display='none';document.getElementById('ppe-rep-form').style.display='block';}
function ppeRepBack(){return ppeRequestEditorClose('replacements');}

async function ppeRepNew(state){
try{state=state?ppeAssertEditor('replacements',state):ppeBeginEditor('replacements',{id:null});}catch(error){toast(error.message,false);return false;}
try{ppeReviewResetLegacy('replacements',state);
try{await ppeRefreshPeople(state.ticket);}catch(e){return ppeReviewOpenFailure('replacements',state,e);}ppeAssertEditor('replacements',state);ppeRepEditId=null;document.getElementById('ppe-rep-form3title').textContent='New Replacement Request';document.getElementById('ppe-rep-form3ref').textContent='REP-AUTO';document.getElementById('ppe-rep-del-btn').style.display='none';['prf-emp-name','prf-dept','prf-old-condition','prf-notes','prf-approved-by','prf-new-iss-ref','prf-requested-by'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});['prf-date','prf-approved-date','prf-fulfilled-date'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});fillPersonSelect('prf-emp-name');fillPersonSelect('prf-requested-by',prof?.full_name||personFullName(prof));fillPersonSelect('prf-approved-by');document.getElementById('prf-date').value=new Date().toISOString().slice(0,10);document.getElementById('prf-reason').value='expiry';document.getElementById('prf-urgency').value='normal';document.getElementById('prf-status').value='pending';document.querySelectorAll('[name="prf-status-radio"]').forEach(r=>{r.checked=r.value==='pending';});await ppePopulatePPESelects(state);ppeAssertEditor('replacements',state);document.getElementById('prf-ppe-id').value='';ppeRepShowForm();ppeAttachEditor('replacements',state);return true;}catch(error){return ppeReviewOpenFailure('replacements',state,error);}
}

async function ppeRepEdit(id,state){
if(!state&&!ppeOpeningLinkedRecord)return ppeRecordWindow('replacements',id,'edit');try{state=state?ppeAssertEditor('replacements',state):ppeBeginEditor('replacements',{id:id});}catch(error){toast(error.message,false);return false;}
try{ppeReviewResetLegacy('replacements',state);
var x=state.row||ppeRepData.find(r=>String(r.id)===String(id)&&String(r.company_id)===state.ticket.context.companyId);if(!x)throw Error('The exact PPE record is unavailable.');state.row=x;ppeRepEditId=id;document.getElementById('ppe-rep-form3title').textContent='Edit Request';document.getElementById('ppe-rep-form3ref').textContent=x.replacement_ref||'-';document.getElementById('ppe-rep-del-btn').style.display=isMgr()?'inline-flex':'none';var gf=function(fid,val){var el=document.getElementById(fid);if(el)el.value=val||'';};fillPersonSelect('prf-emp-name',x.employee_name);gf('prf-dept',x.department);gf('prf-old-condition',x.old_item_condition);gf('prf-notes',x.reason_notes);fillPersonSelect('prf-approved-by',x.approved_by);gf('prf-new-iss-ref',x.new_issuance_ref);fillPersonSelect('prf-requested-by',x.requested_by);gf('prf-date',x.requested_date);gf('prf-approved-date',x.approved_date);gf('prf-fulfilled-date',x.fulfilled_date);document.getElementById('prf-reason').value=x.reason||'expiry';document.getElementById('prf-urgency').value=x.urgency||'normal';document.getElementById('prf-status').value=x.status||'pending';document.querySelectorAll('[name="prf-status-radio"]').forEach(r=>{r.checked=r.value===(x.status||'pending');});if(ppeReviewLegacy('replacements',state)){ppeReviewLegacyDisplay('replacements',state);ppeRepShowForm();ppeAttachEditor('replacements',state);return true;}await ppePopulatePPESelects(state);ppeAssertEditor('replacements',state);if(x.ppe_id)document.getElementById('prf-ppe-id').value=x.ppe_id;ppeRepShowForm();ppeAttachEditor('replacements',state);return true;}catch(error){return ppeReviewOpenFailure('replacements',state,error);}
}

async function ppeRepSave(){var state;try{state=ppeAssertEditor('replacements');}catch(error){toast(error.message,false);return false;}if(state.busy||state.uncertain){toast('Reopen saved history before retrying an unconfirmed PPE operation.',false);return false;}if(ppeReviewLegacy('replacements',state)){state.legacyBaseline=state.legacyBaseline||JSON.parse(JSON.stringify(state.row));return ppePersistEditor('replacements',state,{company_id:state.ticket.context.companyId,reason_notes:document.getElementById('prf-notes')?.value||null,updated_at:new Date().toISOString()});}var emp=document.getElementById('prf-emp-name')?.value?.trim();if(!emp){toast('Please enter employee name',false);return;}var ppeSel=document.getElementById('prf-ppe-id');var ppeId=ppeSel?.value||null;var ppe=ppeReviewCatalogue().find(x=>x.id===ppeId);var ppeName=ppe?.name||(ppeSel?.selectedOptions[0]?.text?.replace(/^[^ ]+ /,'')||'PPE');var g=function(id){var el=document.getElementById(id);return el?el.value||null:null;};var body={company_id:ccid(),ppe_id:ppeId||null,ppe_name:ppeName,issuance_id:g('prf-issuance-id'),inspection_id:g('prf-inspection-id'),new_issuance_id:g('prf-new-issuance-id'),employee_name:emp,department:g('prf-dept'),reason:g('prf-reason')||'expiry',reason_notes:g('prf-notes'),old_item_condition:g('prf-old-condition'),requested_date:g('prf-date'),requested_by:g('prf-requested-by'),urgency:g('prf-urgency')||'normal',approved_by:g('prf-approved-by'),approved_date:g('prf-approved-date')||null,fulfilled_date:g('prf-fulfilled-date')||null,new_issuance_ref:g('prf-new-iss-ref'),status:g('prf-status')||'pending',updated_at:new Date().toISOString()};
return ppePersistEditor('replacements',state,body);
}

function ppeRepDelete(){return ppeReviewDestructive('replacements',ppeRepEditId);}

function ppeRepDeleteRow(id){return ppeReviewDestructive('replacements',id);}

function ppeExpiryFilter(days,btn,reload){var windowValue=days===0||days==='all'?'all':Number(days);if(!['all',30,60,90].includes(windowValue))return false;ppeExpiryDays=windowValue==='all'?0:windowValue;document.querySelectorAll('[id^="ppe-exp-btn-"]').forEach(function(button){var value=button.getAttribute('data-ppe-expiry-window')||button.id.replace('ppe-exp-btn-',''),selected=String(value)===String(windowValue)||windowValue==='all'&&value==='0';button.setAttribute('data-ppe-expiry-window',value==='0'?'all':value);button.setAttribute('aria-pressed',String(selected));button.classList.toggle('active',selected);button.textContent=AurisPpeStatus.expiryScope(value==='0'?'all':value).label;button.classList.remove('auris-ppe-s-ce950f1509');button.classList.toggle('ppe-expiry-selected',selected);button.style.background=selected?'#DC2626':'';button.style.color=selected?'#fff':'';button.style.borderColor=selected?'#DC2626':'';var label=button.querySelector('[data-ppe-expiry-check]');if(!label){label=document.createElement('span');label.setAttribute('data-ppe-expiry-check','');button.appendChild(label);}label.textContent=selected?' ✓':'';});var field=document.getElementById('ppe-expiry-window');if(!field){field=document.createElement('input');field.id='ppe-expiry-window';field.type='hidden';document.getElementById('ppe-view-expiry')?.appendChild(field);}field.value=String(windowValue);var description=document.getElementById('ppe-expiry-description')||document.querySelector('#ppe-view-expiry .auris-ppe-s-dc4ac84a01');if(description){description.id='ppe-expiry-description';description.textContent=AurisPpeStatus.expiryScope(windowValue).description;}return reload===false?true:ppeLoadExpiry();}

async function ppeLoadExpiry(capturedTicket){var ticket,el=document.getElementById('ppe-expiry-list'),windowValue=ppeExpiryDays===0?'all':ppeExpiryDays;if(!el)return false;ppeExpiryFilter(windowValue,null,false);try{ticket=capturedTicket||ppeReviewBegin('expiry');el.innerHTML='<div class="loading-msg">Loading selected expiry window…</div>';var rows=await ppeReviewRead('/ppe_issuance?select=*&company_id=eq.'+encodeURIComponent(ticket.context.companyId)+'&order=expiry_date.asc',ticket,'expiry');if((ppeExpiryDays===0?'all':ppeExpiryDays)!==windowValue)return false;var now=new Date(),filtered=rows.filter(function(row){return AurisPpeStatus.expiryMatch(row,windowValue,now);});ppeDataSources.expiry={loaded:true};var scope=AurisPpeStatus.expiryScope(windowValue);if(!filtered.length){el.innerHTML='<div class="empty-state"><strong>'+escH(windowValue==='all'?'No active PPE issuances':'No active PPE due within '+windowValue+' days')+'</strong><p>'+escH(windowValue==='all'?'No active issuance records were found in this company.':'This window includes service-life expiry and recorded replacement dates through '+windowValue+' days, including overdue items.')+'</p></div>';return true;}var html='<div class="table-scroll"><table class="data-table"><thead><tr><th>Priority</th><th>Ref</th><th>PPE item</th><th>Employee</th><th>Department</th><th>Issued</th><th>Service-life expiry</th><th>Replacement due</th><th>Actions</th></tr></thead><tbody>';filtered.forEach(function(row){var expiry=AurisPpeStatus.dateState(row.expiry_date,now),replacement=AurisPpeStatus.dateState(row.expected_replacement_date,now),dates=[expiry,replacement].filter(function(date){return !date.missing;}),days=dates.length?Math.min.apply(null,dates.map(function(date){return date.days;})):null,label=days===null?'No due date':days<0?'Overdue':days===0?'Due today':days<=7?'Critical':days<=30?'Urgent':days<=60?'High':'Planned';html+='<tr data-id="'+escH(row.id)+'" data-ppe-kind="issuance"><td><strong>'+escH(label)+'</strong>'+(days===null?'':'<div>'+escH(days<0?Math.abs(days)+'d overdue':days+'d left')+'</div>')+'</td><td>'+escH(row.issuance_ref||'—')+'</td><td>'+escH(row.ppe_name||'—')+'</td><td>'+escH(row.employee_name||'—')+'</td><td>'+escH(row.department||'—')+'</td><td>'+ppeReviewDateHtml(row.issued_date)+'</td><td>'+(ppeReviewDateHtml(row.expiry_date,'No service-life expiry recorded')+(expiry.expired?'<span class="ppe-date-state">Expired</span>':''))+'</td><td>'+(ppeReviewDateHtml(row.expected_replacement_date,'No replacement date recorded')+(replacement.expired?'<span class="ppe-date-state">Overdue</span>':''))+'</td><td>'+ppeRecordLink('issuance',row.id,'view')+'</td></tr>';});el.innerHTML=html+'</tbody></table></div>';ppeReviewDecorateTable(el,['priority','reference','ppe','employee','department','issued_date','expiry_date','replacement_date','actions']);return true;}catch(error){return ppeReviewError(ticket,'expiry',el,error);}}

async function ppeQuickReplace(issId,empName,ppeName){var ticket;try{ticket=AurisPpeRecordUI.beginIntent();ppeReviewPermit('replacements','create');var rows=await api('/ppe_issuance?select=*&id=eq.'+encodeURIComponent(issId)+'&company_id=eq.'+encodeURIComponent(ticket.context.companyId)+'&limit=2');ppeReviewAssert(ticket,'replacements','create');var issuance=ppeReviewExact(rows,ticket.context.companyId,issId);if(issuance.status!=='active')throw Error('Reopen the active issuance before requesting replacement.');await ppeSwitchTab('replacements',document.getElementById('ppe-tab-replacements'));AurisPpeRecordUI.assertContext(ticket.context);var current=ppeReviewSession();if(current.companyId!==ticket.context.companyId||current.userId!==ticket.context.userId||current.role!==ticket.context.role||ppeCurrentTab!=='replacements'||!document.getElementById('page-ppe')?.classList.contains('active'))return false;if(!await ppeRepNew())return false;var state=ppeAssertEditor('replacements');fillPersonSelect('prf-emp-name',issuance.employee_name||'');document.getElementById('prf-dept').value=issuance.department||'';document.getElementById('prf-reason').value='expiry';document.getElementById('prf-urgency').value='urgent';document.getElementById('prf-issuance-id').value=issuance.id;document.getElementById('prf-ppe-id').value=issuance.ppe_id||'';ppeMarkEditorClean('replacements',state);toast('Replacement request pre-filled for '+(issuance.ppe_name||'PPE')+' · '+(issuance.employee_name||'')+'. Review and save.');return true;}catch(error){try{ppeReviewAssert(ticket,'replacements');toast(error.message,false);}catch(_){}return false;}}
