(function(root){
'use strict';
if(typeof window==='undefined'||typeof document==='undefined')return;
var documentId=String(Date.now())+'-'+Math.random().toString(36).slice(2),clicks=[];
function visible(id){var node=document.getElementById(id);return !!(node&&node.getClientRects().length&&!node.hidden&&getComputedStyle(node).visibility!=='hidden');}
document.addEventListener('click',function(event){var node=event.target.closest('button,summary,select,a');if(node)clicks.push({id:node.id,text:node.textContent.trim().slice(0,120),action:node.dataset.viewAction||'',row:node.dataset.viewRow||''});if(clicks.length>50)clicks.shift();},true);
root.FleetReviewQA=Object.freeze({documentId:documentId,visible:visible,clicks:clicks,snapshot:function(){return {documentId:documentId,width:innerWidth,overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth,page:document.querySelector('.page.active')?.id,section:document.getElementById('fleet-section-select')?.value,heading:document.getElementById('mobile-page-title')?.textContent,text:document.getElementById('page-fleet')?.innerText||'',surfaces:['fleet-detail-modal','fleet-inspection-modal','fleet-check-modal','fleet-vehicle-modal','fleet-service-modal','fleet-service-record-modal'].filter(visible),active:document.activeElement?.tagName==='BODY'?'<body>':document.activeElement?.outerHTML?.slice(0,1500),toast:document.getElementById('toast')?.outerHTML};}});
})(typeof window!=='undefined'?window:globalThis);
