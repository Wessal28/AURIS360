(function(root){
'use strict';
var aliases={records:'record',learner:'record',training_followup:'record',session:'plan',sessions:'plan',training_plan:'plan',practical:'assessment',assessments:'assessment',learning_practical_assessments:'assessment',enrolments:'enrolment',enrollment:'enrolment',enrollments:'enrolment',elearning:'enrolment',elearning_enrolments:'enrolment',certificates:'certificate',authorisation:'certificate',authorisations:'certificate',authorization:'certificate',cell:'competency',matrix:'competency',competency_matrix:'competency'};
var names={record:'Learner record',plan:'Training session',assessment:'Practical assessment',enrolment:'Course enrolment',certificate:'Certificate / permission record',competency:'Competency cell'};
function scalar(value){return typeof value==='string'||typeof value==='number'?String(value).trim():'';}
function escape(value){return scalar(value).replace(/[&<>"']/g,function(character){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character];});}
function normal(value){return scalar(value).toLowerCase();}
function source(kind,row){return (names[kind]||'Current record')+' '+(scalar(row.reference||row.training_ref||row.certificate_ref||row.id)||'(reference not recorded)');}
function add(parts,label,value){var text=scalar(value);if(text)parts.push(label+': '+text);}
function stage(key,label){return {key:key,label:label,status:'Not established',source:'No separate '+label.toLowerCase()+' decision is recorded in this source.',tone:'neutral'};}
function stages(kind,row){
  kind=normal(kind);kind=aliases[kind]||kind;row=row&&typeof row==='object'?row:{};
  var result=[stage('attendance','Attendance'),stage('evidence','Evidence review'),stage('practical','Practical competency'),stage('permission','Work permission')],origin=source(kind,row),parts,status;
  result.forEach(function(item){item.source=origin+' · '+item.source;});
  if(kind==='record'){
    status=normal(row.attendance_status);parts=[origin];add(parts,'Attendance',row.attendance_status);add(parts,'Session date',row.training_date);add(parts,'Trainer',row.trainer);
    if(status==='attended'){result[0].status='Attendance recorded';result[0].tone='info';}else if(status==='absent'){result[0].status='Absent';result[0].tone='warning';}else if(status==='pending')result[0].status='Pending';
    if(status)result[0].source=parts.join(' · ');
    status=normal(row.evidence_review_status);parts=[origin];add(parts,'Review decision',row.evidence_review_status);add(parts,'Reviewer',row.evidence_reviewed_by);add(parts,'Review date',row.evidence_reviewed_at);add(parts,'Evidence reference',row.certificate);add(parts,'Review note',row.evidence_review_note);if(scalar(row.certificate_url||row.evidence_url))parts.push('Supporting attachment recorded');
    if(status==='reviewed'){result[1].status='Reviewed';result[1].tone='info';}else if(status==='rejected'){result[1].status='Rejected';result[1].tone='danger';}else if(status==='pending')result[1].status='Pending';
    if(status)result[1].source=parts.join(' · ');
  }
  if(kind==='enrolment'){
    parts=[origin];add(parts,'Course status',row.status);add(parts,'Completion date',row.completion_date);add(parts,'Course progress (%)',row.watch_progress_pct);if(row.quiz_passed===true)parts.push('Knowledge assessment: pass recorded');else if(row.quiz_passed===false)parts.push('Knowledge assessment: fail recorded');add(parts,'Knowledge assessment date',row.quiz_completed_at);parts.push('A separate evidence review decision is not recorded in this source');result[1].source=parts.join(' · ');
  }
  if(kind==='assessment'){
    parts=[origin];add(parts,'Recorded result',row.result);add(parts,'Workflow',row.status);add(parts,'Assessor',row.assessor_name||row.assessor_id);parts.push('Assessor scope: '+(row.assessor_scope_confirmed===true?'confirmed':'not confirmed'));add(parts,'Assessment date',row.assessed_at);add(parts,'Verification',row.verification_status);add(parts,'Verifier',row.verifier_name||row.verifier_id);add(parts,'Verified date',row.verified_at);add(parts,'Task scope',row.scope_text);
    status=normal(row.result);
    if(row.critical_failure===true||status==='stopped_critical_fail'){result[2].status='Critical failure recorded';result[2].tone='danger';}
    else if(normal(row.status)==='cancelled'){result[2].status='Assessment cancelled';result[2].tone='neutral';}
    else if(status==='competent'){result[2].status='Competent result recorded';result[2].tone='info';}
    else if(status==='not_yet_competent'){result[2].status='Not yet competent';result[2].tone='danger';}
    else if(status==='pending')result[2].status='Pending assessment';
    result[2].source=parts.join(' · ');
    parts=[origin];add(parts,'Evidence reference',row.evidence_reference);add(parts,'Assessment verification',row.verification_status);parts.push('A separate evidence review decision is not recorded in this source');result[1].source=parts.join(' · ');
  }
  if(kind==='competency'){
    var levels=['No knowledge','Theoretical','First experience','Good level','Expert'];parts=[origin];
    ['current_level','required_level'].forEach(function(key){var level=row[key],label=key==='current_level'?'Current level':'Required level';parts.push(label+': '+(Number.isInteger(level)&&level>=0&&level<=4?level+' · '+levels[level]:'Not recorded'));});
    add(parts,'Supporting learner record',row.supporting_training_id);add(parts,'Assessment notes',row.notes);parts.push('A separate practical assessment decision is not recorded in this source');result[2].source=parts.join(' · ');
  }
  if(kind==='certificate'){
    parts=[origin];add(parts,'Record kind',row.record_kind);add(parts,'Recorded status',row.status);add(parts,'Issuer',row.issuing_body);add(parts,'Scope',row.scope);add(parts,'Restrictions',row.restrictions);add(parts,'Issued',row.issue_date);add(parts,'Expires',row.expiry_date);
    if(normal(row.record_kind)==='work_authorisation'){
      status=normal(row.status);var labels={active:'Recorded active',expired:'Recorded expired',revoked:'Recorded revoked',suspended:'Recorded suspended',pending:'Recorded pending',cancelled:'Recorded cancelled',archived:'Recorded archived'};
      if(labels[status]){result[3].status=labels[status];result[3].tone=status==='active'?'info':status==='expired'||status==='revoked'||status==='suspended'?'danger':'neutral';}
      parts.push('Check the recorded scope, restrictions and validity before work');
    }else parts.push(normal(row.record_kind)==='certificate'?'A certificate record does not establish work permission':'Record kind is unclassified; work permission is not established');
    result[3].source=parts.join(' · ');
    parts=[origin];if(scalar(row.certificate_url||row.evidence_url))parts.push('Supporting attachment recorded');parts.push('A separate evidence review decision is not recorded in this source');result[1].source=parts.join(' · ');
  }
  return result;
}
function assuranceHtml(kind,row){return '<section class="training-assurance" aria-label="Training evidence stages"><h3>Evidence stages</h3><p class="training-assurance-intro">Each stage shows its own recorded source. Work permission requires a separate scoped authorisation.</p><div class="training-assurance-stages">'+stages(kind,row).map(function(item){return '<article class="training-assurance-stage training-assurance-'+item.tone+'" data-assurance-stage="'+item.key+'"><h4>'+item.label+'</h4><p class="training-assurance-status">'+escape(item.status)+'</p><p class="training-assurance-source">'+escape(item.source)+'</p></article>';}).join('')+'</div></section>';}
root.AurisTrainingReview=Object.freeze({version:'1.0.0',stages:stages,assuranceHtml:assuranceHtml});
})(typeof window!=='undefined'?window:globalThis);
