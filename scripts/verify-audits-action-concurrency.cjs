'use strict';
// Independent PostgreSQL writers, confined to the disposable CI replay DB.
// Owner/null-caller sessions isolate the locking behavior; authenticated role
// enforcement is covered by the separate Audits rollback fixture.
const {spawn,execFileSync}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function verifyTarget(value){
 let parsed;try{parsed=new URL(value);}catch{throw Error('A named disposable localhost replay database URL is required');}
 if(!['postgres:','postgresql:'].includes(parsed.protocol)||!['localhost','127.0.0.1','[::1]'].includes(parsed.hostname)||parsed.pathname!=='/auris360_migration_replay'||parsed.search||parsed.hash)throw Error('Only the named disposable localhost replay database without URL overrides is allowed');
 return parsed;
}
async function main(){
 const database=process.env.MIGRATION_REPLAY_DATABASE_URL,parsed=verifyTarget(database);
 if(process.argv.includes('--check')){console.log('Audits concurrency target is the named disposable localhost replay database.');return;}
 if(process.env.AURIS360_MIGRATION_REPLAY_CONFIRM!=='REPLAY LOCAL MIGRATIONS')throw Error('Explicit disposable migration replay confirmation is required');
 const psql=process.env.PSQL_COMMAND||'psql',args=[database,'-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose'];
 const company=randomUUID(),inspection=randomUUID(),keys=['inspection:1','finding:1','inspection:insufficient'];
 const pairs=keys.map(key=>({key,first:randomUUID(),second:randomUUID()})),isolationId=randomUUID(),ids=pairs.flatMap(pair=>[pair.first,pair.second]).concat(isolationId);
 const q=value=>"'"+String(value).replaceAll("'","''")+"'",sessions=[];
 const safe=value=>String(value||'').replaceAll(database,'[local replay]').replaceAll(decodeURIComponent(parsed.password||'')||'\0','[redacted]').slice(0,4000);
 const report={version:1,suite:'Audits independent-session Action identity concurrency',started_at:new Date().toISOString(),status:'running',checks:[],scope:'Named localhost replay DB; owner/null-caller locking proof only',notifications_or_workers_invoked:false,auth_profile_or_helper_changes:false};
 function query(sql){try{return execFileSync(psql,[...args,'-c',sql],{encoding:'utf8',timeout:15000,stdio:['pipe','pipe','pipe']}).trim();}catch(error){throw Error('Audits concurrency query failed: '+safe(error.stderr||error.code));}}
 function session(name){
  const child=spawn(psql,args,{env:{...process.env,PGAPPNAME:name},stdio:['pipe','pipe','pipe']});let output='',errors='',done=false;
  child.stdout.on('data',chunk=>{output=(output+chunk).slice(-64000);});child.stderr.on('data',chunk=>{errors=(errors+chunk).slice(-64000);});child.stdin.on('error',()=>{});
  const ended=new Promise(resolve=>{child.on('close',code=>{done=true;resolve({code,output,errors:safe(errors)});});child.on('error',error=>{done=true;resolve({code:-1,output,errors:safe(error.code)});});});
  const result={child,ended,output:()=>output,errors:()=>safe(errors),done:()=>done};sessions.push(result);return result;
 }
 async function until(predicate,label,active){
  for(let attempt=0;attempt<100;attempt++){if(predicate())return;if(active?.done())throw Error(label+': session ended early: '+active.errors());await new Promise(resolve=>setTimeout(resolve,50));}
  throw Error('Timed out: '+label);
 }
 const action=(id,key)=>`insert into public.action_tracker(id,company_id,source_module,source_type,source_id,source_ref,action_no,description,status) values(${q(id)},${q(company)},'inspection','inspection',${q(inspection)},'Fictional concurrency inspection',${q(key)},'Fictional competing Action','open');`;
 const unchangedSql=`select jsonb_build_object('auth_users',(select count(*) from auth.users),'profiles',(select count(*) from public.profiles),'reviewer_grants',(select count(*) from public.inspection_reviewer_grants),'queue',(select count(*) from public.notification_queue),'events',(select count(*) from public.notification_events),'user_notifications',(select count(*) from public.user_notifications),'auth_uid',(select md5(pg_get_functiondef('auth.uid()'::regprocedure))),'auth_role',(select md5(pg_get_functiondef('auth.role()'::regprocedure))),'access',(select md5(pg_get_functiondef('public.user_access_allowed(text,text)'::regprocedure))));`;
 let before,seeded=false,failure;
 try{
  assert.equal(query('select auth.uid() is null;'),'t','Replay locking proof requires the existing null-caller bootstrap; it never rewrites authentication helpers');
  assert.equal(query("select exists(select 1 from pg_proc p join pg_trigger t on t.tgfoid=p.oid where p.oid='public.guard_audit_action_identity()'::regprocedure and p.provolatile='v' and p.prosecdef and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('authenticated',p.oid,'execute') and t.tgrelid='public.action_tracker'::regclass and t.tgname='audits_action_identity_guard' and t.tgenabled='O' and not t.tgisinternal);"),'t','The private volatile Action identity trigger must be enabled');
  before=query(unchangedSql);
  query(`begin;insert into public.companies(id,name) values(${q(company)},'Fictional Audits concurrency');insert into public.inspections(id,company_id,inspection_type,site,inspection_date,status,items) values(${q(inspection)},${q(company)},'workplace','Fictional concurrency site',current_date,'open','[]'::jsonb);commit;`);seeded=true;
  for(const [index,pair]of pairs.entries()){
   const prefix='auris-audits-'+company.slice(0,8)+'-'+index,first=session(prefix+'-first');
   first.child.stdin.write("set statement_timeout='12s';begin isolation level read committed;"+action(pair.first,pair.key)+"select 'AURIS_AUDITS_FIRST_INSERTED';\n");
   await until(()=>first.output().includes('AURIS_AUDITS_FIRST_INSERTED'),'first writer must insert while holding its transaction',first);
   const second=session(prefix+'-second');second.child.stdin.end("set statement_timeout='12s';begin isolation level read committed;"+action(pair.second,pair.key)+'commit;\n');
   await until(()=>query(`select exists(select 1 from pg_stat_activity where application_name=${q(prefix+'-second')} and wait_event_type='Lock' and lower(wait_event)='advisory');`)==='t','second writer must wait for the exact identity advisory lock',second);
   first.child.stdin.end('commit;\n');const[a,b]=await Promise.all([first.ended,second.ended]);
   assert.equal(a.code,0,a.errors);assert.notEqual(b.code,0,'A duplicate writer must fail');assert.match(b.errors,/PT409/);assert.doesNotMatch(b.errors,/statement timeout/);
   assert.equal(query(`select count(*) from public.action_tracker where company_id=${q(company)} and source_module='inspection' and source_id=${q(inspection)} and action_no=${q(pair.key)};`),'1');
   assert.equal(query(`select id from public.action_tracker where company_id=${q(company)} and source_module='inspection' and source_id=${q(inspection)} and action_no=${q(pair.key)};`),pair.first);
   report.checks.push({label:pair.key,first_committed:true,second_waited_for_advisory_lock:true,second_sqlstate:'PT409',retained_rows:1});
  }
  const repeatable=session('auris-audits-'+company.slice(0,8)+'-repeatable');repeatable.child.stdin.end("set statement_timeout='12s';begin isolation level repeatable read;"+action(isolationId,'inspection:2')+'commit;\n');
  const rejected=await repeatable.ended;assert.notEqual(rejected.code,0);assert.match(rejected.errors,/PT409/);
  assert.equal(query(`select count(*) from public.action_tracker where id=${q(isolationId)};`),'0');
  report.checks.push({label:'Unsupported transaction snapshot rejected',sqlstate:'PT409',retained_rows:0});
  assert.equal(query(unchangedSql),before,'Locking tests must not alter authentication, reviewer designations or notification history');
  report.status='passed';
 }catch(error){failure=error;report.status='failed';report.error=safe(error.message);}
 finally{
  for(const active of sessions)if(!active.done()){active.child.kill();await active.ended;}
  if(seeded){try{
   query(`begin;delete from public.map_activity_log where action_id in(${ids.map(q).join(',')});delete from public.action_tracker where company_id=${q(company)} and id in(${ids.map(q).join(',')});delete from public.map_activity_log where action_id in(${ids.map(q).join(',')});delete from public.inspections where company_id=${q(company)} and id=${q(inspection)};delete from public.companies where id=${q(company)};commit;`);
   assert.equal(query(`select (select count(*) from public.companies where id=${q(company)})+(select count(*) from public.inspections where id=${q(inspection)})+(select count(*) from public.action_tracker where id in(${ids.map(q).join(',')}))+(select count(*) from public.map_activity_log where action_id in(${ids.map(q).join(',')}));`),'0');
   assert.equal(query(unchangedSql),before);report.cleanup={status:'passed',remaining:0};
  }catch(error){report.cleanup={status:'failed'};report.status='failed';report.error=safe(error.message);failure=failure||error;}}
  else report.cleanup={status:'not_seeded',remaining:0};
  report.completed_at=new Date().toISOString();report.limitations=['Owner/null-caller sessions test the actual database locking contract. Authenticated role/tenant checks are separate rollback fixtures.','No Supabase/PostgREST, live database, notification producer, delivery worker or real employee account is used.'];
  const file=path.resolve(__dirname,'../release-evidence/audits-action-concurrency.json');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
 }
 if(failure)throw Error(report.error||'Audits concurrency verification failed');
 console.log('Audits Action concurrency passed: three supported keys, competing writers waited, one row each, PT409 duplicates and snapshot rejection, exact cleanup; auth/helpers/notifications unchanged.');
 return report;
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={verifyTarget,main};
