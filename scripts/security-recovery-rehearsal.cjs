'use strict';
// An archive can execute SQL. This runner accepts only an empty named localhost
// database, uses no shell, and never creates, drops, or cleans a database.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const preservation=require('./security-preservation.cjs');

function recoveryTarget(value) {
  const target=preservation.databaseTarget(value,'local');
  if(target.database!=='auris360_security_recovery')throw Error('Restore requires the separate auris360_security_recovery database.');
  return target;
}

function command(target,name,args,input,options={}) {
  const result=(options.spawnSync||spawnSync)(name,args,{env:preservation.pgEnvironment(target),input,encoding:'utf8',windowsHide:true,timeout:30*60*1000,maxBuffer:32*1024*1024});
  if(result.error||result.status!==0)throw Error('Disposable recovery command failed. Inspect the local service privately; no archive, record or credential diagnostics were retained.');
  return result.stdout.trim();
}

async function verifyRecoveredObjects(directory,storage) {
  if(!storage||!Array.isArray(storage.objects))throw Error('A complete source storage manifest is required.');
  const root=fs.realpathSync(directory),names=fs.readdirSync(root),expected=new Map();
  for(const object of storage.objects){
    if(!/^[a-f0-9]{64}$/.test(object.path_token)||expected.has(object.path_token))throw Error('Invalid source object identity.');
    expected.set(object.path_token,object);
  }
  if(names.length!==expected.size||names.some(name=>!expected.has(name)))throw Error('Recovered object corpus has missing or unexpected objects.');
  for(const [name,object] of expected){
    const file=path.join(root,name),stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==object.bytes)throw Error('Recovered object size or file type does not match the source.');
    const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);
    if(hash.digest('hex')!==object.content_sha256)throw Error('Recovered object bytes do not match the source.');
  }
  return {result:'passed',objects:expected.size,scope:'Restored local object bytes only; hosted bucket policies, object paths and signed access require separate acceptance.'};
}

async function rehearse(config,options={}) {
  const target=recoveryTarget(config.databaseUrl);
  if(config.confirmation!=='RESTORE DISPOSABLE LOCAL COPY')throw Error('Explicit disposable-copy rehearsal confirmation is required.');
  const baseline=config.baseline;
  if(baseline?.format_version!==1||!baseline.database?.read_only||!baseline.database.tables?.length)throw Error('Complete source preservation evidence is required.');
  preservation.snapshotSql(baseline.database.schemas);
  if(!config.databaseOnly&&!config.storageCorpus)throw Error('Provide a restored object corpus or explicitly select a database-only rehearsal.');
  const archive=fs.realpathSync(config.archive),stat=fs.statSync(archive);
  if(!stat.isFile())throw Error('A PostgreSQL custom-format archive is required.');
  const handle=fs.openSync(archive,'r'),magic=Buffer.alloc(5);
  try{fs.readSync(handle,magic,0,5,0);}finally{fs.closeSync(handle);}
  if(magic.toString()!=='PGDMP')throw Error('Only PostgreSQL custom-format archives are accepted.');
  const psql=options.psql||process.env.PSQL_COMMAND||'psql';
  const args=['--no-psqlrc','--no-password','--set','ON_ERROR_STOP=1','--quiet','--tuples-only','--no-align','--file','-'];
  const inventory=JSON.parse(command(target,psql,args,`BEGIN READ ONLY;
SELECT jsonb_build_object('objects',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_%' AND c.relkind IN ('r','p','S','v','m','f')),
 'recovery_marker',current_database()='auris360_security_recovery')::text;
ROLLBACK;`,options));
  if(inventory.objects!==0||inventory.recovery_marker!==true)throw Error('Recovery target is not empty or does not match its dedicated identity. Nothing was restored.');
  const started=Date.now();
  command(target,process.env.PG_RESTORE_COMMAND||'pg_restore',['--no-password','--dbname',target.database,'--exit-on-error','--single-transaction','--no-owner','--no-privileges',archive],undefined,options);
  const after=(options.captureDatabase||preservation.captureDatabase)(config.databaseUrl,'local',{...options,schemas:baseline.database.schemas});
  const comparison=preservation.compareSnapshots(baseline,{format_version:1,environment:'local',database:after},{restore:true,databaseOnly:true});
  if(comparison.result!=='passed')throw Error('Restored database differs from source preservation evidence. Preserve the disposable target for investigation.');
  const storage=config.databaseOnly?{result:'not_tested'}:await verifyRecoveredObjects(config.storageCorpus,baseline.storage);
  return {format_version:1,verified_at:new Date().toISOString(),result:'passed',database_target:'auris360_security_recovery',elapsed_ms:Date.now()-started,
    database_content:comparison,storage,database_only:config.databaseOnly===true,
    limits:['This is a logical data recovery rehearsal, not a Supabase physical-backup/PITR rehearsal.','Archive ownership and ACLs are intentionally not restored; validate production-equivalent RLS, role grants, Auth behavior and storage access separately.','No production or remote database was restored; the disposable local target is retained.']};
}

async function main(args=process.argv.slice(2)){
  const option=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];};
  const output=option('--out');if(!output)throw Error('A new private report path is required.');
  const result=await rehearse({databaseUrl:process.env.SECURITY_RECOVERY_DATABASE_URL,confirmation:process.env.AURIS360_SECURITY_RECOVERY_CONFIRM,archive:option('--archive'),baseline:JSON.parse(fs.readFileSync(option('--baseline'),'utf8')),storageCorpus:option('--storage-corpus'),databaseOnly:args.includes('--database-only')});
  preservation.privateWrite(output,result);console.log('Disposable local recovery evidence saved. See the report for its verification limits.');
}
module.exports={recoveryTarget,command,verifyRecoveredObjects,rehearse};
if(require.main===module)main().catch(()=>{console.error('Recovery rehearsal did not complete. Check the disposable target, compatible PostgreSQL tools, source archive and private evidence. No remote restore was attempted.');process.exitCode=1;});
