'use strict';
// Serial disposable PostgreSQL-compatible replay only; no live URL is accepted.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),sha=s=>crypto.createHash('sha256').update(s).digest('hex'),q=s=>"'"+String(s).replaceAll("'","''")+"'",qi=s=>'"'+s.replaceAll('"','""')+'"';
const SHAPES='tests/fixtures/action-legal-review-live-shapes-20261216.json',QUERY='outputs/AURIS360-action-legal-review-preflight-20261216.sql',PREFIX='outputs/AURIS360-action-legal-staging-prerequisites-20261216.sql',INSTALLER='outputs/AURIS360-action-legal-review-setup-20261216.sql',MIGRATION='supabase/migrations/20261216010000_legal_gap_action_identity.sql';
const STAGING_BATCH='outputs/AURIS360-action-legal-review-staging-rollback-verify-20261216.sql';
const shapes=JSON.parse(read(SHAPES)).environments,TABLES=shapes.production.tables.map(t=>t.table);
async function inventory(db){return(await db.exec(read(QUERY))).find(r=>r.rows?.[0]?.action_legal_review_inventory).rows[0].action_legal_review_inventory;}
async function metadata(db){return{
 tables:(await db.query("select relname,relrowsecurity,relforcerowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r' order by relname")).rows,
 rights:(await db.query("select c.relname,case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end grantee,a.privilege_type,a.is_grantable from pg_class c cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a where c.relnamespace='public'::regnamespace and c.relkind='r' order by c.relname,grantee,a.privilege_type")).rows,
 routines:(await db.query("select oid::regprocedure::text signature,proowner,proacl::text,prosecdef,proconfig,provolatile,prosrc from pg_proc where pronamespace in('public'::regnamespace,'auth'::regnamespace) order by signature")).rows,
 policies:(await db.query("select * from pg_policies where schemaname='public' order by tablename,policyname")).rows,
 triggers:(await db.query("select tgrelid::regclass::text relation,tgname,tgenabled,pg_get_triggerdef(oid) definition from pg_trigger where not tgisinternal order by relation,tgname")).rows,
 views:(await db.query("select relname,relacl::text,reloptions,pg_get_viewdef(oid,true) definition from pg_class where relnamespace='public'::regnamespace and relkind='v' order by relname")).rows,
 sequences:(await db.query("select relname,relacl::text from pg_class where relnamespace='public'::regnamespace and relkind='S' order by relname")).rows,
 caller:(await db.query("select current_user,current_setting('request.jwt.claim.sub',true) sub,current_setting('request.jwt.claim.role',true) role,current_setting('request.jwt.claims',true) claims,current_setting('row_security') row_security")).rows
};}
async function data(db){const result={};for(const name of TABLES)if((await db.query('select to_regclass($1)::text name',['public.'+name])).rows[0].name)result[name]=(await db.query('select to_jsonb(t) record from public.'+qi(name)+' t order by to_jsonb(t)::text')).rows.map(r=>r.record);return result;}
function preservedRows(before,after,{registryAdds=false}={}){for(const[name,rows]of Object.entries(before)){const key=x=>x.id||x.module_key+':'+x.table_name,map=new Map(after[name].map(x=>[key(x),x]));const added=after[name].filter(x=>!rows.some(y=>key(y)===key(x)));if(registryAdds&&name==='relationship_module_registry'){assert(added.every(x=>['legal:compliance_gaps','action:action_tracker'].includes(key(x))),'Only canonical endpoint registry additions');assert.equal(after[name].length,rows.length+added.length,name+' row count');}else assert.equal(after[name].length,rows.length,name+' row count');for(const row of rows){const current=map.get(key(row));assert(current,name+' exact identity');for(const[field,value]of Object.entries(row))assert.deepEqual(current[field],value,name+'.'+field);}}}
function retainedCatalog(before,after,{prerequisites=false}={}){
 for(const x of before.tables)assert.deepEqual(after.tables.find(y=>y.relname===x.relname),x,'Original table RLS '+x.relname);
 for(const x of before.routines)assert.deepEqual(after.routines.find(y=>y.signature===x.signature),x,'Original helper/body/owner/ACL '+x.signature);
 for(const x of before.policies)assert(after.policies.some(y=>JSON.stringify(y)===JSON.stringify(x)),'Original policy '+x.tablename+'.'+x.policyname);
 for(const x of before.triggers)assert(after.triggers.some(y=>JSON.stringify(y)===JSON.stringify(x)),'Original trigger '+x.relation+'.'+x.tgname);
 assert.deepEqual(after.views,before.views,'Original views, caller-security options and ACLs');assert.deepEqual(after.sequences,before.sequences,'Original sequence ACLs');
 const narrowing=x=>prerequisites&&['compliance_assessments','legal_compliance_records','legal_changes'].includes(x.relname)&&['authenticated','anon'].includes(x.grantee)&&['INSERT','UPDATE','DELETE'].includes(x.privilege_type);
 for(const x of before.rights.filter(x=>!narrowing(x)))assert(after.rights.some(y=>JSON.stringify(y)===JSON.stringify(x)),'Original table privilege '+JSON.stringify(x));
 for(const x of after.rights.filter(x=>before.tables.some(t=>t.relname===x.relname)))assert(before.rights.some(y=>JSON.stringify(y)===JSON.stringify(x)),'No existing-table access expanded '+JSON.stringify(x));
 assert.deepEqual(after.caller,before.caller,'Caller identity and settings retained');
}
async function rewriteBody(db,signature,body){
 const existing=(await db.query('select pg_get_functiondef(to_regprocedure($1)) definition',[signature])).rows[0].definition;assert(existing,'Known captured routine '+signature);
 const marker='AS $function$',start=existing.indexOf(marker)+marker.length,end=existing.lastIndexOf('$function$');assert(start>=marker.length&&end>start,'Known PostgreSQL body delimiter');
 await db.exec(existing.slice(0,start)+body+existing.slice(end));
}
async function adapt(db,environment){
 const shape=shapes[environment];
 // Replay bootstrap omits Supabase's Auth schema USAGE. Apply only captured
 // existing app-role usage in this disposable adapter, before its baseline.
 for(const schema of shape.schema_acls)for(const role of ['anon','authenticated','service_role']){
  const grant=new RegExp('(?:\\{|,)'+role+'=([^/,}]*)/').exec(schema.acl||'');
  await db.exec((grant?.[1]?.includes('U')?'grant usage on schema ':'revoke usage on schema ')+qi(schema.name)+(grant?.[1]?.includes('U')?' to ':' from ')+qi(role));
 }
 if(shape.profile_access){const profile=shape.profile_access;
  assert.equal(profile.relation,'public.profiles');assert.equal(profile.authenticated_select,true);assert.equal(profile.row_security,true);
  for(const p of(await db.query("select policyname from pg_policies where schemaname='public' and tablename='profiles'")).rows)await db.exec('drop policy '+qi(p.policyname)+' on public.profiles');
  for(const p of profile.policies)await db.exec('create policy '+qi(p.policyname)+' on public.profiles as '+p.permissive+' for '+p.cmd+' to '+p.roles.map(x=>x==='public'?'PUBLIC':qi(x)).join(',')+(p.qual?' using('+p.qual+')':'')+(p.with_check?' with check('+p.with_check+')':''));
  await db.exec('alter table public.profiles enable row level security;alter table public.profiles '+(profile.force_row_security?'force':'no force')+' row level security;revoke all on public.profiles from public,anon,authenticated,service_role');
  for(const x of(await db.query("select case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end role,privilege_type,is_grantable from aclexplode($1::aclitem[])",[profile.acl])).rows)if(x.role!=='postgres')await db.exec('grant '+x.privilege_type+' on public.profiles to '+(x.role==='PUBLIC'?'PUBLIC':qi(x.role))+(x.is_grantable?' with grant option':''));
  assert.deepEqual((await db.query("select * from pg_policies where schemaname='public' and tablename='profiles' order by policyname")).rows,profile.policies);
 }
 for(const r of shape.routines.filter(x=>!x.installed&&x.signature.startsWith('public.')))await db.exec('drop function if exists '+r.signature+' cascade');
 for(const expected of shape.tables){const table=qi(expected.table),relation='public.'+table;
  if(!expected.installed){await db.exec('drop table if exists '+relation+' cascade');continue;}
  for(const t of(await db.query('select tgname from pg_trigger where tgrelid=$1::regclass and not tgisinternal',[relation])).rows)await db.exec('drop trigger '+qi(t.tgname)+' on '+relation);
  for(const p of(await db.query("select policyname from pg_policies where schemaname='public' and tablename=$1",[expected.table])).rows)await db.exec('drop policy '+qi(p.policyname)+' on '+relation);
  const names=new Set(expected.columns.map(c=>c.name));for(const c of(await db.query('select attname from pg_attribute where attrelid=$1::regclass and attnum>0 and not attisdropped',[relation])).rows)if(!names.has(c.attname))await db.exec('alter table '+relation+' drop column '+qi(c.attname)+' cascade');
  for(const c of expected.columns){const actual=(await db.query('select attnotnull,pg_get_expr(d.adbin,d.adrelid) default_expr from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=$1::regclass and a.attname=$2',[relation,c.name])).rows[0];assert(actual);if(!['endpoint_a','endpoint_b'].includes(c.name)&&actual.default_expr!==c.default)await db.exec('alter table '+relation+' alter column '+qi(c.name)+(c.default===null?' drop default':' set default '+c.default));if(actual.attnotnull!==c.not_null)await db.exec('alter table '+relation+' alter column '+qi(c.name)+(c.not_null?' set not null':' drop not null'));}
  for(const c of(await db.query('select conname,pg_get_constraintdef(oid) definition from pg_constraint where conrelid=$1::regclass',[relation])).rows){const wanted=expected.constraints.find(x=>x.name===c.conname);if(!wanted||wanted.definition!==c.definition)await db.exec('alter table '+relation+' drop constraint '+qi(c.conname)+' cascade');}
  for(const c of expected.constraints)if(!(await db.query('select 1 from pg_constraint where conrelid=$1::regclass and conname=$2',[relation,c.name])).rows.length)await db.exec('alter table '+relation+' add constraint '+qi(c.name)+' '+c.definition);
  for(const i of(await db.query('select indexrelid::regclass::text name from pg_index where indrelid=$1::regclass',[relation])).rows)if(!expected.indexes.some(x=>x.name.split('.').at(-1)===i.name.split('.').at(-1)))await db.exec('drop index '+i.name);
  for(const i of expected.indexes)if(!(await db.query('select to_regclass($1)::text name',['public.'+i.name.split('.').at(-1)])).rows[0].name)await db.exec(i.definition);
  for(const p of expected.policies){const roles=p.roles.map(x=>x==='public'?'PUBLIC':qi(x)).join(',');await db.exec('create policy '+qi(p.policyname)+' on '+relation+' as '+p.permissive+' for '+p.cmd+' to '+roles+(p.qual?' using('+p.qual+')':'')+(p.with_check?' with check('+p.with_check+')':''));}
  await db.exec('revoke all on '+relation+' from public,anon,authenticated,service_role');
  const rights=(await db.query("select case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end role,privilege_type,is_grantable from aclexplode($1::aclitem[])",[expected.acl])).rows;
  for(const x of rights)if(x.role!=='postgres')await db.exec('grant '+x.privilege_type+' on '+relation+' to '+(x.role==='PUBLIC'?'PUBLIC':qi(x.role))+(x.is_grantable?' with grant option':''));
  for(const t of expected.triggers){await rewriteBody(db,t.routine,t.body);await db.exec(t.definition);}
 }
 for(const r of shape.routines.filter(x=>x.installed))await rewriteBody(db,r.signature,r.body);
 if(shape.read_dependencies){const deps=shape.read_dependencies;
  assert.equal(deps.authenticated_select,true);assert.deepEqual(deps.options,['security_invoker=true']);
  await db.exec('create or replace view public.record_relationships_bidirectional with(security_invoker=true) as '+deps.definition);
  const localRelations=new Map((await db.query("select relname,relkind from pg_class where relnamespace='public'::regnamespace")).rows.map(x=>[x.relname,x.relkind]));
  const capturedRights=(await db.query("select r->>'name' name,case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end role,a.privilege_type,a.is_grantable from jsonb_array_elements($1::jsonb) r cross join lateral aclexplode((r->>'effective_acl')::aclitem[]) a",[JSON.stringify(deps.relations)])).rows;
  let grants=[];for(const relation of deps.relations){
   if(!localRelations.has(relation.name))continue;assert.equal(localRelations.get(relation.name),relation.kind,'Captured dependency relation kind '+relation.name);
   const target=(relation.kind==='S'?'sequence ':'table ')+'public.'+qi(relation.name);grants.push('revoke all on '+target+' from public,anon,authenticated,service_role');
   for(const x of capturedRights.filter(x=>x.name===relation.name&&x.role!=='postgres'))grants.push('grant '+x.privilege_type+' on '+target+' to '+(x.role==='PUBLIC'?'PUBLIC':qi(x.role))+(x.is_grantable?' with grant option':''));
   if(grants.length>=400){await db.exec(grants.join(';')+';');grants=[];}
  }if(grants.length)await db.exec(grants.join(';')+';');
  for(const helper of deps.helpers){await rewriteBody(db,helper.signature,helper.body);await db.exec('revoke all on function '+helper.signature+' from public,anon,authenticated,service_role');for(const x of(await db.query("select case when grantee=0 then 'PUBLIC' else pg_get_userbyid(grantee) end role,privilege_type,is_grantable from aclexplode($1::aclitem[])",[helper.acl])).rows)if(x.role!=='postgres')await db.exec('grant '+x.privilege_type+' on function '+helper.signature+' to '+(x.role==='PUBLIC'?'PUBLIC':qi(x.role))+(x.is_grantable?' with grant option':''));}
 }
 for(const row of shape.registry)await db.query('insert into public.relationship_module_registry(module_key,table_name,id_column,ref_column,display_label,enabled,created_at,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8)',[row.module_key,row.table_name,row.id_column,row.ref_column,row.display_label,row.enabled,row.created_at,row.updated_at]);
 await db.exec("select set_config('request.jwt.claim.sub','',false);select set_config('request.jwt.claim.role','',false);select set_config('request.jwt.claims','',false)");
 const actual=await inventory(db);for(const t of shape.tables.filter(t=>t.installed)){const current=actual.tables.find(x=>x.table===t.table);assert.deepEqual(current.columns,t.columns,'Exact captured columns/defaults/nullability '+environment+'.'+t.table);assert.deepEqual(current.policies,t.policies,'Exact captured policies '+environment+'.'+t.table);}
}
async function seed(db,environment){
 const tenant='ad189999-0000-4000-8000-000000000010',actor='ad189999-0000-4000-8000-000000000001',requirement='ad189999-0000-4000-8000-000000000101',assessment='ad189999-0000-4000-8000-000000000201',gap='ad189999-0000-4000-8000-000000000301',action='ad189999-0000-4000-8000-000000000401';
 await db.exec(`insert into auth.users(id) values('${actor}');insert into companies(id,name) values('${tenant}','Fictional captured-shape tenant');insert into profiles(id,company_id,full_name,role,status) values('${actor}','${tenant}','Fictional captured-shape admin','admin','active');
  insert into legal_requirements(id,company_id,req_ref,legislation,requirement,status) values('${requirement}','${tenant}','LEG-RETAINED','PRIVATE_FICTIONAL_POLICY','PRIVATE_FICTIONAL_DUTY','${environment==='staging'?'compliant':'not_assessed'}');
  insert into compliance_assessments(id,company_id,title,status,overall_score) values('${assessment}','${tenant}','PRIVATE_FICTIONAL_LEGACY_ASSESSMENT','approved',75);
  insert into compliance_gaps(id,company_id,requirement_id,gap_ref,legislation,gap_description,status,action_ref) values('${gap}','${tenant}','${requirement}','GAP-RETAINED','PRIVATE_FICTIONAL_POLICY','PRIVATE_FICTIONAL_GAP','open','Legacy reference retained verbatim');
  insert into action_tracker(id,company_id,title,description,status,source_module,source_type) values('${action}','${tenant}','PRIVATE_FICTIONAL_ACTION','PRIVATE_FICTIONAL_ACTION_BODY','open','manual','manual');
  insert into legal_compliance_records(id,company_id,requirement_id,record_type,title,payload) values('ad189999-0000-4000-8000-000000000501','${tenant}','${requirement}','evidence','PRIVATE_FICTIONAL_EVIDENCE','{"retained":"PRIVATE_FICTIONAL_PAYLOAD"}');
  insert into legal_changes(id,company_id,legislation,changes) values('ad189999-0000-4000-8000-000000000601','${tenant}','PRIVATE_FICTIONAL_POLICY','PRIVATE_FICTIONAL_RECORDED_CHANGE');
  insert into compliance_calendar(id,company_id,title,due_date) values('ad189999-0000-4000-8000-000000000701','${tenant}','PRIVATE_FICTIONAL_CALENDAR','2027-02-01');
  insert into record_relationships(company_id,source_module,source_table,source_id,target_module,target_table,target_id,relationship_type,status) values('${tenant}','legal','compliance_gaps','${gap}','action','action_tracker','${action}','related_to','unresolved');`);
 if(environment==='production')await db.exec(`insert into legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot) values('${tenant}','compliance_assessments','${assessment}','Fictional retained history','${actor}','{"retained":"PRIVATE_FICTIONAL_HISTORY"}')`);
}
async function run(PGlite,{onProgress=()=>{}}={}){
 const entries=JSON.parse(read('supabase/migrations/manifest.json')).migrations.filter(x=>x.file!==path.basename(MIGRATION));assert.equal(entries.length,99);assert(read(INSTALLER).startsWith(read(MIGRATION)));
 const checks=[],captures={},start=Date.now();let db;
 async function boot(){db=new PGlite();await db.exec(read('scripts/migration-replay-bootstrap.sql'));await db.exec('reset all');for(let i=0;i<entries.length;i++){const s=read('supabase/migrations/'+entries[i].file);assert.equal(sha(s),entries[i].sha256);await db.exec(s.replace(/^\\(?:un)?restrict[^\r\n]*\r?$/gm,''));await db.exec('reset all');if((i+1)%25===0)onProgress({migrations:i+1});}await db.exec('set search_path=public,pg_temp');}
 try{for(const environment of ['staging','production']){
  await boot();await adapt(db,environment);await seed(db,environment);const before=await metadata(db),rowsBefore=await data(db),first=await inventory(db);let prerequisites=null;
  if(environment==='staging'){
   const originalGuard=(await db.query("select pg_get_functiondef('public.guard_module_user_access()'::regprocedure) definition")).rows[0].definition;
   const guardBody=before.routines.find(x=>x.signature==='guard_module_user_access()').prosrc;
   await rewriteBody(db,'public.guard_module_user_access()',guardBody+'\n-- Fictional unexpected control body.');
   let negative=await metadata(db);try{await db.exec(read(PREFIX));throw Error('Unexpected module guard was accepted');}catch(e){assert.match(e.message,/Existing module access helper differs from the captured canonical control/);}await db.exec('rollback');assert.deepEqual(await metadata(db),negative);assert.deepEqual(await data(db),rowsBefore);await db.exec(originalGuard);
   await db.exec("create function public.legal_assurance_actor(uuid,boolean default false) returns uuid language sql security definer set search_path=pg_catalog,public as 'select null::uuid'");negative=await metadata(db);
   try{await db.exec(read(PREFIX));throw Error('Unexpected private Legal actor was accepted');}catch(e){assert.match(e.message,/Existing canonical Legal helper public.legal_assurance_actor/);}await db.exec('rollback');assert.deepEqual(await metadata(db),negative);assert.deepEqual(await data(db),rowsBefore);await db.exec('drop function public.legal_assurance_actor(uuid,boolean)');assert.deepEqual(await metadata(db),before);assert.deepEqual(await inventory(db),first);
   checks.push('Captured staging prerequisite negatives: unknown existing module guard and private Legal actor fail closed; all prior DDL/default/source-constraint changes roll back and original populated records/catalog remain exact');
   await db.exec(read(PREFIX));await db.exec('set search_path=public,pg_temp');retainedCatalog(before,await metadata(db),{prerequisites:true});preservedRows(rowsBefore,await data(db));const prefixed=await metadata(db),prefixedRows=await data(db),prefixInventory=await inventory(db);
   await db.exec(read(PREFIX));await db.exec('set search_path=public,pg_temp');assert.deepEqual(await metadata(db),prefixed);assert.deepEqual(await data(db),prefixedRows);assert.deepEqual(await inventory(db),prefixInventory);
   prerequisites={before:first,after:prefixInventory};
   require('./compare-action-legal-prerequisite-preservation.cjs').compare(first,prefixInventory);
   assert.equal(prefixInventory.tables.find(t=>t.table==='legal_assurance_history').count,0);checks.push('Captured staging: missing24fields/history/eightcanonicalhelpers and missing access gates restored; every original field, legacy reference/status/score and Auth/helper/policy retained; only canonical three-table DML boundary narrows, repeat is exact');
  }
  const beforeScoped=await inventory(db),scopedMetadata=await metadata(db),scopedRows=await data(db);await db.exec(read(INSTALLER));await db.exec('set search_path=public,pg_temp');const after=await inventory(db);
  retainedCatalog(scopedMetadata,await metadata(db));preservedRows(scopedRows,await data(db),{registryAdds:true});require('./compare-action-legal-review-preservation.cjs').compare(beforeScoped,after);
  await db.exec(read(INSTALLER));await db.exec('set search_path=public,pg_temp');assert.deepEqual(await inventory(db),after);
  const stable=await metadata(db),stableRows=await data(db),stableInventory=await inventory(db);await db.exec(read('tests/sql/legal_gap_action_identity.sql'));await db.exec('set search_path=public,pg_temp');assert.deepEqual(await metadata(db),stable);assert.deepEqual(await data(db),stableRows);assert.deepEqual(await inventory(db),stableInventory);
  if(environment==='staging'){
   // Dedicated fictional setup belongs to this disposable harness only. The reviewed
   // staging batch itself creates no identity and changes no permission or grant.
   await db.exec("insert into auth.users(id) values('ad189999-0000-4000-8000-000000000002');insert into companies(id,name) values('ad189999-0000-4000-8000-000000000020','AURIS360 Staging Test');insert into profiles(id,company_id,full_name,role,status) values('ad189999-0000-4000-8000-000000000002','ad189999-0000-4000-8000-000000000020','Fictional dedicated staging administrator','admin','active')");
   const baseline=await metadata(db),records=await data(db),fingerprints=await inventory(db);
   const receipt=(await db.exec(read(STAGING_BATCH))).find(x=>x.rows?.[0]?.action_legal_review_staging_rollback_verification)?.rows[0].action_legal_review_staging_rollback_verification;
   assert.equal(receipt?.status,'rollback_verified');assert(Object.values(receipt.remaining).every(x=>Number(x)===0),'Dedicated staging batch leaves zero fixture residue');await db.exec('set search_path=public,pg_temp');assert.deepEqual(await metadata(db),baseline);assert.deepEqual(await data(db),records);assert.deepEqual(await inventory(db),fingerprints);
   checks.push('Exact reviewed staging rollback batch executes under existing fictional dedicated-admin claims without Auth/profile/grant/helper changes and returns zero residue; restricted identities and independent sessions are explicitly not claimed by this batch');
  }
  assert(!JSON.stringify(after).includes('PRIVATE_FICTIONAL'));captures[environment]={before:first,prerequisites,scoped_before:beforeScoped,after};checks.push(environment+': actual captured columns/defaults/policies/trigger/helper bodies plus fictional populated records pass scoped installation twice, authenticated RPC/direct-PATCH/role/graph/CAS/atomic/rework fixtures and exact rollback without private business contents in inventory');onProgress({environment,passed:true});
  await db.close();db=null;if(global.gc)global.gc();
 }
 return{result:'passed',completed_at_utc:new Date().toISOString(),duration_ms:Date.now()-start,files:Object.fromEntries([MIGRATION,INSTALLER,PREFIX,QUERY,SHAPES,STAGING_BATCH].map(f=>[f,sha(read(f))])),checks,captures,limits:['Serial disposable PGlite contexts with exact captured scoped columns/defaults/policies/trigger/helper bodies and synthetic records; runtime header attributes retain their canonical local declarations.','No live installation, PostgREST, browser or independent-session claim. Role/grant compatibility in rollback fixtures is confined to the disposable context.','No real Auth identity, delivery worker, scheduler or existing business row is changed.']};
 }finally{if(db)await db.close();if(global.gc)global.gc();}
}
module.exports={run,adapt,seed,inventory,metadata,data,preservedRows,retainedCatalog};
if(require.main===module){const local=process.argv[2];if(!local||/^[a-z]+:\/\//i.test(local))throw Error('Pass a local installed PGlite directory only');const{PGlite}=require(path.resolve(local));run(PGlite,{onProgress:x=>console.error(JSON.stringify(x))}).then(proof=>console.log(JSON.stringify(proof,null,2))).catch(e=>{console.error(JSON.stringify({error:e.message,code:e.code,where:e.where,query:e.query?.slice(0,250)}));console.error(e.stack);process.exitCode=1;});}
