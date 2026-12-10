// Actual checked-in access functions, table definitions, policies and triggers in fresh in-memory PostgreSQL only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const driver=process.argv[2];if(!driver)throw Error('Pass the installed local @electric-sql/pglite module path; no database URL is accepted.');
const {PGlite}=require(path.resolve(driver)),root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const baseline=read('supabase/migrations/20260820000000_production_schema_baseline.sql'),access=read('supabase/migrations/20260927010000_people_onboarding_user_access.sql'),sectionAccess=read('supabase/migrations/20260927020000_module_section_access.sql');
function table(name){const start=baseline.indexOf('CREATE TABLE public.'+name+' (');assert.ok(start>=0);return baseline.slice(start,baseline.indexOf('\n);',start)+3);}
function fn(source,name){const match=source.match(new RegExp('create(?: or replace)? function public\\.'+name+'\\([\\s\\S]*?\\$\\$;','i'));assert.ok(match,name);return match[0];}
const A='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',U='11111111-1111-1111-1111-111111111111';
(async()=>{const db=new PGlite();try{
 await db.exec(`create role authenticated;create schema auth;create schema extensions;create table public.profiles(id uuid primary key,company_id uuid,role text,status text,permissions jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema public,auth to authenticated;grant select on public.profiles to authenticated;`);
 await db.exec(table('risk_assessments')+';'+table('jsa_records')+';'+fn(baseline,'auth_company_id')+fn(baseline,'is_sephs_admin')+fn(sectionAccess,'user_access_allowed')+fn(access,'guard_module_user_access'));
 await db.exec(read('supabase/migrations/20261012050000_risk_assessment_workflow_status.sql'));
 for(const name of ['risk_assessments','jsa_records']){
  await db.exec(`alter table public.${name} enable row level security;grant select,insert,update,delete on public.${name} to authenticated;`);
  const policy=baseline.match(new RegExp('CREATE POLICY tenant_all ON public\\.'+name+'[^;]+;'));assert.ok(policy);await db.exec(policy[0]);
  const statements=[...access.matchAll(/\$statement\$(create (?:policy|trigger)[\s\S]*?)\$statement\$/gi)].map(m=>m[1]).filter(s=>new RegExp('on public\\.'+name+'(?:\\s|$)','i').test(s));assert.equal(statements.length,5);for(const sql of statements)await db.exec(sql);
 }
 await db.exec(`insert into public.profiles values('${U}','${A}','admin','active','{"access_v1":{"risk":{"view":true,"create":false,"edit":false,"delete":false}}}');insert into public.risk_assessments(company_id,title) values('${A}','Fixture A'),('${B}','Fixture B');select set_config('request.jwt.claim.sub','${U}',false);set role authenticated;`);
 assert.equal((await db.query('select * from public.risk_assessments')).rows.length,1);
 await assert.rejects(db.exec(`insert into public.risk_assessments(company_id,title) values('${A}','Denied')`),/row-level security|User access does not permit/);
 assert.equal((await db.query("update public.risk_assessments set title='Denied' returning id")).rows.length,0);
 await db.exec('reset role;create function public.qa_definer_edit() returns void language sql security definer as $$update public.risk_assessments set title=title$$;grant execute on function public.qa_definer_edit() to authenticated;set role authenticated;');
 await assert.rejects(db.exec('select public.qa_definer_edit()'),/User access does not permit edit in risk/);
 await db.exec(`reset role;update public.profiles set permissions='{"access_v1":{"risk":{"view":true,"create":true,"edit":true,"delete":true}}}' where id='${U}';set role authenticated;`);
 await assert.rejects(db.exec(`insert into public.risk_assessments(company_id,title) values('${B}','Foreign')`),/row-level security/);
 const created=(await db.query(`insert into public.risk_assessments(company_id,title) values('${A}','New HIRA facts') returning id,status`)).rows[0];assert.equal(created.status,'draft');
 assert.equal((await db.query(`update public.risk_assessments set title='Edited facts' where id='${created.id}' returning status`)).rows[0].status,'draft');
 await assert.rejects(db.exec(`update public.risk_assessments set status='invented_state' where id='${created.id}'`),/risk_assessments_status_check/);
 // Deliberately report the real source gap; do not invent a transition guard to make this test pass.
 assert.equal((await db.query(`update public.risk_assessments set status='active' where id='${created.id}' returning status`)).rows[0].status,'active');
 const jsa=(await db.query(`insert into public.jsa_records(company_id,title) values('${A}','JSA facts') returning id,status`)).rows[0];assert.equal(jsa.status,'draft');
 await assert.rejects(db.exec(`update public.jsa_records set status='pending_review' where id='${jsa.id}'`),/jsa_records_status_check/);
 console.log(JSON.stringify({runtime:'Fresh in-memory PostgreSQL (PGlite)',access:'passed: restrictive module policies, exact existing module guard, cross-company denial, Draft default, content edit state retained, invalid enum denied',transition_gap:'Existing checked-in RA access/enum setup permits an edit-authorised direct Draft-to-Active database request; no server transition guard or approved audit enforcement is claimed.',live_environment:'Not connected or tested'},null,2));
}finally{await db.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
