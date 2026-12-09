function enhanceRegisterFilters(){
  var toolbar=document.querySelector('#ims-view-register .ims-dash-toolbar');
  if(!toolbar||toolbar.dataset.responsiveFilters)return;
  toolbar.dataset.responsiveFilters='true';
  var definitions=[['ev-search','Search incidents',false],['ev-filter-type','Incident type',false],['ev-filter-severity','Severity',false],['ev-filter-status','Status',false],['ev-filter-site','Site',true],['ev-filter-department','Business unit',true],['ev-filter-range','Date range',true]];
  var more=document.createElement('details'),summary=document.createElement('summary'),extra=document.createElement('div'),active=document.createElement('p'),reset=document.createElement('button');
  more.className='imx-more-filters';summary.textContent='More filters';extra.className='imx-filter-grid';more.appendChild(summary);more.appendChild(extra);
  active.className='imx-active-filters';active.setAttribute('aria-live','polite');
  reset.type='button';reset.className='btn';reset.textContent='Reset filters';
  function update(){
    var selected=[],secondary=0;
    definitions.forEach(function(def){var control=document.getElementById(def[0]);if(!control)return;var value=control.value;if(!value||def[0]==='ev-filter-range'&&value==='all')return;var text=control.tagName==='SELECT'?control.selectedOptions[0]?.textContent:value;selected.push(def[1]+': '+text);if(def[2])secondary++;});
    summary.textContent='More filters'+(secondary?' ('+secondary+' active)':'');
    active.textContent=selected.length?'Active filters · '+selected.join(' · '):'No filters applied';
  }
  definitions.forEach(function(def){var control=document.getElementById(def[0]);if(!control||!toolbar.contains(control))return;var group=document.createElement('div'),label=document.createElement('label');group.className='imx-field';label.htmlFor=control.id;label.textContent=def[1];group.appendChild(label);group.appendChild(control);(def[2]?extra:toolbar).appendChild(group);control.addEventListener('input',update);control.addEventListener('change',update);});
  toolbar.appendChild(more);toolbar.appendChild(reset);toolbar.appendChild(active);
  // Site/business-unit options are rebuilt after register loads and company changes.
  if(typeof MutationObserver!=='undefined'){var observer=new MutationObserver(update);definitions.forEach(function(def){var control=document.getElementById(def[0]);if(control?.tagName==='SELECT')observer.observe(control,{childList:true,subtree:true});});}
  reset.addEventListener('click',function(){definitions.forEach(function(def){var control=document.getElementById(def[0]);if(control)control.value=def[0]==='ev-filter-range'?'all':'';});update();if(typeof imsLoadRegister==='function')imsLoadRegister();});
  update();
}

function imsLoadRegister(){document.getElementById('preview-result').textContent='Local filter change: '+Array.from(document.querySelectorAll('.ims-dash-toolbar input,.ims-dash-toolbar select')).map(el=>el.id+': '+(el.value||'All')).join(' · ');}
(async function(){const html=await(await fetch('../../index.html')).text(),parsed=new DOMParser().parseFromString(html,'text/html'),view=parsed.getElementById('ims-view-register');view.querySelector('#ims-register-list').textContent='Fictional incident results are omitted; use the controls to inspect wrapping, focus and retained filter values.';view.querySelectorAll('[data-auris-onclick]').forEach(el=>el.disabled=true);view.querySelectorAll('input,select').forEach(el=>el.addEventListener(el.tagName==='SELECT'?'change':'input',imsLoadRegister));document.getElementById('preview-register').appendChild(view);enhanceRegisterFilters();document.querySelector('.preview-primary').disabled=true;})();
