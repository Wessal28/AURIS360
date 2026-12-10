/* Isolated local Chrome/CDP QA. Never uses an existing profile or remote app. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const {createServer}=require('./serve-risk-review-preview.cjs');
const root=path.resolve(__dirname,'..'),out=path.join(root,'release-evidence','risk-review-headless-20261210');
const chrome=['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find(file=>fs.existsSync(file));
if(!chrome)throw new Error('System Chrome was not found.');
fs.mkdirSync(out,{recursive:true});
const profile=path.join(out,'isolated-profile-'+process.pid);fs.mkdirSync(profile,{recursive:true});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let browser,ws,server,cdp,sessionId,nextDialogAccept=false;
const evidence={scope:'Fictional GET-only loopback fixture; fresh isolated Chrome profile',widths:[],checks:[],dialogs:[],exceptions:[],requests:[]};
async function connect(url){
  const socket=new WebSocket(url),pending=new Map();let id=0;
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  socket.addEventListener('close',()=>{for(const job of pending.values())job.reject(new Error('Isolated Chrome closed'));pending.clear();});
  const send=(method,params={},sid=sessionId)=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});socket.send(JSON.stringify({id:key,method,params,...(sid?{sessionId:sid}:{})}));});
  socket.addEventListener('message',async event=>{
    const message=JSON.parse(event.data);
    if(message.id){const job=pending.get(message.id);if(job){pending.delete(message.id);message.error?job.reject(new Error(JSON.stringify(message.error))):job.resolve(message.result);}return;}
    if(message.method==='Runtime.exceptionThrown')evidence.exceptions.push(message.params.exceptionDetails.text+': '+(message.params.exceptionDetails.exception?.description||''));
    if(message.method==='Network.requestWillBeSent')evidence.requests.push({method:message.params.request.method,url:message.params.request.url});
    if(message.method==='Page.javascriptDialogOpening'){
      evidence.dialogs.push({message:message.params.message,accepted:nextDialogAccept});
      try{await send('Page.handleJavaScriptDialog',{accept:nextDialogAccept},message.sessionId);}catch(error){evidence.exceptions.push('Dialog: '+error.message);}
    }
  });
  return {socket,send};
}
async function evaluate(expression){const reply=await cdp.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(reply.exceptionDetails)throw new Error(reply.exceptionDetails.exception?.description||reply.exceptionDetails.text);return reply.result.value;}
async function until(expression,description){for(let i=0;i<120;i++){const result=await evaluate(expression);if(result)return result;await delay(100);}throw new Error('Timed out: '+description);}
const frameExpression='document.getElementById("risk-preview-frame")';
async function inFrame(body){return evaluate('(()=>{const frame='+frameExpression+',w=frame.contentWindow,d=w.document;'+body+'})()');}
async function clickFrame(selector){
  const point=await inFrame('const node=d.querySelector('+JSON.stringify(selector)+');if(!node)throw new Error("Missing click target: "+'+JSON.stringify(selector)+');node.scrollIntoView({block:"center"});const r=node.getBoundingClientRect(),f=frame.getBoundingClientRect();return {x:f.left+frame.clientLeft+r.left+r.width/2,y:f.top+frame.clientTop+r.top+r.height/2};');
  await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});await delay(80);
}
async function screenshot(name){const reply=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(reply.data,'base64'));return name+'.png';}
async function setField(selector,value){await inFrame('const node=d.querySelector('+JSON.stringify(selector)+');if(!node)throw new Error("Missing field");node.value='+JSON.stringify(value)+';node.dispatchEvent(new w.Event("input",{bubbles:true}));node.dispatchEvent(new w.Event("change",{bubbles:true}));');}
async function categorySelector(){return inFrame('return "#"+[...d.querySelectorAll("#rax-drawer-body label")].find(node=>node.textContent==="Hazard category").htmlFor;');}
async function drawerSnapshot(){return inFrame('w.refreshRiskPreviewStatus();const dialog=d.querySelector("#rax-drawer-bg.open .rax-drawer"),box=dialog.getBoundingClientRect();const controls=[...dialog.querySelectorAll("input,select,textarea,button")].filter(n=>n.getClientRects().length).map(n=>{const r=n.getBoundingClientRect();return {id:n.id,label:n.labels?.[0]?.textContent||n.getAttribute("aria-label")||n.textContent.trim(),tag:n.tagName,value:n.value,left:r.left,right:r.right,width:r.width,height:r.height,clipped:r.left<Math.max(0,box.left)-1||r.right>Math.min(w.innerWidth,box.right)+1};});return {width:w.innerWidth,status:d.getElementById("risk-preview-status").textContent,initial:d.getElementById("rax-row-score").textContent,residual:d.getElementById("rax-row-r-score").textContent,controls,active:d.activeElement.id||d.activeElement.getAttribute("aria-label")};');}
async function main(){
  server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+'/';evidence.url=url;
  browser=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--metrics-recording-only','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1600,1200','about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
  let stderr='';browser.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-6000);});
  const portFile=path.join(profile,'DevToolsActivePort');for(let i=0;!fs.existsSync(portFile)&&i<150;i++){if(browser.exitCode!==null)throw new Error('Chrome exited: '+browser.exitCode+' '+stderr);await delay(100);}if(!fs.existsSync(portFile))throw new Error('Chrome debugging did not start: '+stderr);
  const [port,browserPath]=fs.readFileSync(portFile,'utf8').trim().split(/\r?\n/);cdp=await connect('ws://127.0.0.1:'+port+browserPath);ws=cdp.socket;
  const target=await cdp.send('Target.createTarget',{url:'about:blank'},null);sessionId=(await cdp.send('Target.attachToTarget',{targetId:target.targetId,flatten:true},null)).sessionId;
  await cdp.send('Page.enable');await cdp.send('Runtime.enable');await cdp.send('Network.enable');await cdp.send('Emulation.setDeviceMetricsOverride',{width:1600,height:1200,deviceScaleFactor:1,mobile:false});await cdp.send('Page.navigate',{url});
  await until('!!'+frameExpression+'?.contentDocument?.querySelector("#rax-compact-rows .rax-hazard-summary button")','actual compact row summaries');
  await clickFrame('#rax-compact-rows .rax-hazard-summary:first-child button');
  await until('!!'+frameExpression+'.contentDocument.querySelector("#rax-drawer-bg.open")','row editor open');
  const category=await categorySelector(),staged='FICTIONAL: staged hazard retained across five viewport widths';
  await setField('#rax-row-0',staged);await setField(category,'Mechanical');
  const sameDocument=await inFrame('w.previewRetentionToken="same-unsaved-iframe";return d===frame.contentDocument;');assert.equal(sameDocument,true);
  for(const width of [320,375,768,1024,1440]){
    await evaluate('[...document.querySelectorAll("nav button")].find(n=>n.textContent==="'+width+' px").click()');
    await until(frameExpression+'.contentWindow.innerWidth==='+width,'iframe CSS viewport '+width);await delay(100);
    assert.equal(await inFrame('return w.previewRetentionToken;'),'same-unsaved-iframe');assert.equal(await inFrame('return d.querySelector("#rax-row-0").value;'),staged);assert.equal(await inFrame('return d.querySelector('+JSON.stringify(category)+').value;'),'Mechanical');
    await inFrame('d.querySelector(".rax-drawer-body").scrollTop=0;');const snap=await drawerSnapshot();assert.equal(snap.width,width);assert.equal(snap.controls.filter(n=>n.clipped).length,0,'Horizontally clipped controls at '+width);assert.ok(snap.controls.filter(n=>n.tag!=='BUTTON').length>=14,'All HIRA native input fields present');assert.equal(snap.initial,'Score 12 · High');assert.equal(snap.residual,'Not assessed');
    if(width<=800)for(const control of snap.controls.filter(n=>n.tag==='BUTTON'))assert.ok(control.width>=44&&control.height>=44,'Touch target '+(control.id||control.label)+' at '+width+'px: '+control.width+'×'+control.height);
    snap.screenshots=[await screenshot('hira-'+width+'-top')];await inFrame('const body=d.querySelector(".rax-drawer-body");body.scrollTop=body.scrollHeight;');snap.screenshots.push(await screenshot('hira-'+width+'-bottom'));evidence.widths.push(snap);
  }
  await clickFrame('#rax-row-save');assert.equal(await inFrame('return !!d.querySelector("#rax-drawer-bg.open");'),false);
  assert.equal(await inFrame('return d.querySelector("#ra-hira-body .ra-hazard").value;'),staged);assert.equal(await inFrame('return d.querySelector("#ra-hira-body .ra-hcat").value;'),'Mechanical');evidence.checks.push('Same iframe retained staged hazard/category across all five widths; Apply updated only its fictional row.');
  await clickFrame('#rax-compact-rows .rax-hazard-summary:nth-child(2) button');const secondCategory=await categorySelector();assert.equal(await inFrame('return d.querySelector('+JSON.stringify(secondCategory)+').value;'),'');
  await setField(secondCategory,'Chemical');await setField('#rax-row-r-rs','2');await setField('#rax-row-r-rop','2');assert.equal(await inFrame('return d.getElementById("rax-row-r-score").textContent;'),'Score 4 · Low');await clickFrame('#rax-row-save');
  assert.equal(await inFrame('return d.querySelectorAll("#ra-hira-body .ra-hcat")[1].value;'),'Chemical');assert.equal(await inFrame('return d.querySelectorAll("#ra-hira-body .r-rl")[1].dataset.score;'),'4');evidence.checks.push('Unknown category began unanswered; explicit Chemical and residual 2×2 computed 4 / Low and applied to row two.');
  await clickFrame('#rax-compact-rows .rax-hazard-summary:nth-child(2) button');await setField('#rax-row-0','FICTIONAL: discard this staged edit');await setField(await categorySelector(),'Electrical');nextDialogAccept=false;await clickFrame('#rax-drawer-foot [data-auris-module-onclick="c0034"]');assert.equal(await inFrame('return !!d.querySelector("#rax-drawer-bg.open");'),true);assert.equal(await inFrame('return d.getElementById("rax-row-0").value;'),'FICTIONAL: discard this staged edit');
  nextDialogAccept=true;await clickFrame('#rax-drawer-foot [data-auris-module-onclick="c0034"]');assert.equal(await inFrame('return !!d.querySelector("#rax-drawer-bg.open");'),false);assert.equal(await inFrame('return d.querySelectorAll("#ra-hira-body .ra-hcat")[1].value;'),'Chemical');assert.equal(await inFrame('return d.activeElement.textContent;'),'Edit row 2');evidence.checks.push('Cancel decline retained staged values; confirmed Cancel discarded them and restored focus to Edit row 2.');
  await clickFrame('#rax-compact-rows .rax-hazard-summary:first-child button');await setField('#rax-row-0','FICTIONAL: Escape discard test');nextDialogAccept=false;await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await delay(100);assert.equal(await inFrame('return !!d.querySelector("#rax-drawer-bg.open");'),true);nextDialogAccept=true;await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await delay(100);assert.equal(await inFrame('return !!d.querySelector("#rax-drawer-bg.open");'),false);assert.equal(await inFrame('return d.querySelector("#ra-hira-body .ra-hazard").value;'),staged);evidence.checks.push('Native Escape respected both discard decisions and preserved the applied row.');
  await clickFrame('#rax-compact-rows .rax-hazard-summary:first-child button');
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  assert.equal(await inFrame('return d.activeElement.getAttribute("aria-label");'),'Close risk assessment panel');
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:8});await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  assert.equal(await inFrame('return d.activeElement.id;'),'rax-row-save');await clickFrame('#rax-drawer-foot [data-auris-module-onclick="c0034"]');evidence.checks.push('Native Tab entered the dialog controls; Shift+Tab wrapped from Close to Apply.');
  assert.equal(evidence.exceptions.length,0,'Browser exceptions');assert.ok(evidence.requests.every(request=>request.method==='GET'&&(request.url.startsWith(url)||request.url.startsWith('data:image/'))),'Only GET loopback resources or inline image data');evidence.checks.push('No browser exceptions; observed requests were GET loopback resources or Chrome\'s inline date-input icon. No external HTTP(S) or write requests.');evidence.passed=true;
}
main().catch(error=>{evidence.passed=false;evidence.error=error.stack;process.exitCode=1;}).finally(async()=>{
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(evidence,null,2));
  console.log(JSON.stringify({passed:evidence.passed,widths:evidence.widths.map(item=>({width:item.width,clipped:item.controls.filter(n=>n.clipped).length})),checks:evidence.checks,error:evidence.error,evidence:path.join(out,'results.json')},null,2));
  if(cdp)try{await Promise.race([cdp.send('Browser.close',{},null),delay(2000)]);}catch(_){}if(ws)ws.close();if(browser&&browser.exitCode===null)browser.kill();if(server)await new Promise(resolve=>server.close(resolve));
});
