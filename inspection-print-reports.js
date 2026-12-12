(function(root){
'use strict';
var types=['workplace','behavioral','equipment','ppe','fire','environmental','prestart'];
var auditTypes=['iso_audit','internal_audit','supplier_audit','contractor_audit','regulatory'];
function section(type){type=String(type||'').toLowerCase();return auditTypes.includes(type)?'audit':types.includes(type)?type:'all';}
function close(window){if(window&&!window.closed&&typeof window.close==='function')window.close();}
async function print(id,options){
  options=options||{};
  var produced;
  try{
    id=String(id||'').trim();
    if(!id||id.length>150)throw Error('Save and open one inspection before printing its report. Unsaved form entries are excluded.');
    var reports=root.AurisModuleReports,catalogue=root.AurisPrintCatalogue;
    if(!reports||!catalogue||typeof catalogue.record!=='function'||!catalogue.catalogue.inspection)throw Error('Inspection report preview is unavailable. Reload Audits & Inspections and retry.');
    var key=options.section||section(options.type);
    if(!catalogue.catalogue.inspection.reports[key]||key==='findings')throw Error('Choose an audit or inspection report.');
    var captured=reports.context('inspection'),identity=root.AurisAuditListWorkspace?.session(),read=root.AurisAuditRecords?.captureRead();
    function guard(){if(identity)root.AurisAuditListWorkspace.assertSession(identity);if(read)root.AurisAuditRecords.assertScope(read);if(typeof options.guard==='function')options.guard();}
    guard();
    produced=await catalogue.record('inspection',key,id,captured,{
      preparedWindow:options.preparedWindow,paper:options.paper==='A3'?'A3':'A4',guard:guard
    });
    guard();return produced;
  }catch(error){close(produced);close(options.preparedWindow);throw error;}
}
root.AurisInspectionReports=Object.freeze({version:'1.0.0',print:print,section:section});
})(window);

