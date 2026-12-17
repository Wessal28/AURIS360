'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
let modulePath=process.env.AURIS_PGLITE_MODULE;
if(!modulePath){try{modulePath=require.resolve('@electric-sql/pglite');}catch(_){}}

test('profile administration boundary closes legacy permissive RLS and definer bypasses on local PostgreSQL',{skip:!modulePath},async t=>{
  const {PGlite}=require(modulePath),db=new PGlite(),root=path.resolve(__dirname,'..');
  const load=file=>fs.readFileSync(path.join(root,file),'utf8');
  const migration=load('supabase/migrations/20261216040000_profile_administration_boundary.sql');
  const ids={admin:'10000000-0000-4000-8000-000000000001',peer:'10000000-0000-4000-8000-000000000002',platform:'10000000-0000-4000-8000-000000000003',foreign:'10000000-0000-4000-8000-000000000004',company:'20000000-0000-4000-8000-000000000001',other:'20000000-0000-4000-8000-000000000002'};
  const scalar=async sql=>(await db.query(sql)).rows[0].value;
  async function actor(id=ids.admin,role='authenticated'){
    await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[id||'',role]);
    if(role==='authenticated')await db.exec('set role authenticated');
  }
  const profile=id=>scalar("select to_jsonb(p) as value from public.profiles p where id='"+id+"'");
  async function baseline(){await db.exec('reset role');return scalar("select jsonb_build_object('profiles',(select jsonb_agg(to_jsonb(p) order by id) from public.profiles p),'business',(select jsonb_agg(to_jsonb(p) order by id) from public.business_records p)) as value");}
  async function denied(sql,pattern=/protected|cannot|server administration|authorised administrator|active account|Authenticated account/){await assert.rejects(db.exec(sql),pattern);}
  async function rollbackWork(work){await db.exec('begin');try{await work();}finally{await db.exec('rollback;reset role');}}
  try{
    await db.exec(load('scripts/migration-replay-bootstrap.sql'));
    await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.profiles(id uuid primary key,company_id uuid,role text,status text,email text,real_email text,phone text,mobile_phone text,permissions jsonb,person_id uuid,synthetic_email boolean,invited_by uuid,must_change_password boolean,full_name text,avatar_url text,whatsapp_phone text);
insert into public.profiles(id,company_id,role,status,email,permissions,full_name,must_change_password) values
('${ids.admin}','${ids.company}','admin','active','admin@example.test','{}','Fictional Administrator',false),
('${ids.peer}','${ids.company}','employee','active','worker@example.test','{}','Fictional Worker',false),
('${ids.platform}','${ids.company}','sephs_admin','active','platform@example.test','{}','Fictional Platform Administrator',false),
('${ids.foreign}','${ids.other}','employee','active','foreign@example.test','{}','Fictional Foreign Worker',false);
create function public.current_user_role() returns text language sql stable security definer as $$select role from public.profiles where id=auth.uid()$$;
create function public.current_user_company() returns uuid language sql stable security definer as $$select company_id from public.profiles where id=auth.uid()$$;
create function public.user_access_allowed(text,text) returns boolean language sql stable security definer as $$select coalesce(nullif(current_setting('fixture.user_edit_allowed',true),''),'true')::boolean$$;
alter table public.profiles enable row level security;
create policy profile_select on public.profiles for select to authenticated using(true);
create policy profile_update on public.profiles for update to authenticated using(id=auth.uid() or (public.current_user_role()='admin' and company_id=public.current_user_company()) or public.current_user_role()='sephs_admin') with check(id=auth.uid() or (public.current_user_role()='admin' and company_id=public.current_user_company()) or public.current_user_role()='sephs_admin');
create policy fixture_delete on public.profiles for delete to authenticated using(true);
grant usage on schema public,auth to authenticated;
grant select,insert,update,delete on public.profiles to authenticated;
create table public.business_records(id integer primary key,note text);insert into public.business_records values(1,'Fictional preserved business record');
create function public.fixture_update_peer(p_id uuid,p_role text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$begin update public.profiles set role=p_role where id=p_id;end$$;`);
    const before=await baseline();
    await t.test('the exact reviewed old binding upgrades atomically from update/delete to insert/update/delete and reruns safely',async()=>{
      await db.exec(load('tests/fixtures/profile_administration_boundary_legacy.sql'));
      await db.exec('create trigger profile_00_administration_boundary before update or delete on public.profiles for each row execute function public.guard_profile_administration_boundary()');
      await db.exec(migration);await db.exec(migration);assert.deepEqual(await baseline(),before);
      assert.equal(await scalar("select tgtype::integer as value from pg_trigger where tgrelid='public.profiles'::regclass and tgname='profile_00_administration_boundary'"),31);
      assert.equal(await scalar("select count(*)::integer as value from pg_policy where polname in ('profile_select','profile_update','fixture_delete')"),3);
      assert.equal(await scalar("select has_function_privilege('authenticated','public.guard_profile_administration_boundary()','execute') as value"),false);
    });
    await t.test('unknown existing trigger bindings are refused without changing records',async()=>{
      await db.exec('alter table public.profiles disable trigger profile_00_administration_boundary');
      try{await assert.rejects(db.exec(migration),/unreviewed binding/);}finally{await db.exec('rollback;alter table public.profiles enable trigger profile_00_administration_boundary');}
      assert.deepEqual(await baseline(),before);
    });
    await t.test('browser profile inserts are denied even when uid is absent or login metadata claims a privileged account',async()=>{
      await db.exec('create policy fixture_insert on public.profiles for insert to authenticated,anon with check(true);grant usage on schema public,auth to anon;grant select,insert,update,delete on public.profiles to anon;');
      for(const [role,id] of [['authenticated',ids.admin],['authenticated',null],['anon',null]]){
        await actor(id,role);if(role==='anon')await db.exec('set role anon');
        await denied("insert into public.profiles(id,company_id,role,status) values('30000000-0000-4000-8000-000000000002','"+ids.company+"','sephs_admin','active')");
        await denied("select public.fixture_update_peer('"+ids.peer+"','sephs_admin')");await db.exec('reset role');
      }
      await actor(null,'');await db.exec('set role authenticated');
      await denied("insert into public.profiles(id,company_id,role,status) values('30000000-0000-4000-8000-000000000002','"+ids.company+"','employee','active')");await db.exec('reset role');
      assert.deepEqual(await baseline(),before);
    });
    await t.test('legacy same-company admin RLS cannot promote a peer or change peer security fields',async()=>{
      await actor();
      for(const changes of ["role='sephs_admin'","role='admin'","company_id='"+ids.other+"'","status='inactive'","email='other@example.test'","phone='+23051234567'","permissions='{\"access_v1\":{}}'::jsonb","person_id='30000000-0000-4000-8000-000000000001'","must_change_password=true"]){await denied("update public.profiles set "+changes+" where id='"+ids.peer+"'");}
      await denied("delete from public.profiles where id='"+ids.peer+"'");await db.exec('reset role');assert.deepEqual(await baseline(),before);
    });
    await t.test('self role, company, status, permissions, login email and person link stay immutable',async()=>{
      await actor();
      for(const changes of ["role='sephs_admin'","company_id='"+ids.other+"'","status='inactive'","permissions='{\"all\":true}'::jsonb","email='other@example.test'","person_id='30000000-0000-4000-8000-000000000001'","id='30000000-0000-4000-8000-000000000001'"]){await denied("update public.profiles set "+changes+" where id='"+ids.admin+"'");}
      await denied("delete from public.profiles where id='"+ids.admin+"'");await db.exec('reset role');assert.deepEqual(await baseline(),before);
    });
    await t.test('personal name/avatar, notification contact fields and the password completion flag still work',async()=>{
      await rollbackWork(async()=>{await actor();await db.exec("update public.profiles set full_name='Updated Fictional Name',avatar_url='data:image/png;base64,fictional',real_email='notify@example.test',phone='+23051234567',mobile_phone='+23057654321',whatsapp_phone='+23051234567',must_change_password=true where id='"+ids.admin+"'");assert.equal((await profile(ids.admin)).real_email,'notify@example.test');});
      assert.deepEqual(await baseline(),before);
    });
    await t.test('ordinary peer edits require active admin, granular access and company scope, and cannot touch platform targets',async()=>{
      await rollbackWork(async()=>{await actor();await db.exec("update public.profiles set full_name='Permitted Fictional Name' where id='"+ids.peer+"'");assert.equal((await profile(ids.peer)).full_name,'Permitted Fictional Name');});
      await actor();await db.exec("set fixture.user_edit_allowed='false'");await denied("update public.profiles set full_name='Denied Name' where id='"+ids.peer+"'");await db.exec('reset role;reset fixture.user_edit_allowed');
      await actor();await denied("update public.profiles set full_name='Protected Platform Name' where id='"+ids.platform+"'");await db.exec('reset role');
      await db.exec("create function public.fixture_update_name(p_id uuid) returns void language plpgsql security definer set search_path=pg_catalog,public as $$begin update public.profiles set full_name='Denied Foreign Name' where id=p_id;end$$;");
      await actor();await denied("select public.fixture_update_name('"+ids.foreign+"')");await actor(ids.peer);await denied("select public.fixture_update_name('"+ids.admin+"')");await db.exec('reset role');
      await rollbackWork(async()=>{await actor(null,'');await db.exec("update public.profiles set status='inactive' where id='"+ids.admin+"'");await actor();await denied("update public.profiles set full_name='Inactive Edit' where id='"+ids.peer+"'");});
      assert.deepEqual(await baseline(),before);
    });
    await t.test('a SECURITY DEFINER RPC cannot bypass the trigger to promote peers or move tenants',async()=>{
      await actor();await denied("select public.fixture_update_peer('"+ids.peer+"','sephs_admin')");await denied("select public.fixture_update_peer('"+ids.foreign+"','admin')");await db.exec('reset role');assert.deepEqual(await baseline(),before);
    });
    await t.test('trusted service-role and subjectless internal updates retain provisioning/link compatibility',async()=>{
      await rollbackWork(async()=>{await actor(ids.admin,'service_role');await db.exec("update public.profiles set role='supervisor',permissions='{\"managed\":true}'::jsonb where id='"+ids.peer+"'");assert.equal((await profile(ids.peer)).role,'supervisor');});
      await rollbackWork(async()=>{await actor(null,'');await db.exec("update public.profiles set person_id='30000000-0000-4000-8000-000000000001' where id='"+ids.peer+"'");assert.ok((await profile(ids.peer)).person_id);});
      assert.deepEqual(await baseline(),before);
    });
  }finally{await db.close();}
});
