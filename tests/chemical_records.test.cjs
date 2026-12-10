const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../auris-chemical-records.js'),'utf8');
function runtime(extra={}){const state={companyId:'a',userId:'u',role:'manager'},ctx={URL,URLSearchParams,location:{search:''},chemData:[],isMgr:()=>state.role==='manager',escH:v=>String(v).replace(/</g,'&lt;'),AurisChemicalListWorkspace:{session:()=>({...state}),assertSession:c=>{if(c.companyId!==state.companyId||c.userId!==state.userId||c.role!==state.role)throw Error('Session changed');}},api:async()=>[],...extra};vm.createContext(ctx);vm.runInContext(source,ctx);return {ctx,state};}
test('chemical read requires exact company and record',async()=>{const {ctx}=runtime({api:async url=>{assert.match(url,/company_id=eq.a/);return url.startsWith('/chemical_register?')?[{id:'r',company_id:'a'}]:[];}});let shown=false;ctx.chemShowRecord=()=>{shown=true;};assert.equal(await ctx.chemOpenRecordRequest({record:'r',company:'a'}),true);assert.equal(shown,true);await assert.rejects(ctx.chemOpenRecordRequest({record:'r',company:'b'}),/company/);});
test('foreign records and changed sessions are discarded',async()=>{const {ctx,state}=runtime({api:async()=>[{id:'r',company_id:'b'}]});assert.equal(await ctx.chemOpenRecordRequest({record:'r'}),false);ctx.api=async()=>{state.companyId='b';return [];};await assert.rejects(ctx.chemOpenRecordRequest({record:'r'}),/Session changed/);});
test('chemical edit and save require manager in original context',async()=>{const {ctx,state}=runtime({location:{search:'?chemMode=edit'},api:async()=>[{id:'r',company_id:'a'}]});state.role='viewer';await assert.rejects(ctx.chemOpenRecordRequest({record:'r'}),/Manager/);state.role='manager';ctx.chemRecordContext={...state};state.userId='other';assert.throws(()=>ctx.chemAssertEditor(),/Session changed/);});
test('document links reject executable or credential-bearing URLs',()=>{const {ctx}=runtime();for(const value of ['javascript:alert(1)','data:text/html,test','https://user:pass@example.com','relative.pdf'])assert.equal(ctx.chemDocumentHref(value),'');assert.equal(ctx.chemDocumentHref('https://example.com/chemical.pdf'),'https://example.com/chemical.pdf');});
test('chemical fields are escaped, preserve zero, and contain no editing controls',()=>{const {ctx}=runtime();const html=ctx.chemRecordFields({persons_exposed:0,notes:'<script>bad</script>'},[['persons_exposed','Persons exposed'],['notes','Notes']]);assert.match(html,/>0</);assert.match(html,/&lt;script>/);assert.doesNotMatch(html,/<input|<textarea|<script/);});

test('history failure states distinguish setup, access and connection without presenting missing evidence as approved',async()=>{
 for(const [error,kind] of [[{code:'42703',message:'private_backend_column does not exist'},'setup'],[{status:403,message:'private_table denied'},'access'],[{message:'Network failure on private_table'},'connection']]){
  const {ctx}=runtime({api:async path=>{if(path.includes('inventory_events'))return [{company_id:'a',chemical_id:'r',id:'owned'},{company_id:'b',chemical_id:'r',id:'foreign'},{company_id:'a',chemical_id:'other',id:'other'}];throw Object.assign(new Error(error.message),error);}});vm.runInContext(fs.readFileSync('auris-source-recovery.js','utf8'),ctx);const results=await ctx.chemReadRelated({id:'r'},ctx.AurisChemicalListWorkspace.session());assert.equal(results[1].rows.length,1);assert.equal(results[1].rows[0].id,'owned');assert.equal(results[0].failure.kind,kind);assert.equal(results[2].failure.kind,kind);assert.match(results[2].reference,/^CHEM-/);const html=ctx.chemSdsHtml(results[2]);assert.match(html,/data-chem-retry="2"/);assert.match(html,/cannot be inferred/);assert.match(html,/Support reference/);assert.doesNotMatch(html,/private_|No competent validation/);
 }
});