/* Existing saved report markup is prepared at the inspection module's lazy boundary. */
(function(root){
'use strict';
function auditInspectionFieldsHTML(fields){
  return '<dl class="inspection-report-fields">'+fields.filter(function(f){return f[1]!==null&&f[1]!==undefined&&f[1]!=='';}).map(function(f){return '<div><dt>'+escH(f[0])+'</dt><dd>'+escH(String(f[1]))+'</dd></div>';}).join('')+'</dl>';
}
function auditInspectionFindingsHTML(rows){
  return rows.length?rows.map(function(f){return '<article class="inspection-report-item">'+auditInspectionFieldsHTML([['Reference',f.finding_ref],['Type',String(f.finding_type||'Not recorded').replace(/_/g,' ')],['Clause',f.clause],['Finding',f.description],['Evidence',f.evidence],['Corrective action',f.corrective_action],['Assigned to',f.assigned_to],['Status',root.AurisAuditListWorkspace.findingStatusLabel(f.status)],['Verification evidence',f.verification_evidence],['Verified by',f.verified_by],['Closed date',f.closed_date?root.AurisAuditListWorkspace.dateText(f.closed_date):null]])+'</article>';}).join(''):'<p>No findings recorded.</p>';
}
function auditInspectionReportHTML(row){
  var h='<section><h3>Inspection details</h3>'+auditInspectionFieldsHTML([
    ['Reference',row.reference_no],['Type',row.inspection_type],['Site / department',[row.site||row.if_site,row.department].filter(Boolean).join(' / ')],
    ['Location',row.location||row.gps_address],['Inspection date',root.AurisAuditListWorkspace.dateText(row.inspection_date||row.if_date)],['Inspector',row.inspector||row.by||row.if_by||row.performed_by],
    ['Standard',row.audit_standard],['Scope',row.audit_scope],['Lead auditor',row.lead_auditor],['Audit team',row.audit_team],['Auditee',row.auditee],
    ['Status',row.status],['Review',root.AurisAuditListWorkspace.reviewLabel(row.review_status)],['Review notes',row.review_notes],['Reviewed by',row.reviewed_by],['Review date',row.reviewed_date?root.AurisAuditListWorkspace.dateText(row.reviewed_date):null],['Priority',row.priority],['Repeat',row.recurrence_interval&&row.recurrence_interval!=='none'?row.recurrence_interval:null],['Next due',row.next_due_date?root.AurisAuditListWorkspace.dateText(row.next_due_date):null],['Score',row.score_good!=null?row.score_good+' good / '+(row.score_insuf||0)+' insufficient':null]
  ])+'</section><section><h3>Checklist and observations</h3>';
  var items=Array.isArray(row.items)?row.items.filter(function(i){return i&&typeof i==='object';}):[];
  h+=items.length?'<div class="inspection-report-table-wrap"><table class="inspection-report-table"><thead><tr><th>Item</th><th>Result</th><th>Observations</th></tr></thead><tbody>'+items.map(function(c,i){var result=String(c.result||'').toLowerCase();return '<tr class="inspection-result-'+(result==='insufficient'?'insufficient':result==='good'?'good':'other')+'"><th scope="row"><strong>'+escH((i+1)+'. '+(c.item||c.item_name||'Untitled item'))+'</strong>'+(c.category||c.ca?'<small>'+escH(c.category||c.ca)+'</small>':'')+(c.guidance?'<small>'+escH(c.guidance)+'</small>':'')+'</th><td><span class="inspection-result-badge">'+escH(({good:'Good',insufficient:'Insufficient',na:'N/A'})[result]||'Not answered')+'</span></td><td>'+escH(c.observation||c.obs||'—')+'</td></tr>';}).join('')+'</tbody></table></div>':'<p>No checklist answers were saved with this record. A score alone cannot reconstruct the checklist.</p>';
  h+='</section><section><h3>Overall observations</h3>'+auditInspectionFieldsHTML([['Positive observations',row.positive_obs||row.if_pos],['Findings / improvements',row.negative_obs||row.if_neg]])+'</section>';
  if(row.inspection_type==='prestart')h+='<section><h3>Pre-start task and controls</h3>'+auditInspectionFieldsHTML([
    ['Activity / task',row.activity||row.site],['Time',row.inspection_time],['Duration (hours)',row.duration_hours],['Supervisor',row.supervisor||row.inspector],['Team members',row.team_members],['Risk assessment',row.ra_ref],['Permit to work',row.ptw_ref],
    ['Hazards',row.hazards],['Control measures',row.controls],['PPE required',Array.isArray(row.ppe_required)?row.ppe_required.join(', '):row.ppe_required],['Additional PPE',row.ppe_extra],
    ['Toolbox talk completed',row.tbt_done==null?null:row.tbt_done?'Yes':'No'],['Topics covered',row.tbt_topics],['Stop Work Authority briefing',row.stop_work_briefed==null?null:row.stop_work_briefed?'Yes':'No'],['Decision',row.decision],['Decision notes',row.decision_notes]
  ])+'</section>';
  var actions=Array.isArray(row.action_items)?row.action_items.filter(Boolean):[];
  h+='<section><h3>Corrective actions</h3>'+(actions.length?'<div class="inspection-report-table-wrap"><table class="inspection-report-table"><thead><tr><th>Action</th><th>Responsible</th><th>Due date</th></tr></thead><tbody>'+actions.map(function(a){return '<tr><td>'+escH(a.description||'—')+'</td><td>'+escH(a.responsible||'—')+'</td><td>'+escH(root.AurisAuditListWorkspace.dateText(a.target_date))+'</td></tr>';}).join('')+'</tbody></table></div>':'<p>No corrective actions recorded.</p>')+'</section>';
  var photos=Array.isArray(row.photos)?row.photos.filter(Boolean):[];
  h+='<section><h3>Evidence attachments</h3>'+(photos.length?'<div class="inspection-photo-grid">'+photos.map(function(p){
    var raw=typeof p==='string'?p:(p.url||p.file_url||p.data_url||''),url=null;
    if(/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(raw))url=raw;
    else try{var parsed=new URL(raw);if(['http:','https:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password)url=parsed.href;}catch(_){}
    var name=typeof p==='string'?(p.split('/').pop()||'Audit evidence'):(p.file_name||p.name||p.title||'Audit evidence'),image=(typeof p==='object'&&p.type==='photo')||/\.(?:png|jpe?g|webp|gif)(?:$|[?#])/i.test(name)||/^data:image\//i.test(raw);
    return url&&image?'<button type="button" class="inspection-photo-preview" aria-label="Enlarge '+escH(name)+'"><img src="'+escH(url)+'" alt="'+escH(name)+'" loading="lazy"><span>'+escH(name)+'</span></button>':url?'<a href="'+escH(url)+'" target="_blank" rel="noopener noreferrer">'+escH(name)+'</a>':'<span>'+escH(name)+' — unavailable or unsafe link</span>';
  }).join('')+'</div>':'<p>No evidence attachments recorded.</p>')+'</section>';
  return h+'<section><h3>Sign-off</h3>'+auditInspectionFieldsHTML([['Inspector / supervisor',row.sign_inspector],['Signed',row.prestart_signed_at?root.AurisAuditListWorkspace.localDateTime(row.prestart_signed_at.split('T')[0],row.prestart_signed_at.split('T')[1]):row.sign_date?root.AurisAuditListWorkspace.dateText(row.sign_date):null],['Reviewer',row.sign_reviewer||row.reviewed_by],['Reviewed',(row.sign_reviewer_date||row.reviewed_date)?root.AurisAuditListWorkspace.dateText(row.sign_reviewer_date||row.reviewed_date):null]])+'</section><div class="inspection-photo-viewer" hidden><button type="button" aria-label="Close enlarged photo">Close photo</button><img alt=""></div>';
}
root.AurisAuditReportMarkup=Object.freeze({fields:auditInspectionFieldsHTML,findings:auditInspectionFindingsHTML,report:auditInspectionReportHTML});
})(window);
