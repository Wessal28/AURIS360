'use strict';
// Actual application assets, an intentionally failed core request and a wholly
// fictional loopback backend. Never attaches to a user's browser or account.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),vm=require('node:vm'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=path.join(root,'release-evidence','login-load-recovery-20261210');
const chrome=['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find(file=>fs.existsSync(file));
if(!chrome)throw Error('System Chrome is unavailable.');
fs.mkdirSync(out,{recursive:true});const profileDir=path.join(out,'isolated-profile-'+process.pid);fs.mkdirSync(profileDir,{recursive:true});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const userId='11111111-1111-4111-8111-111111111111',companyId='22222222-2222-4222-8222-222222222222';
const user={id:userId,email:'fictional-login@example.test'},company={id:companyId,name:'Fictional Login Recovery QA'};
const actor={...user,company_id:companyId,companies:company,full_name:'Fictional Login QA',role:'admin',status:'active'};
let browser,socket,cdp,currentCase;
const evidence={scope:'Fresh isolated headless Chrome; actual frontend files; fictional loopback backend only',scenarios:[]};
function fixture(blockGuard){
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),manifestContext={self:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'sw-assets.js'),'utf8'),manifestContext);
 const assets=new Set(manifestContext.self.AURIS_SW_ASSET_MANIFEST.assets.map(file=>file.replace(/^\//,'')));
 for(const match of html.matchAll(/(?:href|src)="([^"#]+)"/g)){if(!/^(?:https?:|data:|blob:)/.test(match[1]))assets.add(match[1].split(/[?#]/)[0].replace(/^\//,''));}
 assets.add('sw.js');const state={navigationCount:0,failedCoreRequests:0,loadedCoreRequests:0,failedGuardRequests:0,authRequests:0,backendRequests:[],exceptions:[],screenshots:[]};
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),name=url.pathname.slice(1),base='http://127.0.0.1:'+server.address().port;
  const send=(code,type,body)=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self' data:; worker-src 'self' blob:"});res.end(body);};
  if(name==='api/runtime-config')return send(200,'text/javascript','window.__AURIS_RUNTIME_CONFIG__=Object.freeze('+JSON.stringify({environment:'preview',supabaseUrl:base+'/fictional-backend',supabaseAnonKey:'fictional-public-key'})+');');
  if(name.startsWith('fictional-backend/')){
   state.backendRequests.push({method:req.method,path:url.pathname});
   if(name==='fictional-backend/auth/v1/token'&&req.method==='POST'){state.authRequests++;return send(200,'application/json',JSON.stringify({access_token:'fictional-access-token',refresh_token:'fictional-refresh-token',expires_at:Math.floor(Date.now()/1000)+3600,user}));}
   if(req.method!=='GET')return send(204,'application/json','');
   const rows=name==='fictional-backend/rest/v1/profiles'?[actor]:name==='fictional-backend/rest/v1/companies'?[company]:[];return send(200,'application/json',JSON.stringify(rows));
  }
  if(req.method!=='GET')return send(405,'text/plain','GET-only frontend');
  if(!name||name==='index.html'){if(req.headers['sec-fetch-dest']==='document'||!state.navigationCount)state.navigationCount++;return send(200,'text/html; charset=utf-8',html);}
  if(name==='auris-core.js'&&state.navigationCount===1){state.failedCoreRequests++;req.socket.destroy();return;}
  if(name==='auris-startup-guard.js'&&blockGuard&&state.navigationCount===1){state.failedGuardRequests++;req.socket.destroy();return;}
  if(name==='auris-core.js')state.loadedCoreRequests++;
  if(!assets.has(name))return send(404,'text/plain','Not an allowlisted frontend asset');
  const file=path.resolve(root,name);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return send(404,'text/plain','Missing frontend asset');
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.woff':'font/woff'};send(200,types[path.extname(file)]||'application/octet-stream',fs.readFileSync(file));
 });server.keepAliveTimeout=1000;return {server,state};
}
async function connect(url){
 const ws=new WebSocket(url),pending=new Map();let next=0;await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
 ws.addEventListener('close',()=>{for(const job of pending.values())job.reject(Error('Isolated browser closed'));pending.clear();});
 ws.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.id){const job=pending.get(message.id);if(job){pending.delete(message.id);message.error?job.reject(Error(JSON.stringify(message.error))):job.resolve(message.result);}}else if(message.method==='Runtime.exceptionThrown'&&currentCase)currentCase.exceptions.push({navigation:currentCase.navigationCount,message:message.params.exceptionDetails.exception?.description||message.params.exceptionDetails.text});});return {socket:ws,send};
}
async function evaluate(session,expression){const result=await cdp.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},session);if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;}
async function until(session,expression,label){for(let attempt=0;attempt<160;attempt++){if(await evaluate(session,expression))return;await pause(100);}throw Error('Timed out: '+label);}
async function click(session,selector){const point=await evaluate(session,'(()=>{const node=document.querySelector('+JSON.stringify(selector)+');node.scrollIntoView({block:"center"});const box=node.getBoundingClientRect();return {x:box.left+box.width/2,y:box.top+box.height/2};})()');await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point},session);await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point},session);}
async function shot(session,name){const image=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true},session);fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(image.data,'base64'));currentCase.screenshots.push(name+'.png');}
async function scenario(name,blockGuard){
 const {server,state}=fixture(blockGuard);currentCase=state;state.name=name;evidence.scenarios.push(state);let contextId;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;state.origin=origin;
  contextId=(await cdp.send('Target.createBrowserContext')).browserContextId;const target=await cdp.send('Target.createTarget',{url:'about:blank',browserContextId:contextId}),session=(await cdp.send('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  await cdp.send('Page.enable',{},session);await cdp.send('Runtime.enable',{},session);await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:1000,deviceScaleFactor:1,mobile:false},session);await cdp.send('Page.navigate',{url:origin+'/'},session);
  await until(session,'document.readyState==="complete"&&!!document.getElementById("auris-startup-retry")','failed document ready');
  const failed=await evaluate(session,'({phase:window.AurisStartupGuard?.state()||"guard-unavailable",inert:document.getElementById("login-panels").inert,retryVisible:document.getElementById("auris-startup-retry").getClientRects().length>0,retryHref:document.getElementById("auris-startup-retry").getAttribute("href"),statusHidden:document.getElementById("auris-startup-status").hidden,core:typeof window.doLogin})');state.failure=failed;
  assert.equal(failed.inert,true);assert.equal(failed.retryVisible,true);assert.equal(failed.retryHref,'/');assert.equal(failed.statusHidden,false);assert.equal(failed.core,'undefined');assert.equal(failed.phase,blockGuard?'guard-unavailable':'failed');assert.ok(state.failedCoreRequests>0);
  await shot(session,name+'-failed');
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:false},session);
  state.mobileFailure=await evaluate(session,'(()=>{const node=document.getElementById("auris-startup-retry"),box=node.getBoundingClientRect();return {innerWidth:innerWidth,retryWidth:box.width,retryHeight:box.height,retryName:node.textContent.trim(),statusRole:document.getElementById("auris-startup-status").getAttribute("role"),horizontalOverflow:document.documentElement.scrollWidth>innerWidth};})()');
  assert.equal(state.mobileFailure.innerWidth,375);assert.ok(state.mobileFailure.retryWidth>=44);assert.ok(state.mobileFailure.retryHeight>=44);assert.equal(state.mobileFailure.horizontalOverflow,false);await shot(session,name+'-failed-mobile-375');
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:1000,deviceScaleFactor:1,mobile:false},session);
  if(!blockGuard)await evaluate(session,'(()=>{document.getElementById("login-btn").dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true}));document.getElementById("login-pw").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));})()');
  await click(session,'#login-btn');await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},session);await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},session);await pause(100);
  assert.equal(state.authRequests,0,'No sign-in request before core readiness');assert.ok(!state.exceptions.some(item=>/doLogin is not defined|authInitSession is not defined/.test(item.message)),'Missing auth handler must not run');
  await click(session,'#auris-startup-retry');await until(session,'window.AurisStartupGuard?.state()==="ready"&&document.readyState==="complete"','full reload with ready core');
  const recovered=await evaluate(session,'({phase:AurisStartupGuard.state(),sentinel:window.__AURIS_CORE_READY__,inert:document.getElementById("login-panels").inert,statusHidden:document.getElementById("auris-startup-status").hidden,login:typeof window.doLogin,auth:typeof window.authInitSession,riskWrapper:window.loadRA.toString().includes("ensureShell"),riskOpenWrapper:window.raOpen.toString().includes("baseOpen")})');state.recovery=recovered;
  assert.equal(state.navigationCount,2,'Exactly one manual full reload');assert.equal(recovered.sentinel,true);assert.equal(recovered.inert,false);assert.equal(recovered.statusHidden,true);assert.equal(recovered.login,'function');assert.equal(recovered.auth,'function');assert.equal(recovered.riskWrapper,true,'Eager risk loader still wraps the real core');assert.equal(recovered.riskOpenWrapper,true,'Eager risk opener still wraps the real core');await shot(session,name+'-recovered');
  await evaluate(session,'document.getElementById("login-email").value="fictional-login@example.test";document.getElementById("login-pw").value="fictional-local-password";');await click(session,'#login-btn');
  try{await until(session,'getComputedStyle(document.getElementById("app")).display!=="none"&&document.getElementById("page-dashboard").dataset.dashboardReady==="true"','fictional authenticated workspace');}catch(error){state.authFailure=await evaluate(session,'({loginError:document.getElementById("login-err")?.textContent,appDisplay:getComputedStyle(document.getElementById("app")).display,loginDisplay:getComputedStyle(document.getElementById("login-screen")).display,profile:typeof prof!=="undefined"&&prof?.id,company:typeof co!=="undefined"&&co?.id,roleInitializer:typeof window.sbInitRoleSelect,busy:_authLoginBusy})');await shot(session,name+'-auth-failure');throw error;}
  state.authenticated=await evaluate(session,'({profile:prof.id,company:co.id,workspaceVisible:getComputedStyle(document.getElementById("app")).display!=="none",loginHidden:getComputedStyle(document.getElementById("login-screen")).display==="none",busy:_authLoginBusy})');assert.equal(state.authenticated.profile,userId);assert.equal(state.authenticated.company,companyId);assert.equal(state.authenticated.loginHidden,true);assert.equal(state.authRequests,1);assert.equal(state.navigationCount,2);assert.equal(state.exceptions.filter(item=>item.navigation>=2).length,0,'Recovered page has no runtime exceptions');await shot(session,name+'-fictional-workspace');state.passed=true;
 }finally{if(contextId)await cdp.send('Target.disposeBrowserContext',{browserContextId:contextId});server.closeAllConnections();await new Promise(resolve=>server.close(resolve));currentCase=null;}
}
async function main(){
 browser=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--metrics-recording-only','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profileDir,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});let errors='';browser.stderr.on('data',chunk=>{errors=(errors+chunk).slice(-5000);});const portFile=path.join(profileDir,'DevToolsActivePort');for(let i=0;!fs.existsSync(portFile)&&i<150;i++){if(browser.exitCode!==null)throw Error('Chrome exited '+browser.exitCode+': '+errors);await pause(100);}if(!fs.existsSync(portFile))throw Error('Chrome did not start: '+errors);const [port,endpoint]=fs.readFileSync(portFile,'utf8').trim().split(/\r?\n/);cdp=await connect('ws://127.0.0.1:'+port+endpoint);socket=cdp.socket;
 await scenario('core-reset',false);await scenario('core-and-guard-reset',true);evidence.passed=true;
}
main().catch(error=>{evidence.passed=false;evidence.error=error.stack;process.exitCode=1;}).finally(async()=>{fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(evidence,null,2));console.log(JSON.stringify({passed:evidence.passed,scenarios:evidence.scenarios.map(item=>({name:item.name,passed:item.passed,navigations:item.navigationCount,failedCoreRequests:item.failedCoreRequests,failedGuardRequests:item.failedGuardRequests,authRequests:item.authRequests,recovery:item.recovery,authenticated:item.authenticated})),error:evidence.error,evidence:path.join(out,'results.json')},null,2));if(cdp)try{await Promise.race([cdp.send('Browser.close'),pause(2000)]);}catch(_){}if(socket)socket.close();if(browser&&browser.exitCode===null)browser.kill();});