test('a local retry reloads only the failed history, leaves the parent in place and rejects stale sessions',async()=>{
 for(const change of ['none','companyId','userId','role','dismiss']){
  const paths=[],button={},section={dataset:{},isConnected:true,outerHTML:'',setAttribute(){},querySelector:()=>button},host={isConnected:true,removed:false,querySelector:()=>section,remove(){this.removed=true;this.isConnected=false;}};let resolve;const pending=new Promise(done=>resolve=done),{ctx,state}=runtime({document:{getElementById:()=>host},api:async path=>{paths.push(path);return pending;}});const current={...state};section.querySelector=()=>({focus(){},disabled:false});const retry=ctx.chemRetryHistory(2,{id:'r'},current,host);assert.equal(section.dataset.loading,'true');assert.equal(paths.length,1);assert.match(paths[0],/^\/chemical_sds_versions\?/);assert.match(paths[0],/company_id=eq.a&chemical_id=eq.r/);await ctx.chemRetryHistory(2,{id:'r'},current,host);assert.equal(paths.length,1);if(change==='dismiss')host.isConnected=false;else if(change!=='none')state[change]='changed';resolve([{id:'s',company_id:'a',chemical_id:'r',file_name:'Saved SDS'}]);await retry;if(change==='none'){assert.match(section.outerHTML,/Saved SDS/);assert.equal(host.removed,false);}else{assert.equal(section.outerHTML,'');if(change!=='dismiss')assert.equal(host.removed,true);}
 }
});

test('invalid history response is unavailable and a successful empty source remains explicitly empty',async()=>{
 const {ctx}=runtime({api:async path=>path.includes('sds_versions')?{rows:[]}:[]}),results=await ctx.chemReadRelated({id:'r'},ctx.AurisChemicalListWorkspace.session());assert.equal(results[2].error,true);assert.match(ctx.chemRelatedHtml(results[0],'Related use approvals','use'),/No related records/);assert.doesNotMatch(ctx.chemRelatedHtml(results[0],'Related use approvals','use'),/could not be loaded/);
});
test('chemical record printing opens the exact saved product preview in the original company context',async()=>{
 const buttons={},calls=[];const button=key=>buttons[key]||(buttons[key]={events:{},addEventListener:(event,fn)=>buttons[key].events[event]=fn,focus(){}});
 const host={innerHTML:'',addEventListener(){},querySelector:selector=>selector==='.equipment-content'?{insertAdjacentHTML(){}}:selector==='[data-chem-edit]'?null:button(selector)};
 const {ctx}=runtime({document:{getElementById:()=>null,createElement:()=>host,body:{appendChild(){}}},chemExposureValues:r=>r,toast(){},AurisChemicalPrint:{product:async(id,expected)=>calls.push({id,expected})},printRegisterView:()=>{throw Error('Generic screen printing must not run');}});ctx.window=ctx;
 const record={id:'chemical-a',company_id:'a',product_name:'Fictional chemical'};ctx.chemShowRecord(record,{companyId:'a',userId:'u',role:'manager'},[{rows:[]},{rows:[]},{rows:[]}]);
 buttons['[data-chem-print]'].events.click();await Promise.resolve();assert.equal(calls.length,1);assert.equal(calls[0].id,'chemical-a');assert.deepEqual(JSON.parse(JSON.stringify(calls[0].expected)),{company:'a',user:'u',role:'manager'});assert.match(host.innerHTML,/Preview \/ print report/);
});

test('record links preserve company and select chemical view or edit',()=>{const {ctx}=runtime({ccid:()=> 'a',deepLinkRecordUrl:record=>'https://example.com/?module='+record.module+'&company='+record.company_id+'&record='+record.id});const url=new URL(ctx.chemRecordHref('r','edit'));assert.equal(url.searchParams.get('module'),'chemical');assert.equal(url.searchParams.get('company'),'a');assert.equal(url.searchParams.get('chemMode'),'edit');});
test('edit route uses exact loaded record and resets opening flag',async()=>{const {ctx}=runtime({location:{search:'?chemMode=edit'},api:async()=>[{id:'r',company_id:'a',persons_exposed:0}]});ctx.chemEdit=id=>{assert.equal(id,'r');assert.equal(ctx.chemOpeningRecord,true);assert.equal(ctx.chemData[0].persons_exposed,0);};await ctx.chemOpenRecordRequest({record:'r'});assert.equal(ctx.chemOpeningRecord,false);});

