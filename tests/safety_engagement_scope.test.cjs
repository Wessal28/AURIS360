const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('safety-engagement.js','utf8');
function runtime(){
 const storage=new Map(),requests=[],renders=[],nodes={'page-engagement':{classList:{contains:()=>true}},'se-drawer':{classList:{remove(){}}},'se-drawer-panel':{replaceChildren(){}}};
 const c={prof:{id:'admin',role:'sephs_admin',company_id:'home'},co:{id:'home',name:'Home company'},sephsCompanyContext:'a',saCompanyList:[{id:'a',name:'Selected A'},{id:'b',name:'Selected B'}],isSA:()=>true,ccid:()=>c.sephsCompanyContext||'home',activeRole:()=>c.prof.role,canAccessPage:()=>true,console,Date,Set,encodeURIComponent,decodeURIComponent,setTimeout,clearTimeout,
 document:{readyState:'loading',addEventListener(){},getElementById:id=>nodes[id]||null,querySelector:()=>null},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v))},api:async(path,options)=>{requests.push({path,options});return [];},toast(){},confirm:()=>false,saCompanySetContext(id){c.sephsCompanyContext=id;},saCompanyPick(id){c.saCompanySetContext(id);return Promise.resolve(true);}};
 c.window=c;c.globalThis=c;c.__renders=renders;vm.createContext(c);
 const injected=source.replace('\nfunction register(){','\nwindow.__scopeTest={SE:SE,syncScope:syncScope,scopeToken:scopeToken,scopeApi:scopeApi,loadData:loadData,filterContext:filterContext,companyName:companyName,findBy:findBy,persist:persist,readLocalDrafts:readLocalDrafts,writeLocalDrafts:writeLocalDrafts};render=function(){syncScope();__renders.push({scope:SE.scope,data:SE.data});};\nfunction register(){');vm.runInContext(injected,c);
 return {c,t:c.__scopeTest,storage,requests,renders,nodes};
}
test('selected company display uses the global ID and never the administrator home label',()=>{
 const r=runtime();r.t.syncScope();assert.match(r.t.filterContext(),/Selected A/);assert.doesNotMatch(r.t.filterContext(),/Home company/);assert.match(r.t.filterContext(),/<select disabled[^>]+id="se-company"[^>]*><option value="a"/);
 r.c.AurisPlatformServices={auth:{current:()=>({company:{id:'a'}})}};assert.equal(r.t.companyName(),'Selected A');
 r.c.saCompanyList=[];assert.doesNotMatch(r.t.filterContext(),/Home company/);r.c.saCompanySetContext(null);assert.equal(r.t.SE.data.programmes.length,0);assert.match(r.t.filterContext(),/Select a company in the global header/);
});
test('old-company read responses cannot overwrite the newly selected company cache',async()=>{
 const r=runtime(),pending=[];r.c.api=(path)=>new Promise(resolve=>pending.push({path,resolve}));const old=r.t.loadData(true);assert.equal(pending.length,15);
 r.c.saCompanySetContext('b');const fresh=r.t.loadData(true);assert.equal(pending.length,30);
 pending.slice(15).forEach(x=>x.resolve([{id:'b-row',company_id:'b'}]));await fresh;assert.equal(r.t.SE.data.programmes[0].id,'b-row');
 pending.slice(0,15).forEach(x=>x.resolve([{id:'a-row',company_id:'a'}]));await old;assert.equal(r.t.SE.data.programmes[0].id,'b-row');assert.ok(r.requests.every(x=>!x.path.includes('home')));
});
test('transport stamps read/update filters, rejects foreign payloads/responses and scope changes',async()=>{
 const r=runtime();r.t.syncScope();await r.t.scopeApi('/engagement_programmes?id=eq.row',{m:'PATCH',b:{status:'draft'}});assert.match(r.requests[0].path,/company_id=eq.a/);
 await assert.rejects(r.t.scopeApi('/engagement_programmes?company_id=eq.b'),/company, account or role changed/);await assert.rejects(r.t.scopeApi('/engagement_programmes',{m:'POST',b:{company_id:'b'}}),/company, account or role changed/);
 r.c.api=async()=>[{id:'foreign',company_id:'b'}];await assert.rejects(r.t.scopeApi('/engagement_programmes'),/response did not match/);
 r.c.api=async()=>({});await assert.rejects(r.t.scopeApi('/engagement_programmes'),/records could not be read/);
 let finish;r.c.api=()=>new Promise(resolve=>finish=resolve);const pending=r.t.scopeApi('/engagement_programmes');r.c.prof.role='employee';finish([]);await assert.rejects(pending,/company, account or role changed/);
});
test('foreign local drafts stay unavailable and are not erased while current drafts migrate to scoped keys',()=>{
 const r=runtime();r.t.syncScope();const mine={id:'mine',company_id:'a',owner_id:'admin',local_only:true},otherCompany={id:'other',company_id:'b',owner_id:'admin',local_only:true},otherUser={id:'other-user',company_id:'a',owner_id:'employee',local_only:true};r.storage.set('auris360_se_drafts',JSON.stringify([mine,otherCompany,otherUser]));
 assert.deepEqual(Array.from(r.t.readLocalDrafts(),x=>x.id),['mine']);r.t.writeLocalDrafts([mine]);assert.deepEqual(JSON.parse(r.storage.get('auris360_se_drafts')).map(x=>x.id),['other','other-user']);assert.equal(JSON.parse(r.storage.get('auris360_se_drafts:a:admin'))[0].id,'mine');
 r.c.saCompanySetContext('b');assert.deepEqual(Array.from(r.t.readLocalDrafts(),x=>x.id),['other']);
});
test('retained callbacks and exports cannot operate old data after a company switch',async()=>{
 const r=runtime();r.t.syncScope();r.t.SE.data.reports=[{id:'report-a',company_id:'a',dataset:'results'}];r.t.SE.data.results=[{id:'result-a',company_id:'a',period:r.t.SE.period}];r.c.sephsCompanyContext='b';r.c.seGenerateReport('report-a');assert.equal(r.requests.length,0);assert.equal(r.t.SE.data.reports.length,0);
 r.c.prof.id=null;await assert.rejects(r.t.scopeApi('/engagement_programmes'),/company, account or role changed/);
});
test('a completed create cannot populate another context when its audit response arrives late',async()=>{
 const r=runtime();r.t.syncScope();let finish;r.c.api=async(path)=>path.includes('engagement_audit_events')?new Promise(resolve=>finish=resolve):[{id:'new-a',company_id:'a'}];const pending=r.t.persist('programmes',{company_id:'a',name:'A programme'});await new Promise(resolve=>setImmediate(resolve));r.c.saCompanySetContext('b');finish([]);await assert.rejects(pending,/company, account or role changed/);assert.equal(r.t.SE.data.programmes.length,0);
});
test('global selection clears records and a stale failure cannot mark the next company unavailable',async()=>{
 const r=runtime();r.t.syncScope();r.t.SE.loaded=true;r.t.SE.data.programmes=[{id:'a-record',company_id:'a'}];r.t.SE.data.credits=[{id:'credit-a',company_id:'a'}];
 let fail;r.c.api=()=>new Promise((_,reject)=>fail=reject);const decision=r.c.seValidationDecision('credit-a','accepted');r.c.saCompanySetContext('b');assert.equal(r.t.SE.data.programmes.length,0);r.t.SE.schemaReady=true;fail(new Error('Old request failed'));await decision;assert.equal(r.t.SE.schemaReady,true);assert.equal(r.t.SE.data.credits.length,0);
});
test('ordinary users follow the assigned company and empty represented writes fail',async()=>{
 const r=runtime();r.c.prof.role='employee';r.c.isSA=()=>false;r.c.ccid=()=>r.c.prof.company_id;r.t.syncScope();assert.match(r.t.filterContext(),/Home company/);assert.doesNotMatch(r.t.filterContext(),/Selected A/);
 await assert.rejects(r.t.scopeApi('/engagement_programmes?id=eq.missing',{m:'PATCH',b:{status:'draft'},p:'return=representation'}),/no longer available/);
});
test('company switch during review autosave cannot reopen or restore another tenant review',async()=>{
 const r=runtime();r.t.syncScope();const review={id:'review-a',company_id:'a',period:r.t.SE.period,record_version:1};r.t.SE.activeReview=review;r.t.SE.activeResultId='result-a';r.t.SE.reviewStep=2;r.t.SE.data.teamReviews=[review];let finish;r.c.api=()=>new Promise(resolve=>finish=resolve);const pending=r.c.seReviewStep(3);r.c.saCompanySetContext('b');assert.equal(r.t.SE.activeReview,null);assert.equal(r.t.SE.activeResultId,null);finish([{id:'review-a',company_id:'a'}]);await pending;assert.equal(r.t.SE.activeReview,null);assert.equal(r.t.SE.reviewStep,1);
});
test('cancelled global company selection preserves unsaved fields and the existing company',async()=>{
 const r=runtime();r.t.syncScope();r.t.SE.drawerDirty=true;r.nodes['se-drawer-panel'].value='Unsaved programme';assert.equal(await r.c.saCompanyPick('b'),false);assert.equal(r.c.sephsCompanyContext,'a');assert.equal(r.t.SE.drawerDirty,true);assert.equal(r.nodes['se-drawer-panel'].value,'Unsaved programme');
 r.c.confirm=()=>true;assert.equal(await r.c.saCompanyPick('b'),true);assert.equal(r.c.sephsCompanyContext,'b');assert.equal(r.t.SE.drawerDirty,false);
});
test('malformed legacy draft JSON does not hide valid current-company stored drafts',()=>{
 const r=runtime();r.t.syncScope();r.storage.set('auris360_se_drafts','malformed');r.storage.set('auris360_se_drafts:a:admin',JSON.stringify([{id:'valid',company_id:'a',owner_id:'admin',local_only:true}]));assert.deepEqual(Array.from(r.t.readLocalDrafts(),x=>x.id),['valid']);
});
test('a direct-link context change also stops before discarding unsaved fields',()=>{
 const r=runtime();r.t.syncScope();r.t.SE.drawerDirty=true;assert.throws(()=>r.c.saCompanySetContext('b'),/Company switch cancelled/);assert.equal(r.c.sephsCompanyContext,'a');assert.equal(r.t.SE.drawerDirty,true);
});
test('device storage failure retains the hazard form and never reports a durable save',()=>{
 const r=runtime();r.t.syncScope();r.nodes['se-haz-observation']={value:'Unsaved observed hazard'};const messages=[];r.c.toast=m=>messages.push(m);r.c.localStorage.setItem=()=>{throw Error('Quota exceeded');};r.c.seSaveHazard(false);assert.equal(r.t.SE.data.drafts.length,0);assert.equal(r.nodes['se-haz-observation'].value,'Unsaved observed hazard');assert.match(messages[0],/could not be saved/);assert.equal(r.renders.length,0);
});
