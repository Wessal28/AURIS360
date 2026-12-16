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
