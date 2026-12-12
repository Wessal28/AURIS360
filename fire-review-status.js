(function(root){
'use strict';
function calendar(value){var match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);if(!match)return null;var year=Number(match[1]),month=Number(match[2]),day=Number(match[3]),time=Date.UTC(year,month-1,day),date=new Date(time);return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?{iso:match[1]+'-'+match[2]+'-'+match[3],time:time,text:match[3]+'/'+match[2]+'/'+match[1]}:null;}
function dateText(value){return calendar(value)?.text||'Not recorded';}
function dateState(value,now){var date=calendar(value);if(!date)return {date:'',missing:true,expired:false,soon:false,days:null,label:'Not scheduled'};now=new Date(now||new Date());var today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()),days=Math.round((date.time-today)/86400000);return {date:date.iso,missing:false,expired:days<0,soon:days>=0&&days<=30,days:days,label:date.text};}
function describe(row,now){
 row=row||{};var stored=String(row.status||'valid').toLowerCase(),expiry=dateState(row.expiry_date,now),key=['archived','suspended'].includes(stored)?stored:expiry.expired?'expired':expiry.soon?'expiring_soon':expiry.missing?(['valid','pending_renewal','expired','expiring_soon'].includes(stored)?'not_assessed':stored):'valid';
 var validity={valid:'Valid',expiring_soon:'Expiring soon',expired:'Expired',suspended:'Suspended',archived:'Archived',not_assessed:'Expiry not recorded'}[key]||key.replace(/_/g,' '),pending=row.renewal_submitted===true||stored==='pending_renewal',amount=Math.abs(expiry.days),timing=expiry.missing?'Expiry not recorded':expiry.expired?'Expired '+amount+' '+(amount===1?'day':'days')+' ago':expiry.days===0?'Expires today':'Expires in '+amount+' '+(amount===1?'day':'days');
 return {key:key,validity:validity,display:key==='expired'?timing:validity,renewalPending:pending,renewal:pending?'Submitted / pending':'Not submitted',expiry:expiry,timing:timing,issueDate:dateText(row.issue_date),expiryDate:dateText(row.expiry_date),renewalDate:dateText(row.renewal_date)};
}
root.AurisFireStatus=Object.freeze({version:'1.0.0',dateState:dateState,dateText:dateText,describe:describe});
})(typeof window!=='undefined'?window:globalThis);
