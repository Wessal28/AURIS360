/* Synthetic browser fixture. Real rendering, local-only read stubs, no write capability. */
window.prof={id:'audit-preview-user',full_name:'Preview observer',role:'hse_manager',company_id:'audit-preview-company'};
window.co={id:'audit-preview-company',name:'Audit preview company'};
window.ccid=function(){return 'audit-preview-company';};
window.activeRole=function(){return 'hse_manager';};
window.L={};window.previewRequests=[];
window.api=async function(path,options){
  if(options?.m&&options.m!=='GET')throw Error('Writes are disabled in the local preview');
  if(!/^\/(safety_observations|bbs_[a-z_]+)\?/.test(path))throw Error('Only the local BBS read fixture is available');
  window.previewRequests.push(path);
  if(path.startsWith('/bbs_programmes?'))return [{id:'training-programme',code:'PREVIEW',name:'Workshop training observation',status:'active'}];
  return [];
};
window.toast=function(message){document.getElementById('preview-status').textContent=message;};
window.addEventListener('DOMContentLoaded',function(){
  window.loadBbsObservations();
  requestAnimationFrame(function(){
    window.bbsSwitchTab('observe');
    var values={'bbs-o-programme':'training-programme','bbs-o-date':'2026-12-09','bbs-o-time':'09:30','bbs-o-location':'Workshop training bay','bbs-o-task':'Inspect a simulated maintenance bench','bbs-o-group':'Fictional maintenance team','bbs-o-positive':'The team paused before moving materials and confirmed access routes.','bbs-o-risk':'A trailing training cable crosses the mock access route.','bbs-o-barrier-note':'The temporary training layout did not include a cable crossing.','bbs-o-work-status':'paused','bbs-o-referral':'hazard','bbs-o-action':'The exercise was paused and the cable was moved clear of the route.','bbs-o-feedback-status':'given','bbs-o-feedback-method':'team_discussion','bbs-o-feedback':'Discussed checking temporary routes before resuming the exercise.','bbs-o-response':'The fictional team agreed to check the training layout.','bbs-o-next':'Review the route at the next practice setup.','bbs-o-mode':'confidential','bbs-o-severity':'moderate'};
    Object.entries(values).forEach(function(entry){document.getElementById(entry[0]).value=entry[1];});
    document.getElementById('bbs-barrier-5').checked=true;document.getElementById('bbs-o-facts').checked=true;
    document.querySelectorAll('.bbs-check-row').forEach(function(row,index){var result=index===6?'at_risk':index===3?'not_applicable':index===4?'not_observed':'safe';row.querySelector('input[value="'+result+'"]').checked=true;if(index===6)row.querySelector('textarea').value='Training cable found across the mock access route.';});
    // Keep production actions inert; the guide's native controls remain operational.
    document.querySelectorAll('[data-auris-module-onclick],[data-bbs-observe-back]').forEach(function(button){button.disabled=true;button.title='Not available in this local preview';});
    var modes=document.querySelector('.bbs-guide-mode').querySelectorAll('button');
    document.getElementById('preview-full').addEventListener('click',function(){modes[0].click();});
    document.getElementById('preview-guided').addEventListener('click',function(){modes[1].click();});
    if(new URLSearchParams(location.search).get('mode')==='guided')modes[1].click();
    document.body.dataset.previewReady='true';document.getElementById('preview-status').textContent='Ready · synthetic values loaded · save and submit disabled';
  });
});
