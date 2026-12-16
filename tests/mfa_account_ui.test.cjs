'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const token=(aal='aal1',sub='account-a')=>'fixture.'+Buffer.from(JSON.stringify({aal,sub})).toString('base64url')+'.signature';
const session=(aal='aal1')=>({access_token:token(aal),refresh_token:'fixture-refresh',expires_at:Date.now()/1000+3600,user:{id:'account-a'}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
class Element{
 constructor(tag,document){this.tagName=tag.toLowerCase();this.document=document;this.children=[];this.attrs={};this.listeners={};this.hidden=false;this.value='';this.textContent='';this.disabled=false;}
 set className(value){this.attrs.class=value;}get className(){return this.attrs.class||'';}
 setAttribute(key,value){this.attrs[key]=String(value);if(key==='hidden')this.hidden=true;}
 appendChild(child){this.children.push(child);child.parent=this;return child;}
 get isConnected(){for(let n=this;n;n=n.parent)if(n===this.document.body)return true;return false;}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null;}
 showModal(){this.open=true;}close(){this.open=false;}focus(){this.document.activeElement=this;}
 addEventListener(type,callback){(this.listeners[type]||=[]).push(callback);}
 async emit(type){for(const callback of this.listeners[type]||[])await callback({target:this,preventDefault(){}});}
 matches(selector){if(selector[0]==='.')return this.className.split(' ').includes(selector.slice(1));const m=selector.match(/^([\w-]+)(?:\[([\w-]+)=([^\]]+)\])?$/);return !!m&&this.tagName===m[1]&&(!m[2]||this.attrs[m[2]]===m[3].replace(/["']/g,''));}
 querySelector(selector){for(const child of this.children){if(child.matches(selector))return child;const nested=child.querySelector(selector);if(nested)return nested;}return null;}
 set innerHTML(html){
  this.children=[];let parent=this;
  for(const part of html.match(/<[^>]+>|[^<]+/g)||[]){
   if(part.startsWith('</')){parent=parent.parent||this;continue;}
   if(!part.startsWith('<')){parent.textContent+=part;continue;}
   const match=part.match(/^<([\w-]+)/);if(!match)continue;const element=new Element(match[1],this.document);
   for(const attr of part.slice(match[0].length).matchAll(/([\w:-]+)(?:="([^"]*)"|=([^\s>]+))?/g))element.setAttribute(attr[1],attr[2]??attr[3]??'');
   parent.appendChild(element);if(!['input','img','br'].includes(element.tagName))parent=element;
  }
 }
}
function fixture(options={}){
 const document={createElement(tag){return new Element(tag,this);}};document.body=new Element('body',document);
 const requests=[],saved=[],messages=[],scheduled=[],storage=new Map();let current={...session(),cookie_session:true},verifyCount=0,cleared=0;
 const c={document,SB:'https://auth.fixture.test',KEY:'fixture-public',atob,Date,console,tok:current.access_token,_authSession:current,
  localStorage:{getItem:key=>storage.get(key)||null,removeItem:key=>storage.delete(key)},
  authScheduleRefresh:value=>scheduled.push(value),toast:(...args)=>messages.push(args),
  AurisSecureSession:{get:()=>current,save:async value=>{saved.push(value);if(options.saveError)throw Error('Cookie service unavailable');current={...value,cookie_session:true};delete current.refresh_token;if(options.downgrade)current.access_token=token('aal1');return current;},clear:()=>{cleared++;current=null;}},
  fetch:async(url,init={})=>{
   const path=new URL(url).pathname,body=init.body?JSON.parse(init.body):null;requests.push({path,method:init.method||'GET',body,headers:init.headers});
   let data,status=200;
   if(path==='/auth/v1/user')data={id:'account-a',factors:options.factors||[]};
   else if(path==='/rest/v1/rpc/auris_mfa_status'){data={required:options.required!==false};status=options.policyStatus||200;}
   else if(path==='/auth/v1/factors'&&init.method==='POST')data={id:'new-factor',totp:{qr_code:'<svg><path d="M0 0"/></svg>',secret:'fixture-setup-key'}};
   else if(path.endsWith('/challenge'))data={id:'challenge-'+(verifyCount+1)};
   else if(path.endsWith('/verify')){verifyCount++;if(options.invalidFirst&&verifyCount===1){status=422;data={message:'Authenticator code was not accepted'};}else data=session(options.verifyAal||'aal2');if(options.verifySubject)data.access_token=token('aal2',options.verifySubject);}
   else if(init.method==='DELETE')data={};
   else throw Error('Unexpected MFA request '+path);
   return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  }};c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync('auris-account-security.js','utf8'),c);
 return {c,requests,saved,messages,scheduled,storage,dialog:()=>document.body.querySelector('dialog'),get current(){return current;},get cleared(){return cleared;},changeSession(value){current=value;},async submit(code='123456'){const dialog=this.dialog();assert.ok(dialog);dialog.querySelector('.auris-mfa-code').value=code;await dialog.querySelector('form').emit('submit');}};
}
test('required enrollment displays setup and verifies the exact challenge before handing off an AAL2 session',async()=>{
 const f=fixture(),pending=f.c.AurisAccountSecurity.ensure(f.current);await tick();const dialog=f.dialog();assert.ok(dialog.open);assert.equal(dialog.querySelector('.auris-mfa-key').value,'fixture-setup-key');assert.match(dialog.querySelector('.auris-mfa-qr').src,/^data:image\/svg\+xml/);assert.equal(dialog.querySelector('.auris-mfa-cancel').textContent,'Sign out');assert.equal(f.saved.length,0);
 await f.submit();const secured=await pending;assert.equal(f.c.AurisAccountSecurity.assurance(secured.access_token),'aal2');assert.equal(f.saved.length,1);assert.equal(f.dialog(),null);
 const challenge=f.requests.find(r=>r.path.endsWith('/challenge')),verify=f.requests.find(r=>r.path.endsWith('/verify'));assert.equal(challenge.path,'/auth/v1/factors/new-factor/challenge');assert.deepEqual(verify.body,{challenge_id:'challenge-1',code:'123456'});assert.ok(f.requests.every(r=>r.headers.Authorization==='Bearer '+token('aal1')));
});
test('verified factors use challenge only while unfinished own enrollments are the only factors removed',async()=>{
 const f=fixture({factors:[{id:'verified-factor',status:'verified',factor_type:'totp'},{id:'unfinished-factor',status:'unverified',factor_type:'totp'}]}),pending=f.c.AurisAccountSecurity.ensure(f.current);await tick();assert.equal(f.requests.some(r=>r.method==='DELETE'),false);assert.equal(f.requests.some(r=>r.path==='/auth/v1/factors'),false);assert.equal(f.dialog().querySelector('.auris-mfa-qr').hidden,true);await f.submit();await pending;assert.ok(f.requests.some(r=>r.path==='/auth/v1/factors/verified-factor/challenge'));
 const incomplete=fixture({factors:[{id:'unfinished-factor',status:'unverified',factor_type:'totp'}]}),setup=incomplete.c.AurisAccountSecurity.ensure(incomplete.current);const handled=setup.catch(e=>e);await tick();assert.deepEqual(incomplete.requests.filter(r=>r.method==='DELETE').map(r=>r.path),['/auth/v1/factors/unfinished-factor']);await incomplete.dialog().querySelector('.auris-mfa-cancel').emit('click');assert.equal((await handled).mfaCancelled,true);
});
test('invalid codes are recoverable without closing the dialog or handing off a session',async()=>{
 const f=fixture({invalidFirst:true}),pending=f.c.AurisAccountSecurity.ensure(f.current);await tick();await f.submit('abc');assert.equal(f.requests.some(r=>r.path.endsWith('/challenge')),false);await f.submit();assert.match(f.dialog().querySelector('.auris-mfa-error').textContent,/not accepted/);assert.equal(f.dialog().querySelector('button[type=submit]').disabled,false);assert.equal(f.saved.length,0);await f.submit('654321');await pending;assert.equal(f.saved.length,1);
});
test('mandatory sign-in cancellation rejects without saving credentials, including Escape',async()=>{
 for(const cancel of ['click','cancel']){const f=fixture(),pending=f.c.AurisAccountSecurity.ensure(f.current),handled=pending.catch(e=>e);await tick();if(cancel==='click')await f.dialog().querySelector('.auris-mfa-cancel').emit('click');else await f.dialog().emit('cancel');assert.equal((await handled).mfaCancelled,true);assert.equal(f.dialog(),null);assert.equal(f.saved.length,0);}
});
test('optional security management is single-flight, cancel-safe and schedules the confirmed session',async()=>{
 const f=fixture({required:false}),first=f.c.AurisAccountSecurity.manage(),second=f.c.AurisAccountSecurity.manage();await tick();assert.equal(f.requests.filter(r=>r.path==='/auth/v1/factors').length,1);assert.equal(f.dialog().querySelector('.auris-mfa-cancel').textContent,'Cancel');await f.submit();await Promise.all([first,second]);assert.equal(f.scheduled.length,1);assert.equal(f.c.tok,token('aal2'));assert.equal(f.messages[0][0],'Two-step verification confirmed');
 const cancelled=fixture({required:false}),manage=cancelled.c.AurisAccountSecurity.manage();await tick();await cancelled.dialog().querySelector('.auris-mfa-cancel').emit('click');await manage;assert.equal(cancelled.messages.length,0);assert.equal(cancelled.saved.length,0);
});
test('low-assurance or wrong-account verification cannot reach secure session persistence',async()=>{
 for(const options of [{verifyAal:'aal1'},{verifySubject:'different-account'}]){
  const f=fixture(options),pending=f.c.AurisAccountSecurity.ensure(f.current),handled=pending.catch(e=>e);await tick();await f.submit();assert.equal(f.saved.length,0);assert.match(f.dialog().querySelector('.auris-mfa-error').textContent,/not confirmed|different account/);await f.dialog().querySelector('.auris-mfa-cancel').emit('click');await handled;
 }
});
test('cookie establishment failure and unexpected assurance loss return to sign-in without claiming verification',async()=>{
 for(const options of [{saveError:true},{downgrade:true}]){const f=fixture(options),pending=f.c.AurisAccountSecurity.ensure(f.current),handled=pending.catch(e=>e);await tick();await f.submit();const error=await handled;assert.equal(error.mfaCancelled,true);assert.equal(f.dialog(),null);assert.equal(f.messages.length,0);if(options.downgrade)assert.equal(f.cleared,1);}
});
test('a session changed during verification cannot be replaced by the previous account',async()=>{
 const f=fixture(),pending=f.c.AurisAccountSecurity.ensure(f.current),handled=pending.catch(e=>e);await tick();f.changeSession({access_token:token('aal1','account-b'),cookie_session:true});await f.submit();assert.equal((await handled).mfaCancelled,true);assert.equal(f.saved.length,0);assert.equal(f.current.access_token,token('aal1','account-b'));
});
test('optional setup handoff failure signs out with useful recovery guidance rather than silently retaining an unusable session',async()=>{
 const f=fixture({required:false,saveError:true});let signedOut=0;f.c.doLogout=()=>{signedOut++;};const manage=f.c.AurisAccountSecurity.manage();await tick();await f.submit();await manage;assert.equal(signedOut,1);assert.equal(f.messages.length,1);assert.match(f.messages[0][0],/sign in again/i);assert.equal(f.messages[0][1],false);assert.equal(f.scheduled.length,0);
});
test('provider and policy failures reject before rendering enrollment controls',async()=>{
 const f=fixture({policyStatus:503});await assert.rejects(f.c.AurisAccountSecurity.ensure(f.current),/Account verification unavailable/);assert.equal(f.dialog(),null);assert.equal(f.requests.some(r=>r.path==='/auth/v1/factors'),false);
});
