const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('auris-ppe-records.js','utf8');
function runtime(){
 let company='a',manager=true,calls=[],opened=[];
 const c={URL,URLSearchParams,location:{search:''},document:{addEventListener(){},getElementById(){return null;}},window:{open:(url)=>{opened.push(url);return {};}},ccid:()=>company,isMgr:()=>manager,canAccessPage:()=>true,people:[],fillPplDrops(){calls.push('fill');},api:async url=>{calls.push(url);return [{id:'e1',company_id:'a',first_name:'Alice',last_name:'Worker'},{id:'e2',company_id:'b',first_name:'Foreign'}];},toast(){},deepLinkRecordUrl:()=> 'https://example.test/?goto=ppe',escH:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),ppeStripCertMeta:x=>x,PPE_CAT_CFG:{head:{label:'Head protection'}}};
 const context=()=>({companyId:company,userId:'u',role:manager?'manager':'viewer'});c.AurisPpeListWorkspace={session:context,assertSession:expected=>{if(expected.companyId!==company)throw Error('Company changed');return context();}};c.AurisPpeRecordUI={session:context,assertIntent:t=>{if(t.context.companyId!==company)throw Error('Company changed');},takeOrigin:()=>null,beginIntent:()=>({context:context(),origin:null}),currentOrigin:()=>null,restoreOrigin(){}};c.window.AurisPpeRecordUI=c.AurisPpeRecordUI;c.window.AurisPpeListWorkspace=c.AurisPpeListWorkspace;vm.createContext(c);vm.runInContext(fs.readFileSync('ppe-review-status.js','utf8'),c);c.AurisPpeStatus=c.window.AurisPpeStatus;vm.runInContext(source,c);return {c,calls,opened,setCompany:x=>company=x,setManager:x=>manager=x};
}
test('PPE employee refresh loads current tenant before populating and rejects stale company response',async()=>{
 const r=runtime();await r.c.ppeRefreshPeople();assert.match(r.calls[0],/company_id=eq.a/);assert.equal(r.calls[1],'fill');assert.equal(r.c.people.length,1);assert.equal(r.c.people[0].first_name,'Alice');
 r.c.api=async()=>{r.setCompany('b');return [];};await assert.rejects(r.c.ppeRefreshPeople(),/Company changed/);
});
test('PPE view and edit use the current session without opening another app window',async()=>{
 const r=runtime(),requests=[];r.c.document.getElementById=()=>null;r.c.ppeOpenLinkedRecord=async request=>{requests.push(request);return true;};
 await r.c.ppeRecordWindow('catalogue','one','view');r.setManager(false);r.c.ppeRecordWindow('catalogue','one','edit');r.setManager(true);await r.c.ppeRecordWindow('catalogue','one','edit');
 assert.deepEqual(requests.map(request=>request.mode),['view','edit']);assert.ok(requests.every(request=>request.company==='a'&&request.table==='ppe_catalogue'&&request.record==='one'));assert.equal(r.opened.length,0);
});
test('PPE linked record rejects foreign company before reading and never edits in view mode',async()=>{
 const r=runtime();await assert.rejects(r.c.ppeOpenLinkedRecord({table:'ppe_catalogue',record:'one',company:'b'}),/company that owns/);assert.equal(r.calls.length,0);
 r.c.api=async()=>[{id:'one',company_id:'a',name:'Helmet'}];let viewed;r.c.ppeShowRecord=(kind,row)=>viewed=[kind,row.name];r.c.ppeCatEdit=()=>assert.fail('View must not edit');assert.equal(await r.c.ppeOpenLinkedRecord({table:'ppe_catalogue',record:'one',company:'a'}),true);assert.deepEqual(viewed,['catalogue','Helmet']);
});
test('record presentation escapes text, keeps zeros, groups fields, and has no editable inputs',()=>{
 const r=runtime(),html=r.c.ppeRecordDetails('catalogue',{name:'<script>alert(1)</script>',quantity_available:0,category:'head',employee_name:'Alice'});assert.match(html,/&lt;script&gt;/);assert.match(html,/<dd>0<\/dd>/);assert.match(html,/Head protection/);assert.match(html,/People/);assert.doesNotMatch(html,/<input|<textarea|contenteditable/);
});
