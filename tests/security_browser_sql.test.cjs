'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const preflight=read('scripts/security-browser-preflight.sql'),preservation=read('scripts/security-browser-preservation.sql');

test('browser preflight and full preservation run read-only on PostgreSQL with XML and return no personal row values',async t=>{
  const db=new PGlite();
  const value=async(source,key)=>{const result=await db.exec(source);const row=result.flatMap(result=>result.rows||[]).find(row=>row[key]);assert.ok(row,'One JSON result returned for '+key);return row[key];};
  const fingerprint=async()=>value(preservation,'security_preservation');
  const publicTable=(snapshot,name)=>snapshot.tables.find(row=>row.schema==='public'&&row.table===name);
  try{
    await db.exec(read('scripts/migration-replay-bootstrap.sql'));
    await db.exec(`create schema storage;create schema supabase_migrations;
create table public.profiles(id uuid primary key,role text,status text);
insert into public.profiles values('10000000-0000-4000-8000-000000000001','admin','active');
create table public.fixture_records(id integer,note text);insert into public.fixture_records values(1,'PRIVATE_PERSON_AND_CONTENT'),(1,'PRIVATE_PERSON_AND_CONTENT');
create sequence public.fixture_sequence start with 7;
create table storage.buckets(id text primary key,public boolean);
insert into storage.buckets values('documents',true),('layouts',true),('PRIVATE_BUCKET_NAME',false);
create table storage.objects(id integer primary key,bucket_id text,name text,metadata jsonb);
insert into storage.objects values(1,'documents','10000000-0000-4000-8000-000000000001/PRIVATE_PERSON.pdf','{"size":3}');
create table auth.mfa_factors(user_id uuid,status text);insert into auth.mfa_factors values('10000000-0000-4000-8000-000000000001','verified');
create table supabase_migrations.schema_migrations(version text,statements text[]);insert into supabase_migrations.schema_migrations values('20261216010000',array['PRIVATE_MIGRATION_STATEMENT']);`);
    await t.test('metadata identifies lagging helpers, known bucket flags and counts without exposing names or statements',async()=>{
      const result=await value(preflight,'security_preflight');
      assert.equal(result.context.read_only,true);assert.equal(result.context.no_rls_filtered_subsets,true);assert.equal(result.context.browser_project_confirmation_required,true);
      assert.equal(result.expected_helper_presence['public.auris_mfa_status()'],false);
      assert.equal(result.counts.profiles.total,'1');assert.equal(result.counts.storage_buckets.total,'3');assert.equal(result.counts.storage_objects.documents,'1');assert.equal(result.counts.mfa_factors.verified,'1');
      assert.ok(!JSON.stringify(result).includes('PRIVATE_'));
      assert.equal((await db.query("select current_setting('transaction_read_only') as value")).rows[0].value,'off','ROLLBACK closes the read-only transaction');
      await db.exec("set supabase.project_ref='beoutmqttgfyyzndcdxu'");const identified=await value(preflight,'security_preflight');assert.equal(identified.context.sql_project_identity_verified,true);await db.exec('reset supabase.project_ref');
    });
    await t.test('complete row fingerprints ignore order, retain duplicate multiplicity and detect even same-count content replacement',async()=>{
      const before=await fingerprint();assert.equal(before.read_only,true);assert.equal(before.all_schemas_present,true);assert.equal(before.all_table_results_present,true);assert.equal(before.all_sequence_results_present,true);
      assert.equal(publicTable(before,'fixture_records').rows,'2');assert.equal(before.sequences.find(row=>row.sequence==='fixture_sequence').last_value,'7');assert.ok(!JSON.stringify(before).includes('PRIVATE_'));
      await db.exec("delete from public.fixture_records;insert into public.fixture_records values(1,'PRIVATE_PERSON_AND_CONTENT'),(1,'PRIVATE_PERSON_AND_CONTENT')");
      assert.equal(publicTable(await fingerprint(),'fixture_records').content_sha256,publicTable(before,'fixture_records').content_sha256);
      await db.exec("update public.fixture_records set note='REPLACED_CONTENT' where ctid=(select ctid from public.fixture_records limit 1)");
      const changed=await fingerprint();assert.equal(publicTable(changed,'fixture_records').rows,'2');assert.notEqual(publicTable(changed,'fixture_records').content_sha256,publicTable(before,'fixture_records').content_sha256);
      await db.exec("delete from public.fixture_records where ctid=(select ctid from public.fixture_records limit 1)");assert.equal(publicTable(await fingerprint(),'fixture_records').rows,'1');
    });
    await t.test('a role without RLS bypass cannot obtain a silently filtered preservation fingerprint',async()=>{
      await db.exec("alter table public.fixture_records enable row level security;create policy fixture_deny on public.fixture_records to authenticated using(false);grant usage on schema public,auth,storage to authenticated;grant select on all tables in schema public,auth,storage to authenticated;grant select on all sequences in schema public to authenticated;set role authenticated;");
      await assert.rejects(db.exec(preservation),/row-level security/);await db.exec('rollback;reset role');
    });
  }finally{await db.close();}
});
