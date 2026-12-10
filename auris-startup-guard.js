(function(root,doc){
'use strict';
var phase='loading',reloading=false;
function ready(){return root.__AURIS_CORE_READY__===true&&typeof root.doLogin==='function'&&typeof root.authInitSession==='function';}
function paint(){
 var panel=doc.getElementById('login-panels'),status=doc.getElementById('auris-startup-status'),message=doc.getElementById('auris-startup-message'),retry=doc.getElementById('auris-startup-retry');
 if(panel){panel.inert=phase!=='ready';panel.setAttribute('aria-busy',String(phase!=='ready'));}
 if(status){status.hidden=phase==='ready';status.setAttribute('role',phase==='failed'?'alert':'status');}
 if(message)message.textContent=phase==='failed'?'AURIS360 could not finish loading. Reload the application to try again.':phase==='slow'?'AURIS360 is taking longer to load. You can wait or reload the application.':phase==='retrying'?'Reloading AURIS360…':'Loading AURIS360. Sign-in will be available when the application is ready.';
 if(retry)retry.setAttribute('aria-disabled',String(reloading));
}
function check(){if(!ready())return false;phase='ready';clearTimeout(timer);paint();return true;}
function retry(event){if(event)event.preventDefault();if(reloading)return;reloading=true;phase='retrying';clearTimeout(timer);paint();root.location.reload();}
function coreEvent(event){if(event.target?.id!=='auris-core-runtime')return;if(event.type==='load'&&check())return;phase='failed';clearTimeout(timer);paint();}
doc.addEventListener('load',coreEvent,true);doc.addEventListener('error',coreEvent,true);
// Block both pointer and Enter paths before delegated handlers can call missing globals.
function block(event){if(phase==='ready'||(event.type==='keydown'&&event.key!=='Enter'))return;var panel=doc.getElementById('login-panels');if(panel?.contains(event.target)){event.preventDefault();event.stopImmediatePropagation();}}
['click','keydown','submit'].forEach(function(type){root.addEventListener(type,block,true);});
doc.addEventListener('click',function(event){if(event.target?.closest?.('#auris-startup-retry'))retry(event);});
var timer=setTimeout(function(){if(phase==='loading'&&!check()){phase='slow';paint();}},20000);
doc.addEventListener('DOMContentLoaded',function(){if(!check())paint();});
root.addEventListener('load',function(){if(phase==='loading'&&!check()){phase='failed';clearTimeout(timer);paint();}});
root.AurisStartupGuard=Object.freeze({state:function(){return phase;}});
})(window,document);
