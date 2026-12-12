'use strict';
// Local comparison only; never connects to a database or invokes a producer.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),sha=s=>crypto.createHash('sha256').update(s).digest('hex'),md5=s=>crypto.createHash('md5').update(s.replace(/\r\n/g,'\n')).digest('hex');
const SETUP='outputs/AURIS360-audits-inspections-review-setup-20261212.sql',QUERY='outputs/AURIS360-audits-inspections-review-compact-preflight-20261212.sql';
const sql=read(SETUP),contract=JSON.parse(read('tests/fixtures/audits-review-policy-contract-20261212.json')),functions=new Map(),bindings=[];
for(const m of sql.matchAll(/create or replace function public\.(\w+)\([\s\S]*?\bas (\$\w*\$)([\s\S]*?)\2;/gi))functions.set(m[1],md5(m[3]));
for(const m of sql.matchAll(/^\s*execute 'create trigger (\w+) ([\s\S]*?) on public\.(\w+) for each row execute function public\.(\w+)\(\)/gim))bindings.push({name:m[1],event:m[2],table:m[3],fn:m[4]});
assert.equal(functions.size,13);assert.equal(bindings.length,7);
const sig=s=>s.replace(/^public\./,'').replace(/\s+/g,''),name=s=>sig(s).split('(')[0];
const expression=s=>s===null?null:s.replace(/\bpublic\./g,'').replace(/\s+/g,' ').trim();
const definition=s=>expression(s).toLowerCase();
const oldBodies={assign_inspection_reference:'1c540fa6b24cee4c163deafe1ba18b94',process_inspection_due_reminders:'d7b102b84b415fdecc62467297a3416a'};
const history=new Set(['notification_queue','notification_events','user_notifications']);
const columns=[
['inspections','equipment_asset_id','uuid',false,null],['inspections','recurrence_interval','text',true,"'none'::text"],['inspections','reminder_days','integer',true,'7'],['inspections','recurrence_origin_id','uuid',false,null],['inspections','next_due_date','date',false,null],
['inspections','review_status','text',true,"'draft'::text"],['inspections','reviewer_profile_id','uuid',false,null],['inspections','reviewed_by_profile_id','uuid',false,null],['inspections','submitted_at','timestamp with time zone',false,null],['inspections','reviewed_at','timestamp with time zone',false,null],['inspections','review_notes','text',false,null],
['audit_findings','linked_action_id','uuid',false,null],['audit_findings','verification_evidence','text',false,null],
['inspection_reviewer_grants','company_id','uuid',true,null],['inspection_reviewer_grants','profile_id','uuid',true,null],['inspection_reviewer_grants','enabled','boolean',true,'true'],['inspection_reviewer_grants','granted_by','uuid',false,null],['inspection_reviewer_grants','updated_at','timestamp with time zone',true,'now()'],
['inspection_escalation_policy','company_id','uuid',true,null],['inspection_escalation_policy','enabled','boolean',true,'true'],['inspection_escalation_policy','due_soon_days','integer',true,'7'],['inspection_escalation_policy','level_1_overdue_days','integer',true,'1'],['inspection_escalation_policy','level_2_overdue_days','integer',true,'7'],['inspection_escalation_policy','level_3_overdue_days','integer',true,'21'],['inspection_escalation_policy','updated_at','timestamp with time zone',true,'now()']
].map(([table,column,type,not_null,defaultValue])=>({table,column,type,not_null,default:defaultValue}));
const statusOld="CHECK ((status = ANY (ARRAY['open'::text, 'in_progress'::text, 'closed'::text, 'accepted'::text])))",statusNew="CHECK ((status = ANY (ARRAY['open'::text, 'in_progress'::text, 'awaiting_verification'::text, 'closed'::text, 'accepted'::text])))";
function functionBody(routine){return routine.definition?.match(/\bAS (\$\w*\$)([\s\S]*?)\1/i)?.[2];}
function knownUpgrade(old,next){return oldBodies[name(old.signature)]===old.crlf_normalized_body_md5&&functions.get(name(next.signature))===md5(functionBody(next));}
function compare(beforeReceipt,afterReceipt){
 const environment=beforeReceipt.environment;assert.ok(['staging','production'].includes(environment));assert.equal(afterReceipt.environment,environment);
 for(const receipt of[beforeReceipt,afterReceipt]){assert.equal(receipt.sql?.sha256,sha(read(QUERY)),'Exact compact diagnostic required');assert.ok(receipt.query&&receipt.source_csv?.sha256,'Complete provenance required');}
 const before=beforeReceipt.inventory,after=afterReceipt.inventory;assert.equal(before.tables.length,13);assert.equal(after.tables.length,13);assert.equal(after.checked_by,before.checked_by);assert.equal(after.timezone,before.timezone);
 const preserved=[],volatileSnapshots=[];
 for(const old of before.tables.filter(t=>t.installed)){
  const next=after.tables.find(t=>t.table===old.table);assert.equal(next?.installed,true);
  for(const field of['rls','force_rls','acl','authenticated','anon','identity_columns','fingerprint_scope'])assert.deepEqual(next[field],old[field],old.table+'.'+field);
  if(history.has(old.table)){
   assert.equal(old.fingerprint_scope,'identity_time_only_volatile');assert.equal(next.column_value_md5,null);assert.equal(next.full_content_md5,null);
   volatileSnapshots.push({table:old.table,before_rows:old.rows,after_rows:next.rows,identity_time_snapshot_unchanged:old.ids_updated_at_md5===next.ids_updated_at_md5,security_unchanged:true});
  }else{
   assert.equal(old.fingerprint_scope,'all_columns');assert.equal(next.rows,old.rows,old.table+' count');assert.equal(next.ids_updated_at_md5,old.ids_updated_at_md5,old.table+' IDs/times');
   if(old.rows>0)assert.deepEqual(Object.keys(old.column_value_md5).sort(),old.content_columns,old.table+' every original field covered');
   for(const[field,hash]of Object.entries(old.column_value_md5))assert.equal(next.column_value_md5[field],hash,old.table+'.'+field+' original value digest');
   preserved.push({table:old.table,rows:old.rows,every_original_field_id_timestamp_unchanged:true,acl_rls_unchanged:true});
  }
 }
 for(const table of after.tables.filter(t=>!before.tables.find(old=>old.table===t.table)?.installed)){
  assert.ok(['inspection_reviewer_grants','inspection_escalation_policy'].includes(table.table));assert.equal(table.rls,true);assert.equal(table.force_rls,false);assert.equal(table.rows,0);
  assert.deepEqual(table.anon,{select:false,insert:false,update:false,delete:false});
  assert.deepEqual(table.authenticated,table.table==='inspection_escalation_policy'?{select:true,insert:true,update:true,delete:false}:{select:false,insert:false,update:false,delete:false});
 }
 for(const old of before.columns)assert.deepEqual(after.columns.find(c=>c.table===old.table&&c.column===old.column),old,'Old column '+old.table+'.'+old.column);
 for(const column of columns)assert.deepEqual(after.columns.find(c=>c.table===column.table&&c.column===column.column),column,'Reviewed field '+column.table+'.'+column.column);
 assert.equal(after.columns.length,before.columns.length+columns.filter(c=>!before.columns.some(old=>old.table===c.table&&old.column===c.column)).length,'Only reviewed fields added');
 assert.deepEqual(after.helpers,before.helpers,'Existing auth/permission/closure helpers exact');assert.deepEqual(after.scheduler,before.scheduler,'Existing scheduler/worker digests exact');assert.deepEqual(after.permission_dependency_columns,before.permission_dependency_columns);assert.deepEqual(after.public_schema_usage,before.public_schema_usage);assert.equal(after.api_schema_setting,before.api_schema_setting);
 for(const old of before.constraints){
  const next=after.constraints.find(c=>c.table===old.table&&c.name===old.name);assert.ok(next);
  if(old.table==='audit_findings'&&old.name==='audit_findings_status_check'&&old.definition===statusOld){assert.deepEqual(next,{...old,definition:statusNew});}else assert.deepEqual(next,old,'Old constraint '+old.name);
 }
 for(const expected of contract.constraints)assert.deepEqual(after.constraints.find(c=>c.table===expected.table&&c.name===expected.name),expected,'Exact setup FK/PK/check '+expected.name);
 const addedConstraintNames=new Set(['inspections_review_status_check','inspections_recurrence_interval_check','inspections_reminder_days_check']);
 for(const next of after.constraints.filter(c=>!before.constraints.some(old=>old.table===c.table&&old.name===c.name)))assert.ok(contract.constraints.some(c=>c.table===next.table&&c.name===next.name)||next.table==='inspections'&&addedConstraintNames.has(next.name),'Only reviewed new constraints');
 for(const old of before.indexes)assert.ok(after.indexes.some(i=>JSON.stringify(i)===JSON.stringify(old)),'Old index '+old.name);
 const addedIndexNames=new Set(['inspections_company_equipment_asset_idx','inspections_recurrence_origin_idx','audit_findings_linked_action_idx','inspection_escalation_policy_pkey','inspection_reviewer_grants_pkey']);
 for(const next of after.indexes.filter(i=>!before.indexes.some(old=>old.table===i.table&&old.name===i.name)))assert.ok(addedIndexNames.has(next.name),'Only reviewed new indexes');
 for(const old of before.policies)assert.ok(after.policies.some(p=>JSON.stringify(p)===JSON.stringify(old)),'Old policy '+old.table_name+'.'+old.polname);
 const authRoles=before.policies.find(p=>p.table_name==='inspections'&&p.polname==='tenant_all')?.roles;assert.ok(authRoles);
 for(const expected of contract.policies){const actual=after.policies.find(p=>p.table_name===expected.table_name&&p.polname===expected.polname);assert.ok(actual);assert.equal(actual.roles,authRoles);for(const key of['polcmd','polpermissive'])assert.equal(actual[key],expected[key]);for(const key of['using_expression','check_expression'])assert.equal(expression(actual[key]),expression(expected[key]),'Exact parser grouping retained '+expected.polname+'.'+key);}
 for(const next of after.policies.filter(p=>!before.policies.some(old=>old.table_name===p.table_name&&old.polname===p.polname)))assert.ok(contract.policies.some(p=>p.table_name===next.table_name&&p.polname===next.polname),'Only reviewed policy added');
 for(const old of before.routines.filter(r=>r.installed)){
  const next=after.routines.find(r=>sig(r.signature)===sig(old.signature));assert.ok(next?.installed);const expected=structuredClone(old);
  if(knownUpgrade(old,next))for(const key of['definition','body_md5','crlf_normalized_body_md5'])expected[key]=next[key];
  assert.deepEqual(next,expected,'Existing body/security/owner/ACL '+old.signature);
 }
 const verified=[];
 for(const[fn,hash]of functions){
  const routine=after.routines.find(r=>name(r.signature)===fn);assert.equal(routine?.installed,true,fn);const body=functionBody(routine);assert.ok(body);assert.equal(md5(body),hash,'Exact reviewed body '+fn);
  const header=routine.definition.slice(0,routine.definition.indexOf(body));assert.doesNotMatch(header,/\b(?:STABLE|IMMUTABLE)\b/i,'Required VOLATILE '+fn);
  const rpc=['list_inspection_reviewers','set_inspection_reviewer_grant','reassign_inspection_reviewer','submit_inspection_for_review','decide_inspection_review'].includes(fn);
  const definer=rpc||fn==='process_inspection_due_reminders'||fn==='guard_inspection_section_access'||fn.startsWith('guard_audit_');assert.equal(routine.security_definer,definer);
  assert.equal(routine.return_type,rpc?fn==='list_inspection_reviewers'?'record':fn==='set_inspection_reviewer_grant'?'boolean':'inspections':fn==='process_inspection_due_reminders'?'jsonb':'trigger');assert.equal(routine.returns_set,fn==='list_inspection_reviewers');
  assert.deepEqual(routine.settings,fn.startsWith('guard_audit_')?['search_path=pg_catalog, public, pg_temp']:fn==='guard_inspection_section_access'?['search_path=pg_catalog, public']:rpc||fn==='process_inspection_due_reminders'?['search_path=public']:null);
  if(rpc){assert.equal(routine.authenticated_execute,true);assert.equal(routine.anon_execute,false);}
  if(fn==='process_inspection_due_reminders'){assert.equal(routine.authenticated_execute,false);assert.equal(routine.anon_execute,false);assert.equal(routine.service_role_execute,true);}
  const old=before.routines.find(r=>r.installed&&sig(r.signature)===sig(routine.signature));
  if(fn.startsWith('guard_audit_')||!old&&!rpc&&fn!=='process_inspection_due_reminders'){assert.equal(routine.authenticated_execute,false);assert.equal(routine.anon_execute,false);}
  verified.push({signature:routine.signature,exact_reviewed_body:true,volatile:true,previously_installed:Boolean(old),existing_owner_acl_unchanged:old?true:null});
 }
 for(const old of before.triggers){const next=after.triggers.find(t=>t.table_name===old.table_name&&t.tgname===old.tgname);assert.ok(next);const expected=structuredClone(old),oldRoutine=before.routines.find(r=>sig(r.signature)===sig(old.function_name)),newRoutine=after.routines.find(r=>sig(r.signature)===sig(old.function_name));if(oldRoutine&&newRoutine&&knownUpgrade(oldRoutine,newRoutine))expected.body_md5=next.body_md5;assert.deepEqual(next,expected,'Old binding/helper '+old.tgname);}
 for(const b of bindings){const actual=after.triggers.find(t=>t.table_name===b.table&&t.tgname===b.name);assert.ok(actual);assert.equal(actual.tgenabled,'O');assert.equal(definition(actual.definition),definition('CREATE TRIGGER '+b.name+' '+b.event+' ON public.'+b.table+' FOR EACH ROW EXECUTE FUNCTION public.'+b.fn+'()'));}
 for(const next of after.triggers.filter(t=>!before.triggers.some(old=>old.table_name===t.table_name&&old.tgname===t.tgname)))assert.ok(bindings.some(b=>b.table===next.table_name&&b.name===next.tgname));
 for(const next of after.routines.filter(r=>r.installed&&!before.routines.some(old=>old.installed&&sig(old.signature)===sig(r.signature))))assert.ok(functions.has(name(next.signature)),'Only reviewed routine added');
 assert.deepEqual(after.missing_columns,[]);
 return{result:'passed',environment,setup_sha256:sha(sql),query_sha256:sha(read(QUERY)),before_query:beforeReceipt.query,after_query:afterReceipt.query,before_csv_sha256:beforeReceipt.source_csv.sha256,after_csv_sha256:afterReceipt.source_csv.sha256,preserved_business_tables:preserved,notification_history_snapshots:volatileSnapshots,functions:verified,bindings_verified:7,field_contracts_verified:25,existing_security_policies_grants_auth_helpers_workers_and_independent_guards_unchanged:true,new_configuration_tables_empty_and_scoped:true,limitations:['Notification history is independently volatile: only count/identity-time snapshots are recorded and payload preservation is not claimed for live history.','This comparison does not execute a producer, delivery worker, scheduler, review or PostgREST request; exact local/CI and reviewed staging rollback evidence are separate.']};
}
module.exports={compare};
if(require.main===module){const[before,after,output]=process.argv.slice(2);if(!before||!after)throw Error('Pass before.json after.json [proof.json] local receipts');try{const proof=compare(JSON.parse(fs.readFileSync(before)),JSON.parse(fs.readFileSync(after)));if(output)fs.writeFileSync(output,JSON.stringify(proof,null,2)+'\n');console.log(JSON.stringify(proof,null,2));}catch(error){console.error(error.message);process.exitCode=1;}}