test('in-app View and Edit load the exact current company record before showing fresh data',async()=>{
 for(const mode of ['view','edit']){
  const requests=[],opened=[],fresh={id:'r',company_id:'a',product_name:'Fresh product',persons_exposed:0};
  const {ctx}=runtime({location:{search:'?chemMode=edit'},chemData:[{id:'r',company_id:'a',product_name:'Stale product'}],window:{open:()=>assert.fail('No additional app window')},document:{getElementById:()=>null},toast:message=>assert.fail(message),api:async path=>{requests.push(path);return [{...fresh,company_id:'b'},{...fresh,id:'other'},fresh];}});
  ctx.chemReadRelated=async(row,current)=>{assert.equal(row.product_name,'Fresh product');assert.equal(current.companyId,'a');return [];};ctx.chemShowRecord=(row,current)=>opened.push(['view',row.id,row.product_name,current.companyId]);
  ctx.chemEdit=id=>{assert.equal(ctx.chemOpeningRecord,true);const row=ctx.chemData.find(item=>item.id===id);opened.push(['edit',id,row.product_name,row.company_id]);};
  assert.equal(await ctx.chemRecordWindow('r',mode),true);assert.equal(requests.length,1);assert.match(requests[0],/^\/chemical_register\?select=\*&id=eq\.r&company_id=eq\.a$/);assert.deepEqual(opened,[[mode,'r','Fresh product','a']]);assert.equal(ctx.chemOpeningRecord,false);
 }
});

test('an account, company or role switch during in-app record loading cannot show or edit a stale chemical',async()=>{
 for(const mode of ['view','edit'])for(const change of [state=>state.companyId='b',state=>state.userId='other',state=>state.role='viewer']){
  let resolve;const pending=new Promise(done=>{resolve=done;}),messages=[],{ctx,state}=runtime({api:()=>pending,toast:message=>messages.push(message),document:{getElementById:()=>null}});
  ctx.chemShowRecord=()=>assert.fail('No stale View');ctx.chemEdit=()=>assert.fail('No stale Edit');const opening=ctx.chemRecordWindow('r',mode);change(state);resolve([{id:'r',company_id:'a',product_name:'Stale response'}]);assert.equal(await opening,false);assert.match(messages[0],/Session changed/);assert.equal(ctx.chemOpeningRecord,false);
 }
});

const core=fs.readFileSync(path.join(__dirname,'../auris-core.js'),'utf8');
function coreFunction(ctx,name){const start=core.indexOf('function '+name+'('),end=core.indexOf('\n}',start)+2;vm.runInContext((core.slice(start-6,start)==='async '?'async ':'')+core.slice(start,end),ctx);}
test('real chemical editor preserves zero values',()=>{const controls={};const {ctx}=runtime({chemData:[{id:'r',company_id:'a',persons_exposed:0,quantity_stored:0}],document:{getElementById:id=>controls[id]||(controls[id]={style:{},value:''})},chemExposureValues:r=>r,displayRecordRef:()=> 'CHEM-1',chemClearAIReview:()=>{},chemUpdateRiskPreview:()=>{},chemRefreshSdsPreview:()=>{},chemShowForm:()=>{}});ctx.chemOpeningRecord=true;coreFunction(ctx,'chemEdit');ctx.chemEdit('r');assert.equal(controls['chem3persons'].value,0);assert.equal(controls['chem3qty'].value,0);});
test('real save blocks changed company before any upload or write',async()=>{let message='';const {ctx,state}=runtime({toast:text=>message=text});ctx.chemRecordContext={...state};state.companyId='b';coreFunction(ctx,'chemSave');await ctx.chemSave();assert.match(message,/Session changed/);});
