// -- PRE-ASSESSMENT ------------------------------------------------------------
const CPA_QUESTIONS=[
  {sec:'s1',field:'has_registration',label:'Company is legally registered',detail:'conf-reg',weight:10},
  {sec:'s1',field:'has_insurance',label:'Adequate liability insurance in place',weight:15},
  {sec:'s1',field:'has_hse_policy',label:'Written HSE policy in place and signed',weight:10},
  {sec:'s2',field:'has_hse_manager',label:'Dedicated HSE officer / manager assigned',weight:10},
  {sec:'s2',field:'has_risk_assessment_process',label:'Formal risk assessment process in place',weight:10},
  {sec:'s2',field:'has_method_statements',label:'Method statements prepared for high-risk work',weight:8},
  {sec:'s2',field:'has_accident_reporting',label:'Accident / near miss reporting procedure',weight:7},
  {sec:'s3',field:'has_trained_supervisors',label:'Supervisors are trained in HSE',weight:10},
  {sec:'s3',field:'training_records_available',label:'Training records available and up-to-date',weight:8},
  {sec:'s4',field:'has_equipment_inspection',label:'Formal equipment inspection programme in place',weight:7},
  {sec:'s4',field:'has_statutory_inspections',label:'Statutory inspections carried out and certified',weight:8},
  {sec:'s5',field:'has_environmental_policy',label:'Environmental policy / awareness in place',weight:4},
  {sec:'s5',field:'waste_management_procedure',label:'Waste management procedures in place',weight:3}
];

var cpaAnswersTouched=false;
function cpaBuildSections(){
  ['s1','s2','s3','s4','s5'].forEach(function(sec){
    var el=document.getElementById('cpa-'+sec);if(!el)return;
    var qs=CPA_QUESTIONS.filter(function(q){return q.sec===sec;});
    var h='<div style="display:flex;flex-direction:column;gap:10px">';
    qs.forEach(function(q){
      h+='<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#f9fafb;border-radius:8px;border:1px solid var(--border)">'
        +'<div><div style="font-size:13px;font-weight:500">'+escH(q.label)+'</div>'
        +'<div style="font-size:11px;color:var(--text2);margin-top:3px">Weight: '+q.weight+' points</div></div>'
        +'<div style="display:flex;gap:12px;align-items:center">'
        +'<label style="display:flex;align-items:center;gap:5px;font-size:12px;font-weight:600;cursor:pointer;color:var(--green)">'
        +'<input type="radio" name="cpa-'+q.field+'" value="yes" id="cpa-'+q.field+'-y" data-auris-generated-onchange="g0144" style="accent-color:var(--green);width:15px;height:15px"> Yes</label>'
        +'<label style="display:flex;align-items:center;gap:5px;font-size:12px;font-weight:600;cursor:pointer;color:var(--red)">'
        +'<input type="radio" name="cpa-'+q.field+'" value="no" id="cpa-'+q.field+'-n" data-auris-generated-onchange="g0144" style="accent-color:var(--red);width:15px;height:15px"> No</label>'
        +'<label style="display:flex;align-items:center;gap:5px;font-size:12px;cursor:pointer;color:var(--text2)">'
        +'<input type="radio" name="cpa-'+q.field+'" value="na" id="cpa-'+q.field+'-na" data-auris-generated-onchange="g0144" style="width:15px;height:15px"> N/A</label>'
        +'</div></div>';
    });
    h+='</div>';
    if(el)el.innerHTML=h;
  });
}

