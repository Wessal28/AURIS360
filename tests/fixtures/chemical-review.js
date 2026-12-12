/* Observes the real frontend. Does not replace product, network or styling APIs. */
(function(){
 'use strict';if(typeof window==='undefined'||typeof document==='undefined')return;
 const qa={documentId:crypto.randomUUID(),clicks:[]};
 document.addEventListener('click',event=>{const n=event.target.closest('button,a,select');qa.clicks.push({id:n?.id,label:n?.textContent.trim().slice(0,100),handler:n?.getAttribute('data-auris-module-onclick'),trusted:event.isTrusted});},true);
 qa.visible=id=>{const n=document.getElementById(id);return !!(n&&n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden');};
 qa.snapshot=()=>{const page=document.getElementById('page-chemical'),drawer=document.querySelector('#ccu-drawer-bg.open [role="dialog"]');return {page:document.querySelector('.page.active')?.id,title:document.title,route:typeof AurisChemicalReportState==='function'?AurisChemicalReportState():null,width:innerWidth,overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth,active:{id:document.activeElement?.id,label:document.activeElement?.textContent.trim().slice(0,120),row:document.activeElement?.dataset.viewRow},text:page?.innerText,drawer:drawer?{name:document.getElementById(drawer.getAttribute('aria-labelledby'))?.textContent,text:drawer.innerText,inputs:[...drawer.querySelectorAll('input,select,textarea')].map(n=>({id:n.id,disabled:n.disabled,value:n.value}))}:null,record:document.getElementById('chem-record-window')?.innerText,ids:[...new Set([...document.querySelectorAll('#chem3table [data-view-row]')].map(n=>n.dataset.viewRow))],loadedScripts:[...document.scripts].map(n=>n.src).filter(s=>/chemical|view-engine/.test(s))};};
 window.ChemicalReviewQA=Object.freeze(qa);
})();
