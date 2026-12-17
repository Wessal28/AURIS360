'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const fixtures=['document_control_guard_contract','document_record_metadata_edit','environmental_followup','fleet_inspection_edit','fleet_monthly_check_repair','incident_notifications','investigation_workflow_status','legal_gap_action_identity','meeting_action_link_identity','meeting_minutes_action_status','meeting_occurrences','meetings_reliability','meetings_rpc_optional_modules','training_matrix_reset','training_workflow'];
const roleHelper=file=>read('tests/sql/'+file+'.sql').match(/create or replace function auth\.role\(\)[\s\S]*?\$\$;/i)?.[0].replace(/\r\n/g,'\n');

test('replay caller helpers distinguish maintenance from authenticated requests without relaxing the shipped profile guard',async()=>{
 const helper=roleHelper(fixtures[0]);assert.ok(helper);
 for(const fixture of fixtures)assert.equal(roleHelper(fixture),helper,fixture+' must use the same caller context semantics');
 const driver=read('scripts/replay-migrations.cjs'),builderStart=driver.indexOf('function buildRiskApprovalReplayFixture('),builderEnd=driver.indexOf('\nconst databaseUrl',builderStart);
 const buildRisk=vm.runInNewContext('('+driver.slice(builderStart,builderEnd).trim()+')');
 const generatedRisk=buildRisk('begin;\nselect 1;\nrollback;\n');
 for(const [label,source]of [['generated Risk fixture',generatedRisk],['Legal concurrency clone',read('scripts/verify-legal-gap-concurrency.cjs')]])assert.equal(source.match(/create or replace function auth\.role\(\)[\s\S]*?\$\$;/i)?.[0].replace(/\r\n/g,'\n'),helper,label+' must retain the tested maintenance/browser distinction');
 const db=new PGlite(),id='10000000-0000-4000-8000-000000000001';
 try{
  await db.exec(read('scripts/migration-replay-bootstrap.sql'));
  await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.profiles(id uuid primary key,company_id uuid,role text,status text,permissions jsonb,full_name text);
create function public.user_access_allowed(text,text) returns boolean language sql stable as $$select true$$;
insert into public.profiles values('${id}',null,'admin','active','{}','Fictional fixture administrator');
grant usage on schema public,auth to authenticated;grant select,insert,update on public.profiles to authenticated;`);
  await db.exec(helper);await db.exec(read('supabase/migrations/20261216040000_profile_administration_boundary.sql'));
  assert.equal((await db.query('select auth.role() role')).rows[0].role,null);
  await db.exec(`select set_config('request.jwt.claim.sub','${id}',false),set_config('request.jwt.claim.role','authenticated',false);set role authenticated`);
  assert.equal((await db.query('select auth.role() role')).rows[0].role,'authenticated');
  await assert.rejects(db.exec("update public.profiles set permissions='{\"untrusted\":true}'"),/cannot be changed directly/);
  await db.exec('reset role');
  await assert.rejects(db.exec("update public.profiles set permissions='{\"untrusted\":true}'"),/cannot be changed directly/,'RESET ROLE alone must retain the caller identity');
  await db.exec("select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claim.role','',false),set_config('request.jwt.claims','',false)");
  assert.equal((await db.query('select auth.role() role')).rows[0].role,null);
  await db.exec("update public.profiles set permissions='{\"fixture_restriction\":true}'");
  await db.exec(`select set_config('request.jwt.claim.sub','${id}',false),set_config('request.jwt.claim.role','authenticated',false);set role authenticated`);
  await assert.rejects(db.exec("update public.profiles set permissions='{}'"),/cannot be changed directly/);
  await db.exec("select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claim.role','',false)");
  assert.equal((await db.query('select auth.role() role')).rows[0].role,'authenticated','An authenticated SQL role with no subject remains a browser request');
  await assert.rejects(db.exec("insert into public.profiles(id,role,status) values('10000000-0000-4000-8000-000000000002','employee','active')"),/Profiles must be provisioned/);
  for(const script of ['verify-tools-equipment-review-setup','verify-fire-successor-setup','verify-fire-workflow-setup','verify-ppe-review-setup']){
   const ownerSql=read('scripts/'+script+'.cjs').match(/const owner=\(\)=>db\.exec\(("(?:[^"\\]|\\.)*")\)/)?.[1];assert.ok(ownerSql,script+' owner helper');
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false),set_config('request.jwt.claims',$2,false)",[id,JSON.stringify({sub:id,role:'authenticated'})]);
   await db.exec(JSON.parse(ownerSql));
   const caller=(await db.query("select auth.uid() id,auth.role() role,current_setting('request.jwt.claims',true) claims,current_setting('role',true) sql_role")).rows[0];
   assert.deepEqual(caller,{id:null,role:null,claims:'',sql_role:'none'},script+' must clear every browser identity source before maintenance');
   await db.exec("update public.profiles set permissions='{\"fixture_restriction\":true}'");
   await db.exec('set role authenticated');
  }
 }finally{await db.close();}
});
