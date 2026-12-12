'use strict';
// Local proof of the exact staging batch; never connects to a live project.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {prepare,data}=require('./verify-fire-workflow-setup.cjs');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const batch='outputs/AURIS360-fire-workflow-staging-rollback-verify-20261212.sql';
async function security(db){return (await db.query(`select jsonb_build_object(
 'tables',(select jsonb_agg(jsonb_build_array(relname,relrowsecurity,relforcerowsecurity,relacl::text) order by relname) from pg_class where relnamespace='public'::regnamespace and relkind='r'),
 'policies',(select jsonb_agg(to_jsonb(p) order by tablename,policyname) from pg_policies p where schemaname='public'),
 'functions',(select jsonb_agg(jsonb_build_array(p.oid::text,p.proname,p.proowner::text,p.proacl::text,p.prosecdef,p.proconfig,md5(p.prosrc)) order by p.oid) from pg_proc p where p.pronamespace in('public'::regnamespace,'auth'::regnamespace)),
 'triggers',(select jsonb_agg(jsonb_build_array(tgrelid::regclass::text,tgname,tgenabled,pg_get_triggerdef(oid)) order by tgrelid,tgname) from pg_trigger where not tgisinternal),
 'profiles',(select jsonb_agg(to_jsonb(p) order by id) from public.profiles p),
 'caller',jsonb_build_array(current_user,auth.uid(),auth.role())) result`)).rows[0].result;}
async function run(PGlite){
 const sql=read(batch),db=new PGlite();
 const executable=sql.replace(/^--[^\r\n]*/gm,'');assert.doesNotMatch(executable,/\bcommit\s*;|(?:create|replace)\s+function\s+auth\.|\bgrant\s|\brevoke\s|(?:insert\s+into|update|delete\s+from)\s+public\.profiles\b/i);
 try{
  await prepare(db);await db.exec(read('outputs/AURIS360-fire-workflow-setup-20261212.sql'));
  const missingBefore=await data(db);await assert.rejects(db.exec(sql),/Exactly one dedicated/);await db.exec('rollback');assert.deepEqual(await data(db),missingBefore);
  await db.exec("update public.companies set name='AURIS360 Staging Test' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'");
  const before=await data(db),securityBefore=await security(db);let receipt;
  for(let pass=0;pass<2;pass++){
    const result=await db.exec(sql);receipt=result.flatMap(part=>part.rows||[]).find(row=>row.fire_workflow_staging_rollback)?.fire_workflow_staging_rollback;
    assert.equal(receipt.status,'rollback_verified');assert.ok(Object.values(receipt.remaining).every(count=>count===0));assert.ok(receipt.fixture_function_absent&&receipt.fixture_trigger_absent);
    assert.deepEqual(await data(db),before);assert.deepEqual(await security(db),securityBefore);
  }
  await db.exec("insert into auth.users(id) values('bbbbbbbb-1111-4111-8111-111111111111');insert into public.profiles(id,company_id,role,status,full_name) values('bbbbbbbb-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin','active','Second fictional eligible manager')");const ambiguousBefore=await data(db);await assert.rejects(db.exec(sql),/Exactly one pre-existing active eligible/);await db.exec('rollback');assert.deepEqual(await data(db),ambiguousBefore);
  return {runtime:'Disposable PGlite with actual baseline/access/closure guards',result:'passed',batch,receipt,checks:['Missing dedicated tenant and ambiguous pre-provisioned managers abort before Fire writes','The exact entire staging SQL batch executes twice with real authenticated role/JWT and caller RLS; service/finding assertions pass','Final SELECT reports zero exact fixture rows and absent test trigger/function after ROLLBACK','Every pre-existing profile, data value, table/function ACL, policy, trigger and caller identity matches before/after','The SQL contains no auth-helper/profile/grant changes or COMMIT'],limitations:['No live project connected. Root must independently review and execute the frozen batch only in the staging editor.','The local scaffolding supplies fictional existing identity/tenant and baseline access; live selection deliberately refuses ambiguity or missing permissions.']};
 }finally{await db.close();}
}
module.exports={run};
if(require.main===module){const driver=process.argv[2];if(!driver||/^[a-z]+:\/\//i.test(driver))throw Error('Pass an installed local PGlite directory; remote URLs are not accepted.');const {PGlite}=require(path.resolve(driver));run(PGlite).then(result=>console.log(JSON.stringify(result,null,2))).catch(error=>{console.error(error.stack);process.exitCode=1;});}
