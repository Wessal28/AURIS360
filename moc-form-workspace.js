(function(root){
  'use strict';
  if(root.AurisMocFormWorkspace)return;
  var document=root.document;
  var phases=[
    {key:'details',title:'Change details',fields:['moc-title','moc-reason','moc-current','moc-proposed']},
    {key:'impacts',title:'Impact screening',fields:[]},
    {key:'controls',title:'Controls before implementation',fields:['moc-risk-review','moc-pre-actions']},
    {key:'verification',title:'Post-change verification',fields:['moc-post-review']}
  ];
  function make(tag,className,text){
    var element=document.createElement(tag);
    if(className)element.className=className;
    if(text!==undefined)element.textContent=text;
    return element;
  }
  function groupViews(){
    var toolbar=document.querySelector('#moc-list .ave-toolbar');
    if(!toolbar||toolbar.dataset.mocOptionsReady)return;
    toolbar.dataset.mocOptionsReady='true';
    var secondary=make('details','moc-view-options');
    var summary=make('summary',null,'View options');
    var content=make('div','moc-view-options-body');
    var note=make('p',null,'Board grouping becomes available when View is set to Board. Saved views retain your selected columns, sorting and layout.');
    var mode=toolbar.querySelector('[data-view-mode]')?.closest('label');
    Array.from(toolbar.children).forEach(function(element){if(element!==mode)content.appendChild(element);});
    secondary.appendChild(summary);
    secondary.appendChild(note);
    secondary.appendChild(content);
    toolbar.appendChild(secondary);
  }
  function refresh(){
    var form=document.getElementById('moc-form-fields');
    if(!form)return;
    var entered=phases.filter(function(phase){
      if(phase.key==='impacts')return !!form.querySelector('.moc-impact:checked');
      return phase.fields.some(function(id){return String(document.getElementById(id)?.value||'').trim();});
    }).length;
    var progress=document.getElementById('moc-form-progress');
    if(progress)progress.textContent='Information entered in '+entered+' of '+phases.length+' sections. Review the stage prerequisites before changing the lifecycle stage.';
    if(typeof root.mocRefreshLifecycle==='function')root.mocRefreshLifecycle();
  }
  function mount(){
    var form=document.getElementById('moc-form-fields');
    if(!form||form.dataset.mocPhasesReady)return;
    form.dataset.mocPhasesReady='true';
    var navigation=make('nav','moc-form-phases');
    navigation.setAttribute('aria-label','Change request sections');
    var progress=make('p','moc-form-progress');
    progress.id='moc-form-progress';
    progress.setAttribute('role','status');
    progress.setAttribute('aria-live','polite');
    var sections=phases.map(function(phase,index){
      var section=make('section','moc-form-phase');
      section.id='moc-phase-'+phase.key;
      section.tabIndex=-1;
      var title=make('h3',null,(index+1)+'. '+phase.title);
      title.id=section.id+'-title';
      section.setAttribute('aria-labelledby',title.id);
      section.appendChild(title);
      var button=make('button','btn btn-sm',phase.title);
      button.type='button';
      button.addEventListener('click',function(){section.scrollIntoView({block:'start'});section.focus({preventScroll:true});});
      navigation.appendChild(button);
      return section;
    });
    Array.from(form.children).forEach(function(element){
      var index=element.querySelector('.moc-impact')?1:element.querySelector('#moc-risk-review')?2:element.querySelector('#moc-post-review')||element.id==='moc-connected-records'?3:0;
      sections[index].appendChild(element);
    });
    form.appendChild(navigation);
    form.appendChild(progress);
    sections.forEach(function(section){form.appendChild(section);});
    var help=make('p','moc-lifecycle-help');
    help.id='moc-lifecycle-help';
    help.setAttribute('role','status');
    document.getElementById('moc-status')?.parentElement.appendChild(help);
    form.addEventListener('input',refresh);
    form.addEventListener('change',refresh);
    form.addEventListener('focusin',function(event){if(event.target.id==='moc-status')refresh();});
    var view=document.getElementById('moc-form3view');
    if(view)new root.MutationObserver(refresh).observe(view,{attributes:true,attributeFilter:['style','hidden']});
    var list=document.getElementById('moc-list');
    if(list)new root.MutationObserver(groupViews).observe(list,{childList:true});
    groupViews();
    refresh();
  }
  root.AurisMocFormWorkspace=Object.freeze({mount:mount,refresh:refresh,groupViews:groupViews});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(typeof window!=='undefined'?window:globalThis);
