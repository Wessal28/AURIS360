'use strict';
// Disposable local PostgreSQL only. No URL or live connection is accepted.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const INSTALLER='outputs/AURIS360-fleet-review-setup-20261212.sql',MIGRATION='supabase/migrations/20261212060000_fleet_review_workflow_repair.sql',PREFLIGHT='outputs/AURIS360-fleet-review-preservation-20261212.sql';
const shapes=JSON.parse(read('tests/fixtures/fleet-review-live-shapes-20261212.json')).environments;
const repairColumns={equipment_maintenance_events:['external_job_number','service_interval_days','service_interval_km','service_interval_hours','completed_meter','next_due_date','next_due_meter','service_schedule_override_reason','fleet_released_at'],fuel_consumption:['equipment_id','document_reference','factor_value','factor_unit','factor_source','factor_version','factor_source_url','factor_scope','factor_confirmed'],tool_inspections:['fleet_edit_revision']};
const TABLES=shapes.production.inventory.tables.map(t=>t.table),q=s=>'"'+s.replace(/"/g,'""')+'"';
async function inventory(db){return(await db.query(read(PREFLIGHT))).rows[0].fleet_review_prerequisite_inventory;}
async function immutable(db){return {
 caller:(await db.query("select current_user,auth.uid(),auth.role(),current_setting('request.jwt.claim.sub',true) sub,current_setting('request.jwt.claim.role',true) claim_role")).rows,
 policies:(await db.query("select p.* from pg_policies p where schemaname='public' and tablename=any($1) order by tablename,policyname",[TABLES])).rows,
 acl:(await db.query("select relname,relrowsecurity,relforcerowsecurity,relacl::text from pg_class where relnamespace='public'::regnamespace and relname=any($1) order by relname",[TABLES])).rows,
 helpers:(await db.query("select oid::regprocedure::text signature,proowner::text,proacl::text,prosecdef,proconfig,prosrc from pg_proc where oid=any(array[to_regprocedure('auth.uid()')::oid,to_regprocedure('auth.role()')::oid,to_regprocedure('public.auth_company_id()')::oid,to_regprocedure('public.is_sephs_admin()')::oid,to_regprocedure('public.user_access_allowed(text,text)')::oid,to_regprocedure('public.guard_module_user_access()')::oid,to_regprocedure('public.guard_action_closure()')::oid,to_regprocedure('public.log_action_closure()')::oid]) order by signature")).rows,
 guards:(await db.query("select t.tgrelid::regclass::text relation,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) definition,p.prosecdef,p.proconfig,md5(p.prosrc) body from pg_trigger t join pg_proc p on p.oid=t.tgfoid where not t.tgisinternal and t.tgrelid in(select oid from pg_class where relnamespace='public'::regnamespace and relname=any($1)) and t.tgname not in('fleet_inspection_edit_audit_update','fleet_service_schedule_audit_update','fleet_service_release_guard','fleet_vehicle_reactivation_guard','fleet_incident_review_task','esg_fuel_assurance_guard') order by relation,t.tgname",[TABLES])).rows
};}
async function oldRows(db,environment){const out={};for(const t of shapes[environment].inventory.tables.filter(x=>x.installed)){out[t.table]=(await db.query('select (select jsonb_object_agg(k,v) from jsonb_each(to_jsonb(t)) e(k,v) where k=any($1::text[])) record from public.'+q(t.table)+' t order by id',[t.content_columns])).rows.map(x=>x.record);}return out;}
async function adapt(db,environment){
 await db.exec('set local search_path=public,pg_temp');
 const x=shapes[environment].inventory;
 // Remove only Fleet prerequisites absent in that actual receipt; never degrade the live database.
 for(const table of ['fleet_service_schedule_audit','fleet_inspection_edit_audit'])if(!x.tables.find(t=>t.table===table).installed)await db.exec('drop table public.'+table+' cascade');
 for(const r of x.routines)if(!r.installed)await db.exec('drop function if exists '+r.signature+' cascade');
 for(const [table,columns]of Object.entries(repairColumns))for(const column of columns)if(!x.columns.some(c=>c.table===table&&c.column===column))await db.exec('alter table public.'+table+' drop column if exists '+column+' cascade');
 if(!x.constraints.some(c=>c.name==='fuel_consumption_type_unit_check'))await db.exec('alter table public.fuel_consumption drop constraint if exists fuel_consumption_type_unit_check');
 // Reconstruct the captured actual helpers/functions and policy intersections as schema code, not mocks.
 for(const h of x.helpers.filter(h=>h.installed))await db.exec(h.definition);
 for(const r of x.routines.filter(r=>r.installed))await db.exec(r.definition);
 for(const table of x.tables.filter(t=>t.installed)){
  const policies=(await db.query('select polname from pg_policy where polrelid=$1::regclass',['public.'+table.table])).rows;
  for(const p of policies)await db.exec('drop policy '+q(p.polname)+' on public.'+q(table.table));
  for(const p of x.policies.filter(p=>p.table_name===table.table)){
   assert.equal(p.roles,'{16485}','Actual captured policy recipient is authenticated');
   const command={'*':'all',r:'select',a:'insert',w:'update',d:'delete'}[p.polcmd];
   await db.exec('create policy '+q(p.polname)+' on public.'+q(table.table)+(p.polpermissive?'':' as restrictive')+' for '+command+' to authenticated'+(p.using_expression?' using('+p.using_expression+')':'')+(p.check_expression?' with check('+p.check_expression+')':''));
  }
  const triggers=(await db.query('select tgname from pg_trigger where tgrelid=$1::regclass and not tgisinternal',['public.'+table.table])).rows;
  for(const t of triggers)if(!x.triggers.some(t2=>t2.table_name===table.table&&t2.tgname===t.tgname))await db.exec('drop trigger '+q(t.tgname)+' on public.'+q(table.table));
  for(const role of ['authenticated','anon'])for(const action of ['select','insert','update','delete'])await db.exec((table[role]?.[action]?'grant ':'revoke ')+action+' on public.'+q(table.table)+(table[role]?.[action]?' to ':' from ')+role);
 }
 await db.exec('grant usage on schema public,auth to authenticated;grant select on public.profiles to authenticated');
 // The live legal/Chemical allowed values are preserved exactly in the fixture.
 for(const constraint of x.source_checks){await db.exec('alter table public.action_tracker drop constraint '+q(constraint.name));await db.exec('alter table public.action_tracker add constraint '+q(constraint.name)+' '+constraint.definition);}
}
async function seedLegacy(db,{fuel=true}={}){await db.exec(`
 insert into auth.users(id) values('f2620000-0000-4000-8000-000000000001');
 insert into public.companies(id,name) values('f2620000-0000-4000-8000-000000000010','Fictional retained Fleet history');
 insert into public.profiles(id,company_id,full_name,role,status) values('f2620000-0000-4000-8000-000000000001','f2620000-0000-4000-8000-000000000010','Fictional retained administrator','admin','active');
 select set_config('request.jwt.claim.sub','f2620000-0000-4000-8000-000000000001',false);select set_config('request.jwt.claim.role','authenticated',false);
 insert into public.tools_register(id,company_id,category,name,is_vehicle,registration_number,status) values('f2620000-0000-4000-8000-000000000101','f2620000-0000-4000-8000-000000000010','vehicle','Retained Fleet source',true,'FICTIONAL-RETAINED','out_of_service');
 insert into public.tool_inspections(company_id,tool_id,inspection_type,inspection_date,inspected_by_name,overall_result,created_at,notes) values('f2620000-0000-4000-8000-000000000010','f2620000-0000-4000-8000-000000000101','pre_use','2026-01-01','Retained inspector','fail','2026-01-01','Retained independent failure');
 insert into public.equipment_maintenance_events(company_id,equipment_id,reference,problem_description,status,release_status,updated_at) values('f2620000-0000-4000-8000-000000000010','f2620000-0000-4000-8000-000000000101','FICTIONAL-LEGACY-RELEASE','Retained pre-install history','completed','released','2025-01-01');
 insert into public.tools_register(id,company_id,category,name,is_vehicle,status) values
 ('f2620000-0000-4000-8000-000000000102','f2620000-0000-4000-8000-000000000010','vehicle','Retained invalid release time',true,'out_of_service'),
 ('f2620000-0000-4000-8000-000000000103','f2620000-0000-4000-8000-000000000010','vehicle','Retained unknown failure time',true,'out_of_service');
 insert into public.tool_inspections(company_id,tool_id,inspection_type,inspection_date,overall_result,created_at) values
 ('f2620000-0000-4000-8000-000000000010','f2620000-0000-4000-8000-000000000102','pre_use','2026-01-01','fail','2026-01-01'),
 ('f2620000-0000-4000-8000-000000000010','f2620000-0000-4000-8000-000000000103','pre_use','2026-01-01','fail',null);
 insert into public.equipment_maintenance_events(company_id,equipment_id,reference,problem_description,status,release_status,updated_at) values
 ('f2620000-0000-4000-8000-000000000010','f2620000-0000-4000-8000-000000000102','FICTIONAL-INFINITY-RELEASE','Retained unknown release time','completed','released','infinity'),
 ('f2620000-0000-4000-8000-000000000010','f2620000-0000-4000-8000-000000000103','FICTIONAL-UNKNOWN-FAILURE','Retained unknown failure time','completed','released','2025-01-01');
 ${fuel?"insert into public.fuel_consumption(company_id,record_date,fuel_type,quantity,unit,carbon_kg,notes) values('f2620000-0000-4000-8000-000000000010','2025-01-01','diesel',10,'litres',123.45,'Retained unsourced legacy estimate');":''}
 insert into public.action_tracker(company_id,source_module,source_type,title,status,description) values('f2620000-0000-4000-8000-000000000010','manual','manual','Retained independent MAP decision','open','Never rewritten by installer');
 `);}
async function gaps(db){
 await db.exec('begin');try{
  await db.exec(shapes.production.inventory.helpers.find(h=>h.signature==='auth.uid()').definition);
  await db.exec('grant usage on schema public,auth to authenticated;grant select on public.profiles to authenticated;grant select,insert,update,delete on public.tools_register,public.tool_inspections,public.equipment_defects,public.equipment_maintenance_events,public.fuel_consumption,public.events,public.action_tracker to authenticated');
  // Canonical pre-repair functions expose the three source gaps without changing any retained data.
  await seedLegacy(db,{fuel:false});await db.exec("set local role authenticated");
  await db.exec("update public.tools_register set status='under_maintenance' where id='f2620000-0000-4000-8000-000000000101';update public.tools_register set status='active' where id='f2620000-0000-4000-8000-000000000101'");
  await db.exec("update public.tools_register set status='out_of_service' where id='f2620000-0000-4000-8000-000000000101';update public.equipment_maintenance_events set notes='Descriptive edit',updated_at='2030-01-01' where reference='FICTIONAL-LEGACY-RELEASE';update public.tools_register set status='active' where id='f2620000-0000-4000-8000-000000000101'");
  assert.equal((await db.query("select status from public.tools_register where id='f2620000-0000-4000-8000-000000000101'")).rows[0].status,'active');
 }finally{await db.exec('rollback');}
}
async function run(PGlite,{onProgress=()=>{}}={}){
 assert.equal(read(INSTALLER),read(MIGRATION));const sql=read(INSTALLER),started=Date.now(),checks=[];let db=new PGlite();
 try{
  await db.exec(read('scripts/migration-replay-bootstrap.sql'));await db.exec('reset all');
  const manifest=JSON.parse(read('supabase/migrations/manifest.json'));const entries=manifest.migrations.filter(m=>m.file!=='20261212060000_fleet_review_workflow_repair.sql');
  for(let i=0;i<entries.length;i++){const e=entries[i],text=read('supabase/migrations/'+e.file);assert.equal(sha(text),e.sha256);await db.exec(text.replace(/^\\(?:un)?restrict[^\r\n]*\r?$/gm,''));await db.exec('reset all');if((i+1)%25===0)onProgress({migrations:i+1});}
  assert.equal(entries.length,96);await gaps(db);checks.push('Actual full96 canonical source fixtures reproduce intermediate-state activation and updated_at release-time bypass before repair; transaction rolls back');
  await db.exec('set search_path=public,pg_temp');
  const allBefore=await immutable(db);await db.exec(sql);const installedFull=await inventory(db);await db.exec(sql);assert.deepEqual(await inventory(db),installedFull);
  const counts=(await db.query("select (select count(*) from pg_tables where schemaname='public')::integer tables,(select count(*) from pg_policies where schemaname='public')::integer policies,(select count(*) from pg_proc where pronamespace='public'::regnamespace)::integer routines")).rows[0];
  for(const field of ['helpers','guards','caller','acl'])assert.deepEqual((await immutable(db))[field],allBefore[field]);
  checks.push('Full96 ordered baseline installs/repeats actual BEGIN/COMMIT installer, preserving all prior table ACL/RLS, helpers, independent guards and policies; measured final inventory');
  for(const [mutation,pattern]of [
   ["create or replace function public.guard_fleet_service_release() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$begin return new;end$$",/function guard_fleet_service_release differs/],
   ['alter policy fleet_review_scope_read on public.fleet_inspection_edit_audit using(true)',/Unknown Fleet audit policy/],
   ['drop policy fleet_review_scope_read on public.fleet_inspection_edit_audit;create policy fleet_review_scope_read on public.fleet_inspection_edit_audit as restrictive for select to authenticated',/Unknown Fleet audit policy/],
   ["alter policy fleet_inspection_edit_audit_read on public.fleet_inspection_edit_audit using(company_id=public.auth_company_id() or public.is_sephs_admin() and public.user_access_allowed('fleet','view'))",/Unknown Fleet audit policy/],
   ['alter table public.tool_inspections alter column fleet_edit_revision set default 1',/Unknown Fleet revision default/],
   ['alter table public.equipment_maintenance_events alter column fleet_released_at set default now()',/Unknown Fleet release timestamp/],
   ['grant execute on function public.update_fleet_monthly_check(uuid,uuid,jsonb,date,text,jsonb,text,text) to anon',/function update_fleet_monthly_check differs/],
   ['drop trigger fleet_vehicle_reactivation_guard on public.tools_register;create trigger fleet_vehicle_reactivation_guard after update on public.tools_register for each row execute function public.guard_fleet_vehicle_reactivation()',/trigger fleet_vehicle_reactivation_guard differs/]
  ]){await db.exec('begin;'+mutation);await assert.rejects(db.exec(sql),pattern);await db.exec('rollback');assert.deepEqual(await inventory(db),installedFull);}
  checks.push('Unknown helper body, anonymous RPC grant, trigger binding, revision/release defaults, permissive/NULL/grouping-changed audit policies all fail closed and roll back without replacing prior definitions/data');
  for(const environment of ['staging','production']){
   await db.exec('begin');try{
    await adapt(db,environment);await seedLegacy(db);
    const before=await inventory(db),data=await oldRows(db,environment),meta=await immutable(db);
    await db.exec(sql); // Installer commits this scoped local variant; restore with full context snapshot below.
    const after=await inventory(db);assert.deepEqual(await oldRows(db,environment),data);
    for(const old of before.tables.filter(t=>t.installed)){
     const next=after.tables.find(t=>t.table===old.table);for(const field of ['rows','ids_updated_at_md5','acl','rls','force_rls','authenticated','anon'])assert.deepEqual(next[field],old[field],old.table+'.'+field);
     assert.equal(next.captured_old_columns_md5[environment],old.captured_old_columns_md5[environment],old.table+' all captured old fields');
    }
    assert.deepEqual(after.helpers,before.helpers);assert.equal(after.preexisting_guard_md5,before.preexisting_guard_md5);
    const nextMeta=await immutable(db);for(const field of ['helpers','guards','caller'])assert.deepEqual(nextMeta[field],meta[field]);
    for(const policy of meta.policies)assert.ok(nextMeta.policies.some(p=>JSON.stringify(p)===JSON.stringify(policy)),'Existing policy preserved '+policy.policyname);
    assert.deepEqual(after.missing_columns,[]);assert.equal(after.triggers.filter(t=>t.canonical_binding).length,6);
    for(const name of ['fleet_service_schedule_audit','fleet_inspection_edit_audit'])assert.equal(after.tables.find(t=>t.table===name).rows,0);
    for(const fn of after.routines.filter(f=>f.return_type==='uuid')){assert.equal(fn.security_definer,false);assert.equal(fn.authenticated_execute,true);assert.equal(fn.anon_execute,false);}
    const repeatedData=await oldRows(db,environment);await db.exec(sql);assert.deepEqual(await inventory(db),after);assert.deepEqual(await oldRows(db,environment),repeatedData);
    await db.exec("select set_config('request.jwt.claim.sub','f2620000-0000-4000-8000-000000000001',false);select set_config('request.jwt.claim.role','authenticated',false);set role authenticated");
    await db.exec("update public.fuel_consumption set notes='Unrelated legacy edit' where company_id='f2620000-0000-4000-8000-000000000010'");assert.equal((await db.query("select carbon_kg from public.fuel_consumption where company_id='f2620000-0000-4000-8000-000000000010'")).rows[0].carbon_kg,'123.45');
    await db.exec("update public.equipment_maintenance_events set notes='Unrelated legacy release edit',updated_at='2030-01-01' where reference='FICTIONAL-LEGACY-RELEASE'");assert.equal((await db.query("select fleet_released_at::text value from public.equipment_maintenance_events where reference='FICTIONAL-LEGACY-RELEASE'")).rows[0].value,'2025-01-01 00:00:00+00');
    await assert.rejects(db.exec("update public.tools_register set status='active' where id='f2620000-0000-4000-8000-000000000101'"),e=>e.code==='22023');await db.exec('reset role');
    await db.exec('set role authenticated');for(const id of ['f2620000-0000-4000-8000-000000000102','f2620000-0000-4000-8000-000000000103'])await assert.rejects(db.query("update public.tools_register set status='active' where id=$1",[id]),e=>e.code==='22023');await db.exec('reset role');
    await db.exec("select set_config('request.jwt.claim.sub','',false);select set_config('request.jwt.claim.role','',false)");
    const rollbackBefore=await immutable(db);for(const fixture of ['fleet_monthly_check_repair.sql','fleet_inspection_edit.sql','fleet_review_workflow.sql']){await db.exec(read('tests/sql/'+fixture));assert.deepEqual(await immutable(db),rollbackBefore);}
    assert.equal((await db.query("select count(*)::integer n from public.tools_register where id::text like 'f261%'")).rows[0].n,0);
    if(environment==='staging'){
     await db.exec("insert into auth.users(id) values('f2630000-0000-4000-8000-000000000001');insert into public.companies(id,name) values('f2630000-0000-4000-8000-000000000010','AURIS360 Staging Test');insert into public.profiles(id,company_id,full_name,role,status) values('f2630000-0000-4000-8000-000000000001','f2630000-0000-4000-8000-000000000010','Fictional dedicated local rollback manager','admin','active')");
     const snapshot=await inventory(db),caller=await immutable(db),results=await db.exec(read('outputs/AURIS360-fleet-review-staging-rollback-verify-20261212.sql'));
     const receipt=results.at(-1).rows[0].fleet_review_staging_rollback_verification;assert.equal(receipt.status,'rollback_verified');assert.ok(Object.values(receipt.remaining).every(n=>n===0));assert.equal(receipt.fixture_function_absent,true);assert.equal(receipt.fixture_trigger_absent,true);assert.equal(receipt.existing_profile_or_access_changes,false);assert.equal(receipt.assertions.length,7);
     assert.deepEqual(await inventory(db),snapshot);assert.deepEqual(await immutable(db),caller);
     checks.push('Exact reviewed staging ROLLBACK batch executes under a disposable existing manager with observed real helpers/RLS: seven assertion groups, zero nine-source fixture residue, unchanged callers/ACLs/policies/helpers/count/content fingerprints; no live Auth/profile/grant rewrite');
    }
    checks.push(environment+': actual captured schema/helper/policy differences installed twice, retained exact old-column contents/IDs/timestamps/ACLs/policies/independent guards, preserved legacy fuel estimate, pinned historical release time, and passed authenticated source workflow with rollback');
    if(environment==='staging'){
     // Return to the full96 baseline in the same context with a serialized database snapshot.
     // The enclosing transaction cannot contain an installer COMMIT; restore exported baseline instead below.
    }
   }finally{await db.exec('rollback').catch(()=>{});}
   onProgress({environment,passed:true});
   // A fresh sequential context is necessary because the real installer owns BEGIN/COMMIT.
   if(environment==='staging'){await db.close();db=null;if(global.gc)global.gc();db=new PGlite();await db.exec(read('scripts/migration-replay-bootstrap.sql'));await db.exec('reset all');for(const e of entries){await db.exec(read('supabase/migrations/'+e.file).replace(/^\\(?:un)?restrict[^\r\n]*\r?$/gm,''));await db.exec('reset all');}await db.exec('set search_path=public,pg_temp');}
  }
  return{result:'passed',installer:INSTALLER,migration:MIGRATION,sha256:sha(sql),preservation_sha256:sha(read(PREFLIGHT)),runtime:'Disposable local PGlite with actual full96 bootstrap/chain and captured live schema/helper/policy variants, sequential contexts only',duration_ms:Date.now()-started,checks,counts,limitations:['No live database/PostgREST, independent concurrent sessions or real restricted account is exercised.','All local identities/data are fictional and disposable; live writes require separately reviewed existing-manager staging rollback SQL.','Captured old-column projections preserve business contents without returning values; installation performs no business-record DML, ledger backfill or reminder setup.']};
 }finally{if(db){await db.close();db=null;}if(global.gc)global.gc();}
}
module.exports={run,inventory,immutable,adapt,oldRows,constants:{INSTALLER,MIGRATION,PREFLIGHT}};
if(require.main===module){const driver=process.argv[2];if(!driver||/^[a-z]+:\/\//i.test(driver))throw Error('Pass an installed local PGlite directory only');const{PGlite}=require(path.resolve(driver));run(PGlite,{onProgress:p=>console.error(JSON.stringify(p))}).then(proof=>console.log(JSON.stringify(proof,null,2))).catch(error=>{console.error(JSON.stringify({error:error.message,code:error.code,query:error.query?.slice(0,300),detail:error.detail,where:error.where}));console.error(error.stack);process.exitCode=1;});}
