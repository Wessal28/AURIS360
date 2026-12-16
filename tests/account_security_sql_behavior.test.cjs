'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

// PGlite is the repository's existing optional local PostgreSQL harness. Do not
// download a package or connect to a hosted service to run this fixture.
let modulePath=process.env.AURIS_PGLITE_MODULE;
if(!modulePath){try{modulePath=require.resolve('@electric-sql/pglite');}catch(_){}}
test('account MFA preparation, activation, RLS and preexisting hook behavior on local PostgreSQL', {skip:!modulePath}, async t=>{
  const {PGlite}=require(modulePath),db=new PGlite();
  const root=path.resolve(__dirname,'..');
  const load=file=>fs.readFileSync(path.join(root,file),'utf8');
  const preparation=load('supabase/migrations/20261216020000_account_security_mfa.sql');
  const activation=load('scripts/activate-account-security.sql');
  const admin='10000000-0000-4000-8000-000000000001',enrolled='10000000-0000-4000-8000-000000000002',plain='10000000-0000-4000-8000-000000000003';
  const scalar=async sql=>(await db.query(sql)).rows[0].value;
  async function claims(actor,role='authenticated',aal='aal1',requestPath='/secret_data'){
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false),set_config('request.jwt.claims',$3,false),set_config('request.path',$4,false)",[actor||'',role,JSON.stringify({sub:actor,role,aal}),requestPath]);
  }
  async function refuse(source,pattern){await assert.rejects(db.exec(source),pattern);await db.exec('rollback;reset role;');}
  async function data(){return scalar("select jsonb_build_object('profiles',(select jsonb_agg(to_jsonb(p) order by id) from public.profiles p),'business',(select jsonb_agg(to_jsonb(p) order by id) from public.secret_data p)) as value");}
  try{
    await db.exec(load('scripts/migration-replay-bootstrap.sql'));
    await db.exec(`create role authenticator nologin;
create table public.profiles(id uuid primary key,role text,status text,permissions jsonb);
insert into public.profiles values('${admin}','admin','active',null),('${enrolled}','employee','active',null),('${plain}','employee','active',null);
alter table public.profiles enable row level security;
create policy fixture_profiles on public.profiles for select to authenticated using(true);
create table public.secret_data(id integer primary key,note text);
insert into public.secret_data values(1,'Fictional preserved business record');
alter table public.secret_data enable row level security;
create policy fixture_business on public.secret_data for all to authenticated using(true) with check(true);
grant usage on schema public,auth to anon,authenticated,service_role;
grant select on public.profiles to authenticated;
grant select,insert,update,delete on public.secret_data to authenticated;
create table auth.mfa_factors(user_id uuid,status text);
insert into auth.mfa_factors values('${enrolled}','verified');`);
    const predecessor=load('supabase/migrations/20260927020000_module_section_access.sql').match(/create or replace function public\.user_access_preflight\(\) returns void[\s\S]*?end \$\$;/i);
    assert.ok(predecessor,'Exact existing module/section request guard is available');
    await db.exec("create function public.user_access_allowed(text,text) returns boolean language sql stable as $$select coalesce(nullif(current_setting('fixture.module_allowed',true),''),'true')::boolean$$;");
    await db.exec(predecessor[0]);
    const before=await data();
    await t.test('preparation executes against actual replay bootstrap without auth.jwt, touches no business rows and adds no MFA policies',async()=>{
      await db.exec(preparation);assert.deepEqual(await data(),before);
      assert.equal(await scalar("select to_regprocedure('auth.jwt()') is null as value"),true);
      assert.equal(await scalar("select count(*)::integer as value from pg_policy where polname='auris_mfa_guard'"),0);
      assert.equal(await scalar("select count(*)::integer as value from public.auris_account_security_policy"),0);
    });
    // Test-only caller compatibility, never applied to an external database.
    await db.exec("create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;");
    await db.exec("set auris.security_activation_confirm='VERIFIED MFA RECOVERY AND STAGING';");
    await t.test('activation refuses every unenrolled active administrator and leaves data/policies untouched',async()=>{
      await refuse(activation,/active privileged accounts must enroll/);
      assert.deepEqual(await data(),before);assert.equal(await scalar("select count(*)::integer as value from pg_policy where polname='auris_mfa_guard'"),0);
    });
    await db.exec(`insert into auth.mfa_factors values('${admin}','verified');`);
    await t.test('global role, database role, database default and session hooks are preserved rather than overwritten',async()=>{
      const database=await scalar('select current_database() as value'),quoted='"'+database.replaceAll('"','""')+'"';
      for(const [set,reset] of [
        ["alter role authenticator set pgrst.db_pre_request='public.previous_hook'","alter role authenticator reset pgrst.db_pre_request"],
        ["alter role authenticator in database "+quoted+" set pgrst.db_pre_request='public.previous_hook'","alter role authenticator in database "+quoted+" reset pgrst.db_pre_request"],
        ["alter database "+quoted+" set pgrst.db_pre_request='public.previous_hook'","alter database "+quoted+" reset pgrst.db_pre_request"],
        ["set pgrst.db_pre_request='public.previous_hook'","reset pgrst.db_pre_request"]
      ]){await db.exec(set);await refuse(activation,/Preserve and integrate/);await db.exec(reset);}
      assert.deepEqual(await data(),before);
    });
    await t.test('a dynamic PostgREST pre-config hook cannot silently override the installed MFA hook',async()=>{
      await db.exec("alter role authenticator set pgrst.db_pre_config='private.dynamic_config'");
      await refuse(activation,/pre-config function/);await db.exec('alter role authenticator reset pgrst.db_pre_config');
      assert.deepEqual(await data(),before);
    });
    await t.test('activation succeeds after enrollment, keeps permissive policies and reruns safely',async()=>{
      await db.exec("alter role authenticator set pgrst.db_pre_request='public.user_access_preflight'");
      await db.exec(activation);assert.deepEqual(await data(),before);
      assert.equal(await scalar("select privileged_mfa_required as value from public.auris_account_security_policy where id"),true);
      assert.equal(await scalar("select count(*)::integer as value from pg_policy where polname='auris_mfa_guard' and not polpermissive"),2);
      assert.equal(await scalar("select count(*)::integer as value from pg_policy where polname in ('fixture_profiles','fixture_business')"),2);
      await db.exec(activation);assert.deepEqual(await data(),before);
    });
    await t.test('the composed hook retains exact legacy module RPC denial and exempts only the MFA status endpoint',async()=>{
      await db.exec(`create function public.fixture_people_rpc() returns text language sql security definer as $$select 'people'::text$$;
update public.profiles set permissions='{"access_v1":{}}'::jsonb where id='${enrolled}';set fixture.module_allowed='false';`);
      await claims(enrolled,'authenticated','aal2','/rpc/fixture_people_rpc');
      await assert.rejects(db.exec('select public.auris_security_pre_request()'),/module unavailable/);
      await claims(enrolled,'authenticated','aal1','/rpc/auris_mfa_status');await db.exec('select public.auris_security_pre_request()');
      assert.equal((await scalar('select public.auris_mfa_status() as value')).required,true);
      await db.exec(`update public.profiles set permissions=null where id='${enrolled}';reset fixture.module_allowed;drop function public.fixture_people_rpc();`);
      assert.deepEqual(await data(),before);
    });
    await t.test('AAL1 enrolled/admin callers cannot bypass the request hook or direct RLS',async()=>{
      for(const actor of [admin,enrolled]){
        await claims(actor);assert.equal(await scalar('select public.auris_mfa_satisfied() as value'),false);
        await assert.rejects(db.exec('select public.auris_security_pre_request()'),/Two-step verification/);
        await db.exec('set role authenticated');assert.equal(await scalar('select count(*)::integer as value from public.secret_data'),0);
        await assert.rejects(db.exec("insert into public.secret_data values(2,'Fictional denied record')"),/row-level security/);await db.exec('reset role');
      }
    });
    await t.test('status RPC remains available at AAL1; AAL2 and unenrolled ordinary callers retain permitted access',async()=>{
      await claims(admin,'authenticated','aal1','/rpc/auris_mfa_status');await db.exec('set role authenticated');await db.exec('select public.auris_security_pre_request()');
      assert.equal((await scalar('select public.auris_mfa_status() as value')).required,true);await db.exec('reset role');
      for(const [actor,aal] of [[admin,'aal2'],[enrolled,'aal2'],[plain,'aal1']]){
        await claims(actor,'authenticated',aal);await db.exec('set role authenticated');await db.exec('select public.auris_security_pre_request()');
        assert.equal(await scalar('select public.auris_mfa_satisfied() as value'),true);assert.equal(await scalar('select count(*)::integer as value from public.secret_data'),1);await db.exec('reset role');
      }
    });
    await t.test('service requests pass the guard; anonymous hook execution is a no-op and grants no protected table access',async()=>{
      await claims(null,'service_role');assert.equal(await scalar('select public.auris_mfa_satisfied() as value'),true);await db.exec('set role service_role');await db.exec('select public.auris_security_pre_request()');await db.exec('reset role');
      await claims(null,'anon');assert.equal(await scalar("select has_function_privilege('anon','public.auris_security_pre_request()','execute') as value"),true);
      assert.equal(await scalar("select has_function_privilege('anon','public.auris_mfa_status()','execute') as value"),false);
      await db.exec('set role anon');await db.exec('select public.auris_security_pre_request()');await assert.rejects(db.exec('select * from public.secret_data'),/permission denied/);await db.exec('reset role');
      assert.deepEqual(await data(),before);
    });
    await t.test('an unexpected preexisting guard is refused without dropping or replacing it',async()=>{
      await db.exec('alter policy auris_mfa_guard on public.secret_data using(true) with check(true)');
      await refuse(activation,/unreviewed definition/);
      assert.equal(await scalar("select pg_get_expr(polqual,polrelid) as value from pg_policy where polrelid='public.secret_data'::regclass and polname='auris_mfa_guard'"),'true');
    });
  }finally{await db.close();}
});
