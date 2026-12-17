const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
let PGlite;try{PGlite=require(process.env.AURIS_PGLITE_MODULE||'@electric-sql/pglite').PGlite;}catch(_){}
test('real Storage RLS intersects legacy permissive policies, MFA, tenant paths and staged cutover',{skip:!PGlite},async()=>{
 const db=new PGlite(),a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',user='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.companies(id uuid primary key);
 create table public.profiles(id uuid primary key,company_id uuid,role text,status text);
 create function public.auris_mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('test.mfa',true),'true')<>'false'$$;
 create table storage.buckets(id text primary key,public boolean);
 create table storage.objects(id text primary key,bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema public,auth,storage to anon,authenticated;
 grant all on storage.objects to anon,authenticated;
 create policy old_overbroad on storage.objects for all to anon,authenticated using(true) with check(true);
 insert into public.companies values('${a}'),('${b}');
 insert into public.profiles values('${user}','${a}','employee','active');
 insert into storage.buckets values('documents',true),('layouts',true),('logos',true);
 insert into storage.objects values('own-doc','documents','${a}/folder/file.pdf'),('other-doc','documents','${b}/secret.pdf'),('own-plan','layouts','${a}/plan.png'),('other-plan','layouts','${b}/plan.png'),('public-logo','logos','brand.png');`);
 await db.exec(fs.readFileSync('supabase/migrations/20261216030000_private_document_layout_storage.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261216030000_private_document_layout_storage.sql','utf8'));
 assert.deepEqual((await db.query(`select public from storage.buckets where id in ('documents','layouts')`)).rows,[{public:true},{public:true}],'preparation preserves existing visibility');
 await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${user}',false);`);
 assert.deepEqual((await db.query('select id from storage.objects order by id')).rows.map(x=>x.id),['own-doc','own-plan','public-logo']);
 await assert.rejects(db.exec(`insert into storage.objects values('foreign-write','documents','${b}/new.pdf')`),/row-level security/);
 assert.equal((await db.query("update storage.objects set name=name where id='other-doc' returning id")).rows.length,0);
 assert.equal((await db.query("delete from storage.objects where id='other-plan' returning id")).rows.length,0);
 await assert.rejects(db.exec("update storage.objects set name='"+b+"/moved.pdf' where id='own-doc'"),/row-level security/);
 assert.equal((await db.query(`select public.private_storage_object_allowed('documents','${a}/../secret.pdf') as allowed`)).rows[0].allowed,false);
 await db.exec("select set_config('test.mfa','false',false)");
 assert.deepEqual((await db.query('select id from storage.objects')).rows,[{id:'public-logo'}],'Storage cannot bypass MFA through an old permissive policy');
 await db.exec("select set_config('test.mfa','true',false);reset role;update public.profiles set status='inactive';set role authenticated;");
 assert.deepEqual((await db.query('select id from storage.objects')).rows,[{id:'public-logo'}]);
 await db.exec("reset role;update public.profiles set status='active';set role anon;select set_config('request.jwt.claim.sub','',false)");
 assert.deepEqual((await db.query('select id from storage.objects')).rows,[{id:'public-logo'}]);
 await assert.rejects(db.exec("select public.set_private_storage_cutover(true,'{}')"),/permission denied/);
 await db.exec('reset role');
 await assert.rejects(db.exec(`select public.set_private_storage_cutover(true,'{"reason":"test"}')`),/qualified deployed client/);
 const evidence={reason:'Fictional disposable test',client_build:'fixture',current_company_read:true,cross_company_denied:true,anonymous_denied:true,legacy_references:true,preview_download_print:true,all_consumers_qualified:true,old_clients_refreshed:true};
 await db.query('select public.set_private_storage_cutover(true,$1::jsonb)',[JSON.stringify(evidence)]);
 assert.deepEqual((await db.query(`select id,public from storage.buckets order by id`)).rows,[{id:'documents',public:false},{id:'layouts',public:false},{id:'logos',public:true}]);
 await db.query('select public.set_private_storage_cutover(false,$1::jsonb)',[JSON.stringify({reason:'Fictional rollback'})]);
 assert.equal((await db.query('select count(*)::int as n from storage.objects')).rows[0].n,5,'rollback preserves objects and names');
 assert.equal((await db.query('select bool_and(public) as restored from storage.buckets')).rows[0].restored,true);
 }finally{await db.close();}
});

