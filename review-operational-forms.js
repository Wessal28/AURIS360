(function(root){
  'use strict';
  if(root.AurisOperationalFormReview)return;
  var doc=root.document;
  function byId(id){return doc.getElementById(id);}
  function categorySummary(rows){
    var groups=new Map();
    rows.forEach(function(row){
      var name=row.dataset.category||'Other',group=groups.get(name)||{name:name,total:0,answered:0,notApplicable:0};
      var answer=row.querySelector('input[type="radio"]:checked');
      group.total++;if(answer)group.answered++;if(answer?.value==='na')group.notApplicable++;
      groups.set(name,group);
    });
    return Array.from(groups.values());
  }
  function inspectionCategories(){
    var body=byId('if-checklist');if(!body)return;
    var rows=Array.from(body.querySelectorAll('.audit-check-item'));
    if(!rows.length){byId('review-inspection-categories')?.remove();return;}
    var host=byId('review-inspection-categories');
    if(!host){
      host=doc.createElement('section');host.id='review-inspection-categories';host.className='review-form-navigation';
      var label=doc.createElement('label');label.textContent='Checklist category ';var select=doc.createElement('select');select.id='review-inspection-category';select.setAttribute('aria-label','Checklist category');label.appendChild(select);host.appendChild(label);
      var status=doc.createElement('p');status.id='review-inspection-progress';status.setAttribute('role','status');host.appendChild(status);
      body.closest('table').before(host);
      select.addEventListener('change',inspectionCategories);
      // Preserve the checklist's own collapse controls and all original input nodes.
      if(!body.dataset.reviewCategoryBound){body.dataset.reviewCategoryBound='1';body.addEventListener('click',function(event){if(event.target.closest('.audit-category-toggle'))inspectionCategories();});}
    }
    var picker=byId('review-inspection-category'),selected=picker.value||'',groups=categorySummary(rows);
    picker.replaceChildren();
    [['','All categories']].concat(groups.map(function(g){return [g.name,g.name+' · '+g.answered+'/'+g.total+' answered'];})).forEach(function(pair){var option=doc.createElement('option');option.value=pair[0];option.textContent=pair[1];picker.appendChild(option);});
    picker.value=groups.some(function(g){return g.name===selected;})?selected:'';
    var headings=Array.from(body.querySelectorAll('.audit-category-heading'));
    headings.forEach(function(heading){heading.hidden=!!picker.value&&(heading.dataset.category||'Other')!==picker.value;});
    rows.forEach(function(row){var heading=headings.find(function(h){return h.dataset.category===row.dataset.category;});row.hidden=!!picker.value&&(row.dataset.category||'Other')!==picker.value||heading?.querySelector('button')?.getAttribute('aria-expanded')==='false';});
    var scope=groups.filter(function(g){return !picker.value||g.name===picker.value;}),total=scope.reduce(function(n,g){return n+g.total;},0),answered=scope.reduce(function(n,g){return n+g.answered;},0),na=scope.reduce(function(n,g){return n+g.notApplicable;},0);
    byId('review-inspection-progress').textContent=answered+'/'+total+' answered · '+na+' marked N/A · '+(total-answered)+' unanswered. Completion is separate from score and review approval. Hidden categories remain in the record.';
  }
  function permitSections(){
    var form=byId('ptw-form3body');if(!form)return;
    var cards=Array.from(form.children).filter(function(node){return node.classList.contains('card')||node.id==='ptw-type-specific-form';});
    var host=byId('review-permit-sections');
    if(!host){host=doc.createElement('nav');host.id='review-permit-sections';host.className='review-form-navigation';host.setAttribute('aria-label','Permit sections');form.prepend(host);}
    host.replaceChildren();
    var note=doc.createElement('p');note.textContent='Jump to a section. Record controls, isolation, atmosphere and rescue arrangements where applicable. Work may start only after the existing checks and authorised approvals are satisfied.';host.appendChild(note);
    cards.forEach(function(card,index){var heading=card.querySelector('.card-title');if(!heading)return;var button=doc.createElement('button');button.type='button';button.className='btn btn-sm';button.textContent=(index+1)+'. '+heading.textContent.trim();button.addEventListener('click',function(){card.scrollIntoView({block:'start',behavior:'smooth'});heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});});host.appendChild(button);});
  }
  function after(name,fn){var original=root[name];if(typeof original!=='function')return;root[name]=function(){var value=original.apply(this,arguments);fn();return value;};}
  after('buildChecklist',inspectionCategories);after('updateScore',inspectionCategories);
  after('ptwBuildTypeForm',permitSections);after('ptwEditCurrent',permitSections);
  root.AurisOperationalFormReview=Object.freeze({categorySummary:categorySummary,inspectionCategories:inspectionCategories,permitSections:permitSections});
})(typeof window!=='undefined'?window:globalThis);
