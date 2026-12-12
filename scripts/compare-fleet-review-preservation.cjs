'use strict';
// Local comparison of complete read-only receipts only; no connection or mutation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),sha=s=>crypto.createHash('sha256').update(s).digest('hex'),md5=s=>crypto.createHash('md5').update(s.replace(/\r/g,'')).digest('hex');
const SETUP='outputs/AURIS360-fleet-review-setup-20261212.sql',QUERY='outputs/AURIS360-fleet-review-preservation-20261212.sql';
const source=read(SETUP),expectedFunctions=new Map();
for(const match of source.matchAll(/^create or replace function public\.(\w+)\([\s\S]*?as (\$\w*\$)([\s\S]*?)\2;/gim))expectedFunctions.set(match[1],md5(match[3]));
assert.equal(expectedFunctions.size,8,'Expected exact eight reviewed function bodies');
const expectedBindings={
 fleet_inspection_edit_audit_update:['tool_inspections','AFTER UPDATE','audit_fleet_inspection_edit'],
 fleet_service_schedule_audit_update:['equipment_maintenance_events','BEFORE UPDATE','audit_fleet_service_schedule'],
 fleet_service_release_guard:['equipment_maintenance_events','BEFORE INSERT OR UPDATE','guard_fleet_service_release'],
 fleet_vehicle_reactivation_guard:['tools_register','BEFORE UPDATE','guard_fleet_vehicle_reactivation'],
 fleet_incident_review_task:['events','AFTER INSERT OR UPDATE OF vehicle_reg, status','flag_fleet_incident_review'],
 esg_fuel_assurance_guard:['fuel_consumption','BEFORE INSERT OR UPDATE','esg_fuel_assurance_guard']
};
const normalDefinition=s=>s.replace(/\bpublic\./g,'').replace(/\s+/g,' ').trim();
function compare(beforeReceipt,afterReceipt){
 const environment=beforeReceipt.environment;assert.ok(['staging','production'].includes(environment),'Exact receipt environment is required');assert.equal(afterReceipt.environment,environment);
 for(const receipt of[beforeReceipt,afterReceipt]){assert.equal(receipt.sql?.sha256,sha(read(QUERY)),'The exact immutable enriched diagnostic is required');assert.ok(receipt.query&&receipt.source_csv?.sha256,'Complete query/source CSV provenance is required');}
 const before=beforeReceipt.inventory,after=afterReceipt.inventory;assert.ok(before?.tables&&after?.tables);assert.equal(after.checked_by,before.checked_by);assert.equal(after.timezone,before.timezone);
 const preserved=[];
 for(const old of before.tables.filter(t=>t.installed)){
  const next=after.tables.find(t=>t.table===old.table);assert.ok(next?.installed,old.table+' retained');
  for(const field of['rows','ids_updated_at_md5','acl','rls','force_rls','authenticated','anon'])assert.deepEqual(next[field],old[field],old.table+'.'+field);
  assert.deepEqual(next.captured_old_columns,old.captured_old_columns,old.table+' frozen captured column lists');
  assert.equal(next.captured_old_columns_md5?.[environment],old.captured_old_columns_md5?.[environment],old.table+' exact old-field content');
  assert.ok(old.captured_old_columns_md5?.[environment],old.table+' nonempty old-field hash');preserved.push({table:old.table,rows:old.rows,all_old_columns_unchanged:true,ids_timestamps_unchanged:true,acl_rls_unchanged:true});
 }
 for(const column of before.columns){const next=after.columns.find(c=>c.table===column.table&&c.column===column.column);assert.deepEqual(next,column,'Old column definition '+column.table+'.'+column.column);}
 for(const field of['constraints','indexes'])for(const old of before[field])assert.ok(after[field].some(next=>JSON.stringify(next)===JSON.stringify(old)),'Existing '+field+' retained: '+old.name);
 for(const old of before.policies)assert.ok(after.policies.some(p=>JSON.stringify(p)===JSON.stringify(old)),'Existing policy retained '+old.table_name+'.'+old.polname);
 const authenticatedRoles=before.policies.find(p=>p.table_name==='tools_register'&&p.polname==='tenant_all')?.roles;assert.ok(authenticatedRoles);
 for(const policy of after.policies.filter(p=>!before.policies.some(old=>old.table_name===p.table_name&&old.polname===p.polname))){
  assert.ok(['fleet_inspection_edit_audit','fleet_service_schedule_audit'].includes(policy.table_name),'No unrelated policy added');assert.equal(policy.polcmd,'r');assert.equal(policy.check_expression,null);
  assert.equal(policy.roles,authenticatedRoles,'New audit read policies target only authenticated');
  if(policy.polname==='fleet_review_scope_read'){assert.equal(policy.polpermissive,false);assert.equal(normalDefinition(policy.using_expression),"(user_access_allowed('fleet'::text, 'view'::text) AND user_access_allowed('tools'::text, 'view'::text))");}
  else{assert.equal(policy.polname,policy.table_name+'_read');assert.equal(policy.polpermissive,true);assert.equal(normalDefinition(policy.using_expression),'((company_id = auth_company_id()) OR is_sephs_admin())');}
 }
 assert.deepEqual(after.helpers,before.helpers,'All authentication/permission/closure helper definitions and rights retained');
 assert.equal(after.preexisting_guard_md5,before.preexisting_guard_md5,'Independent trigger definitions, bindings and helper hashes retained');
 assert.deepEqual(after.source_checks,before.source_checks,'Both Action source enums retained byte-for-byte');
 assert.deepEqual(after.missing_columns,[]);assert.equal(after.routines.length,8);
 const functions=[];
 for(const routine of after.routines){
  const name=routine.signature.match(/^public\.(\w+)\(/)?.[1],expected=expectedFunctions.get(name);assert.ok(routine.installed&&expected,'Exact reviewed function installed: '+name);
  const body=routine.definition?.match(/AS (\$\w*\$)([\s\S]*?)\1/i)?.[2];assert.ok(body);assert.equal(md5(body),expected,'Exact reviewed function body: '+name);assert.deepEqual(routine.settings,['search_path=public, pg_temp']);
  const old=before.routines.find(f=>f.signature===routine.signature&&f.installed);if(old){assert.equal(routine.owner,old.owner,'Existing function owner retained');assert.equal(routine.acl,old.acl,'Existing function ACL retained');}
  if(name==='record_fleet_monthly_check'||name==='update_fleet_monthly_check'){
   assert.equal(routine.return_type,'uuid');assert.equal(routine.returns_set,false);assert.equal(routine.security_definer,false);assert.equal(routine.authenticated_execute,true);assert.equal(routine.anon_execute,false);
   assert.deepEqual(routine.argnames,name==='record_fleet_monthly_check'?['p_company_id','p_vehicle_id','p_inspection_date','p_inspector_name','p_checklist','p_defects','p_actions']:['p_company_id','p_id','p_expected','p_inspection_date','p_inspector_name','p_checklist','p_defects','p_actions']);
  }else{assert.equal(routine.return_type,'trigger');assert.equal(routine.security_definer,name!=='esg_fuel_assurance_guard');if(!old){assert.equal(routine.anon_execute,false);assert.equal(routine.authenticated_execute,false);}}
  functions.push({signature:routine.signature,exact_reviewed_body:true,previously_installed:Boolean(old),existing_owner_acl_unchanged:old?true:null});
 }
 for(const[name,[table,event,fn]]of Object.entries(expectedBindings)){
  const trigger=after.triggers.find(t=>t.table_name===table&&t.tgname===name);assert.ok(trigger,'Required binding '+name);assert.ok(['O','A'].includes(trigger.tgenabled));
  assert.equal(normalDefinition(trigger.definition),normalDefinition('CREATE TRIGGER '+name+' '+event+' ON public.'+table+' FOR EACH ROW EXECUTE FUNCTION public.'+fn+'()'));
 }
 for(const table of['fleet_inspection_edit_audit','fleet_service_schedule_audit']){
  const current=after.tables.find(t=>t.table===table);assert.ok(current?.installed&&current.rls);if(!before.tables.find(t=>t.table===table)?.installed){assert.equal(current.rows,0);assert.deepEqual(current.authenticated,{select:true,insert:false,update:false,delete:false});assert.deepEqual(current.anon,{select:false,insert:false,update:false,delete:false});}
 }
 const timestamp=after.columns.find(c=>c.table==='equipment_maintenance_events'&&c.column==='fleet_released_at');assert.deepEqual(timestamp,{table:'equipment_maintenance_events',column:'fleet_released_at',type:'timestamp with time zone',not_null:false,default:null});
 return{result:'passed',environment,setup_sha256:sha(source),preservation_query_sha256:sha(read(QUERY)),before_query:beforeReceipt.query,after_query:afterReceipt.query,before_csv_sha256:beforeReceipt.source_csv.sha256,after_csv_sha256:afterReceipt.source_csv.sha256,preserved_tables:preserved,functions,bindings_verified:6,existing_policies_acls_helpers_independent_guards_and_source_enums_unchanged:true,new_audit_tables_empty_read_only:true,limitations:['A metadata/content preservation comparison does not execute authenticated workflows or prove PostgREST behavior.','Counts and ordered aggregate hashes cover all original captured columns without returning business contents.']};
}
module.exports={compare};
if(require.main===module){const[before,after,output]=process.argv.slice(2);if(!before||!after)throw Error('Pass complete before.json after.json [proof.json] local receipts');try{const proof=compare(JSON.parse(fs.readFileSync(before)),JSON.parse(fs.readFileSync(after)));if(output)fs.writeFileSync(output,JSON.stringify(proof,null,2)+'\n');console.log(JSON.stringify(proof,null,2));}catch(error){console.error(error.message);process.exitCode=1;}}
