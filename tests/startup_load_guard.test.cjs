'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),test=require('node:test'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8'),guard=read('auris-startup-guard.js');
function fixture(withBody=true){
 const handlers={window:{},document:{}},timers=new Map();let sequence=0,reloads=0,body=withBody;
 const field={id:'login-pw'},button={id:'login-btn'};
 const node=()=>({hidden:false,attrs:{},setAttribute(name,value){this.attrs[name]=value;}});
 const nodes={'login-panels':{...node(),inert:true,contains:target=>[field,button].includes(target)},'auris-startup-status':node(),'auris-startup-message':node(),'auris-startup-retry':node()};
 const retry=nodes['auris-startup-retry'];retry.closest=selector=>selector==='#auris-startup-retry'?retry:null;
 const listen=surface=>(type,fn)=>{(handlers[surface][type]||=[]).push(fn);};
 const c={document:{getElementById:id=>body?nodes[id]||null:null,addEventListener:listen('document')},addEventListener:listen('window'),location:{reload(){reloads++;}},setTimeout(fn,ms){const id=++sequence;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);}};c.window=c;vm.createContext(c);vm.runInContext(guard,c);
 function dispatch(surface,type,target,extras={}){const event={type,target,...extras,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};for(const fn of handlers[surface][type]||[]){fn(event);if(event.stopped)break;}return event;}
 return {c,nodes,field,button,retry,timers,dispatch,body(value){body=value;},reloads:()=>reloads,state:()=>c.AurisStartupGuard.state(),ready(){c.__AURIS_CORE_READY__=true;c.doLogin=()=>{};c.authInitSession=()=>{};dispatch('document','load',{id:'auris-core-runtime'});},expire(){for(const [id,timer] of [...timers]){timers.delete(id);timer.fn();}}};
}
test('complete core execution unlocks sign-in without invoking authentication or changing credentials',()=>{
 const f=fixture();f.dispatch('document','DOMContentLoaded');assert.equal(f.nodes['login-panels'].inert,true);assert.equal(f.nodes['auris-startup-status'].hidden,false);
 f.ready();assert.equal(f.state(),'ready');assert.equal(f.nodes['login-panels'].inert,false);assert.equal(f.nodes['auris-startup-status'].hidden,true);assert.equal(f.timers.size,0);
 assert.equal(f.dispatch('window','click',f.button).stopped,undefined);assert.equal(f.dispatch('window','keydown',f.field,{key:'Enter'}).stopped,undefined);assert.equal(f.reloads(),0);
});
test('failed core download blocks click and Enter before missing static globals can run and offers one full reload',()=>{
 const f=fixture();f.dispatch('document','error',{id:'auris-core-runtime'});f.dispatch('document','DOMContentLoaded');
 assert.equal(f.state(),'failed');assert.equal(f.nodes['login-panels'].inert,true);assert.equal(f.nodes['auris-startup-status'].attrs.role,'alert');assert.match(f.nodes['auris-startup-message'].textContent,/could not finish loading/);
 for(const [type,target,extras] of [['click',f.button,{}],['keydown',f.field,{key:'Enter'}],['submit',f.button,{}]]){const event=f.dispatch('window',type,target,extras);assert.equal(event.prevented,true);assert.equal(event.stopped,true);}
 assert.equal(f.dispatch('window','keydown',f.field,{key:'Tab'}).stopped,undefined);
 f.dispatch('document','click',f.retry);f.dispatch('document','click',f.retry);assert.equal(f.reloads(),1);assert.equal(f.state(),'retrying');assert.equal(f.nodes['auris-startup-retry'].attrs['aria-disabled'],'true');assert.equal(f.timers.size,0);
});
test('declarations from a partially executed core cannot make the login controls ready',()=>{
 const f=fixture();f.c.doLogin=()=>{};f.c.authInitSession=()=>{};f.dispatch('document','load',{id:'auris-core-runtime'});assert.equal(f.state(),'failed');assert.equal(f.nodes['login-panels'].inert,true);
 const missingFunctions=fixture();missingFunctions.c.__AURIS_CORE_READY__=true;missingFunctions.dispatch('document','load',{id:'auris-core-runtime'});assert.equal(missingFunctions.state(),'failed');
});
test('slow core may complete later without reinjection or automatic reload; unrelated asset errors do not block readiness',()=>{
 const f=fixture(false);f.dispatch('document','error',{id:'another-script'});assert.equal(f.state(),'loading');assert.equal([...f.timers.values()][0].ms,20000);
 f.expire();assert.equal(f.state(),'slow');assert.equal(f.reloads(),0);f.body(true);f.dispatch('document','DOMContentLoaded');assert.match(f.nodes['auris-startup-message'].textContent,/taking longer/);assert.equal(f.nodes['login-panels'].inert,true);
 f.ready();assert.equal(f.state(),'ready');assert.equal(f.nodes['auris-startup-status'].hidden,true);assert.equal(f.reloads(),0);
 assert.doesNotMatch(guard,/createElement\(['"]script|appendChild|localStorage|sessionStorage|\.value\b|fetch\(/);
});
test('initial HTML keeps fallback reload outside inert sign-in and core uses a short normalized content fingerprint',()=>{
 const html=read('index.html'),core=read('auris-core.js');
 const tag=html.match(/<script id="auris-core-runtime" src="([^"]+)"><\/script>/);assert.ok(tag);assert.ok(tag[1].length<80);
 const hash=crypto.createHash('sha256').update(core.replace(/\r\n?/g,'\n')).digest('hex').slice(0,12);assert.equal(tag[1],'auris-core.js?v=20260903-29-'+hash);
 assert.match(core.trimEnd(),/window\.__AURIS_CORE_READY__ = true;$/);
 assert.ok(html.indexOf('src="auris-startup-guard.js?')<html.indexOf(tag[0]));assert.ok(html.indexOf('href="auris-startup-guard.css?')<html.indexOf(tag[0]));
 const status=html.indexOf('<section id="auris-startup-status"'),panels=html.indexOf('<div id="login-panels" inert');assert.ok(status>=0&&panels>status);const fallback=html.slice(status,panels);assert.match(fallback,/<a id="auris-startup-retry" href="\/">Reload application<\/a>/);assert.doesNotMatch(fallback,/hidden|on(?:click|error)=|style=/);
});
