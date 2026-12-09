(function(root){
'use strict';
var opener=null,open=root.dcOpenViewer,close=root.dcCloseViewer;
function modal(){return document.getElementById('dc-viewer-modal');}
function visible(node){return node&&!node.hidden&&node.style.display!=='none'&&node.getClientRects().length;}
function focusable(view){return Array.from(view.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),iframe,[tabindex="0"]')).filter(visible);}
if(open)root.dcOpenViewer=function(){var view=modal(),wasOpen=view&&view.style.display==='flex',prior=document.activeElement,result=open.apply(this,arguments);view=modal();if(view?.style.display!=='flex')return result;if(!wasOpen)opener=prior;view.setAttribute('role','dialog');view.setAttribute('aria-modal','true');view.setAttribute('aria-labelledby','dc-viewer-title');var dismiss=view.querySelector('[data-auris-onclick="h1040"]');if(dismiss){dismiss.setAttribute('aria-label','Close document preview');dismiss.focus();}return result;};
if(close)root.dcCloseViewer=function(){var result=close.apply(this,arguments),prior=opener;opener=null;if(prior?.isConnected&&visible(prior))prior.focus();return result;};
document.addEventListener('focusin',function(event){var view=modal();if(view?.style.display==='flex'&&!view.contains(event.target))focusable(view)[0]?.focus();});
document.addEventListener('keydown',function(event){var view=modal();if(!view||view.style.display!=='flex'||document.fullscreenElement)return;if(event.key==='Escape'){event.preventDefault();root.dcCloseViewer();return;}if(event.key!=='Tab')return;var nodes=focusable(view),first=nodes[0],last=nodes[nodes.length-1];if(!first)return;if(!view.contains(document.activeElement)){event.preventDefault();first.focus();}else if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}});
})(window);
