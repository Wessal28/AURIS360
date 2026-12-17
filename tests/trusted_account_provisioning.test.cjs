'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8'),sha=value=>crypto.createHash('sha256').update(value).digest('hex');

test('Auth signup cannot turn untrusted metadata into workspace membership; trusted provisioning remains available',async t=>{
  const db=new PGlite(),boundary=read('supabase/migrations/20261216040000_profile_administration_boundary.sql'),migration=read('supabase/migrations/20261216050000_trusted_account_provisioning.sql');
  const ids={company:'a5000000-0000-4000-8000-000000000100',admin:'a5000000-0000-4000-8000-000000000001',signup:'a5000000-0000-4000-8000-000000000002'};
  const scalar=async sql=>(await db.query(sql)).rows[0].value;
  async function actor(id,role){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false),set_config('request.jwt.claims','{}',false)",[id||'',role||'']);if(['anon','authenticated','service_role'].includes(role))await db.exec('set role '+role);}
  async function state(){await db.exec('reset role');return scalar(`select jsonb_build_object(
 'profiles',(select encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text,'' order by id),''),'UTF8')),'hex') from public.profiles p),
 'people',(select encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text,'' order by id),''),'UTF8')),'hex') from public.people p),
 'auth_users',(select encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text,'' order by id),''),'UTF8')),'hex') from auth.users p)) as value`);}
  const bindings=()=>scalar("select coalesce(jsonb_agg(jsonb_build_object('name',tgname,'enabled',tgenabled,'type',tgtype,'definition',pg_get_triggerdef(oid)) order by tgname),'[]'::jsonb) as value from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal");
  try{
    await db.exec(read('scripts/migration-replay-bootstrap.sql'));await db.exec('reset all');
    const entries=JSON.parse(read('supabase/migrations/manifest.json')).migrations.slice(0,100);
    assert.equal(entries.at(-1).file,'20261216010000_legal_gap_action_identity.sql');
    for(const entry of entries){const sql=read('supabase/migrations/'+entry.file);assert.equal(sha(sql),entry.sha256);await db.exec(sql.replace(/^\\(?:un)?restrict[^\r\n]*\r?$/gm,''));await db.exec('reset all');}
    await db.exec(`alter table auth.users add column email text,add column raw_user_meta_data jsonb;
create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
insert into auth.users(id,email) values('${ids.admin}','administrator@example.test'),('${ids.signup}','signup@example.test');
insert into public.companies(id,name) values('${ids.company}','Fictional trusted provisioning company');
insert into public.profiles(id,company_id,full_name,email,role,status,permissions) values('${ids.admin}','${ids.company}','Fictional Administrator','administrator@example.test','admin','active','{}');
grant usage on schema public,auth to anon,authenticated,service_role;
grant select,insert,update,delete on public.profiles to anon,authenticated,service_role;
create function public.fixture_browser_profile(p_id uuid,p_company uuid,p_role text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$begin insert into public.profiles(id,company_id,role,status) values(p_id,p_company,p_role,'active');end$$;
grant execute on function public.fixture_browser_profile(uuid,uuid,text) to anon,authenticated;`);
    await db.exec(boundary);
    const before=await state(),triggerBefore=await bindings(),ownerAclBefore=await scalar("select jsonb_build_object('owner',proowner::regrole::text,'acl',proacl::text) as value from pg_proc where oid='public.handle_new_user()'::regprocedure");
    const oldHandler=read('supabase/migrations/20260820000000_production_schema_baseline.sql').match(/CREATE FUNCTION public\.handle_new_user\(\) RETURNS trigger[\s\S]*?\n\$\$;/)[0].replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION');
    await t.test('unknown custom signup handlers are refused rather than overwritten',async()=>{
      await db.exec("create or replace function public.handle_new_user() returns trigger language plpgsql as $$begin perform 1;return new;end$$;");
      try{await assert.rejects(db.exec(migration),/differs from the reviewed/);}finally{await db.exec('rollback');await db.exec(oldHandler);}
      assert.deepEqual(await state(),before);
    });
    await t.test('installation and rerun change no accounts, owner, ACLs or Auth trigger bindings',async()=>{
      await db.exec(migration);await db.exec(migration);
      assert.deepEqual(await state(),before);assert.deepEqual(await bindings(),triggerBefore);
      assert.deepEqual(await scalar("select jsonb_build_object('owner',proowner::regrole::text,'acl',proacl::text) as value from pg_proc where oid='public.handle_new_user()'::regprocedure"),ownerAclBefore);
      assert.equal(await scalar("select prosecdef as value from pg_proc where oid='public.handle_new_user()'::regprocedure"),false);
    });
    await t.test('authenticated and anonymous callers cannot self-insert membership, even through a definer RPC or with a missing uid',async()=>{
      for(const [role,id] of [['authenticated',ids.signup],['authenticated',null],['anon',null]]){
        await actor(id,role);
        for(const wantedRole of ['employee','admin','sephs_admin'])await assert.rejects(db.exec("select public.fixture_browser_profile('"+ids.signup+"','"+ids.company+"','"+wantedRole+"')"),/Profiles must be provisioned/);
      }
      await actor(null,'');assert.deepEqual(await state(),before);
    });
    await t.test('a bound Auth callback ignores spoofed role/company metadata and cannot create a profile',async()=>{
      assert.equal(triggerBefore.length,0,'The replay fixture models staging with no Auth callback binding');
      await db.exec('create trigger fixture_auth_signup after insert on auth.users for each row execute function public.handle_new_user()');
      const bound=await bindings();await db.exec(migration);assert.deepEqual(await bindings(),bound,'Existing bindings are retained as well');
      await db.exec('begin');
      try{
        await db.exec("insert into auth.users(id,email,raw_user_meta_data) values('a5000000-0000-4000-8000-000000000003','spoof@example.test','{\"full_name\":\"Fictional Spoof\",\"role\":\"sephs_admin\",\"company_id\":\""+ids.company+"\"}'::jsonb)");
        assert.equal(await scalar("select count(*)::integer as value from public.profiles where id='a5000000-0000-4000-8000-000000000003'"),0);
      }finally{await db.exec('rollback');}
      assert.deepEqual(await state(),before);
    });
    await t.test('the existing service-only no-profile Auth account/People provisioning SQL still passes',async()=>{
      await actor(null,'');await db.exec('reset all');
      await db.exec(read('tests/sql/people_user_linking.sql'));
      await db.exec('reset all');assert.deepEqual(await state(),before);
    });
  }finally{await db.close();}
});