function cpaCalcScore(touched){
  if(touched!==false)cpaAnswersTouched=true;
  var total=0;var possible=0;var answered=0;var notApplicable=0;
  CPA_QUESTIONS.forEach(function(q){
    var yes=document.getElementById('cpa-'+q.field+'-y')?.checked;
    var no=document.getElementById('cpa-'+q.field+'-n')?.checked;
    var na=document.getElementById('cpa-'+q.field+'-na')?.checked;
    if(yes||no||na)answered++;
    if(na)notApplicable++;
    if(yes||no){
      possible+=q.weight;
      if(yes)total+=q.weight;
    }
  });
  var pct=possible>0?Math.round((total/possible)*100):0;
  var scoreEl=document.getElementById('cpa-total-score');
  var dispEl=document.getElementById('cpa-score-display');
  if(scoreEl)scoreEl.textContent=possible?pct+'% (provisional)':'Not scored';
  var col=pct>=75?'#EAF3DE':pct>=50?'#FEF9EC':'#FCEBEB';
  var textCol=pct>=75?'#3B6D11':pct>=50?'#854F0B':'#A32D2D';
  if(dispEl){dispEl.style.background=col;scoreEl.style.color=textCol;}
  var note=document.getElementById('cpa-answer-progress');
  if(!note&&dispEl){note=document.createElement('p');note.id='cpa-answer-progress';note.setAttribute('role','status');dispEl.after(note);}
  if(note)note.textContent=answered+'/'+CPA_QUESTIONS.length+' answered · '+notApplicable+' N/A. Unanswered items are not N/A. Explain each N/A in assessor comments. A score does not approve a contractor. Existing blank answers cannot distinguish N/A from not recorded.';
}

async function cpaLoad(){
  var el=document.getElementById('con-pa-list');if(!el)return;
  el.innerHTML='<div class="loading-msg">Loading...</div>';
  try{
    var d=await api('/contractor_preassessments?select=*,contractors(contractor_name)'+cf()+'&order=assessment_date.desc');
    conPAData=d||[];
    if(!d||!d.length){
      if(el)el.innerHTML='<div style="text-align:center;padding:40px;color:var(--text2)">No pre-assessments yet.'+(isMgr()?' <button class="btn btn-primary btn-sm" data-auris-generated-onclick="g0145"><i class="ti ti-plus"></i>New pre-assessment</button>':'')+'</div>';
      return;
    }
    var h='<div class="table-scroll"><table class="data-table" style="min-width:820px"><thead><tr>'
      +'<th>Contractor</th>'
      +'<th>Date</th>'
      +'<th>Assessed by</th>'
      +'<th>Score</th>'
      +'<th>Result</th>'
      +'<th style="width:80px"></th>'
      +'</tr></thead><tbody>';
    d.forEach(function(x,i){
      var bg=i%2===0?'#fff':'#f9fafb';
      var dt=x.assessment_date?new Date(x.assessment_date).toLocaleDateString('en-GB'):'-';
      var sc2=x.score||0;
      var res=x.result||'pending';
      var rcfg={approved:['#EAF3DE','#3B6D11','Approved'],conditional:['#FEF9EC','#854F0B','Conditional'],rejected:['#FCEBEB','#A32D2D','Rejected'],pending:['#f3f4f6','#6B7280','Pending']};
      var rc=rcfg[res]||rcfg.pending;
      h+='<tr style="border-bottom:1px solid #f0f0f0;background:'+bg+'">'
        +'<td style="padding:9px 14px;font-weight:600">'+escH(x.contractors?.contractor_name||'-')+'</td>'
        +'<td style="padding:9px 10px">'+dt+'</td>'
        +'<td style="padding:9px 10px">'+escH(x.assessed_by||'-')+'</td>'
        +'<td style="padding:9px 10px;text-align:center"><span style="font-weight:800;font-size:14px;color:'+(sc2>=75?'#1D9E75':sc2>=50?'#854F0B':'#E24B4A')+'">'+sc2+'%</span></td>'
        +'<td style="padding:9px 10px"><span style="background:'+rc[0]+';color:'+rc[1]+';padding:2px 9px;border-radius:99px;font-size:11px;font-weight:700">'+rc[2]+'</span></td>'
        +'<td style="padding:9px 10px"><div style="display:flex;gap:4px">'
        +'<button class="btn btn-sm" data-id="'+x.id+'" data-auris-generated-onclick="g0146"><i class="ti ti-edit"></i></button>'
        +(isMgr()?'<button class="btn btn-sm" style="color:var(--red)" data-id="'+x.id+'" data-auris-generated-onclick="g0147"><i class="ti ti-trash"></i></button>':'')
        +'</div></td>'
        +'</tr>';
    });
    h+='</tbody></table></div>';
    if(el)el.innerHTML=h;
  }catch(e){el.innerHTML=registerErrorHtml('register',e.message);}
}

