(function(root){
'use strict';
if(typeof document==='undefined')return;
var clicks=[],toasts=[],id=Date.now()+'-'+Math.random().toString(36).slice(2);
function visible(value){var n=typeof value==='string'?document.getElementById(value):value;return !!n&&!!n.getClientRects().length&&getComputedStyle(n).display!=='none'&&getComputedStyle(n).visibility!=='hidden';}
document.addEventListener('click',function(e){var n=e.target.closest('button,a,summary,select');if(n)clicks.push({tag:n.tagName,id:n.id,text:n.textContent.trim().slice(0,160),at:new Date().toISOString()});},true);
new MutationObserver(function(){var n=document.getElementById('toast');if(n&&n.classList.contains('toast-err')&&visible(n)){var message=n.innerText;if(message&&toasts.at(-1)?.message!==message)toasts.push({message,at:new Date().toISOString()});}}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style']});
root.ActionLegalReviewQA=Object.freeze({documentId:id,visible:visible,clicks:clicks,errorToasts:toasts,snapshot:function(){var page=document.querySelector('.page.active');return {documentId:id,width:innerWidth,overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth,page:page?.id,section:document.getElementById('auris-module-section')?.value,navigation:root.AurisNavigationTrail?.diagnostics(),text:page?.innerText||'',surfaces:[...document.querySelectorAll('dialog,[role=dialog],.legx-drawer-bg,#map-form3view,#gap-form,#legal-req-form,#lca-form,#legal-chg-form,#cal-form')].filter(visible).map(n=>({id:n.id,role:n.getAttribute('role'),text:n.innerText.slice(0,2000)})),focus:document.activeElement?.outerHTML?.slice(0,1200),errorToasts:toasts.slice()};}});
})(typeof window!=='undefined'?window:globalThis);
