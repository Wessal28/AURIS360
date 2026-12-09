(function(root){
'use strict';
var steps=['Context','Observe','Discuss and respond','Review'];
function text(node,value){node.textContent=String(value==null?'':value);return node;}
function make(tag,className,value){var node=root.document.createElement(tag);if(className)node.className=className;if(value!=null)text(node,value);return node;}
function labelledValue(input){return input.tagName==='SELECT'?(input.selectedOptions[0]?.textContent||input.value):input.type==='checkbox'?(input.checked?'Yes':'No'):input.value;}
function reviewSnapshot(layout){
  var fields=Array.from(layout.querySelectorAll('.bbs-field')).map(function(field){var input=field.querySelector('input,select,textarea');return input?{label:field.querySelector('label')?.textContent||input.id,value:labelledValue(input)||'Not recorded'}:null;}).filter(Boolean);
  var responses=Array.from(layout.querySelectorAll('.bbs-check-row')).map(function(row){var chosen=row.querySelector('input[type="radio"]:checked');return {statement:row.dataset.statement||row.dataset.code,result:{safe:'Safe',at_risk:'At Risk',not_observed:'Not Observed',not_applicable:'Not Applicable'}[chosen?.value]||'Not Observed',comment:row.querySelector('textarea')?.value||'Not recorded'};});
  var barriers=Array.from(layout.querySelectorAll('.bbs-choice input[type="checkbox"]')).map(function(input){return {label:input.closest('label')?.textContent.trim()||input.id,value:input.checked?'Yes':'No'};});
  return {fields:fields,responses:responses,barriers:barriers};
}
function renderReview(panel,layout){
  panel.replaceChildren();var heading=make('h3','bbs-guide-heading','Review observation');heading.tabIndex=-1;panel.appendChild(heading);
  panel.appendChild(make('p','bbs-card-sub','Review every response and the privacy settings below. Existing submission checks still apply.'));
  var snapshot=reviewSnapshot(layout),list=make('dl','bbs-guide-review-fields');
  snapshot.fields.concat(snapshot.barriers).forEach(function(item){list.appendChild(text(make('dt'),item.label));list.appendChild(text(make('dd'),item.value));});panel.appendChild(list);
  var heading2=make('h4',null,'Checklist responses');panel.appendChild(heading2);
  var responses=make('ol','bbs-guide-review-responses');snapshot.responses.forEach(function(item){var li=make('li');li.appendChild(make('strong',null,item.statement));li.appendChild(make('span','bbs-guide-response',item.result));li.appendChild(make('p',null,item.comment));responses.appendChild(li);});panel.appendChild(responses);
}
function enhance(scope){
  var layout=scope?.querySelector('.bbs-observe-layout');if(!layout||layout.dataset.guideReady)return false;
  var content=layout.firstElementChild,sections=content?Array.from(content.children).filter(function(node){return node.tagName==='SECTION';}):[],privacy=layout.querySelector('aside');
  if(sections.length!==4||!privacy)return false;layout.dataset.guideReady='true';
  var guide=make('section','bbs-guide-controls'),mode=make('div','bbs-guide-mode'),label=make('span','bbs-card-sub','Form view'),full=make('button','bbs-btn compact','Full form'),guided=make('button','bbs-btn compact','Guided preview');
  full.type=guided.type='button';mode.appendChild(label);mode.appendChild(full);mode.appendChild(guided);guide.appendChild(mode);
  var note=make('p','bbs-card-sub','Optional design preview · your entered values stay in this form.'),nav=make('nav','bbs-guide-steps');nav.setAttribute('aria-label','Observation steps');
  var buttons=steps.map(function(name,index){var button=make('button','bbs-btn',String(index+1)+'. '+name);button.type='button';button.addEventListener('click',function(){setStep(index,true);});nav.appendChild(button);return button;});guide.appendChild(note);guide.appendChild(nav);
  var review=make('section','bbs-card bbs-guide-review');review.hidden=true;content.appendChild(review);
  var foot=make('div','bbs-guide-navigation'),previous=make('button','bbs-btn','Previous'),next=make('button','bbs-btn','Next');previous.type=next.type='button';foot.appendChild(previous);foot.appendChild(next);guide.appendChild(foot);
  layout.parentElement.insertBefore(guide,layout);var isGuided=false,current=0;
  sections.forEach(function(section,index){var heading=section.querySelector('.bbs-card-title');if(heading){heading.tabIndex=-1;heading.dataset.guideHeading=String(index);}});
  layout.querySelectorAll('.bbs-check-row').forEach(function(row){row.setAttribute('role','group');row.setAttribute('aria-label',row.dataset.statement||row.dataset.code);row.querySelector('textarea')?.setAttribute('aria-label','Objective comment — '+(row.dataset.statement||row.dataset.code));row.querySelectorAll('label').forEach(function(label,index){var radio=label.querySelector('input[type="radio"]');if(!radio)return;radio.setAttribute('aria-label',(row.dataset.statement||row.dataset.code)+' — '+['Safe','At Risk','Not Observed','Not Applicable'][index]);label.appendChild(make('span','bbs-guide-choice-label',['Safe','At Risk','Not Observed','Not Applicable'][index]));});});
  function setStep(index,focus){
    current=Math.max(0,Math.min(3,index));layout.classList.toggle('bbs-guided',isGuided);guide.classList.toggle('is-guided',isGuided);
    full.setAttribute('aria-pressed',String(!isGuided));guided.setAttribute('aria-pressed',String(isGuided));note.hidden=nav.hidden=foot.hidden=!isGuided;
    sections.forEach(function(section,i){section.hidden=isGuided&&(current===0?i!==0:current===1?i!==1:current===2?![2,3].includes(i):true);});
    privacy.hidden=isGuided&&current!==3;review.hidden=!isGuided||current!==3;
    buttons.forEach(function(button,i){if(current===i)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');});
    previous.disabled=current===0;next.disabled=current===3;
    if(isGuided&&current===3)renderReview(review,layout);
    if(focus){var target=current===3?review.querySelector('h3'):sections[current===2?2:current]?.querySelector('.bbs-card-title');target?.focus();}
  }
  full.addEventListener('click',function(){isGuided=false;setStep(current,false);full.focus();});
  guided.addEventListener('click',function(){isGuided=true;setStep(current,true);});
  previous.addEventListener('click',function(){setStep(current-1,true);});next.addEventListener('click',function(){setStep(current+1,true);});
  layout.addEventListener('change',function(){if(isGuided&&current===3)renderReview(review,layout);});
  layout._bbsRevealGuideField=function(id){
    var target=Array.from(layout.querySelectorAll('input,select,textarea')).find(function(input){return input.id===id;});if(!target)return false;
    var index=sections.findIndex(function(section){return section.contains(target);}),step=index===0?0:index===1?1:index>=2?2:3;
    if(isGuided)setStep(step,false);target.focus();return true;
  };
  setStep(0,false);return true;
}
function revealField(scope,id){return !!scope?.querySelector('.bbs-observe-layout')?._bbsRevealGuideField?.(id);}
root.AurisBbsGuide=Object.freeze({enhance:enhance,reviewSnapshot:reviewSnapshot,revealField:revealField});
})(typeof window!=='undefined'?window:globalThis);