function cpaShowForm(){
  ['con-view-register','con-view-score','con-view-preassess','con-view-eval','con-view-atw','con-view-incidents'].forEach(function(id){var el=document.getElementById(id);if(el)el.style.display='none';});
  document.getElementById('cpa-form').style.display='block';
  cpaBuildSections();
}
function cpaFormBack(){
  document.getElementById('cpa-form').style.display='none';
  document.getElementById('con-view-preassess').style.display='block';
  document.querySelectorAll('[id^="con-tab-"]').forEach(function(t){t.classList.remove('active');});
  var tab=document.getElementById('con-tab-preassess');if(tab)tab.classList.add('active');
  cpaLoad();
}

function cpaNew(){
  cpaEditingId=null;
  cpaAnswersTouched=false;
  document.getElementById('cpa-form3contractor').textContent='New Pre-Assessment';
  var sel=document.getElementById('cpaf-contractor');
  if(sel){sel.innerHTML='<option value="">Select contractor...</option>';conAllData.forEach(function(c){var o=document.createElement('option');o.value=c.id;o.textContent=c.contractor_name;sel.appendChild(o);});}
  var dt=document.getElementById('cpaf-date');if(dt)dt.value=new Date().toISOString().slice(0,10);
  fillPersonSelect('cpaf-assessor',prof?.full_name||personFullName(prof)||'');
  var res=document.getElementById('cpaf-result');if(res)res.value='pending';
  ['cpaf-conditions','cpaf-comments'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  document.getElementById('cpa-total-score').textContent='-';
  cpaShowForm();
  cpaCalcScore(false);
}

async function cpaEdit(id){
  var x=conPAData.find(function(r){return r.id===id;});if(!x)return;
  cpaEditingId=id;
  cpaAnswersTouched=false;
  var conSel=document.getElementById('cpaf-contractor');
  if(conSel){conSel.innerHTML='<option value="">Select contractor...</option>';conAllData.forEach(function(c){var o=document.createElement('option');o.value=c.id;o.textContent=c.contractor_name;conSel.appendChild(o);});conSel.value=x.contractor_id||'';}
  var conName=conAllData.find(function(c){return c.id===x.contractor_id;})?.contractor_name||'-';
  document.getElementById('cpa-form3contractor').textContent=conName;
  var dt=document.getElementById('cpaf-date');if(dt)dt.value=x.assessment_date||'';
  fillPersonSelect('cpaf-assessor',x.assessed_by||'');
  var res=document.getElementById('cpaf-result');if(res)res.value=x.result||'pending';
  var cond=document.getElementById('cpaf-conditions');if(cond)cond.value=x.conditions_notes||'';
  var com=document.getElementById('cpaf-comments');if(com)com.value=x.assessor_comments||'';
  // Build once, then restore synchronously so a delayed edit cannot overwrite another form.
  cpaShowForm();
    CPA_QUESTIONS.forEach(function(q){
      var val=x[q.field];
      var yEl=document.getElementById('cpa-'+q.field+'-y');
      var nEl=document.getElementById('cpa-'+q.field+'-n');
      var naEl=document.getElementById('cpa-'+q.field+'-na');
      if(val===true&&yEl)yEl.checked=true;
      else if(val===false&&nEl)nEl.checked=true;
      // Historic nulls can mean N/A or not recorded; do not invent an answer.
    });
  cpaCalcScore(false);
}

async function cpaSave(){
  var conId=document.getElementById('cpaf-contractor')?.value;
  if(!conId){toast('Please select a contractor',false);return;}
  var g=function(id){var el=document.getElementById(id);return el?el.value||null:null;};
  var body={company_id:ccid(),contractor_id:conId,assessment_date:g('cpaf-date'),assessed_by:g('cpaf-assessor'),result:g('cpaf-result')||'pending',conditions_notes:g('cpaf-conditions'),assessor_comments:g('cpaf-comments'),updated_at:new Date().toISOString()};
  var unanswered=[],notApplicable=[];
  CPA_QUESTIONS.forEach(function(q){
    var yes=document.getElementById('cpa-'+q.field+'-y')?.checked;
    var no=document.getElementById('cpa-'+q.field+'-n')?.checked;
    var na=document.getElementById('cpa-'+q.field+'-na')?.checked;
    if(!yes&&!no&&!na)unanswered.push(q.label);
    if(na)notApplicable.push(q.label);
    body[q.field]=yes?true:no?false:null;
  });
  // Calc score
  var total=0;var possible=0;
  CPA_QUESTIONS.forEach(function(q){if(body[q.field]!==null){possible+=q.weight;if(body[q.field])total+=q.weight;}});
  body.score=possible>0?Math.round((total/possible)*100):0;
  var original=cpaEditingId&&conPAData.find(function(x){return x.id===cpaEditingId;});
  if(original&&!cpaAnswersTouched&&body.result===(original.result||'pending')){
    CPA_QUESTIONS.forEach(function(q){body[q.field]=original[q.field]??null;});
    body.score=original.score;
  }else if(body.result!=='pending'){
    if(unanswered.length){toast('Answer all assessment items or save with a Pending result.',false);return;}
    if(!possible){toast('No applicable items are scored. Retain Pending and review the assessment scope.',false);return;}
    if(notApplicable.length&&!String(body.assessor_comments||'').trim()){toast('Explain the scope and reason for each N/A item in assessor comments.',false);return;}
  }
  try{
    if(cpaEditingId){await api('/contractor_preassessments?id=eq.'+cpaEditingId,{m:'PATCH',p:'return=minimal',b:body});toast('Assessment updated!');}
    else{body.created_by=prof?.id;await api('/contractor_preassessments',{m:'POST',p:'return=minimal',b:body});
      // Update contractor status
      var newStatus=body.result==='approved'?'approved':body.result==='conditional'?'pre_assessed':'pending';
      await api('/contractors?id=eq.'+conId,{m:'PATCH',p:'return=minimal',b:{status:newStatus,updated_at:new Date().toISOString()}});
      toast('Assessment saved! Contractor status updated to: '+newStatus);}
    cpaFormBack();
  }catch(e){toastActionError('Save contractor prequalification','Contractors',e);console.error(e);}
}

async function cpaDeleteRow(id){
  if(!(await appConfirmDelete('contractor assessment')))return;
  try{await api('/contractor_preassessments?id=eq.'+id,{m:'DELETE'});conPAData=conPAData.filter(x=>x.id!==id);toast('Deleted!');cpaLoad();}
  catch(e){toastActionError('Delete contractor prequalification','Contractors',e);}
}

// -- EVALUATION ----------------------------------------------------------------
const CEV_CRITERIA=[
  {field:'score_hse_compliance',label:'HSE compliance & adherence to site rules'},
  {field:'score_ppe_usage',label:'Correct use of PPE at all times'},
  {field:'score_housekeeping',label:'Housekeeping and waste management'},
  {field:'score_toolbox_talks',label:'Participation in toolbox talks & briefings'},
  {field:'score_incident_reporting',label:'Incident reporting and near miss awareness'},
  {field:'score_quality_work',label:'Quality and standard of work'},
  {field:'score_communication',label:'Communication and cooperation'},
  {field:'score_punctuality',label:'Punctuality and adherence to schedule'}
];

function cevBuildScores(){
  var el=document.getElementById('cev-scores');if(!el)return;
  var h='';
  CEV_CRITERIA.forEach(function(c){
    h+='<div style="display:flex;align-items:center;padding:8px 12px;border-bottom:1px solid #f5f5f5">'
      +'<div style="flex:1;font-size:12px;font-weight:500">'+escH(c.label)+'</div>'
      +'<div style="display:flex;gap:4px">';
    for(var i=1;i<=5;i++){
      var col=i<=2?'#E24B4A':i===3?'#EF9F27':'#1D9E75';
      h+='<button class="cev-score-btn" data-field="'+c.field+'" data-val="'+i+'" '
        +'style="width:32px;height:32px;border-radius:6px;border:1px solid var(--border);background:#f9fafb;cursor:pointer;font-size:12px;font-weight:700;transition:all .15s" '
        +'type="button" aria-label="'+escH(c.label)+' score '+i+'">'+i+'</button>';
    }
    h+='</div></div>';
  });
  el.innerHTML=h;
  el.querySelectorAll('.cev-score-btn').forEach(function(btn){
    btn.addEventListener('click',function(){cevSetScore(btn.dataset.field,parseInt(btn.dataset.val));});
  });
  cevCalcTotal();
}

function cevSetScore(field, val){
  // Update visual
  document.querySelectorAll('[data-field="'+field+'"]').forEach(function(btn){
    var bval=parseInt(btn.getAttribute('data-val'));
    var active=bval<=val;
    var col=val<=2?'#E24B4A':val===3?'#EF9F27':'#1D9E75';
    btn.style.background=active?col:'#f9fafb';
    btn.style.color=active?'#fff':'#333';
    btn.style.borderColor=active?col:'var(--border)';
  });
  var btn=document.querySelector('[data-field="'+field+'"][data-val="'+val+'"]');
  if(btn)btn.setAttribute('data-selected',val);
  // Store in hidden input
  var inp=document.getElementById('cev-score-'+field);
  if(!inp){inp=document.createElement('input');inp.type='hidden';inp.id='cev-score-'+field;document.getElementById('cev-scores').appendChild(inp);}
  inp.value=val;
  cevCalcTotal();
}

var CEV_CONDITIONAL_PREFIX='[YES WITH CONDITIONS]';
function cevRecommendationValue(x){
  if(x&&x.recommend_future_use===false)return 'false';
  return String(x?.recommendation_notes||'').trim().indexOf(CEV_CONDITIONAL_PREFIX)===0?'conditional':'true';
}
function cevRecommendationNotes(value,notes){
  notes=String(notes||'').replace(/^\[YES WITH CONDITIONS\]\s*/,'').trim();
  return value==='conditional'?[CEV_CONDITIONAL_PREFIX,notes].filter(Boolean).join('\n'):notes||null;
}
function cevRecommendationLabel(x){
  var value=cevRecommendationValue(x);
  if(value==='conditional')return '<span style="color:#9e5c00;font-weight:700">Yes with conditions</span>';
  return value==='true'?'<span style="color:var(--green);font-weight:700">Yes</span>':'<span style="color:var(--red)">No</span>';
}

function cevCalcTotal(){
  var total=0;var count=0;
  CEV_CRITERIA.forEach(function(c){
    var inp=document.getElementById('cev-score-'+c.field);
    if(inp&&inp.value){total+=parseInt(inp.value);count++;}
  });
  var el=document.getElementById('cev-total-score');if(el)el.textContent=total||'-';
  var badge=document.getElementById('cev-rating-badge');
  if(badge&&total>0){
    var maxScore=CEV_CRITERIA.length*5;
    var pct=total/maxScore;
    var rating=pct>=0.9?'excellent':pct>=0.7?'good':pct>=0.5?'satisfactory':pct>=0.3?'poor':'unacceptable';
    var rcfg={excellent:['#EAF3DE','#3B6D11','Excellent'],good:['#E6F1FB','#185FA5','Good'],satisfactory:['#FEF9EC','#854F0B','Satisfactory'],poor:['#FEF6E7','#C2410C','Poor'],unacceptable:['#FCEBEB','#A32D2D','Unacceptable']};
    var rc=rcfg[rating];
    badge.style.background=rc[0];badge.style.color=rc[1];badge.textContent=rc[2];
    badge.setAttribute('data-rating',rating);
  }
}

async function cevLoad(){
  var el=document.getElementById('con-ev-list');if(!el)return;
  el.innerHTML='<div class="loading-msg">Loading...</div>';
  try{
    var d=await api('/contractor_evaluations?select=*,contractors(contractor_name)'+cf()+'&order=evaluation_date.desc');
    conEvalData=d||[];
    if(!d||!d.length){
      if(el)el.innerHTML='<div style="text-align:center;padding:40px;color:var(--text2)">No evaluations yet.'+(isMgr()?' <button class="btn btn-primary btn-sm" data-auris-generated-onclick="g0148"><i class="ti ti-plus"></i>New evaluation</button>':'')+'</div>';
      return;
    }
    var h='<div class="table-scroll"><table class="data-table" style="min-width:900px"><thead><tr>'
      +'<th>Contractor</th>'
      +'<th>Date</th>'
      +'<th>Work</th>'
      +'<th>Score</th>'
      +'<th>Rating</th>'
      +'<th>Recommend</th>'
      +'<th style="width:80px"></th>'
      +'</tr></thead><tbody>';
    d.forEach(function(x,i){
      var bg=i%2===0?'#fff':'#f9fafb';
      var dt=x.evaluation_date?new Date(x.evaluation_date).toLocaleDateString('en-GB'):'-';
      var ratingCfg={excellent:['#EAF3DE','#3B6D11'],good:['#E6F1FB','#185FA5'],satisfactory:['#FEF9EC','#854F0B'],poor:['#FEF6E7','#C2410C'],unacceptable:['#FCEBEB','#A32D2D']};
      var rc=ratingCfg[x.overall_rating||'satisfactory']||ratingCfg.satisfactory;
      h+='<tr style="border-bottom:1px solid #f0f0f0;background:'+bg+'">'
        +'<td style="padding:9px 14px;font-weight:600">'+escH(x.contractors?.contractor_name||'-')+'</td>'
        +'<td style="padding:9px 10px">'+dt+'</td>'
        +'<td style="padding:9px 10px;font-size:11px">'+escH((x.work_description||'-').substring(0,50))+'</td>'
        +'<td style="padding:9px 10px;text-align:center;font-weight:800;color:'+rc[1]+'">'+( x.total_score||'-')+'</td>'
        +'<td style="padding:9px 10px"><span style="background:'+rc[0]+';color:'+rc[1]+';padding:2px 9px;border-radius:99px;font-size:11px;font-weight:700;text-transform:capitalize">'+( x.overall_rating||'-')+'</span></td>'
        +'<td style="padding:9px 10px;text-align:center">'+cevRecommendationLabel(x)+'</td>'
        +'<td style="padding:9px 10px"><div style="display:flex;gap:4px">'
        +'<button class="btn btn-sm" data-id="'+x.id+'" data-auris-generated-onclick="g0149"><i class="ti ti-edit"></i></button>'
        +(isMgr()?'<button class="btn btn-sm" style="color:var(--red)" data-id="'+x.id+'" data-auris-generated-onclick="g0150"><i class="ti ti-trash"></i></button>':'')
        +'</div></td></tr>';
    });
    h+='</tbody></table></div>';
    if(el)el.innerHTML=h;
  }catch(e){el.innerHTML=registerErrorHtml('register',e.message);}
}

function cevShowForm(){
  ['con-view-register','con-view-score','con-view-preassess','con-view-eval','con-view-atw','con-view-incidents'].forEach(function(id){var el=document.getElementById(id);if(el)el.style.display='none';});
  document.getElementById('cev-form').style.display='block';
  cevBuildScores();
}
function cevFormBack(){
  document.getElementById('cev-form').style.display='none';
  document.getElementById('con-view-eval').style.display='block';
  document.querySelectorAll('[id^="con-tab-"]').forEach(function(t){t.classList.remove('active');});
  var tab=document.getElementById('con-tab-eval');if(tab)tab.classList.add('active');
  cevLoad();
}

function cevNew(){
  cevEditingId=null;
  document.getElementById('cev-form3title').textContent='New Evaluation';
  var conSel=document.getElementById('cevf-contractor');
  if(conSel){conSel.innerHTML='<option value="">Select contractor...</option>';conAllData.forEach(function(c){var o=document.createElement('option');o.value=c.id;o.textContent=c.contractor_name;conSel.appendChild(o);});}
  var dt=document.getElementById('cevf-date');if(dt)dt.value=new Date().toISOString().slice(0,10);
  var ev=document.getElementById('cevf-evaluator');if(ev)ev.value=prof?.full_name||'';
  ['cevf-work-desc','cevf-positive','cevf-improve','cevf-incident-details','cevf-rec-notes'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  ['cevf-start','cevf-end'].forEach(function(id){var el=document.getElementById(id);if(el)el.value='';});
  var inc=document.getElementById('cevf-incidents');if(inc)inc.value='0';
  var rec=document.getElementById('cevf-recommend');if(rec)rec.value='true';
  cevShowForm();
}

async function cevEdit(id){
  var x=conEvalData.find(function(r){return r.id===id;});if(!x)return;
  cevEditingId=id;
  document.getElementById('cev-form3title').textContent='Edit Evaluation';
  var conSel=document.getElementById('cevf-contractor');
  if(conSel){conSel.innerHTML='<option value="">Select contractor...</option>';conAllData.forEach(function(c){var o=document.createElement('option');o.value=c.id;o.textContent=c.contractor_name;conSel.appendChild(o);});conSel.value=x.contractor_id||'';}
  var flds={'cevf-work-desc':'work_description','cevf-evaluator':'evaluated_by','cevf-positive':'positive_observations','cevf-improve':'areas_improvement','cevf-incident-details':'incident_details'};
  Object.entries(flds).forEach(function(e){var el=document.getElementById(e[0]);if(el)el.value=x[e[1]]||'';});
  var notes=document.getElementById('cevf-rec-notes');if(notes)notes.value=String(x.recommendation_notes||'').replace(/^\[YES WITH CONDITIONS\]\s*/,'');
  var dt=document.getElementById('cevf-date');if(dt)dt.value=x.evaluation_date||'';
  var st=document.getElementById('cevf-start');if(st)st.value=x.work_period_start||'';
  var en=document.getElementById('cevf-end');if(en)en.value=x.work_period_end||'';
  var inc=document.getElementById('cevf-incidents');if(inc)inc.value=x.incidents_during_work||0;
  var rec=document.getElementById('cevf-recommend');if(rec)rec.value=cevRecommendationValue(x);
  cevShowForm();
  setTimeout(function(){
    CEV_CRITERIA.forEach(function(c){if(x[c.field])cevSetScore(c.field,x[c.field]);});
  },100);
}

async function cevSave(){
  var conId=document.getElementById('cevf-contractor')?.value;
  if(!conId){toast('Please select a contractor',false);return;}
  var g=function(id){var el=document.getElementById(id);return el?el.value||null:null;};
  var recommendation=document.getElementById('cevf-recommend')?.value||'true';
  var body={company_id:ccid(),contractor_id:conId,evaluation_date:g('cevf-date'),evaluated_by:g('cevf-evaluator'),work_description:g('cevf-work-desc'),work_period_start:g('cevf-start'),work_period_end:g('cevf-end'),incidents_during_work:parseInt(g('cevf-incidents'))||0,incident_details:g('cevf-incident-details'),positive_observations:g('cevf-positive'),areas_improvement:g('cevf-improve'),recommendation_notes:cevRecommendationNotes(recommendation,g('cevf-rec-notes')),recommend_future_use:recommendation!=='false',updated_at:new Date().toISOString()};
  var total=0;
  CEV_CRITERIA.forEach(function(c){var inp=document.getElementById('cev-score-'+c.field);var v=inp?parseInt(inp.value)||0:0;body[c.field]=v||null;total+=v;});
  body.total_score=total;
  var maxScore=CEV_CRITERIA.length*5;var pct=total/maxScore;
  body.overall_rating=pct>=0.9?'excellent':pct>=0.7?'good':pct>=0.5?'satisfactory':pct>=0.3?'poor':'unacceptable';
  try{
    if(cevEditingId){await api('/contractor_evaluations?id=eq.'+cevEditingId,{m:'PATCH',p:'return=minimal',b:body});toast('Evaluation updated!');}
    else{body.created_by=prof?.id;await api('/contractor_evaluations',{m:'POST',p:'return=minimal',b:body});toast('Evaluation saved!');}
    cevFormBack();
  }catch(e){toastActionError('Save contractor evaluation','Contractors',e);console.error(e);}
}
async function cevDeleteRow(id){
  if(!(await appConfirmDelete('contractor evaluation')))return;
  try{await api('/contractor_evaluations?id=eq.'+id,{m:'DELETE'});conEvalData=conEvalData.filter(x=>x.id!==id);toast('Deleted!');cevLoad();}
  catch(e){toastActionError('Delete contractor evaluation','Contractors',e);}
}
