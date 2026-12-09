(function(root){
'use strict';
function kind(error){var status=Number(error?.status),code=String(error?.code||''),text=String(error?.message||error||'');
 if(status===401||status===403||code==='42501'||/permission denied|not authori[sz]ed|access denied|JWT expired|session expired/i.test(text))return 'access';
 if(['42P01','42703','PGRST202','PGRST205'].includes(code)||/schema cache|does not exist|could not find.*(?:column|table|function)/i.test(text))return 'setup';
 if(/failed to fetch|network|offline|timed? out|load failed|connection/i.test(text)||status===0&&error?.name==='TypeError')return 'connection';
 return 'request';
}
function detail(error){return {kind:kind(error),status:Number(error?.status)||null,code:String(error?.code||'').slice(0,40)};}
function message(error,subject){var type=error?.kind||kind(error),reason={access:'Your access or session needs to be checked. Sign in again or contact an administrator.',setup:'This feature needs an administrator to check its setup.',connection:'Check your connection and retry.',request:'Retry this source. If the problem continues, contact an administrator.'};return (subject||'These records')+' could not be loaded. '+(reason[type]||reason.request);}
root.AurisSourceRecovery=Object.freeze({kind:kind,detail:detail,message:message});
})(typeof window!=='undefined'?window:globalThis);
