'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const source=read('scripts/security-staging-prerequisites.sql');
const reviewed=source.replace(/^BEGIN;$/m,"BEGIN;\nSET LOCAL auris.staging_access_prerequisite_target='beoutmqttgfyyzndcdxu';");
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const missingTables=['application_health_events','application_migration_status','application_upgrade_runs','automation_executions','automation_rules','company_application_releases','data_exchange_batches','data_exchange_runs','data_exchange_schedules','data_import_batches','data_import_rows','import_mapping_profiles','integration_connections','integration_deliveries','master_data_dependencies','master_data_import_batches','master_data_import_rows','master_data_records','master_data_revisions','master_data_source_bindings','safetyos_supervisor_decisions','training_matrix_settings'];

test('targeted staging legacy prerequisites preserve matching helpers and rows while restoring the missing access boundary',async t=>{
  const db=new PGlite({database:'postgres'});
  const scalar=async sql=>(await db.query(sql)).rows[0].value;
  const ids={admin:'a1610000-0000-4000-8000-000000000001',restricted:'a1610000-0000-4000-8000-000000000002',employee:'a1610000-0000-4000-8000-000000000003',signup:'a1610000-0000-4000-8000-000000000004',company:'a1610000-0000-4000-8000-000000000100'};
  async function rejectPatch(sql,pattern){try{await assert.rejects(db.exec(sql),pattern);}finally{await db.exec('rollback;reset role;');}}
  async function actor(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false)",[id||'']);if(id)await db.exec('set role authenticated');}
  async function state(){await db.exec('reset role');return scalar(`select jsonb_build_object(
 'profiles',(select encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text,'' order by id),''),'UTF8')),'hex') from public.profiles p),
 'people',(select encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text,'' order by id),''),'UTF8')),'hex') from public.people p),
 'auth_users',(select encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text,'' order by id),''),'UTF8')),'hex') from auth.users p),
 'matching_helpers',(select encode(sha256(convert_to(jsonb_agg(jsonb_build_object('id',p.oid,'body',p.prosrc,'acl',p.proacl::text,'settings',p.proconfig,'owner',p.proowner,'definer',p.prosecdef,'volatility',p.provolatile) order by p.oid)::text,'UTF8')),'hex') from pg_proc p where p.oid in(to_regprocedure('public.user_access_allowed(text,text)'),to_regprocedure('public.current_user_role()'),to_regprocedure('public.current_user_company()'),to_regprocedure('public.guard_profile_person_company()'),to_regprocedure('public.admin_link_user_person(uuid,uuid,uuid,jsonb,uuid,boolean,boolean)'))),
 'auth_helpers',(select encode(sha256(convert_to(jsonb_agg(jsonb_build_object('id',p.oid,'body',p.prosrc,'acl',p.proacl::text,'settings',p.proconfig,'owner',p.proowner) order by p.oid)::text,'UTF8')),'hex') from pg_proc p where p.pronamespace='auth'::regnamespace)) as value`);}
  try{
    const fixtureDatabase=await scalar('select current_database() as value');
    assert.ok(['postgres','template1'].includes(fixtureDatabase));
    // PGlite 0.3.14 keeps a template1 backend label even when database:'postgres'
    // is requested. Do not weaken the hosted installer for this local runtime.
    // Adapt exactly that literal in a test-only copy and assert all other bytes.
    const databaseGuard="current_database()<>'postgres'";
    assert.equal(source.split(databaseGuard).length,2);
    const fixtureReviewed=fixtureDatabase==='postgres'?reviewed:reviewed.replace(databaseGuard,"current_database()<>'template1'");
    if(fixtureDatabase!=='postgres')assert.equal(fixtureReviewed.replace("current_database()<>'template1'",databaseGuard),reviewed);
    await db.exec(read('scripts/migration-replay-bootstrap.sql'));await db.exec('reset all');
    const entries=JSON.parse(read('supabase/migrations/manifest.json')).migrations.slice(0,100);
    assert.equal(entries.at(-1).file,'20261216010000_legal_gap_action_identity.sql');
    for(const entry of entries){const migration=read('supabase/migrations/'+entry.file);assert.equal(sha(migration),entry.sha256);await db.exec(migration.replace(/^\\(?:un)?restrict[^\r\n]*\r?$/gm,''));await db.exec('reset all');}
    // Local fixture only: reproduce the captured namespace footprint and missing
    // profile/RPC controls without importing an external hosted database.
    await db.exec('drop table '+missingTables.map(name=>'public.'+name).join(',')+' cascade;');
    await db.exec(`drop trigger profile_user_access_guard on public.profiles;
drop function public.guard_profile_user_access();drop function public.user_access_preflight();
drop policy user_profile_view on public.profiles;drop policy user_profile_create on public.profiles;
drop policy user_profile_edit on public.profiles;drop policy user_profile_delete on public.profiles;
create role authenticator nologin;
create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
insert into auth.users(id) values('${ids.admin}'),('${ids.restricted}'),('${ids.employee}'),('${ids.signup}');
insert into public.companies(id,name) values('${ids.company}','Fictional prerequisite company');
insert into public.profiles(id,company_id,full_name,role,status,permissions) values
('${ids.admin}','${ids.company}','Fictional Administrator','admin','active','{}'),
('${ids.restricted}','${ids.company}','Fictional Restricted Administrator','admin','active','{"access_v1":{"users":{"view":true,"edit":false}}}'),
('${ids.employee}','${ids.company}','Fictional Employee','employee','active','{"access_v1":{"people":{"view":false}}}');
grant usage on schema public,auth to authenticated;grant select,insert,update,delete on public.profiles to authenticated;`);
    const before=await state();
    await t.test('an absent target marker refuses installation with no changes',async()=>{
      await rejectPatch(source,/Confirm the reviewed staging project/);assert.deepEqual(await state(),before);
      assert.equal(await scalar("select to_regprocedure('public.user_access_preflight()') is null as value"),true);
    });
    await t.test('the unmodified hosted guard refuses a non-postgres backend label',async()=>{
      if(fixtureDatabase!=='postgres')await rejectPatch(reviewed,/reviewed staging owner database context/);
      assert.deepEqual(await state(),before);
    });
    await t.test('unknown existing access guards and request hooks are not overwritten',async()=>{
      await db.exec("create function public.user_access_preflight() returns void language plpgsql security definer set search_path=pg_catalog,public as $$begin return;end$$;");
      await rejectPatch(fixtureReviewed,/unreviewed definition/);await db.exec('drop function public.user_access_preflight();');
      await db.exec("alter role authenticator set pgrst.db_pre_request='public.unreviewed_hook'");
      await rejectPatch(fixtureReviewed,/existing PostgREST configuration/);await db.exec('alter role authenticator reset pgrst.db_pre_request');
      assert.deepEqual(await state(),before);
    });
    await t.test('install and rerun restore exactly the missing objects and leave business rows, matching helpers and Auth unchanged',async()=>{
      await db.exec(fixtureReviewed);await db.exec(fixtureReviewed);assert.deepEqual(await state(),before);
      assert.equal(await scalar("select count(*)::integer as value from pg_policy where polrelid='public.profiles'::regclass and polname like 'user_profile_%' and not polpermissive"),4);
      assert.equal(await scalar("select count(*)::integer as value from pg_trigger where tgrelid='public.profiles'::regclass and tgname='profile_user_access_guard' and tgenabled='O' and tgtype=23"),1);
      assert.equal(await scalar("select count(*)::integer as value from pg_roles r join pg_db_role_setting s on s.setrole=r.oid cross join lateral unnest(s.setconfig) v(config) where r.rolname='authenticator' and s.setdatabase=(select oid from pg_database where datname=current_database()) and v.config='pgrst.db_pre_request=public.user_access_preflight'"),1);
    });
    await t.test('anonymous and server-role requests can execute the subjectless hook without gaining application privileges',async()=>{
      await actor(null);await db.exec('grant usage on schema public to anon,service_role');
      for(const role of ['anon','service_role']){
        assert.equal(await scalar("select has_function_privilege('"+role+"','public.user_access_preflight()','execute') as value"),true);
        await db.query("select set_config('request.jwt.claim.role',$1,false)",[role]);
        await db.exec('set role '+role+';select public.user_access_preflight();reset role;');
      }
      assert.deepEqual(await state(),before);
    });
    await t.test('self privilege edits and restricted peer updates are blocked while personal edits still work',async()=>{
      await actor(ids.admin);
      for(const changes of ["role='sephs_admin'","status='inactive'","permissions='{\"all\":true}'::jsonb"]){await assert.rejects(db.exec("update public.profiles set "+changes+" where id='"+ids.admin+"'"),/cannot change your own|Only an authorised administrator/);}
      await actor(ids.restricted);assert.equal((await db.query("update public.profiles set full_name='Denied Fictional Edit' where id='"+ids.employee+"' returning id")).rows.length,0);
      await db.exec('reset role;begin');await actor(ids.admin);await db.exec("update public.profiles set full_name='Permitted Fictional Personal Edit',real_email='notification@example.test' where id='"+ids.admin+"'");await db.exec('rollback;reset role');
      assert.deepEqual(await state(),before);
    });
    await t.test('the restored preflight blocks nested definer reads of a hidden module',async()=>{
      await db.exec("create function public.fixture_prerequisite_people() returns bigint language sql security definer as $$select count(*) from public.people$$;create function public.fixture_prerequisite_nested() returns bigint language sql security definer as $$select public.fixture_prerequisite_people()$$;");
      await actor(ids.employee);await db.exec("select set_config('request.path','/rpc/fixture_prerequisite_nested',false)");await assert.rejects(db.exec('select public.user_access_preflight()'),/module unavailable/);await db.exec('reset role');
      assert.deepEqual(await state(),before);
    });
    await t.test('unprivileged signup still works, privileged self-provisioning does not, and composed MFA hooks are never downgraded',async()=>{
      await db.exec('begin');await actor(ids.signup);
      await assert.rejects(db.exec("insert into public.profiles(id,company_id,role,status) values('"+ids.signup+"','"+ids.company+"','admin','active')"),/privileged accounts must be provisioned/);
      await db.exec('rollback;reset role;begin');await actor(ids.signup);await db.exec("insert into public.profiles(id,company_id,role,status) values('"+ids.signup+"','"+ids.company+"','employee','active')");await db.exec('rollback;reset role');
      await actor(null);await db.exec("alter role authenticator in database "+fixtureDatabase+" set pgrst.db_pre_request='public.auris_security_pre_request'");await db.exec(fixtureReviewed);
      assert.equal(await scalar("select count(*)::integer as value from pg_roles r join pg_db_role_setting s on s.setrole=r.oid cross join lateral unnest(s.setconfig) v(config) where r.rolname='authenticator' and s.setdatabase=(select oid from pg_database where datname=current_database()) and v.config='pgrst.db_pre_request=public.auris_security_pre_request'"),1);
      assert.deepEqual(await state(),before);
    });
  }finally{await db.close();}
});
