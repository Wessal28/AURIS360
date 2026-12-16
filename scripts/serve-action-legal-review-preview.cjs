/* Full actual frontend with independently seeded fictional loopback Auth/REST. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createServer:baseServer,ids,matches}=require('./serve-module-review-preview.cjs');
const {fixture,fixtures,key}=require('../tests/fixtures/action-legal-review-preview.data.cjs');
const root=path.resolve(__dirname,'..');
const clone=x=>JSON.parse(JSON.stringify(x));
function createServer(){
 const server=baseServer(),state=fixture(server.fixtureState,ids),base=server.listeners('request')[0];
 server.removeAllListeners('request');
 function selected(table,url){return (state.tables[table]||[]).filter(r=>[...url.searchParams].every(([k,v])=>matches(r,k,v)));}
 function exact(table,id){return (state.tables[table]||[]).find(r=>String(r.id)===String(id)&&r.company_id===ids.company);}
 function fail(message,status=422,code='22023'){throw Object.assign(Error(message),{status,code});}
 function touch(row){row.updated_at=new Date(Date.now()+(++state.sequence)).toISOString();return row;}
 function gapHistory(gap,command){state.tables.legal_assurance_history.push({id:key(700+(++state.sequence)),company_id:ids.company,entity_table:'compliance_gaps',record_id:gap.id,command,actor_id:ids.user,snapshot:clone(gap),created_at:new Date().toISOString()});}
 function relation(gap,action){
  const rows=state.tables.record_relationships||(state.tables.record_relationships=[]);
  let r=rows.find(r=>r.company_id===ids.company&&r.source_table==='compliance_gaps'&&r.source_id===gap.id&&r.target_table==='action_tracker'&&r.target_id===action.id);
  if(!r){r={id:key(300+(++state.sequence)),company_id:ids.company,source_module:'legal',source_table:'compliance_gaps',source_id:gap.id,source_ref:gap.gap_ref,target_module:'action',target_table:'action_tracker',target_id:action.id,target_ref:action.action_ref,relationship_type:'addresses_gap',relationship_kind:'addresses_gap',created_by:ids.user,created_at:new Date().toISOString()};rows.push(r);}
  return r;
 }
 function gapRpc(p){
  if(p.p_body?.company_id!==ids.company||!p.p_id)fail('Fictional legal gap scope denied.',403,'42501');
  let gap=exact('compliance_gaps',p.p_id),command=p.p_command||'save';
  if(!['save','create_action','link_action'].includes(command))fail('Unsupported fictional gap command.');
  if(command==='save'){
   const fields=['company_id','requirement_id','legislation','section','gap_description','gap_type','risk_level','action_required','responsible_person','target_date','completion_date','action_ref','status','closure_notes'];
   const b=Object.fromEntries(fields.filter(k=>Object.hasOwn(p.p_body,k)).map(k=>[k,p.p_body[k]]));
   if(!String(b.legislation||'').trim()||!String(b.gap_description||'').trim())fail('Fictional gap legislation and description required.');
   if(b.requirement_id&&!exact('legal_requirements',b.requirement_id))fail('Fictional requirement unavailable.',403,'42501');
   if(gap){if(Object.keys(b).every(k=>JSON.stringify(gap[k]??null)===JSON.stringify(b[k]??null)))return {gap:clone(gap),action:gap.action_id?clone(exact('action_tracker',gap.action_id)||null):null,relationship:null,replayed:true};if(p.p_expected!==gap.updated_at)fail('Fictional gap changed. Reopen before retrying.',409,'PT409');if(gap.requirement_id&&b.requirement_id&&gap.requirement_id!==b.requirement_id)fail('Fictional linked requirement is retained.');Object.assign(gap,b);touch(gap);}
   else{gap={...b,id:p.p_id,gap_ref:'GAP-QA-NEW-'+String(++state.sequence),created_by:ids.user,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};state.tables.compliance_gaps.push(gap);}
   gapHistory(gap,'save');return {gap:clone(gap),action:gap.action_id?clone(exact('action_tracker',gap.action_id)||null):null,relationship:null,replayed:false};
  }
  if(!gap)fail('Fictional saved gap unavailable.',403,'42501');
  if(command==='create_action'&&gap.action_id){const prior=exact('action_tracker',gap.action_id);if(!prior)fail('Fictional existing Action unavailable; relationship retained.',403,'42501');return {gap:clone(gap),action:clone(prior),relationship:null,replayed:true};}
  let action=command==='link_action'?exact('action_tracker',p.p_action_id):null;
  if(command==='link_action'&&!action)fail('Fictional Action unavailable.',403,'42501');
  if(action){const old=(state.tables.record_relationships||[]).find(r=>r.company_id===ids.company&&r.source_id===gap.id&&r.target_id===action.id);if(gap.action_id===action.id||old)return {gap:clone(gap),action:clone(action),relationship:old?clone(old):null,replayed:true};}
  if(p.p_expected!==gap.updated_at)fail('Fictional gap changed. Reopen before retrying.',409,'PT409');
  if(!action){const newId=crypto.randomUUID();action={id:newId,company_id:ids.company,action_ref:'MAP-GAP-'+newId.replace(/-/g,'').slice(0,12).toUpperCase(),title:'Close compliance gap: '+gap.gap_description.slice(0,80),description:gap.action_required||gap.gap_description,status:'open',progress_pct:0,priority:gap.risk_level||'medium',action_type:'corrective',source_module:'legal',source_type:'legal',source_id:gap.id,source_ref:gap.gap_ref,assigned_to_name:gap.responsible_person,responsible:gap.responsible_person,target_date:gap.target_date,requires_verification:true,verification_status:'pending',created_by:ids.user,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};state.tables.action_tracker.push(action);}
  const r=relation(gap,action);if(!gap.action_id){gap.action_id=action.id;touch(gap);gapHistory(gap,command);}
  return {gap:clone(gap),action:clone(action),relationship:clone(r),replayed:false};
 }
 function assessmentRpc(p){
  const b=p.p_body||{};if(b.company_id!==ids.company)fail('Fictional assessment scope denied.',403,'42501');
  let row=exact('compliance_assessments',p.p_id),command=p.p_command||'save';
  if(row&&Number(p.p_revision)!==Number(row.revision))fail('Fictional assessment changed.',409,'PT409');
  if(row?.status==='approved'&&command==='save')fail('Fictional approved assessment is read only.');
  if(command==='archive'){row.status='archived';touch(row);return {assessment:clone(row),remediation:[]};}
  const worksheet=clone(p.p_rows||[]);for(const item of worksheet)if(!exact('legal_requirements',item.requirement_id))fail('Fictional requirement scope denied.',403,'42501');
  if(command==='approve'&&(!row||row.status!=='submitted'||!String(p.p_note||'').trim()))fail('Fictional saved submitted assessment and review note required.');
  const counts={compliant:0,partial:0,non_compliant:0,not_applicable:0};for(const w of worksheet)if(Object.hasOwn(counts,w.status))counts[w.status]++;
  const den=counts.compliant+counts.partial+counts.non_compliant;
  const saved={...(row||{}),...b,id:p.p_id,assessment_ref:row?.assessment_ref||'LCA-QA-NEW-'+(++state.sequence),worksheet,revision:(row?.revision||0)+1,total_requirements:worksheet.length,compliant_count:counts.compliant,partial_count:counts.partial,non_compliant_count:counts.non_compliant,na_count:counts.not_applicable,overall_score:den&&!worksheet.some(r=>r.status==='not_assessed')?Math.round((counts.compliant+counts.partial*0.5)/den*100):null,updated_at:new Date().toISOString()};
  if(command==='approve'){saved.status='approved';saved.approved_by=ids.user;saved.approved_at=new Date().toISOString();for(const w of worksheet){const req=exact('legal_requirements',w.requirement_id);req.status=w.status;touch(req);}state.tables.legal_assurance_history.push({id:key(500+(++state.sequence)),company_id:ids.company,entity_table:'compliance_assessments',record_id:saved.id,command:'approve',snapshot:{assessment:clone(saved),note:p.p_note},actor_id:ids.user,created_at:new Date().toISOString()});}
  if(row)Object.assign(row,saved);else state.tables.compliance_assessments.push(saved);
  return {assessment:clone(saved),remediation:[]};
 }
 async function readBody(req){let text='';for await(const chunk of req)text+=chunk;return text?JSON.parse(text):null;}
 server.on('request',async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),name=decodeURIComponent(url.pathname.slice(1)),table=name.startsWith('fictional-backend/rest/v1/')?name.split('/')[3]:null;
  function log(){state.requests.push({method:req.method,path:url.pathname,query:url.search});}
  function send(status,type,body,extra={}){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; worker-src 'none'; object-src 'none'",...extra});res.end(body);}
  try{
   if((!name||name==='index.html')&&req.method==='GET'){log();return send(200,'text/html; charset=utf-8',fs.readFileSync(path.join(root,'index.html'),'utf8').replace('</body>','<script src="/tests/fixtures/action-legal-review-preview.js"></script></body>'));}
   if(name==='tests/fixtures/action-legal-review-preview.js'){log();const b=fs.readFileSync(path.join(root,name));state.assetFingerprints[name]=[crypto.createHash('sha256').update(b).digest('hex')];return send(200,'text/javascript',b);}
   if(table&&req.method==='GET'){
    if(table==='action_tracker'&&(url.searchParams.get('select')||'').split(',').includes('source_table')){log();return send(400,'application/json',JSON.stringify({message:'Fictional actual-schema Action source_table is unavailable.',code:'42703'}));}
    const fault=state.faults.find(f=>f.table===table&&(!f.id||url.searchParams.get(f.key||'id')==='eq.'+f.id)&&(!f.select||url.searchParams.get('select')===f.select)&&(f.remaining===undefined||f.remaining>0));
    if(fault){if(fault.remaining!==undefined)fault.remaining--;if(fault.delay){fault.active=true;await new Promise(r=>setTimeout(r,fault.delay));fault.active=false;if(!server.listening||res.destroyed)return;}if(fault.status){log();return send(fault.status,'application/json',JSON.stringify({message:fault.message||'Fictional source unavailable.',code:fault.code||'42501'}));}}
    if(table==='record_relationships_bidirectional'){
     log();let rows=[];for(const r of state.tables.record_relationships||[]){for(const reverse of [false,true])rows.push({id:r.id,company_id:r.company_id,record_module:reverse?r.target_module:r.source_module,record_table:reverse?r.target_table:r.source_table,record_id:reverse?r.target_id:r.source_id,record_ref:reverse?r.target_ref:r.source_ref,related_module:reverse?r.source_module:r.target_module,related_table:reverse?r.source_table:r.target_table,related_id:reverse?r.source_id:r.target_id,related_ref:reverse?r.source_ref:r.target_ref,relationship_type:r.relationship_type,status:'active',applicability:'applicable',record_valid:true,related_valid:true,record_state:'active',related_state:'active',validation_error:null,created_by:ids.user,created_at:r.created_at,updated_at:r.created_at});}
     rows=rows.filter(row=>[...url.searchParams].every(([k,v])=>matches(row,k,v)));const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||500),total=rows.length;rows=rows.slice(offset,offset+limit);return send(200,'application/json',JSON.stringify(rows),{'Content-Range':offset+'-'+(offset+rows.length-1)+'/'+total});
    }
   }
   if(name.startsWith('fictional-backend/rest/v1/rpc/')){
    log();const rpc=name.split('/').at(-1),body=await readBody(req),entry={method:req.method,table:'rpc/'+rpc,body:clone(body)};state.writeLedger.push(entry);
    if(rpc==='save_legal_gap'){const fault=state.writeFaults.find(f=>f.rpc===rpc&&f.remaining>0);if(fault){fault.remaining--;entry.failed=true;return send(fault.status||503,'application/json',JSON.stringify({message:'Fictional gap save unavailable.'}));}return send(200,'application/json',JSON.stringify(gapRpc(body)));}
    if(rpc==='save_legal_assessment')return send(200,'application/json',JSON.stringify(assessmentRpc(body)));
    if(rpc==='list_inspection_reviewers')return send(200,'application/json','[]');
    if(rpc==='refresh_learning_source_impacts')return send(200,'application/json','[]');
    if(rpc==='add_work_activity'){const row={id:key(600+(++state.sequence)),company_id:body.p_company_id,source_module:body.p_source_module,source_table:body.p_source_table,source_record_id:body.p_source_record_id,activity_type:body.p_activity_type,body:body.p_body,evidence:body.p_evidence,created_at:new Date().toISOString()};state.tables.work_activities.push(row);return send(200,'application/json',JSON.stringify(row));}
    entry.failed=true;state.blocked.push({rpc});return send(400,'application/json',JSON.stringify({message:'Unsupported fictional Action/Legal RPC: '+rpc+'. No external write was made.'}));
   }
   if(table&&req.method!=='GET'){
    const fault=state.writeFaults.find(f=>f.table===table&&f.remaining>0&&(!f.id||url.searchParams.get('id')==='eq.'+f.id));
    if(fault){log();fault.remaining--;const body=await readBody(req);state.writeLedger.push({method:req.method,table,query:url.search,body:clone(body),failed:true});return send(fault.status||503,'application/json',JSON.stringify({message:'Fictional Action save unavailable. Draft retained.'}));}
   }
   return base(req,res);
  }catch(error){return send(error.status||500,'application/json',JSON.stringify({message:error.message,code:error.code}));}
 });
 state.tables.record_relationships=[];state.tables.record_relationship_events=[];
 server.fixtureState=state;return server;
}
module.exports={createServer,ids,fixtures,key};
if(require.main===module){const s=createServer();s.listen(30916,'127.0.0.1',()=>console.log('Fictional Action/Legal actual frontend: http://127.0.0.1:30916/ (isolated only)'));}
