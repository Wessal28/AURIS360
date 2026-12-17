'use strict';
// Independent authenticated sessions in an owned clone of the disposable replay
// database. The source replay database's Auth helpers and records are untouched.
const {spawn,execFileSync}=require('node:child_process');
const {randomUUID,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function verifyTarget(value){
 let u;try{u=new URL(value);}catch{throw Error('A named disposable localhost replay database URL is required');}
 if(!['postgres:','postgresql:'].includes(u.protocol)||!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||u.pathname!=='/auris360_migration_replay'||u.search||u.hash)throw Error('Only the named disposable localhost replay database without URL overrides is allowed');
 return u;
}
function verifyCloneName(name,owned){
 if(name!==owned||!/^auris360_legal_gap_concurrency_[0-9a-f]{16}$/.test(name))throw Error('Cleanup is limited to this run\'s generated disposable clone');
 return name;
}
async function main(){
 const source=process.env.MIGRATION_REPLAY_DATABASE_URL,parsed=verifyTarget(source);
 if(process.argv.includes('--check')){console.log('Legal concurrency source is the named disposable localhost replay database.');return;}
 if(process.env.AURIS360_MIGRATION_REPLAY_CONFIRM!=='REPLAY LOCAL MIGRATIONS')throw Error('Explicit disposable migration replay confirmation is required');
 const psql=process.env.PSQL_COMMAND||'psql',clone='auris360_legal_gap_concurrency_'+randomUUID().replaceAll('-','').slice(0,16),q=s=>"'"+String(s).replaceAll("'","''")+"'";
 const adminUrl=new URL(source);adminUrl.pathname='/postgres';const cloneUrl=new URL(source);cloneUrl.pathname='/'+clone;
 const baseArgs=['-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose'],sessions=[];
 const tenant=randomUUID(),actor=randomUUID(),action=randomUUID(),gapIds=[randomUUID(),randomUUID(),randomUUID()];
 const hash=s=>createHash('sha256').update(s).digest('hex');
 const password=decodeURIComponent(parsed.password||'');
 const safe=s=>String(s||'').replaceAll(source,'[local replay]').replaceAll(adminUrl.href,'[local maintenance]').replaceAll(cloneUrl.href,'[owned local clone]').replaceAll(password||'\0','[redacted]').slice(0,4000);
 const report={version:1,suite:'Legal gap independent authenticated-session concurrency',status:'running',started_at:new Date().toISOString(),checks:[],scope:'Owned localhost clone of auris360_migration_replay; fictional claims compatibility and caller records only',source_auth_helpers_changed:false,source_grants_changed:false,notifications_or_workers_invoked:false};
 function query(url,sql){try{return execFileSync(psql,[url,...baseArgs,'-c',sql],{encoding:'utf8',timeout:20000,stdio:['pipe','pipe','pipe']}).trim();}catch(e){throw Error('Legal concurrency query failed: '+safe(e.stderr||e.code));}}
 const original=sql=>query(source,sql),local=sql=>query(cloneUrl.href,sql),maintenance=sql=>query(adminUrl.href,sql);
 function session(name){
  const child=spawn(psql,[cloneUrl.href,...baseArgs],{env:{...process.env,PGAPPNAME:name},stdio:['pipe','pipe','pipe']});let output='',errors='',done=false;
  child.stdout.on('data',x=>{output=(output+x).slice(-64000);});child.stderr.on('data',x=>{errors=(errors+x).slice(-64000);});child.stdin.on('error',()=>{});
  const ended=new Promise(resolve=>{child.on('close',code=>{done=true;resolve({code,output,errors:safe(errors)});});child.on('error',e=>{done=true;resolve({code:-1,output,errors:safe(e.code)});});});
  const s={child,ended,output:()=>output,errors:()=>safe(errors),done:()=>done};sessions.push(s);return s;
 }
 async function until(predicate,label,active){for(let i=0;i<100;i++){if(predicate())return;if(active?.done())throw Error(label+': session ended early: '+active.errors());await new Promise(r=>setTimeout(r,50));}throw Error('Timed out: '+label);}
 function result(output){const line=output.split(/\r?\n/).find(x=>x.startsWith('{'));assert(line,'RPC result JSON');return JSON.parse(line);}
 const claim=`set statement_timeout='12s';begin isolation level read committed;select set_config('request.jwt.claim.sub',${q(actor)},true);select set_config('request.jwt.claim.role','authenticated',true);set local role authenticated;`;
 const call=(id,expected,command,body={company_id:tenant},target=null)=>`select public.save_legal_gap(${q(id)},${q(expected)}::timestamptz,${q(JSON.stringify(body))}::jsonb,${q(command)},${target?q(target):'null'})::text;`;
 const snapshotSql=fs.readFileSync(path.resolve(__dirname,'../outputs/AURIS360-action-legal-review-preflight-20261216.sql'),'utf8');
 let before,created=false,creationAttempted=false,failure;
 try{
  before=original(snapshotSql);assert(before.startsWith('{'),'Source read-only inventory result');
  verifyCloneName(clone,clone);assert.equal(maintenance(`select count(*) from pg_database where datname=${q(clone)};`),'0','Generated clone must be absent before this run');
  creationAttempted=true;maintenance('create database "'+clone+'" with template auris360_migration_replay;');created=true;
  // Supabase-compatible claims are deliberately confined to the owned clone.
  // Neither the original bootstrap helper nor any live Auth schema is altered.
  local(`create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create or replace function auth.role() returns text language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),
   case when current_setting('role',true) in ('anon','authenticated','service_role') then current_setting('role',true)
     when nullif(current_setting('request.jwt.claim.sub',true),'') is not null then 'authenticated' end)
$$;
   grant usage on schema public,auth to authenticated;
   grant select on public.profiles,public.legal_requirements,public.relationship_module_registry to authenticated;
   grant select,insert,update on public.compliance_gaps,public.action_tracker,public.record_relationships to authenticated;
   insert into auth.users(id) values(${q(actor)});
   insert into public.companies(id,name) values(${q(tenant)},'Fictional Legal concurrency');
   insert into public.profiles(id,company_id,full_name,role,status) values(${q(actor)},${q(tenant)},'Fictional Legal concurrency admin','admin','active');
   insert into public.compliance_gaps(id,company_id,legislation,gap_description,status,risk_level) values
    ${gapIds.map(id=>`(${q(id)},${q(tenant)},'Fictional policy','Fictional concurrent remediation','open','medium')`).join(',')};
   insert into public.action_tracker(id,company_id,title,description,status,source_module,source_type) values(${q(action)},${q(tenant)},'Fictional existing remediation','Independent fictional Action','open','manual','manual');`);
  assert.equal(local(`select prosecdef from pg_proc where oid='public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid)'::regprocedure;`),'f');
  for(const [index,command]of ['create_action','link_action','save'].entries()){
   const gap=gapIds[index],expected=local(`select updated_at from public.compliance_gaps where id=${q(gap)} and company_id=${q(tenant)};`),prefix='auris-legal-'+clone.slice(-8)+'-'+index;
   const oneBody=command==='save'?{company_id:tenant,closure_notes:'First writer retained'}:{company_id:tenant};
   const twoBody=command==='save'?{company_id:tenant,closure_notes:'Second stale writer denied'}:{company_id:tenant};
   const first=session(prefix+'-first');first.child.stdin.write(claim+call(gap,expected,command,oneBody,command==='link_action'?action:null)+"select 'AURIS_LEGAL_FIRST_READY';\n");
   await until(()=>first.output().includes('AURIS_LEGAL_FIRST_READY'),'first RPC must complete while its transaction retains the identity lock',first);
   const second=session(prefix+'-second');second.child.stdin.end(claim+call(gap,expected,command,twoBody,command==='link_action'?action:null)+'commit;\n');
   await until(()=>local(`select exists(select 1 from pg_stat_activity where application_name=${q(prefix+'-second')} and wait_event_type='Lock' and lower(wait_event)='advisory');`)==='t','second RPC waits for the exact gap advisory lock',second);
   first.child.stdin.end('commit;\n');const[a,b]=await Promise.all([first.ended,second.ended]);assert.equal(a.code,0,a.errors);
   if(command==='save'){
    assert.notEqual(b.code,0,'A stale changed-body save must fail');assert.match(b.errors,/PT409/);assert.doesNotMatch(b.errors,/statement timeout/);
    assert.equal(local(`select closure_notes from public.compliance_gaps where id=${q(gap)};`),'First writer retained');
    report.checks.push({command,authenticated:true,second_waited_for_advisory_lock:true,second_sqlstate:'PT409',first_changes_retained:true});
   }else{
    assert.equal(b.code,0,b.errors);const x=result(a.output),y=result(b.output);assert.equal(x.replayed,false);assert.equal(y.replayed,true);assert.equal(x.action.id,y.action.id);
    assert.equal(local(`select count(*) from public.record_relationships where company_id=${q(tenant)} and relationship_type='addresses_gap' and status<>'archived' and endpoint_a=least('legal:compliance_gaps:'||${q(gap)},'action:action_tracker:'||${q(x.action.id)}) and endpoint_b=greatest('legal:compliance_gaps:'||${q(gap)},'action:action_tracker:'||${q(x.action.id)});`),'1');
    if(command==='create_action')assert.equal(local(`select count(*) from public.action_tracker where company_id=${q(tenant)} and source_module='legal' and source_id=${q(gap)};`),'1');
    report.checks.push({command,authenticated:true,second_waited_for_advisory_lock:true,second_replayed:true,exact_action_retained:true,relationships:1,created_actions:command==='create_action'?1:0});
   }
  }
  const unsupported=session('auris-legal-'+clone.slice(-8)+'-repeatable');unsupported.child.stdin.end(`set statement_timeout='12s';begin isolation level repeatable read;select set_config('request.jwt.claim.sub',${q(actor)},true);select set_config('request.jwt.claim.role','authenticated',true);set local role authenticated;`+call(gapIds[0],local(`select updated_at from public.compliance_gaps where id=${q(gapIds[0])};`),'create_action')+'commit;\n');
  const denied=await unsupported.ended;assert.notEqual(denied.code,0);assert.match(denied.errors,/PT409/);report.checks.push({command:'Unsupported snapshot',sqlstate:'PT409'});
  assert.equal(original(snapshotSql),before,'Original replay Auth, grants, rows, policies and private helpers remain unchanged');report.status='passed';
 }catch(e){failure=e;report.status='failed';report.error=safe(e.message);}
 finally{
  for(const s of sessions)if(!s.done()){s.child.kill();await s.ended;}
  if(creationAttempted&&!created){try{verifyCloneName(clone,clone);created=maintenance(`select count(*) from pg_database where datname=${q(clone)};`)==='1';report.creation_recovered_after_uncertain_response=created;}catch(e){failure=failure||e;report.status='failed';report.cleanup={status:'unconfirmed'};report.error=safe(e.message);}}
  if(created){try{verifyCloneName(clone,clone);maintenance('drop database "'+clone+'";');assert.equal(maintenance(`select count(*) from pg_database where datname=${q(clone)};`),'0');if(before)assert.equal(original(snapshotSql),before);report.cleanup={status:'passed',remaining_owned_clone:0,original_inventory_unchanged:true};}catch(e){failure=failure||e;report.status='failed';report.cleanup={status:'failed'};report.error=safe(e.message);}}
  else if(!report.cleanup)report.cleanup={status:'not_created',remaining_owned_clone:0};
  report.original_inventory_sha256=before?hash(before):null;report.completed_at=new Date().toISOString();report.limits=['Claims-compatible Auth helpers, fictional caller/profile and grants exist only in the generated localhost clone. This is actual PostgreSQL session/RLS execution, not a Supabase login or live role test.','The original replay database is fingerprinted before and after and is never changed by this driver.','No staging/production URL is accepted and no notification producer, delivery worker or scheduler is invoked.'];
  const file=path.resolve(__dirname,'../release-evidence/legal-gap-concurrency.json');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
 }
 if(failure)throw Error(report.error||'Legal gap concurrency verification failed');
 console.log('Legal gap concurrency passed: authenticated create/link replay one relationship, stale save PT409, unsupported snapshot denied, exact owned-clone cleanup and original Auth/data/security unchanged.');return report;
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={verifyTarget,verifyCloneName,main};
