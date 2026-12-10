(function(root){
'use strict';
var loadedScope='',requestTicket=0,detailClose=null;
function context(){return JSON.stringify([prof?.id,activeRole(),auditCompanyFilter(),prof?.permissions||null,_authSessionGeneration]);}
function canView(){return auditCanView()&&(typeof canAccessPage!=='function'||canAccessPage('audit'));}
function allowed(){return canView()&&loadedScope===context();}
function moduleKey(row){return String(row.module_name||row.related_table||'').trim()||'__unrecorded__';}
function moduleLabel(key){
  if(key==='__unrecorded__')return 'Module not recorded';
  var module=root.AurisModuleRegistry?.get(key);
  return module?.name||auditLabel(key);
}
function zone(){return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}
function timestamp(value){
  var date=new Date(value);
  if(!value||!Number.isFinite(date.getTime()))return 'Time not recorded';
  return new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:zone(),timeZoneName:'short'}).format(date);
}
function calendarDay(value){var date=new Date(value);return Number.isFinite(date.getTime())?new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:zone()}).format(date):'';}
function options(control,values,label,all){
  if(!control)return;
  var selected=control.value;
  control.replaceChildren();
  [[ '',all ]].concat(values.map(function(value){return [value,label(value)];})).forEach(function(pair){var option=document.createElement('option');option.value=pair[0];option.textContent=pair[1];control.appendChild(option);});
  control.value=values.includes(selected)?selected:'';
}
function populate(){
  options(document.getElementById('audit-filter-action'),Array.from(new Set(AUDIT_EVENT_CONTRACT.mandatory.concat(auditRows.map(function(row){return row.action;})).filter(Boolean))).sort(),auditLabel,'All actions');
  options(document.getElementById('audit-filter-module'),Array.from(new Set(auditRows.map(moduleKey))).sort(function(a,b){return moduleLabel(a).localeCompare(moduleLabel(b));}),moduleLabel,'All modules');
  document.getElementById('audit-count').textContent=String(auditRows.length);
  document.getElementById('audit-today-count').textContent=String(auditRows.filter(function(row){return calendarDay(row.created_at)===calendarDay(new Date());}).length);
}
function filtered(){
  if(!allowed())return [];
  var search=String(document.getElementById('auditlog-search')?.value||'').trim().toLowerCase(),action=document.getElementById('audit-filter-action')?.value||'',module=document.getElementById('audit-filter-module')?.value||'';
  return auditRows.filter(function(row){
    return (!action||String(row.action||'')===action)&&(!module||moduleKey(row)===module)&&(!search||[row.actor_name,row.actor_role,row.action,moduleLabel(moduleKey(row)),row.module_name,row.related_table,row.summary,row.related_ref,row.related_id,JSON.stringify(row.details||{})].join(' ').toLowerCase().includes(search));
  });
}
function badge(action){return '<span class="audit-action-badge audit-action-'+(/^(approve|create|reject|delete|archive|submit)$/.test(action)?action:'other')+'">'+escH(auditLabel(action||'Action'))+'</span>';}
function render(){
  var host=document.getElementById('audit-table-body');if(!host)return;
  var rows=filtered();
  document.getElementById('audit-shown-count').textContent=String(rows.length);
  if(!allowed()){host.innerHTML='<tr><td colspan="7">Refresh the audit trail for the current account and company.</td></tr>';return;}
  if(!rows.length){host.innerHTML='<tr><td colspan="7" class="audit-empty">'+(auditRows.length?'No events match these filters. Use Clear to show all loaded events.':'No audit events have been returned for this scope.')+'</td></tr>';return;}
  host.innerHTML=rows.map(function(row){var reference=String(row.related_ref||row.related_id||'No record reference'),short=/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(reference)?reference.slice(0,8)+'…':reference;
    return '<tr><td><time datetime="'+escH(row.created_at||'')+'">'+escH(timestamp(row.created_at))+'</time></td><td>'+badge(row.action)+'</td><td>'+escH(moduleLabel(moduleKey(row)))+'</td><td>'+escH(row.actor_name||'User not recorded')+'<small>'+escH(auditLabel(row.actor_role))+'</small></td><td>'+escH(row.summary||auditLabel(row.action)+' in '+moduleLabel(moduleKey(row)))+'</td><td title="'+escH(reference)+'">'+escH(short)+'</td><td><button type="button" class="btn btn-sm" aria-label="View audit event details" data-audit-detail="'+escH(row.id)+'"><i class="ti ti-eye" aria-hidden="true"></i></button></td></tr>';
  }).join('');
  host.querySelectorAll('[data-audit-detail]').forEach(function(button){button.addEventListener('click',function(){details(button.dataset.auditDetail);});});
}
async function load(){
  var host=document.getElementById('audit-table-body');if(!host)return;
  if(detailClose)detailClose();
  var scope=context(),ticket=++requestTicket;loadedScope='';auditRows=[];
  ['audit-count','audit-shown-count','audit-today-count'].forEach(function(id){document.getElementById(id).textContent='—';});
  if(!canView()){host.innerHTML='<tr><td colspan="7">Your role cannot view the audit trail.</td></tr>';return;}
  var company=auditCompanyFilter(),scopeLabel=document.getElementById('audit-scope-label');
  scopeLabel.textContent=(isSA()?(company?'Selected company':'All companies'):(co?.name||'Current company'))+' · '+zone();
  host.innerHTML='<tr><td colspan="7" class="audit-empty" role="status">Loading audit trail…</td></tr>';
  try{
    var path='/audit_events?select=*&order=created_at.desc&limit=300'+(company?'&company_id=eq.'+encodeURIComponent(company):''),rows=await api(path);
    if(ticket!==requestTicket||scope!==context())return;
    if(!Array.isArray(rows)||company&&rows.some(function(row){return row.company_id!==company;}))throw Error('Audit scope could not be confirmed');
    auditRows=rows;loadedScope=scope;populate();render();
  }catch(error){
    if(ticket!==requestTicket||scope!==context())return;
    var reference='AUD-'+Date.now().toString(36).toUpperCase();
    console.warn('Audit trail source unavailable',{reference:reference,...root.AurisSourceRecovery?.detail(error)});
    host.innerHTML='<tr><td colspan="7" class="audit-empty"><p>'+escH(root.AurisSourceRecovery?.message(error,'Audit events')||'Audit events could not be loaded. Retry or contact your administrator.')+'</p><p>Support reference '+reference+'</p><button type="button" class="btn" data-audit-retry>Retry</button></td></tr>';
    host.querySelector('[data-audit-retry]').addEventListener('click',load);
  }
}
function details(id){
  if(!allowed())return;
  var row=auditRows.find(function(item){return item.id===id;});if(!row)return;
  if(detailClose)detailClose();
  var origin=document.activeElement,scope=context(),modal=document.createElement('div');modal.id='audit-detail-modal';modal.className='audit-detail-overlay';
  var fields=[['Action',auditLabel(row.action)],['Module',moduleLabel(moduleKey(row))],['User',row.actor_name||'Not recorded'],['Role',auditLabel(row.actor_role)],['Event time',timestamp(row.created_at)],['Summary',row.summary||'Not recorded'],['Reference',row.related_ref||'Not recorded'],['Record identifier',row.related_id||'Not recorded'],['Outcome',auditLabel(row.outcome||'Not recorded')]],changed=row.details?.changed_fields;
  if(Array.isArray(changed)&&changed.length)fields.push(['Changed fields',changed.map(auditLabel).join(', ')]);
  modal.innerHTML='<section class="audit-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="audit-detail-title"><header><h2 id="audit-detail-title">Audit event details</h2><button type="button" class="btn" data-audit-close aria-label="Close audit details"><i class="ti ti-x" aria-hidden="true"></i></button></header><div class="audit-detail-content"><dl>'+fields.map(function(pair){return '<div><dt>'+pair[0]+'</dt><dd>'+escH(pair[1])+'</dd></div>';}).join('')+'</dl><details><summary>Technical evidence</summary><p>The saved event and its original timestamp.</p><pre>'+escH(JSON.stringify(row,null,2))+'</pre><button type="button" class="btn" data-audit-copy>Copy event JSON</button></details></div><footer><button type="button" class="btn btn-primary" data-audit-close>Close</button></footer></section>';
  document.body.appendChild(modal);
  function close(){modal.remove();document.removeEventListener('keydown',key,true);detailClose=null;if(origin?.isConnected&&scope===context())origin.focus({preventScroll:true});}
  function key(event){
    if(scope!==context()||!canView()){close();return;}
    if(event.key==='Escape'){event.preventDefault();close();return;}
    if(event.key==='Tab'){var controls=Array.from(modal.querySelectorAll('button,summary')).filter(function(node){return node.getClientRects().length;});var first=controls[0],last=controls[controls.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
  }
  detailClose=close;document.addEventListener('keydown',key,true);
  modal.querySelectorAll('[data-audit-close]').forEach(function(button){button.addEventListener('click',close);});
  modal.addEventListener('click',function(event){if(scope!==context()||!canView()){event.stopImmediatePropagation();close();}},true);
  modal.addEventListener('click',function(event){if(event.target===modal)close();});
  modal.querySelector('[data-audit-copy]').addEventListener('click',async function(){try{await navigator.clipboard.writeText(JSON.stringify(row,null,2));toast('Audit evidence copied');}catch(_){toast('Copy could not complete. Select the event JSON to copy it.',false);}});
  modal.querySelector('[data-audit-close]').focus();
}
function exportCsv(){
  var rows=filtered();if(!rows.length){toast('No audit rows to export',false);return;}
  var cols=['created_at','event_code','action','module_name','actor_name','actor_role','summary','related_table','related_id','related_ref','relationship_id','outcome','sensitivity','correlation_id','details'];
  var csv=[cols.join(',')].concat(rows.map(function(row){return cols.map(function(key){var value=key==='details'?JSON.stringify(row.details||{}):String(row[key]??'');if(/^[=+@\-\t\r]/.test(value))value="'"+value;return '"'+value.replace(/"/g,'""')+'"';}).join(',');})).join('\n');
  var blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='auris360-audit-trail-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(link);link.click();setTimeout(function(){URL.revokeObjectURL(url);link.remove();},500);
  auditLogEvent('export','audit','Audit trail exported',{rows:rows.length,columns:cols});
}
root.AurisAuditTrail=Object.freeze({load:load,filtered:filtered,timestamp:timestamp,moduleKey:moduleKey,moduleLabel:moduleLabel});
root.auditPopulateFilters=populate;root.auditFilteredRows=filtered;root.auditRender=render;root.auditCopyDetails=details;root.auditExportCsv=exportCsv;
})(window);
