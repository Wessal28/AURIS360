'use strict';
// Local, complete metadata receipts only. No connection or database mutation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const bodyHash=s=>crypto.createHash('md5').update(s.replace(/\r\n/g,'\n')).digest('hex');
const SETUP='outputs/AURIS360-tools-equipment-review-setup-20261212.sql',QUERY='outputs/AURIS360-tools-equipment-review-preservation-20261212.sql';
const source=read(SETUP),functions=new Map(),bindings=[];
for(const match of source.matchAll(/create or replace function public\.(\w+)\([\s\S]*?\bas (\$\w*\$)([\s\S]*?)\2;/gi))functions.set(match[1],bodyHash(match[3]));
for(const match of source.matchAll(/^\s*(?:execute ')?create trigger (\w+) ([\s\S]*?) on public\.(\w+) for each row execute function public\.(\w+)\(\)/gim))bindings.push({name:match[1],event:match[2],table:match[3],fn:match[4]});
assert.equal(functions.size,15,'Exact three Work and twelve private Tools helpers');
assert.equal(bindings.length,22,'Exact reviewed trigger bindings');
const signature=s=>s.replace(/^public\./,'');
const definition=s=>s.replace(/\bpublic\./g,'').replace(/\s+/g,' ').trim().toLowerCase();
const columns=[
 {table:'tools_register',column:'distribution_board_reference',type:'text',not_null:false,default:null},
 {table:'tool_inspections',column:'tools_failure_requires_release',type:'boolean',not_null:true,default:'false'},
 {table:'tool_inspections',column:'tools_failure_recorded_at',type:'timestamp with time zone',not_null:false,default:null},
 {table:'equipment_maintenance_events',column:'tools_released_at',type:'timestamp with time zone',not_null:false,default:null},
 {table:'equipment_assurance_records',column:'tools_released_at',type:'timestamp with time zone',not_null:false,default:null}
];
function compare(beforeReceipt,afterReceipt){
 const environment=beforeReceipt.environment;
 assert.ok(['staging','production'].includes(environment),'Exact environment is required');assert.equal(afterReceipt.environment,environment);
 for(const receipt of[beforeReceipt,afterReceipt]){
  assert.equal(receipt.sql?.sha256,sha(read(QUERY)),'Exact enriched diagnostic is required');
  assert.ok(receipt.query&&receipt.source_csv?.sha256,'Query and CSV provenance is required');
 }
 const before=beforeReceipt.inventory,after=afterReceipt.inventory;assert.ok(before?.tables&&after?.tables);
 assert.equal(after.checked_by,before.checked_by);assert.equal(after.timezone,before.timezone);
 assert.equal(before.tables.length,14);assert.equal(after.tables.length,14);
 const preserved=[];
 for(const old of before.tables){
  assert.equal(old.installed,true,'Existing table '+old.table);const next=after.tables.find(t=>t.table===old.table);assert.equal(next?.installed,true);
  for(const key of['rows','ids_updated_at_md5','acl','rls','force_rls','authenticated','anon','fingerprint_fields'])assert.deepEqual(next[key],old[key],old.table+'.'+key);
  assert.deepEqual(next.captured_old_columns,old.captured_old_columns,old.table+' frozen column projections');
  assert.deepEqual(old.captured_old_columns?.[environment],old.content_columns,old.table+' baseline covers every actual original column');
  assert.match(old.captured_old_columns_md5?.[environment]||'',/^[a-f\d]{32}$/i,old.table+' complete old-field hash');
  assert.equal(next.captured_old_columns_md5?.[environment],old.captured_old_columns_md5[environment],old.table+' exact original fields');
  preserved.push({table:old.table,rows:old.rows,all_original_fields_ids_timestamps_unchanged:true,acl_rls_unchanged:true});
 }
 for(const old of before.columns)assert.deepEqual(after.columns.find(c=>c.table===old.table&&c.column===old.column),old,'Old column '+old.table+'.'+old.column);
 for(const column of columns)assert.deepEqual(after.columns.find(c=>c.table===column.table&&c.column===column.column),column,'Exact additive column '+column.table+'.'+column.column);
 assert.equal(after.columns.length,before.columns.length+columns.filter(c=>!before.columns.some(old=>old.table===c.table&&old.column===c.column)).length,'Only reviewed columns added');
 for(const field of['constraints','indexes','policies','helpers','source_checks','permission_dependencies','optional_columns'])assert.deepEqual(after[field],before[field],field+' unchanged');
 assert.equal(after.policy_md5,before.policy_md5);assert.equal(after.table_acl_md5,before.table_acl_md5);
 for(const old of before.triggers)assert.deepEqual(after.triggers.find(t=>t.table_name===old.table_name&&t.tgname===old.tgname),old,'Existing body and binding '+old.table_name+'.'+old.tgname);
 for(const old of before.routines.filter(r=>r.installed))assert.deepEqual(after.routines.find(r=>signature(r.signature)===signature(old.signature)),old,'Every existing routine body/security/owner/ACL '+old.signature);
 const verified=[];
 for(const[name,expected]of functions){
  const routine=after.routines.find(r=>signature(r.signature).startsWith(name+'('));assert.equal(routine?.installed,true,'Required helper '+name);
  const body=routine.definition?.match(/\bAS (\$\w*\$)([\s\S]*?)\1/i)?.[2];assert.ok(body,'Complete function definition '+name);assert.equal(bodyHash(body),expected,'Exact reviewed body, CRLF-only normalization '+name);
  const old=before.routines.find(r=>r.installed&&signature(r.signature)===signature(routine.signature));
  assert.equal(routine.security_definer,true);assert.equal(routine.returns_set,false);assert.equal(routine.argument_defaults,0);
  assert.deepEqual(routine.settings,[name.startsWith('guard_work_')?'search_path=pg_catalog, public':'search_path=pg_catalog, public, pg_temp']);
  assert.equal(routine.return_type,name==='tools_equipment_actor'?'uuid':name==='tools_equipment_readiness_blocks'?'text[]':'trigger');
  assert.equal(routine.authenticated_execute,false,'No direct authenticated helper execution');assert.equal(routine.anon_execute,false,'No anonymous helper execution');
  verified.push({signature:routine.signature,exact_reviewed_body:true,previously_installed:Boolean(old),existing_owner_acl_unchanged:old?true:null});
 }
 for(const binding of bindings){
  const actual=after.triggers.find(t=>t.table_name===binding.table&&t.tgname===binding.name);assert.ok(actual,'Required binding '+binding.table+'.'+binding.name);assert.equal(actual.tgenabled,'O');
  assert.equal(definition(actual.definition),definition('CREATE TRIGGER '+binding.name+' '+binding.event+' ON public.'+binding.table+' FOR EACH ROW EXECUTE FUNCTION public.'+binding.fn+'()'));
 }
 const newRoutineNames=new Set(functions.keys());
 for(const next of after.routines.filter(r=>r.installed&&!before.routines.some(old=>old.installed&&signature(old.signature)===signature(r.signature))))assert.ok(newRoutineNames.has(signature(next.signature).split('(')[0]),'Only reviewed new routines');
 for(const next of after.triggers.filter(t=>!before.triggers.some(old=>old.table_name===t.table_name&&old.tgname===t.tgname)))assert.ok(bindings.some(b=>b.table===next.table_name&&b.name===next.tgname),'Only reviewed new bindings');
 assert.deepEqual(after.missing_columns,[]);
 const reminder=after.routines.find(r=>signature(r.signature)==='process_equipment_due_reminders(date)');assert.equal(reminder?.installed,false,'Optional reminders remain absent');
 return{result:'passed',environment,setup_sha256:sha(source),preservation_query_sha256:sha(read(QUERY)),before_query:beforeReceipt.query,after_query:afterReceipt.query,before_csv_sha256:beforeReceipt.source_csv.sha256,after_csv_sha256:afterReceipt.source_csv.sha256,preserved_tables:preserved,functions:verified,bindings_verified:bindings.length,columns_verified:columns.length,all_previous_security_policies_grants_helpers_fleet_functions_and_action_guards_unchanged:true,no_historical_backfill_or_reminders:true,limitations:['Aggregate preservation covers every original captured field without exposing business contents.','This local comparison does not execute authenticated workflows or verify PostgREST; the separate reviewed staging ROLLBACK batch and read-only HTTP checks cover those boundaries.']};
}
module.exports={compare};
if(require.main===module){const[before,after,output]=process.argv.slice(2);if(!before||!after)throw Error('Pass before.json after.json [proof.json] local receipts');try{const proof=compare(JSON.parse(fs.readFileSync(before)),JSON.parse(fs.readFileSync(after)));if(output)fs.writeFileSync(output,JSON.stringify(proof,null,2)+'\n');console.log(JSON.stringify(proof,null,2));}catch(error){console.error(error.message);process.exitCode=1;}}
