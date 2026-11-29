/* Minutes retain their recorded decisions; live workflow status comes only
 * from an exact, company-scoped Master Action. This helper never writes. */
(function(root){
'use strict';
var statuses=['open','in_progress','overdue','pending_verification','pending_closure','closed','cancelled'];
function text(value){return value==null?'':String(value).trim();}
function copy(value){return JSON.parse(JSON.stringify(value));}
function date(value){return text(value).slice(0,10);}
function recommendations(value){
  for(var n=0;typeof value==='string'&&n<3;n++){
    if(!value.trim())return [];
    try{value=JSON.parse(value);}catch(_){throw Error('The saved minutes recommendations could not be read. Their original content is unchanged.');}
  }
  if(value==null)return [];
  if(!Array.isArray(value)||value.length>1000)throw Error('The saved minutes recommendations are unavailable or exceed the supported report size.');
  return copy(value.filter(function(row){return row&&row._kind!=='mom_meta'&&row._kind!=='__meta'&&!Object.prototype.hasOwnProperty.call(row,'__meta');}));
}
function exactMeeting(meeting,current){
  if(!meeting||!text(meeting.id)||!text(meeting.company_id)||(current&&text(meeting.company_id)!==current.companyId))throw Error('These minutes are unavailable in the selected company.');
  return {id:text(meeting.id),companyId:text(meeting.company_id),recommendations:recommendations(meeting.recommendations)};
}
function matchingLegacy(row,action){
  return !text(action.meeting_recommendation_key)&&!!text(row.desc)
    &&text(action.description)===text(row.desc)
    &&text(action.assigned_to_name||action.responsible)===text(row.resp)
    &&date(action.target_date)===date(row.date);
}
function project(meeting,inputActions){
  var saved=exactMeeting(meeting),rows=saved.recommendations;
  if(!Array.isArray(inputActions)||inputActions.length>1000)throw Error('The complete linked Master Action list could not be confirmed.');
  var actions=copy(inputActions);
  if(actions.some(function(action){return !action||!text(action.id)||text(action.company_id)!==saved.companyId||action.source_module!=='meeting'||text(action.source_id)!==saved.id||(action.source_type!=null&&action.source_type!=='meeting');}))throw Error('A linked Master Action response does not match these minutes and company.');
  var resolved=rows.map(function(row){
    var item={source:row,action_id:null,status:null,recorded_status:row.status==null?null:row.status,linked:false,issue:null},matches=[],id=text(row.action_id),key=text(row.key);
    if(typeof row!=='object'||Array.isArray(row)){item.issue='This saved recommendation is not a readable action record.';return item;}
    if(id){
      matches=actions.filter(function(action){return text(action.id)===id;});
      if(matches.length!==1){item.issue='The saved Master Action ID is missing or duplicated for these minutes. Its status is unverified.';return item;}
      var byKey=key?actions.filter(function(action){return text(action.meeting_recommendation_key)===key;}):[];
      if(key&&((text(matches[0].meeting_recommendation_key)&&text(matches[0].meeting_recommendation_key)!==key)||byKey.some(function(action){return text(action.id)!==id;})||byKey.length>1)){
        item.issue='The saved Master Action ID and recommendation key conflict. Review the exact link before using its status.';return item;
      }
    }else if(key){
      matches=actions.filter(function(action){return text(action.meeting_recommendation_key)===key;});
      if(matches.length!==1){item.issue='No unique Master Action matches this saved recommendation key. Its status is unverified.';return item;}
    }else{
      matches=actions.filter(function(action){return matchingLegacy(row,action);});
      if(matches.length!==1){item.issue='No unique legacy Master Action matches the saved description, owner and due date. Its status is unverified.';return item;}
    }
    item.action_id=text(matches[0].id);item.linked=true;
    if(statuses.includes(matches[0].status))item.status=matches[0].status;
    else item.issue='The linked Master Action has an unrecognized workflow status. Open its exact record for review.';
    return item;
  });
  var claims=new Map();resolved.forEach(function(item){if(item.linked)claims.set(item.action_id,(claims.get(item.action_id)||0)+1);});
  resolved.forEach(function(item){if(item.linked&&claims.get(item.action_id)>1){item.action_id=null;item.status=null;item.linked=false;item.issue='Multiple saved recommendations claim the same Master Action. Review their exact links before using its status.';}});
  return {recommendations:resolved,actions:actions};
}
async function load(meeting,options){
  options=options||{};
  if(typeof options.api!=='function'||typeof options.session!=='function'||typeof options.canRead!=='function')throw Error('Meeting action status services are unavailable. Reopen these minutes.');
  function context(){var value=options.session()||{},current={companyId:text(value.companyId),userId:text(value.userId),role:text(value.role)};if(!current.companyId||!current.userId||!current.role||options.canRead(current)!==true)throw Error('Master Action viewing access is required to check the current workflow status.');return current;}
  var captured=context(),saved=exactMeeting(meeting,captured);
  function guard(){var current=context();if(['companyId','userId','role'].some(function(key){return current[key]!==captured[key];}))throw Error('Company, account or access changed. Reopen these minutes to check action status.');}
  var query='/action_tracker?select=id,company_id,source_module,source_type,source_id,meeting_recommendation_key,action_ref,action_no,title,description,responsible,assigned_to_id,assigned_to_name,target_date,status,updated_at&company_id=eq.'+encodeURIComponent(saved.companyId)+'&source_module=eq.meeting&source_id=eq.'+encodeURIComponent(saved.id)+'&order=created_at.asc,id.asc';
  guard();var actions=await options.api(query+'&limit=1001');guard();
  // PostgREST can cap a request at 1,000 despite limit=1001. Probe the tail
  // before declaring a 1,000-row response complete.
  if(Array.isArray(actions)&&actions.length===1000){var tail=await options.api(query+'&offset=1000&limit=1');guard();if(!Array.isArray(tail)||tail.length)throw Error('The linked Master Action list is incomplete. No current statuses can be confirmed.');}
  var result=project({id:saved.id,company_id:saved.companyId,recommendations:saved.recommendations},actions);guard();result.context=copy(captured);return result;
}
root.AurisMeetingActions=Object.freeze({version:'1.0.0',load:load,project:project});
if(typeof module!=='undefined'&&module.exports)module.exports=root.AurisMeetingActions;
})(typeof window!=='undefined'?window:globalThis);
