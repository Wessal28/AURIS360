'use strict';
// Execute only in fresh in-memory PostgreSQL, following the existing migration verifier pattern.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const driver=process.argv[2];if(!driver||/^[a-z]+:\/\//i.test(driver))throw Error('Pass the installed local @electric-sql/pglite directory. No database URL is accepted.');
const {PGlite}=require(path.resolve(driver)),root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const installer=read('outputs/AURIS360-training-review-setup-20261212.sql'),baseline=read('supabase/migrations/20260820000000_production_schema_baseline.sql'),access=read('supabase/migrations/20260927010000_people_onboarding_user_access.sql');
const trainingTables=['training_plan','training_followup','people','competency_matrix','induction_records','authorisations'];
const companyA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',companyB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',actor='11111111-1111-4111-8111-111111111111',personA='22222222-2222-4222-8222-222222222222',personB='33333333-3333-4333-8333-333333333333',planA='44444444-4444-4444-8444-444444444444',planB='55555555-5555-4555-8555-555555555555',legacy='66666666-6666-4666-8666-666666666666';
function table(name){const start=baseline.indexOf('CREATE TABLE public.'+name+' ('),end=baseline.indexOf('\n);',start);assert.ok(start>=0&&end>start,name+' baseline table');return baseline.slice(start,end+3)+'\nalter table public.'+name+' add primary key(id);';}
function accessHelper(){const start=access.indexOf('create or replace function public.user_access_allowed('),end=access.indexOf('end $$;',start);assert.ok(start>=0&&end>start);return access.slice(start,end+7);}
async function database(){
 const db=new PGlite();
 await db.exec(read('scripts/migration-replay-bootstrap.sql'));
 for(const name of ['companies','profiles','people','competencies','training_plan','training_followup','competency_matrix','induction_records','authorisations'])await db.exec(table(name));
 await db.exec(`
 create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'authenticated')$$;
 create function public.auth_company_id() returns uuid language sql stable security definer set search_path=public,pg_temp as $$select company_id from public.profiles where id=auth.uid()$$;
 create function public.current_user_role() returns text language sql stable security definer set search_path=public,pg_temp as $$select role from public.profiles where id=auth.uid()$$;
 create function public.is_sephs_admin() returns boolean language sql stable security definer set search_path=public,pg_temp as $$select coalesce((select role='sephs_admin' from public.profiles where id=auth.uid()),false)$$;
 ${accessHelper()}
 create function public.fixture_preserved_guard() returns trigger language plpgsql as $$begin if current_setting('test.reject_existing_guard',true)='yes' then raise exception 'Preserved existing guard rejected write';end if;return new;end$$;
 grant usage on schema public,auth to authenticated,anon;
 grant select on public.profiles to authenticated;
 grant select,insert,update,delete on public.competencies to authenticated;
 `);
 for(const name of trainingTables)await db.exec(`alter table public.${name} enable row level security;
 create policy existing_tenant_scope on public.${name} for all to authenticated using(company_id=public.auth_company_id()) with check(company_id=public.auth_company_id());
 create trigger existing_module_guard before insert or update on public.${name} for each row execute function public.fixture_preserved_guard();
 grant select,insert,update,delete on public.${name} to authenticated;`);
 await db.exec(`create policy existing_training_edit_access on public.training_followup as restrictive for update to authenticated using(public.user_access_allowed('training','edit')) with check(public.user_access_allowed('training','edit'));
 grant select on public.training_plan,public.training_followup to anon;
 insert into public.companies(id,name) values('${companyA}','Fictional A'),('${companyB}','Fictional B');
 insert into auth.users(id) values('${actor}');
 insert into public.profiles(id,company_id,role,status) values('${actor}','${companyA}','admin','active');
 insert into public.people(id,company_id,first_name,last_name) values('${personA}','${companyA}','Fictional','A'),('${personB}','${companyB}','Fictional','B');
 insert into public.training_plan(id,company_id,training_topic,training_type,planned_date,trainer,location,duration_hours,notes) values('${planA}','${companyA}','Retained session','external','2026-12-12','Retained trainer','Retained location',2,'[Training institution / provider: Retained provider]'),('${planB}','${companyB}','Foreign session','internal','2026-12-12',null,null,null,null);
 insert into public.training_followup(id,company_id,person_id,person_name,training_topic,training_date,certificate,passed) values('${legacy}','${companyA}','${personA}','Fictional A','Retained training','2026-11-01','RETAINED-CERT',true);
 insert into public.authorisations(company_id,person_name,authorisation_type,reference,status) values('${companyA}','Fictional A','Retained legacy certificate','RETAINED-AUTH','active');`);
 return db;
}
async function metadata(db){return {
 policies:(await db.query('select tablename,policyname,roles,cmd,permissive,qual,with_check from pg_policies order by tablename,policyname')).rows,
 tables:(await db.query("select relname,relrowsecurity,relforcerowsecurity,relacl::text acl from pg_class where relnamespace='public'::regnamespace and relkind='r' order by relname")).rows,
 guards:(await db.query("select tgrelid::regclass::text relation,tgname,tgenabled,pg_get_triggerdef(oid) definition from pg_trigger where not tgisinternal and tgname='existing_module_guard' order by relation,tgname")).rows
};}
async function retained(db){return {plans:(await db.query('select id,company_id,training_topic,training_type,planned_date,trainer,location,duration_hours,notes from public.training_plan order by id')).rows,records:(await db.query('select id,company_id,person_id,person_name,training_topic,training_date,certificate,passed from public.training_followup order by id')).rows,authorisations:(await db.query('select id,company_id,person_name,authorisation_type,reference,status from public.authorisations order by id')).rows};}
async function failure(db,sql,pattern){await assert.rejects(db.exec(sql),pattern);}
async function rollbackFailure(db,sql,pattern){await failure(db,sql,pattern);await db.exec('rollback');}
(async()=>{
 const checks=[];let db=await database();
 try{
  const before=await retained(db),beforeMeta=await metadata(db);await db.exec(installer);assert.deepEqual(await retained(db),before);assert.deepEqual(await metadata(db),beforeMeta);
  const first=(await db.query("select proname,oid,prosrc,prosecdef,proconfig,proacl::text acl from pg_proc where oid in ('public.guard_training_workflow_links()'::regprocedure,'public.create_training_attendance(uuid,uuid[],date,text)'::regprocedure,'public.review_training_evidence(uuid,text,text)'::regprocedure) order by proname")).rows;
  assert.ok(first.every(row=>row.prosecdef===false&&row.proconfig.includes('search_path=public, pg_temp')));
  const firstTriggers=(await db.query("select tgrelid::regclass::text relation,tgname,tgenabled,pg_get_triggerdef(oid) definition from pg_trigger where not tgisinternal order by relation,tgname")).rows;
  await db.exec(installer);assert.deepEqual(await retained(db),before);assert.deepEqual(await metadata(db),beforeMeta);assert.deepEqual((await db.query("select proname,oid,prosrc,prosecdef,proconfig,proacl::text acl from pg_proc where oid in ('public.guard_training_workflow_links()'::regprocedure,'public.create_training_attendance(uuid,uuid[],date,text)'::regprocedure,'public.review_training_evidence(uuid,text,text)'::regprocedure) order by proname")).rows,first);assert.deepEqual((await db.query("select tgrelid::regclass::text relation,tgname,tgenabled,pg_get_triggerdef(oid) definition from pg_trigger where not tgisinternal order by relation,tgname")).rows,firstTriggers);
  assert.equal((await db.query('select record_kind from public.authorisations')).rows[0].record_kind,null);assert.equal((await db.query(`select evidence_review_status,attendance_status from public.training_followup where id='${legacy}'`)).rows[0].evidence_review_status,'pending');checks.push('Installer executes twice; existing IDs, saved values, table ACLs, all RLS policies and six existing guards remain unchanged; legacy work authority remains unclassified');
  await db.exec(read('tests/sql/training_workflow.sql'));checks.push('Existing canonical authenticated workflow SQL fixture passes: pending attendance, idempotent retry, tenant/person links, explicit evidence review/reset, independent competency and induction gates');
  await db.exec(`select set_config('request.jwt.claim.sub','${actor}',false);set role authenticated;`);
  const created=(await db.query(`select * from public.create_training_attendance('${planA}',array['${personA}']::uuid[],'2026-12-12',null)`)).rows[0];assert.equal(created.passed,null);assert.equal(created.attendance_status,'pending');assert.equal(created.provider_snapshot,'Retained provider');
  await failure(db,`select * from public.create_training_attendance('${planB}',array['${personB}']::uuid[],'2026-12-12',null)`,/unavailable in this company/);
  await failure(db,`select * from public.create_training_attendance('${planA}',array['${personB}']::uuid[],'2026-12-12',null)`,/All attendees must belong/);
  await db.exec(`select set_config('test.reject_existing_guard','yes',false);`);await failure(db,`update public.training_followup set trainer='Denied' where id='${legacy}'`,/Preserved existing guard/);await db.exec("select set_config('test.reject_existing_guard','',false);reset role;");
  await db.exec(`update public.profiles set permissions='{"access_v1":{"training.followup":{"create":false}}}'::jsonb where id='${actor}';set role authenticated;`);await failure(db,`select * from public.create_training_attendance('${planA}',array['${personA}']::uuid[],'2026-12-12',null)`,/Access to create training records/);await db.exec('reset role');
  await db.exec(`update public.profiles set permissions='{}',role='employee' where id='${actor}';set role authenticated;`);await failure(db,`select * from public.review_training_evidence('${legacy}','reviewed','Unprivileged fixture')`,/Manager access/);await db.exec('reset role');
  const acl=(await db.query("select has_function_privilege('authenticated','public.create_training_attendance(uuid,uuid[],date,text)','EXECUTE') attendance_authenticated,has_function_privilege('anon','public.create_training_attendance(uuid,uuid[],date,text)','EXECUTE') attendance_anon,has_function_privilege('anon','public.review_training_evidence(uuid,text,text)','EXECUTE') review_anon")).rows[0];assert.deepEqual(acl,{attendance_authenticated:true,attendance_anon:false,review_anon:false});
  await db.exec('set role anon');assert.equal((await db.query('select * from public.training_plan')).rows.length,0);await failure(db,`select * from public.review_training_evidence('${legacy}','rejected','Anonymous fixture')`,/permission denied/);await db.exec('reset role');checks.push('SECURITY INVOKER RPCs retain caller RLS, denied section-create and manager-review checks; anonymous execution denied; preserved guards still reject writes');
 }finally{await db.close();}
 db=await database();try{await db.exec(read('supabase/migrations/20261009030000_training_authorisation_certificate.sql'));await db.exec(read('supabase/migrations/20261018040000_training_workflow.sql'));await db.exec(installer);await db.exec(installer);checks.push('Installer also accepts an already installed canonical workflow without changing function identities or broadening policies');}finally{await db.close();}
 db=await database();try{await db.exec('create function public.guard_training_workflow_links() returns trigger language plpgsql as $$begin raise exception \'Unknown guard\';end$$');await rollbackFailure(db,installer,/differs from the reviewed canonical workflow/);assert.equal((await db.query("select count(*)::int n from pg_attribute where attrelid='public.training_plan'::regclass and attname='participant_ids'")).rows[0].n,0);checks.push('Unknown existing workflow function fails atomically before columns/triggers are installed');}finally{await db.close();}
 db=await database();try{await db.exec('alter table public.training_plan add column participant_ids text');await rollbackFailure(db,installer,/incompatible type/);assert.equal((await db.query("select count(*)::int n from pg_attribute where attrelid='public.training_plan'::regclass and attname='training_provider'")).rows[0].n,0);checks.push('Incompatible partial-column schema rolls back all additions without casting or rewriting data');}finally{await db.close();}
 db=await database();try{await db.exec('alter table public.training_plan disable row level security');await rollbackFailure(db,installer,/must already have reviewed RLS enabled/);checks.push('Missing reviewed RLS is rejected without creating policies or granting table access');}finally{await db.close();}
 console.log(JSON.stringify({runtime:'Fresh in-memory PostgreSQL via PGlite',installer:'outputs/AURIS360-training-review-setup-20261212.sql',result:'passed',checks,live_environment:'Not connected; no remote URL is accepted'},null,2));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
