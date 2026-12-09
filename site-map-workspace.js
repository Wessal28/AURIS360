(function(root){
  'use strict';
  if(root.AurisSiteMapWorkspace)return;
  var doc=root.document,preview=false,ui=null;
  function byId(id){return doc?.getElementById(id);}
  function currentImage(){return byId('sitemap-canvas')?.querySelector('[data-sitemap-canvas] img');}
  function ready(){var image=currentImage();return !!(image&&image.isConnected&&image.complete&&image.naturalWidth>0&&image.closest('[data-sitemap-canvas]')?.dataset.imageState==='ready');}
  function positionControls(){
    var page=byId('page-sitemap');
    page?.querySelectorAll('[data-auris-onclick="h1231"],.sm-position-record').forEach(function(button){button.disabled=!ready();button.title=ready()?'Position on the loaded plan':'Load the plan image before positioning';});
  }
  function message(state){return state==='failed'?'Plan image unavailable. Saved positions are retained. Use the locations list to view records. Retry the image, or ask an administrator to check its storage path and access.':state==='loading'?'Loading plan image. Positions will appear when the image is ready.':'No plan image is available. Locations and linked records remain accessible in the list.';}
  function imageState(image,state){
    var host=byId('sitemap-canvas'),canvas=host?.querySelector('[data-sitemap-canvas]');
    if(!canvas||(image&&(currentImage()!==image||!image.isConnected)))return;
    canvas.dataset.imageState=state;
    canvas.setAttribute('aria-busy',String(state==='loading'));
    var panel=host.querySelector('.sm-image-state');
    if(!panel){panel=doc.createElement('div');panel.className='sm-image-state';panel.setAttribute('role','status');canvas.before(panel);}
    panel.hidden=state==='ready';panel.replaceChildren();
    if(state!=='ready'){
      var text=doc.createElement('p');text.textContent=message(state);panel.appendChild(text);
      if(state==='failed'){
        var retry=doc.createElement('button');retry.type='button';retry.className='btn btn-sm';retry.textContent='Retry plan image';
        retry.addEventListener('click',function(){
          if(currentImage()!==image||!image.isConnected)return;
          // Keep embedded data and signed query strings byte-for-byte intact.
          var source=image.getAttribute('src');imageState(image,'loading');image.removeAttribute('src');image.setAttribute('src',source);
        });panel.appendChild(retry);
      }
    }
    positionControls();
  }
  function watchImage(){
    var host=byId('sitemap-canvas'),image=currentImage();if(!host)return;
    if(!image){imageState(null,'missing');return;}
    image.addEventListener('load',function(){imageState(image,image.naturalWidth>0?'ready':'failed');});
    image.addEventListener('error',function(){imageState(image,'failed');});
    imageState(image,image.complete?(image.naturalWidth>0?'ready':'failed'):'loading');
  }
  function guarded(fn){return function(){if(!ready()){root.toast?.('Load the plan image before positioning. Saved positions have not changed.',false);return;}return fn.apply(this,arguments);};}
  var render=root.smRenderCanvas,select=root.smSelectSite;
  root.smPlanImageFailed=function(event){imageState(event?.currentTarget||currentImage(),'failed');};
  if(render)root.smRenderCanvas=function(){var result=render.apply(this,arguments);watchImage();sync();return result;};
  if(select)root.smSelectSite=function(){var opener=doc?.activeElement,result=select.apply(this,arguments);positionControls();if(ui&&preview&&arguments[1]!==false){ui.opener=opener;ui.details.hidden=false;}return result;};
  ['smPositionSelectedSite','smPositionRecord'].forEach(function(name){if(root[name])root[name]=guarded(root[name]);});
  if(root.smCanvasClick){var click=root.smCanvasClick;root.smCanvasClick=function(){if(!ready())return;return click.apply(this,arguments);};}
  function details(label,className){var node=doc.createElement('details');node.className=className;var summary=doc.createElement('summary');summary.textContent=label;node.appendChild(summary);return node;}
  function move(node,parent){var anchor=doc.createComment('site-map original position');node.before(anchor);parent.appendChild(node);return {node:node,anchor:anchor};}
  function restore(item){item.anchor.replaceWith(item.node);}
  function init(){
    var page=byId('page-sitemap');if(!page||ui)return;
    var list=byId('sitemap-site-list')?.closest('.card'),canvas=byId('sitemap-canvas')?.closest('.card'),plans=byId('sitemap-plan-list')?.closest('.card'),selected=byId('sitemap-selected-card'),summary=byId('sitemap-summary');
    if(!list||!canvas||!plans||!selected)return;
    var toggle=doc.createElement('button');toggle.type='button';toggle.className='btn btn-sm sm-preview-toggle';toggle.textContent='Preview map-first layout';toggle.setAttribute('aria-pressed','false');
    var tools=doc.createElement('div');tools.className='sm-workspace-tools';tools.hidden=true;
    var label=doc.createElement('label');label.textContent='Current plan';var picker=doc.createElement('select');picker.setAttribute('aria-label','Current site map plan');label.appendChild(picker);tools.appendChild(label);
    var layers=details('Layers','sm-workspace-layers'),manage=details('Manage plans','sm-workspace-manage'),metrics=details('Map summary','sm-workspace-metrics');tools.append(layers,manage,metrics);
    var grid=doc.createElement('div');grid.className='sm-workspace-grid';grid.hidden=true;
    var close=doc.createElement('button');close.type='button';close.className='btn btn-sm sm-workspace-close';close.textContent='Close location details';close.addEventListener('click',function(){selected.hidden=true;(ui.opener?.isConnected?ui.opener:list.querySelector('button'))?.focus();});selected.prepend(close);close.hidden=true;
    var layerIds=['sitemap-event-toggle','sitemap-risk-toggle','sitemap-atex-toggle','sitemap-overdue-toggle','sitemap-failed-toggle'];
    var layerNodes=layerIds.map(byId).filter(Boolean);var legend=canvas.querySelector('.auris-site-map-s-a8697912d2');if(legend)layerNodes.push(legend);
    page.querySelector('.page-header')?.after(toggle,tools,grid);
    var search=byId('sitemap-search');if(search&&!search.getAttribute('aria-label'))search.setAttribute('aria-label','Search site, area or code');
    ui={page:page,toggle:toggle,tools:tools,picker:picker,layers:layers,manage:manage,metrics:metrics,grid:grid,list:list,canvas:canvas,plans:plans,details:selected,summary:summary,layerNodes:layerNodes,moved:[],close:close};
    picker.addEventListener('change',function(){root.smOpenPlan?.(picker.value);});
    toggle.addEventListener('click',function(){setPreview(!preview);});
    sync();
  }
  function setPreview(on){
    if(!ui)return;preview=!!on;ui.page.classList.toggle('sm-workspace-preview',preview);ui.toggle.setAttribute('aria-pressed',String(preview));ui.toggle.textContent=preview?'Use standard map layout':'Preview map-first layout';
    ui.tools.hidden=!preview;ui.grid.hidden=!preview;ui.close.hidden=!preview;
    if(preview){
      ui.moved=[move(ui.list,ui.grid),move(ui.canvas,ui.grid),move(ui.details,ui.grid),move(ui.plans,ui.manage),move(ui.summary,ui.metrics)].concat(ui.layerNodes.map(function(node){return move(node,ui.layers);}));
      ui.details.hidden=true;
    }else{ui.moved.forEach(restore);ui.moved=[];ui.details.hidden=false;}
    sync();
  }
  function sync(){
    init();if(!ui)return;
    var state=root.siteMapState||{},plans=state.plans||[],selected=String(state.layout?.id||'');
    var signature=JSON.stringify(plans.map(function(plan){return [plan.id,plan.title,!!plan.local_only];}));
    if(ui.picker.dataset.options!==signature){
      ui.picker.replaceChildren();plans.forEach(function(plan){var option=doc.createElement('option');option.value=plan.id;option.textContent=(plan.title||'Untitled plan')+(plan.local_only?' · Local draft':'');ui.picker.appendChild(option);});ui.picker.dataset.options=signature;
    }
    ui.picker.querySelectorAll('[data-unsaved-plan]').forEach(function(option){option.remove();});
    if(!plans.some(function(plan){return String(plan.id)===selected;})){var draft=doc.createElement('option');draft.value='';draft.dataset.unsavedPlan='true';draft.textContent=state.layout?.title||'Unsaved plan';ui.picker.insertBefore(draft,ui.picker.firstChild);}
    ui.picker.value=selected;
    [['sitemap-event-toggle','showEvents'],['sitemap-risk-toggle','showRisks'],['sitemap-atex-toggle','showAtex'],['sitemap-overdue-toggle','showOverdue'],['sitemap-failed-toggle','showFailed']].forEach(function(pair){byId(pair[0])?.setAttribute('aria-pressed',String(!!state[pair[1]]));});
  }
  root.AurisSiteMapWorkspace=Object.freeze({ready:ready,setPreview:setPreview,sync:sync});
  init();
})(typeof window!=='undefined'?window:globalThis);