test('Storage preparation preserves narrow existing role, action and folder permissions',{skip:!PGlite},async t=>{
 const db=new PGlite(),a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
 const employee='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',manager='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 const migration=fs.readFileSync('supabase/migrations/20261216030000_private_document_layout_storage.sql','utf8');
 async function actor(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec('set role '+role);}
 async function objectIds(){return (await db.query('select id from storage.objects order by id')).rows.map(row=>row.id);}
 async function preserved(){await db.exec('reset role');return {
  objects:(await db.query('select * from storage.objects order by id')).rows,
  buckets:(await db.query('select * from storage.buckets order by id')).rows,
  profiles:(await db.query('select * from public.profiles order by id')).rows,
  policies:(await db.query("select policyname,permissive,roles,cmd,qual,with_check from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'pr118_staging_sds_%' order by policyname")).rows
 };}
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
create table public.companies(id uuid primary key,name text);
create table public.profiles(id uuid primary key,company_id uuid,role text,status text);
create function public.auris_mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('test.mfa',true),'true')<>'false'$$;
create table storage.buckets(id text primary key,public boolean);
create table storage.objects(id text primary key,bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema public,auth,storage to anon,authenticated;
grant select on public.profiles,public.companies to authenticated;
grant all on storage.objects to anon,authenticated;
insert into public.companies values('${a}','AURIS360 Staging Test'),('${b}','AURIS360 Staging Test');
insert into public.profiles values('${employee}','${a}','employee','active'),('${manager}','${a}','manager','active');
insert into storage.buckets values('documents',true),('layouts',true);
insert into storage.objects values('own-sds','documents','${a}/chemical-sds/retained.pdf'),('other-folder','documents','${a}/other/restricted.pdf'),('other-company','documents','${b}/chemical-sds/foreign.pdf'),('own-layout','layouts','${a}/plan.png');`);
  // Reproduce the captured staging policy contracts, rather than replacing
  // them with a blanket company grant. There is deliberately no DELETE grant.
  const narrow="bucket_id='documents' and (storage.foldername(name))[2]='chemical-sds' and exists(select 1 from public.profiles p join public.companies c on c.id=p.company_id where p.id=auth.uid() and p.status='active' and c.name='AURIS360 Staging Test' and p.company_id::text=(storage.foldername(objects.name))[1] and p.role=any(array['admin','company_admin','hse_manager','site_manager','supervisor','manager','sephs_admin']))";
  await db.exec('create policy pr118_staging_sds_select on storage.objects for select to authenticated using('+narrow+');create policy pr118_staging_sds_insert on storage.objects for insert to authenticated with check('+narrow+');create policy pr118_staging_sds_update on storage.objects for update to authenticated using('+narrow+') with check('+narrow+');');
  const before=await preserved();
  await t.test('the existing contract excludes employees, unrelated folders, layouts and DELETE',async()=>{
   await actor(employee);assert.deepEqual(await objectIds(),[]);
   await assert.rejects(db.exec(`insert into storage.objects values('employee-before','documents','${a}/chemical-sds/new.pdf')`),/row-level security/);
   await actor(manager);assert.deepEqual(await objectIds(),['own-sds']);
   assert.equal((await db.query("delete from storage.objects where id='own-sds' returning id")).rows.length,0);
  });
  await t.test('install and rerun remove the old draft grant without changing original policies, rows, paths or flags',async()=>{
   await db.exec('reset role');await db.exec(migration);
   // Simulate a previously installed draft; rerun must revoke its expansion.
   await db.exec('create policy auris_private_storage_company_access on storage.objects for all to authenticated using(public.private_storage_object_allowed(bucket_id,name)) with check(public.private_storage_object_allowed(bucket_id,name))');
   await actor(employee);assert.deepEqual(await objectIds(),['other-folder','own-layout','own-sds'],'the earlier draft would improperly expand this employee access');
   await db.exec('reset role');await db.exec(migration);await db.exec(migration);
   assert.equal((await db.query("select count(*)::int as n from pg_policies where schemaname='storage' and tablename='objects' and policyname='auris_private_storage_company_access'")).rows[0].n,0);
   assert.deepEqual(await preserved(),before);
  });
  await t.test('employee access remains denied after company preparation, including same-company reads and mutations',async()=>{
   await actor(employee);assert.deepEqual(await objectIds(),[]);
   for(const objectPath of [a+'/chemical-sds/new.pdf',a+'/other/new.pdf',a+'/plan.png'])await assert.rejects(db.query("insert into storage.objects values('employee-denied','documents',$1)",[objectPath]),/row-level security/);
   assert.equal((await db.query("update storage.objects set name=name where id='own-sds' returning id")).rows.length,0);
   assert.equal((await db.query("delete from storage.objects where id='own-sds' returning id")).rows.length,0);
   assert.deepEqual(await preserved(),before);
  });
  await t.test('managers retain only their authorized SDS reads, inserts and updates, with no new DELETE or folder access',async()=>{
   await actor(manager);assert.deepEqual(await objectIds(),['own-sds']);
   for(const [bucket,objectPath] of [['documents',a+'/other/new.pdf'],['layouts',a+'/plan-new.png'],['documents',b+'/chemical-sds/foreign-new.pdf']])await assert.rejects(db.query("insert into storage.objects values('manager-denied',$1,$2)",[bucket,objectPath]),/row-level security/);
   await assert.rejects(db.query("update storage.objects set name=$1 where id='own-sds'",[a+'/other/moved.pdf']),/row-level security/);
   assert.equal((await db.query("update storage.objects set name=name where id='other-folder' returning id")).rows.length,0);
   assert.equal((await db.query("delete from storage.objects where id='own-sds' returning id")).rows.length,0);
   await db.exec('begin');try{
    assert.equal((await db.query("insert into storage.objects values('manager-allowed','documents',$1) returning id",[a+'/chemical-sds/new.pdf'])).rows.length,1);
    assert.equal((await db.query("update storage.objects set name=$1 where id='own-sds' returning id",[a+'/chemical-sds/renamed.pdf'])).rows.length,1);
   }finally{await db.exec('rollback;reset role');}
   assert.deepEqual(await preserved(),before);
  });
  await t.test('MFA, inactive-account and anonymous boundaries still intersect the narrow grant',async()=>{
   await actor(manager);await db.exec("select set_config('test.mfa','false',false)");assert.deepEqual(await objectIds(),[]);
   await assert.rejects(db.query("insert into storage.objects values('mfa-denied','documents',$1)",[a+'/chemical-sds/new.pdf']),/row-level security/);
   await db.exec("select set_config('test.mfa','true',false);reset role;update public.profiles set status='inactive' where id='"+manager+"';");await actor(manager);assert.deepEqual(await objectIds(),[]);
   await db.exec("reset role;update public.profiles set status='active' where id='"+manager+"';");await actor(null,'anon');assert.deepEqual(await objectIds(),[]);
   await assert.rejects(db.query("insert into storage.objects values('anon-denied','documents',$1)",[a+'/chemical-sds/new.pdf']),/row-level security/);
   assert.deepEqual(await preserved(),before);
  });
 }finally{await db.close();}
});
