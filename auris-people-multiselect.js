(function(root){
'use strict';
if(root.AurisPeopleMultiSelect)return;
var doc=root.document,widgets=new Map(),labels={'pf-team':'Work team members','wsf-team':'Team members','tp-participants':'Planned participants','ps-team':'Inspection team members'};
function make(tag,cls,text){var node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
function locked(source,option){return !!(source.disabled||source.closest('fieldset[disabled]')||option?.disabled||option?.parentElement?.tagName==='OPTGROUP'&&option.parentElement.disabled);}
function enhance(source){
 if(!source||!source.multiple||widgets.has(source))return;
 var name=labels[source.id]||source.getAttribute('aria-label')||'People',host=make('fieldset','aps-widget'),legend=make('legend','aps-visually-hidden',name),searchLabel=make('label','aps-search-label','Search '+name.toLowerCase()),search=make('input','aps-search'),selected=make('div','aps-selected'),list=make('div','aps-options'),status=make('p','aps-status');
 search.type='search';search.id=source.id+'-people-search';search.placeholder='Type a name';search.autocomplete='off';searchLabel.htmlFor=search.id;list.id=source.id+'-people-options';list.setAttribute('role','group');list.setAttribute('aria-label',name);search.setAttribute('aria-controls',list.id);status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 host.append(legend,searchLabel,search,selected,list,status);source.after(host);source.classList.add('aps-native');source.setAttribute('aria-hidden','true');
 var rows=[],options=[],signature='';
 function notify(){source.dispatchEvent(new root.Event('input',{bubbles:true}));source.dispatchEvent(new root.Event('change',{bubbles:true}));}
 function filter(){var term=search.value.trim().toLocaleLowerCase(),shown=0;rows.forEach(function(row){row.label.hidden=!!term&&!row.name.toLocaleLowerCase().includes(term);if(!row.label.hidden)shown++;});return shown;}
 function sync(){
  var current=Array.from(source.options),next=JSON.stringify(current.map(function(option){return [option.value,option.textContent,!!option.disabled,!!option.parentElement?.disabled];}));
  if(signature!==next||current.some(function(option,i){return option!==options[i];})){signature=next;options=current;rows=[];list.replaceChildren();current.forEach(function(option){var label=make('label','aps-option'),check=make('input'),copy=make('span',null,option.textContent.trim());check.type='checkbox';label.append(check,copy);list.appendChild(label);var row={label:label,check:check,option:option,name:option.textContent.trim()};rows.push(row);check.addEventListener('change',function(){if(locked(source,option)||!Array.from(source.options).includes(option)){sync();return;}option.selected=check.checked;notify();});});}
  search.disabled=locked(source);selected.replaceChildren();var chosen=0;
  rows.forEach(function(row){var option=row.option;row.check.checked=!!option.selected;row.check.disabled=locked(source,option);if(!option.selected)return;chosen++;var button=make('button','aps-person',row.name+' ×');button.type='button';button.disabled=locked(source,option);button.setAttribute('aria-label','Remove '+row.name);button.addEventListener('click',function(){if(locked(source,option)||!Array.from(source.options).includes(option))return;option.selected=false;notify();search.focus();});selected.appendChild(button);});
  var shown=filter(),message=chosen+' selected · '+shown+' of '+rows.length+' shown'+(!rows.length?'. No people are available in this list.':'');if(status.textContent!==message)status.textContent=message;
 }
 search.addEventListener('input',function(){var shown=filter();status.textContent=Array.from(source.selectedOptions).length+' selected · '+shown+' of '+rows.length+' shown';});
 source.addEventListener('change',sync);source.addEventListener('input',sync);host.addEventListener('focusin',function(event){if(!event.target.closest('.aps-person'))sync();});source.addEventListener('invalid',function(event){event.preventDefault();search.focus();status.textContent=source.validationMessage||'Review the selected people before continuing.';});
 new root.MutationObserver(sync).observe(source,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled','selected','label','value']});
 widgets.set(source,{sync:sync,host:host,search:search});sync();
}
function refresh(){Object.keys(labels).forEach(function(id){enhance(doc.getElementById(id));});widgets.forEach(function(widget,source){if(source.isConnected)widget.sync();});}
function permitContext(){var page=doc.getElementById('page-permit'),form=doc.getElementById('ptw-form3view');if(page&&form)page.classList.toggle('aps-permit-form-open',!form.hidden&&root.getComputedStyle(form).display!=='none');}
function permitChoices(){
 var paths={hot_work:'M12 3C14 7 18 10 18 15a6 6 0 0 1-12 0c0-4 4-6 4-9 2 2 2 4 2 4',confined_space:'M5 21V3h14v18M5 21h14M15 12h1',excavation:'M15 3l3 3-10 10M5 14l5 5-4 2-3-3 2-4M15 3l-2 2 3 3 2-2',electrical_isolation:'M13 2L5 13h6l-1 9 9-13h-6l1-7',loto:'M5 10h14v11H5V10M8 10V6a4 4 0 0 1 8 0v4M12 14v3',work_at_height:'M7 2v20M17 2v20M7 6h10M7 11h10M7 16h10M7 21h10',lifting_operation:'M4 21h7M7 21V3l13 4H3M18 7v8M18 15v2a2 2 0 0 1-4 0',line_breaking:'M2 8h6v8H2M16 8h6v8h-6M8 5v14M16 5v14M10 12h4',radiation:'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4M12 8V3M8 14l-5 3M16 14l5 3M8 5l4 3 4-3M4 13l4 1-1 5M20 13l-4 1 1 5',chemical_handling:'M9 3h6M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 15h8'};
 doc.querySelectorAll('#ptw-type-selector .ptw-type-card').forEach(function(card){if(card.dataset.peopleChoiceReady)return;var path=paths[card.dataset.type],icon=card.firstElementChild;if(!path||!icon)return;icon.innerHTML='<svg class="aps-permit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';card.dataset.peopleChoiceReady='true';card.setAttribute('role','button');card.tabIndex=0;card.setAttribute('aria-label',card.lastElementChild.textContent.trim());card.addEventListener('keydown',function(event){if(event.key==='Enter'||event.key===' '){event.preventDefault();card.click();}});});
}
function init(){refresh();permitChoices();['ptw-form3view','ws-form','ws-form3view','tp-form','audit-prestart-form'].forEach(function(id){var form=doc.getElementById(id);if(form)new root.MutationObserver(function(){refresh();permitContext();}).observe(form,{attributes:true,attributeFilter:['style','hidden']});});var source=doc.getElementById('pf-team'),note=source&&Array.from(source.parentElement.children).find(function(node){return node.classList.contains('auris-ptw-s-34b3cf0d1f');});if(note)note.textContent='Select people without holding Ctrl. Use Additional team names for visitors or workers not yet in People.';permitContext();}
root.AurisPeopleMultiSelect=Object.freeze({enhance:enhance,refresh:refresh});
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(typeof window!=='undefined'?window:globalThis);
