(function(root){
'use strict';
// Optional presentation only. The existing fields, rows, collectors and save commands stay authoritative.
var compact=true,rowMode=true,pending=false;
function text(node){return String(node?.textContent||'').replace(/\s+/g,' ').trim();}
function control(row,selector){return row.querySelector(selector)?.value||'';}
function riskText(node){var score=node?.dataset?.score,level=node?.dataset?.level;return score?score+(level?' · '+level:''):text(node);}
function rowSummary(row){var owner=control(row,'.ra-action-by');return {task:control(row,'.ra-task-step'),category:row.querySelector('.ra-hcat')?control(row,'.ra-hcat'):null,hazard:control(row,'.ra-hazard'),controls:control(row,'.ra-controls'),additional:control(row,'.ra-further-controls'),initial:riskText(row.querySelector('.rl')),residual:riskText(row.querySelector('.r-rl')),owner:owner==='__external__'?control(row,'.ra-action-external'):owner,date:control(row,'.ra-target-date'),readOnly:!!row.querySelector('.ra-hazard')?.disabled};}
function element(tag,className,label){var node=document.createElement(tag);if(className)node.className=className;if(label!==undefined)node.textContent=label;return node;}
function disclosure(node,label,className){if(!node)return null;if(node.parentElement?.classList.contains(className))return node.parentElement;var details=element('details',className),summary=element('summary','',label);node.parentElement.insertBefore(details,node);details.appendChild(summary);details.appendChild(node);details.open=!compact;return details;}
function fullTable(body){return body.closest('table');}
function activeBody(form){return Array.from(form.querySelectorAll('#ra-task-body,#ra-baseline-body,#ra-hira-body')).find(function(body){return getComputedStyle(body.closest('[id$="-form"]')).display!=='none';});}
function renderRows(form){
 var body=activeBody(form),host=document.getElementById('rax-compact-rows'),tools=document.getElementById('rax-row-view-tools');if(tools)tools.hidden=!body;if(!body){if(host)host.hidden=true;return;}
 var table=fullTable(body);if(!host){host=element('section','rax-compact-rows');host.id='rax-compact-rows';host.setAttribute('aria-label','Hazard row summaries');table.parentElement.insertBefore(host,table);}
 if(host.parentElement!==table.parentElement)table.parentElement.insertBefore(host,table);
 host.hidden=!rowMode;table.classList.toggle('rax-full-table-hidden',rowMode);
 form.querySelectorAll('#ra-task-body,#ra-baseline-body,#ra-hira-body').forEach(function(other){if(other!==body)fullTable(other).classList.remove('rax-full-table-hidden');});
 if(!rowMode)return;
 var rows=Array.from(body.children),signature=JSON.stringify(rows.map(rowSummary));if(host.dataset.signature===signature&&host._rows?.every(function(row,i){return row===rows[i];}))return;
 var focused=host.contains(document.activeElement)?document.activeElement?.dataset?.raxRow:null;
 host.dataset.signature=signature;host._rows=rows;host.replaceChildren();
 if(!rows.length)host.appendChild(element('p','','No hazard rows yet. Use the existing Add row control to begin.'));
 rows.forEach(function(row,index){var value=rowSummary(row),card=element('article','rax-hazard-summary'),heading=element('h3','','Row '+(index+1)+' · '+(value.task||value.hazard||'New hazard'));
 card.appendChild(heading);if(value.task&&value.hazard)card.appendChild(element('p','','Hazard: '+value.hazard));
 if(value.category!==null)card.appendChild(element('p','','Hazard category: '+(value.category||'Choose category in Edit row')));
 card.appendChild(element('p','','Existing controls: '+(value.controls||'Not recorded')));card.appendChild(element('p','','Additional controls: '+(value.additional||'Not recorded')));
 card.appendChild(element('p','rax-summary-score','Initial: '+(value.initial||'Not assessed')+' · Residual: '+(value.residual||'Not assessed')));
 card.appendChild(element('p','','Owner: '+(value.owner||'Not assigned')+' · Target: '+(value.date||'Not recorded')));
 var edit=element('button','rax-btn primary','Edit row '+(index+1));edit.type='button';edit.dataset.raxRow=String(index);edit.disabled=!!row.querySelector('.ra-hazard')?.disabled;
 edit.addEventListener('click',function(){root.raxOpenHazardRow(row);});card.appendChild(edit);host.appendChild(card);
 });
 if(focused!=null)host.querySelector('[data-rax-row="'+focused+'"]')?.focus();
}
function refreshSummary(form){
 [['ra-severity-guidance','severity'],['ra-likelihood-guidance','likelihood']].forEach(function(pair){var node=document.getElementById(pair[0]);if(!node||!root.raCriterionLabels)return;var labels=root.raCriterionLabels(pair[1]),next=labels.map(function(label,index){return (index+1)+' · '+label;}).join('; ');if(node.textContent!==next)node.textContent=next;});
 var details=document.getElementById('rax-compact-completeness'),quality=document.getElementById('ra-quality-panel');if(!details||!quality)return;
 var status=document.getElementById('ra-status-sel'),state=document.getElementById('rax-compact-state'),revision=text(document.getElementById('ra-rev-badge')),stateText='Status: '+(text(status?.selectedOptions?.[0])||status?.value||'Draft')+(revision?' · '+revision:'');if(state&&state.textContent!==stateText)state.textContent=stateText;
 var pct=text(quality).match(/\b\d+%/),label='Recorded content '+(pct?pct[0]:'and required checks')+' · not approval readiness';if(details.firstElementChild.textContent!==label)details.firstElementChild.textContent=label;
 var matrix=document.getElementById('rax-compact-matrix'),labelNode=document.getElementById('ra-selected-matrix-label'),labelText=text(labelNode)||'Selected assessment matrix';if(matrix&&matrix.textContent!==labelText)matrix.textContent=labelText;
 var links=document.getElementById('rax-compact-missing');if(!links)return;
 var values=function(id){return document.getElementById(id)?.value?.trim();},missing=[];
 if(!values('ra-title')&&!values('ra-activity'))missing.push(['Title / activity','info','ra-title']);
 [['Assessor','ra-assessed-by'],['Assessment date','ra-date'],['Review date','ra-review-date']].forEach(function(item){if(!values(item[1]))missing.push([item[0],'info',item[1]]);});
 var body=activeBody(form)||document.getElementById('ra-dynamic-body'),rows=Array.from(body?.children||[]);if(!rows.length)missing.push(['Hazard rows','hazards']);
 else if(rows.some(function(row){return !control(row,'.rs')||!control(row,'.rop')||(row.querySelector('.r-rs')&&(!control(row,'.r-rs')||!control(row,'.r-rop')));}))missing.push(['Hazard scoring','hazards']);
 var signature=JSON.stringify(missing);if(links.dataset.signature===signature)return;links.dataset.signature=signature;links.replaceChildren();
 links.appendChild(element('span','','Jump to missing content: '));if(!missing.length)links.appendChild(element('span','','None in this checklist. Existing submission validation still applies.'));
 missing.forEach(function(item){var button=element('button','rax-btn compact',item[0]);button.type='button';button.addEventListener('click',function(){document.getElementById('ra-ftab-'+item[1])?.click();var target=document.getElementById(item[2]||'ra-ftab-'+item[1]);target?.focus();});links.appendChild(button);});
}
function setMode(form,value){compact=!!value;form.classList.toggle('rax-compact',compact);var toggle=document.getElementById('rax-compact-toggle');if(toggle){toggle.setAttribute('aria-pressed',String(compact));toggle.textContent=compact?'Expand workspace controls':'Use focused workspace';}
 form.querySelectorAll('.rax-compact-utilities,.rax-compact-workflow,.rax-compact-completeness,.rax-compact-guide,.rax-compact-hazard-help').forEach(function(details){details.open=!compact;});schedule();}
function mount(){
 var form=document.getElementById('ra-form3view');if(!form)return;
 if(!document.getElementById('rax-workspace-mode')){
  var bar=element('div','rax-workspace-mode');bar.id='rax-workspace-mode';bar.appendChild(element('span','','Assessment workspace'));
  var toggle=element('button','rax-btn','Expand workspace controls');toggle.id='rax-compact-toggle';toggle.type='button';toggle.setAttribute('aria-pressed',String(compact));toggle.addEventListener('click',function(){setMode(form,!compact);});bar.appendChild(toggle);form.prepend(bar);
  var utilities=form.querySelector('.auris-risk-library-tools');if(utilities)disclosure(utilities,'Matrix and template tools','rax-compact-utilities');
  var statusRow=document.getElementById('ra-status-sel')?.parentElement,workflow=disclosure(statusRow,'Workflow and approval controls','rax-compact-workflow');if(workflow){['ra-workflow-bar','ra-approval-route-note'].forEach(function(id){var node=document.getElementById(id);if(node)workflow.appendChild(node);});}
  var quality=document.getElementById('ra-quality-panel'),details=disclosure(quality,'Completeness and required checks','rax-compact-completeness');if(details){details.id='rax-compact-completeness';var missing=element('div','rax-compact-missing');missing.id='rax-compact-missing';details.appendChild(missing);}
  disclosure(document.getElementById('ra-form3guide'),'Section guidance','rax-compact-guide');
  var hazards=document.getElementById('ra-ftview-hazards');if(hazards){
   var helper=hazards.querySelector('.auris-risk-s-5019965c36');disclosure(helper,'Hazard assessment guidance','rax-compact-hazard-help');disclosure(hazards.querySelector('.auris-risk-s-820d11fc5f'),'Add from hazard library','rax-compact-hazard-help');
   var tools=element('div','rax-row-view-tools'),rowToggle=element('button','rax-btn',rowMode?'Use overview table':'Use focused hazard editor');tools.id='rax-row-view-tools';rowToggle.type='button';rowToggle.id='rax-row-mode';rowToggle.setAttribute('aria-pressed',String(rowMode));rowToggle.addEventListener('click',function(){rowMode=!rowMode;rowToggle.setAttribute('aria-pressed',String(rowMode));rowToggle.textContent=rowMode?'Use overview table':'Use focused hazard editor';schedule();});tools.appendChild(rowToggle);tools.appendChild(element('span','','Edit row changes this form only. Save the assessment to persist it. All values remain available in the overview table.'));hazards.prepend(tools);
  }
  var header=form.querySelector('.auris-risk-s-cfe6631fc0'),matrix=element('span','rax-compact-matrix');matrix.id='rax-compact-matrix';var matrixAnchor=form.querySelector('.rax-compact-utilities>summary')||header;matrixAnchor?.appendChild(matrix);
  var metadata=header?.querySelector('.auris-risk-s-bbe427626f'),state=element('span','rax-compact-state');state.id='rax-compact-state';state.setAttribute('aria-live','polite');metadata?.appendChild(state);
  setMode(form,compact);
  new MutationObserver(schedule).observe(form,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled','style']});form.addEventListener('input',schedule);form.addEventListener('change',schedule);
 }
 refreshSummary(form);renderRows(form);
}
function schedule(){if(pending)return;pending=true;requestAnimationFrame(function(){pending=false;mount();});}
root.AurisRiskCompact=Object.freeze({refresh:schedule,rowSummary:rowSummary});
schedule();
})(window);
