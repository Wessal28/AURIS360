(function(){
  'use strict';
  var pending=false,sectionSource=null;
  var reportApis={actions:'AurisActionPrint',chemical:'AurisChemicalPrint',tools:'AurisToolsPrint',fleet:'AurisFleetPrint',training:'AurisTrainingPrint'};
  function printContext(key){var p=typeof prof!=='undefined'?prof:window.prof;if(!p?.id||typeof ccid!=='function'||!ccid())throw Error('Sign in and select a company before preparing reports.');if(typeof canAccessPage==='function'&&!canAccessPage(key))throw Error('Your account cannot view this module.');return [String(p.id),String(ccid()),String(typeof activeRole==='function'?activeRole():p.role)].join('|');}
  async function openReports(key){
    var button=document.getElementById('auris-module-print'),capture;
    try{capture=printContext(key);if(!window.AurisModuleRegistry?.get(key))throw Error('Reports are unavailable for this module.');if(button?.disabled)return;if(button)button.disabled=true;
      await window.AurisModuleExtraction.prepare(key,{services:window.AurisPlatformServices});
      var page=document.querySelector('#app .page.active');if(capture!==printContext(key)||page?.id!=='page-'+key)throw Error('The module, company or account changed. Reopen print options.');
      if(key==='legal'||key==='meetings')return window.AurisModuleReports.open(key);
      if(key==='kpi'){if(typeof window.kpiPrint!=='function')throw Error('KPI print tools are unavailable. Reopen Objectives & KPIs.');return window.kpiPrint();}
      var api=reportApis[key]&&window[reportApis[key]];if(api)return api.open();
      if(window.AurisPrintCatalogue?.catalogue[key])return window.AurisPrintCatalogue.open(key);
      throw Error('Report tools could not load. Reopen this module and retry.');
    }catch(e){if(typeof toast==='function')toast(e.message||String(e),false);}finally{if(button)button.disabled=false;}
  }
  window.AurisPrintLauncher=Object.freeze({open:openReports});
  function visible(element){return !!element&&getComputedStyle(element).display!=='none'&&getComputedStyle(element).visibility!=='hidden';}
  function clean(value){return String(value||'').replace(/\s+/g,' ').trim();}
  function workspaceContext(page){
    if(page.id!=='page-risk')return null;
    var form=page.querySelector('#ra-form3view');
    if(!form||form.hidden||form.style.display==='none')return null;
    var selected=page.querySelector('[id^="ra-ftab-"].active'),labels={info:'Scope',hazards:'Hazards & controls',approval:'Review & approval',rams:'RAMS',revisions:'Revisions',assurance:'Assurance & links'};
    var tab=selected?.id.replace('ra-ftab-','')||'info';
    return {label:typeof raEditingId!=='undefined'&&raEditingId?'Assessment record':'New assessment',section:labels[tab]||clean(selected?.textContent)||'Scope'};
  }
  function sectionReady(source,page){
    var picker=source?.parentElement;
    return !!(source?.isConnected&&!source.disabled&&source.options.length&&source.closest('.page')===page&&!picker.hidden&&picker.parentElement?.getClientRects().length);
  }
  function sectionOptionsMatch(mirror,source){
    return mirror.options.length===source.options.length&&Array.from(source.options).every(function(option,index){
      var copy=mirror.options[index];
      return copy.value===option.value&&copy.textContent===option.textContent&&!!copy.disabled===!!option.disabled&&!!copy.hidden===!!option.hidden;
    });
  }
  function resetSection(mirror,wrap){
    sectionSource=null;
    if(mirror.dataset.workspaceLabel)delete mirror.dataset.workspaceLabel;
    if(!mirror.disabled)mirror.disabled=true;
    mirror.dataset.sourcePage='';
    if(mirror.options.length)mirror.replaceChildren();
    if(wrap&&!wrap.hidden)wrap.hidden=true;
  }
  function preparePage(pageId){
    var mirror=document.getElementById('auris-module-section');
    if(!mirror)return;
    if(mirror.dataset.sourcePage!==pageId)resetSection(mirror,document.getElementById('auris-module-section-wrap'));
    schedule();
  }
  window.AurisModuleHeader=Object.freeze({preparePage:preparePage,refresh:schedule});
  function update(){
    pending=false;
    var page=document.querySelector('#app .page.active'),title=document.getElementById('auris-module-name'),crumb=document.getElementById('auris-module-crumb');
    var mirror=document.getElementById('auris-module-section'),wrap=document.getElementById('auris-module-section-wrap');
    if(!mirror||!wrap)return;
    if(!page||!title||!crumb){resetSection(mirror,wrap);return;}
    var key=page.id.replace(/^page-/,''),heading=page.querySelector('.page-title'),module=typeof MODULES_DIR!=='undefined'&&MODULES_DIR.find(function(item){return item.k===key;}),name=key==='dashboard'?'Home':key==='kpi'?'Objectives & KPIs':clean(module&&module.l)||clean(heading&&heading.textContent)||clean(document.getElementById('mobile-page-title')?.textContent)||'Dashboard';
    var reportButton=document.getElementById('auris-module-print');if(reportButton){reportButton.dataset.module=key;var hidePrint=!window.AurisModuleRegistry?.get(key);if(reportButton.hidden!==hidePrint)reportButton.hidden=hidePrint;reportButton.title='Print preview and reports · '+name;}
    // The catalogue installs auditPrintCurrentView as the same inspection chooser.
    var reportAliases={inspection:'#audit-print-current-btn',fleet:'#fleet-print-btn',atex:'#atex-print-btn',people:'[data-auris-onclick="h1041"]'};
    var auditPrint=reportAliases[key]&&page.querySelector(reportAliases[key]);
    if(auditPrint){var duplicate=!!reportButton&&!reportButton.hidden;if(auditPrint.hidden!==duplicate)auditPrint.hidden=duplicate;}
    var addRequirement=key==='legal'&&page.querySelector('#lr-add-btn'),globalAdd=key==='legal'&&page.querySelector('#legal-new-btn');
    if(addRequirement){var sameCreate=!!page.querySelector('#legal-tab-register.active')&&globalAdd&&globalAdd.style.display!=='none';if(addRequirement.hidden!==!!sameCreate)addRequirement.hidden=!!sameCreate;}
    var context=workspaceContext(page),quick=document.getElementById('auris-module-quick-actions');
    if(quick){
      var hideQuick=key!=='risk'||!!context;if(quick.hidden!==hideQuick)quick.hidden=hideQuick;
      if(key==='risk'){
        var newButton=quick.querySelector('[data-risk-action="new"]');
        if(newButton){var hideNew=typeof isMgr==='function'&&!isMgr();if(newButton.hidden!==hideNew)newButton.hidden=hideNew;var importButton=quick.querySelector('[data-risk-action="import"]');if(importButton&&importButton.hidden!==hideNew)importButton.hidden=hideNew;}
      }
    }
    if(title.textContent!==name)title.textContent=name;
    if(heading&&!heading.classList.contains('auris-title-mirrored'))heading.classList.add('auris-title-mirrored');
    var kpiTitle=key==='kpi'&&page.querySelector('.kpi-x-title');if(kpiTitle&&!kpiTitle.classList.contains('auris-title-mirrored'))kpiTitle.classList.add('auris-title-mirrored');
    var source=Array.from(page.querySelectorAll('.auris-section-picker')).map(function(picker){return picker.querySelector('select');}).find(function(select){return sectionReady(select,page);});
    if(context){
      sectionSource=null;
      if(mirror.dataset.workspaceLabel!==context.label||mirror.options.length!==1||mirror.options[0].value!=='workspace'){var option=document.createElement('option');option.value='workspace';option.textContent=context.label;mirror.replaceChildren(option);mirror.dataset.workspaceLabel=context.label;}
      if(!mirror.disabled)mirror.disabled=true;
      mirror.dataset.sourcePage=page.id;
      if(wrap.hidden)wrap.hidden=false;
    }else if(source){
      if(mirror.dataset.workspaceLabel)delete mirror.dataset.workspaceLabel;
      sectionSource=source;
      var picker=source.parentElement;
      if(!picker.classList.contains('auris-section-mirrored'))picker.classList.add('auris-section-mirrored');
      if(!sectionOptionsMatch(mirror,source)){
        mirror.disabled=true;
        mirror.replaceChildren(...Array.from(source.options).map(function(option){
          var copy=document.createElement('option');copy.value=option.value;copy.textContent=option.textContent;copy.disabled=!!option.disabled;copy.hidden=!!option.hidden;return copy;
        }));
      }
      if(mirror.value!==source.value)mirror.value=source.value;
      mirror.dataset.sourcePage=page.id;
      if(wrap.hidden)wrap.hidden=false;
      if(mirror.disabled)mirror.disabled=false;
    }else{if(mirror.dataset.workspaceLabel)delete mirror.dataset.workspaceLabel;resetSection(mirror,wrap);}
    var section=context?.section||page.dataset.swmsEditorLabel||clean(source?.selectedOptions[0]?.textContent);
    var path=name==='Home'?'':' / '+name+(context?' / '+context.label:'')+(section?' / '+section:'');if(!window.AurisNavigationTrail?.render(crumb,{key:key,name:name,section:section,workspace:context?.label})&&crumb.textContent!==path)crumb.textContent=path;
    var company=document.getElementById('auris-global-company'),sidebarCompany=document.getElementById('sb-company');
    if(company&&sidebarCompany){var companyName=clean(sidebarCompany.textContent);if(company.textContent!==companyName)company.textContent=companyName;var hideCompany=visible(document.getElementById('sa-company-switcher'))||!companyName;if(company.hidden!==hideCompany)company.hidden=hideCompany;}
    var icon=page.querySelector('.page-title i'),symbol=document.querySelector('.auris-module-symbol i');
    if(symbol){var iconName=module&&module.i||icon&&Array.from(icon.classList).find(function(name){return name.indexOf('ti-')===0&&name!=='ti-'})||'ti-layout-dashboard';if(!symbol.classList.contains(iconName))symbol.className='ti '+iconName;}
  }
  function schedule(){if(pending)return;pending=true;requestAnimationFrame(update);}
  function start(){
    var mirror=document.getElementById('auris-module-section');if(!mirror)return;
    var bar=document.getElementById('auris-module-bar'),sectionWrap=document.getElementById('auris-module-section-wrap');
    if(bar&&sectionWrap&&!document.getElementById('auris-module-print')){var printButton=document.createElement('button');printButton.id='auris-module-print';printButton.type='button';printButton.className='btn auris-module-print';printButton.innerHTML='<i class="ti ti-printer" aria-hidden="true"></i><span>Print preview / reports</span>';printButton.addEventListener('click',function(){openReports(printButton.dataset.module);});bar.insertBefore(printButton,sectionWrap);}
    if(bar&&sectionWrap&&!document.getElementById('auris-module-quick-actions')){
      var quick=document.createElement('div');quick.id='auris-module-quick-actions';quick.className='auris-module-quick-actions';quick.hidden=true;
      quick.innerHTML='<button type="button" data-risk-action="refresh"><i class="ti ti-refresh"></i> Refresh</button><button type="button" data-risk-action="libraries"><i class="ti ti-books"></i> Risk Libraries</button><button type="button" class="primary" data-risk-action="new"><i class="ti ti-plus"></i> New RA</button><details class="auris-module-more"><summary>More</summary><div><button type="button" data-risk-action="print"><i class="ti ti-printer"></i> Print view</button><button type="button" data-risk-action="import"><i class="ti ti-file-import"></i> Import RA PDF</button></div></details>';
      bar.insertBefore(quick,sectionWrap);
      quick.addEventListener('click',function(event){var action=event.target.closest('[data-risk-action]')?.dataset.riskAction;if(!action)return;var page=document.getElementById('page-risk');if(!page?.classList.contains('active'))return;if(action==='print'&&typeof raPrintCurrentView==='function')return raPrintCurrentView();if(action==='import'&&typeof raImportExistingPDF==='function'&&(!(typeof isMgr==='function')||isMgr()))return raImportExistingPDF('baseline');var selector=action==='refresh'?'[data-layout-action="refresh"]':action==='libraries'?'[data-layout-command="libraries"]':'[data-layout-action="primary"]';var original=page.querySelector(selector);if(original){original.click();return;}if(action==='refresh'&&typeof loadRA==='function')loadRA();if(action==='libraries'&&typeof raShowLibrary==='function')raShowLibrary();if(action==='new'&&typeof raShowNewPanel==='function'&&(!(typeof isMgr==='function')||isMgr()))raShowNewPanel();});
    }
    var profileButton=document.getElementById('auris-profile-trigger'),profileMenu=document.getElementById('auris-profile-menu');
    function closeProfile(){if(!profileMenu)return;profileMenu.hidden=true;profileButton.setAttribute('aria-expanded','false');}
    document.getElementById('auris-home-link')?.addEventListener('click',function(){if(typeof showPage==='function')showPage('dashboard');});
    document.getElementById('auris-quick-create')?.addEventListener('click',function(){if(typeof mobileFieldReports==='function')mobileFieldReports();});
    profileButton?.addEventListener('click',function(){if(!profileMenu)return;profileMenu.querySelector('[data-auris-profile-action="rollout"]').hidden=!(typeof prof!=='undefined'&&prof&&prof.role==='sephs_admin');profileMenu.hidden=!profileMenu.hidden;profileButton.setAttribute('aria-expanded',String(!profileMenu.hidden));});
    profileMenu?.addEventListener('click',function(event){var action=event.target.closest('[data-auris-profile-action]')?.dataset.aurisProfileAction;if(!action)return;closeProfile();if(action==='profile')document.getElementById('sb-user')?.click();if(action==='apps')document.getElementById('modules-trigger')?.click();if(action==='rollout')document.getElementById('dev-mode-toggle')?.click();});
    document.addEventListener('click',function(event){if(profileMenu&&!profileMenu.hidden&&!event.target.closest('#auris-profile-menu,#auris-profile-trigger'))closeProfile();});
    document.addEventListener('keydown',function(event){if(event.key==='Escape')closeProfile();});
    mirror.addEventListener('change',function(){
      var page=document.querySelector('#app .page.active'),source=sectionSource;
      if(mirror.disabled||mirror.dataset.sourcePage!==page?.id||!sectionReady(source,page)||!sectionOptionsMatch(mirror,source)){
        schedule();
        return;
      }
      if(Array.from(source.options).some(function(option){return option.value===mirror.value&&!option.disabled&&!option.hidden;})){
        source.value=mirror.value;
        source.dispatchEvent(new Event('change',{bubbles:true}));
        if(sectionSource===source&&source.isConnected)mirror.value=source.value;
      }
      schedule();
    });
    new MutationObserver(function(){
      if(sectionSource){
        var page=document.querySelector('#app .page.active');
        if(mirror.dataset.sourcePage!==page?.id||!sectionSource.isConnected||sectionSource.disabled||!sectionOptionsMatch(mirror,sectionSource))resetSection(mirror,sectionWrap);
      }
      schedule();
    }).observe(document.getElementById('app'),{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','hidden','style','value','disabled']});
    schedule();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
