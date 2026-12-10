const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=fs.readFileSync('auris-core.js','utf8');
function section(a,b){const start=core.indexOf(a),end=core.indexOf(b,start);assert.ok(start>=0&&end>start,a);return core.slice(start,end);}
function setup(record=null){
 const fields={'ra-status-sel':{value:record?.status||'draft'},'ra-title':{value:'Recorded HIRA'},'ra-assessed-by':{value:'Assessor'},'ra-date':{value:'2026-12-10'},'ra-review-date':{value:'2027-12-10'}};
 const calls=[],messages=[],effects=[];const ctx={document:{getElementById:id=>fields[id]||null},prof:{id:'actor',role:'admin'},ccid:()=> 'company-a',raAllData:record?[record]:[],raEditingId:record?.id||null,raEditingType:'hira',raLegalRefs:[],raCurrentRevision:1,raMatrixSnapshot:null,window:null,workflowCanMutate:()=>true,controlledRecordCanEdit:()=>true,raCollectRows:()=>[{category:'Recorded legacy category',hazard:'Hazard',rr:4,res_rr:4}],raRowHasContent:()=>true,locationIdentityPayload:()=>({}),toast:message=>messages.push(message),auditLabel:v=>v,console,wsRecordReturnMatches:()=>false,raRenderWorkflowBar:()=>{},raAudit:action=>effects.push(action),raSyncToMAP:async()=>{},raQueueApprovalRequest:async()=>effects.push('approval request'),raGetActiveApprovalWorkflow:async()=>null,raQueueApprovalNotice:async()=>effects.push('approval notice'),raQueueStatusNotice:async()=>effects.push('status notice'),apiWriteWithMissingColumnFallback:async(url,options)=>{calls.push({url,options});return [];}};ctx.window=ctx;vm.createContext(ctx);
 vm.runInContext(section('var CORE_WORKFLOW_TRANSITIONS=','// DEDUP: aiOpen'),ctx);vm.runInContext(section('function raControlSubmissionIssue(','function raSubmissionFeedback('),ctx);ctx.raSubmissionFeedback=message=>messages.push(message);vm.runInContext(section('async function raSave(','async function raGetActiveApprovalWorkflow('),ctx);
 return {ctx,fields,calls,messages,effects};
}
test('new assessments cannot bypass the Draft entry by requested status or a tampered dropdown',async()=>{
 for(const [target,dropdown] of [['active','draft'],['pending_review','draft'],[undefined,'rejected'],[undefined,'archived']]){const h=setup();h.fields['ra-status-sel'].value=dropdown;await h.ctx.raSave(target);assert.equal(h.calls.length,0);assert.match(h.messages.join(' '),/Draft first/);}
 const h=setup();await h.ctx.raSave('draft');assert.equal(h.calls.length,1);assert.equal(h.calls[0].url,'/risk_assessments');assert.equal(h.calls[0].options.b.status,'draft');assert.deepEqual(h.effects,[]);
});
test('content saves retain saved Active/Rejected status instead of interpreting Save Draft as release',async()=>{
 for(const status of ['active','rejected']){const record={id:'ra-a',company_id:'company-a',status},h=setup(record);h.fields['ra-status-sel'].value='draft';await h.ctx.raSave('draft');assert.equal(h.calls.length,1,status);assert.equal(h.calls[0].options.b.status,status);assert.equal(record.status,status);assert.deepEqual(h.effects,['update']);}
});
test('direct activation is denied by the existing workflow and ordinary submission retains its approval effects',async()=>{
 const h=setup({id:'ra-a',company_id:'company-a',status:'draft'});await h.ctx.raSave('active');assert.equal(h.calls.length,0);assert.match(h.messages.join(' '),/cannot move directly/);
 await h.ctx.raSave('pending_review');assert.equal(h.calls.length,1);assert.equal(h.calls[0].options.b.status,'pending_review');assert.deepEqual(h.effects,['approval request','approval notice','submit']);
});
test('missing HIRA category blocks submission but not factual Draft or content-only legacy edits',async()=>{
 const row={category:'',hazard:'Hazard',rr:4,res_rr:4},h=setup({id:'ra-a',company_id:'company-a',status:'draft'});h.ctx.raCollectRows=()=>[row];await h.ctx.raSave('pending_review');assert.equal(h.calls.length,0);assert.match(h.messages.join(' '),/HIRA hazard category/);await h.ctx.raSave('draft');assert.equal(h.calls.length,1);
 const legacy=setup({id:'old',company_id:'company-a',status:'rejected'});legacy.ctx.raCollectRows=()=>[row];await legacy.ctx.raSave('draft');assert.equal(legacy.calls.length,1);assert.equal(legacy.calls[0].options.b.status,'rejected');
});
test('unknown or foreign saved identity and denied module access cannot write',async()=>{
 for(const change of [h=>{h.ctx.raAllData=[];},h=>{h.ctx.raAllData[0].company_id='company-b';},h=>{h.ctx.AurisUserAccess={allowed:()=>false};}]){const h=setup({id:'ra-a',company_id:'company-a',status:'draft'});change(h);await h.ctx.raSave('draft');assert.equal(h.calls.length,0);}
});
test('published workflow denial remains authoritative for submission',async()=>{const h=setup({id:'ra-a',company_id:'company-a',status:'draft'});h.ctx.AurisModuleRegistry={workflowOf:()=>({entity:'risk_assessment'})};h.ctx.AurisWorkflowService={canTransition:()=>false};await h.ctx.raSave('pending_review');assert.equal(h.calls.length,0);assert.match(h.messages.join(' '),/cannot move directly/);});
test('approval buttons follow the assigned approval role and existing transition policy',()=>{
 const slot={innerHTML:''},c={document:{getElementById:()=>slot},prof:{role:'risk_reviewer'},raApprovalStepAllows:()=>false,canAdministerControlledRecord:()=>false,coreWorkflowTransitionAllowed:()=>true};c.window=c;vm.createContext(c);vm.runInContext(section('function raRenderPermittedApprovalActions(','function raGetFieldValue('),c);
 c.raRenderPermittedApprovalActions({status:'pending_review'},{approver_role:'other'});assert.equal(slot.innerHTML,'');c.raApprovalStepAllows=()=>true;c.raRenderPermittedApprovalActions({status:'pending_review'},{approver_role:'risk_reviewer'});assert.match(slot.innerHTML,/Approve/);assert.doesNotMatch(slot.innerHTML,/Reject/);c.coreWorkflowTransitionAllowed=()=>false;c.raRenderPermittedApprovalActions({status:'pending_review'},{});assert.equal(slot.innerHTML,'');
});
test('status controls present one recorded state and only enable a saved permitted submit action',()=>{
 const select={value:'',disabled:false,options:[],set innerHTML(_v){this.options=[];},appendChild(node){this.options.push(node);}},save={},submit={},fields={'ra-status-sel':select,'ra-save-draft-btn':save,'ra-submit-btn':submit};
 const c={document:{getElementById:id=>fields[id]||null,createElement:()=>({})},RA_STATUS_CFG:{draft:['','','Draft'],active:['','','Active']},auditLabel:String,controlledRecordCanEdit:()=>true,canAccessPage:()=>true,coreWorkflowDirectEditAllowed:(_module,from,to)=>from==='draft'&&to==='pending_review',prof:{role:'manager'}};c.window=c;vm.createContext(c);vm.runInContext(section('function raSyncStatusControls(','async function raRenderApprovalRoute('),c);
 c.raSyncStatusControls(null);assert.equal(select.options.length,1);assert.equal(select.value,'draft');assert.equal(select.disabled,true);assert.equal(submit.disabled,true);
 c.raSyncStatusControls({id:'saved',status:'draft'});assert.equal(submit.disabled,false);
 c.raSyncStatusControls({id:'saved',status:'active'});assert.equal(select.options.length,1);assert.equal(select.value,'active');assert.match(save.innerHTML,/Save changes/);assert.equal(submit.disabled,true);
});
