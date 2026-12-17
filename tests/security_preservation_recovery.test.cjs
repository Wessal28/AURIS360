'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const p=require('../scripts/security-preservation.cjs');
const r=require('../scripts/security-recovery-rehearsal.cjs');
const digest='a'.repeat(64),other='b'.repeat(64);
const local='postgresql://postgres:PRIVATE_PASSWORD@127.0.0.1:5432/auris360_security_recovery';
const table={schema:'public',table:'people',rows:'2',columns_sha256:digest,content_sha256:digest};
function snapshot(){return {format_version:1,environment:'staging',database:{read_only:true,schemas:['public'],tables:[{...table}],sequences:[]},storage:{evidence_key_id:'evidence-key-id',buckets:[{bucket_token:digest,public:true}],objects:[{bucket_token:digest,path_token:other,bytes:3,content_sha256:p.sha('abc')}]}};}

test('evidence connections are bound to the selected project and cannot carry libpq overrides',()=>{
  for(const [env,ref] of Object.entries(p.refs))assert.equal(p.databaseTarget('postgresql://postgres:private@db.'+ref+'.supabase.co/postgres',env).environment,env);
  assert.throws(()=>p.databaseTarget('postgresql://postgres:private@db.'+p.refs.production+'.supabase.co/postgres','staging'),/selected/);
  assert.throws(()=>p.databaseTarget(local+'?host=remote','local'),/overrides/);
  assert.throws(()=>p.databaseTarget('postgresql://postgres:private@example.com/postgres','production'),/selected/);
  assert.throws(()=>p.databaseTarget('postgresql://postgres:private@localhost/postgres','local'),/disposable/);
});

test('psql credentials use environment fields, TLS is verified, inherited overrides are cleared, and failures hide diagnostics',()=>{
  const target=p.databaseTarget('postgresql://postgres:PRIVATE_PASSWORD@db.'+p.refs.staging+'.supabase.co/postgres','staging');
  const env=p.pgEnvironment(target,{PGHOSTADDR:'evil',PGOPTIONS:'-c search_path=evil',PGSERVICE:'evil'});
  assert.equal(env.PGHOSTADDR,'');assert.equal(env.PGOPTIONS,'');assert.equal(env.PGSERVICE,'');assert.equal(env.PGSSLMODE,'verify-full');
  let observed;
  const capture=p.captureDatabase(local,'local',{schemas:['public'],spawnSync:(cmd,args,options)=>{
    observed={cmd,args,options};return {status:0,stdout:JSON.stringify({kind:'table',...table})+'\n'+JSON.stringify({kind:'snapshot',read_only:true,all_schemas_present:true,captured_at:'time',schemas:['public']})};
  }});
  assert.equal(capture.tables[0].rows,'2');assert.ok(!JSON.stringify(observed.args).includes('PRIVATE_PASSWORD'));
  assert.equal(observed.options.env.PGPASSWORD,'PRIVATE_PASSWORD');assert.match(observed.options.input,/REPEATABLE READ READ ONLY/);
  assert.throws(()=>p.captureDatabase(local,'local',{spawnSync:()=>({status:1,stderr:'PRIVATE_PASSWORD personal record'})}),error=>!error.message.includes('PRIVATE_PASSWORD')&&!error.message.includes('personal record'));
});

test('SQL hashes complete canonical row values with duplicate multiplicity and verifies schemas in one read-only snapshot',()=>{
  const sql=p.snapshotSql();assert.match(sql,/to_jsonb\(row_value\)/);assert.match(sql,/string_agg\(row_hash,'' ORDER BY row_hash COLLATE "C"\)/);
  assert.match(sql,/timezone = 'UTC'/);assert.match(sql,/all_schemas_present/);assert.match(sql,/last_value::text/);assert.match(sql,/ROLLBACK;\s*$/);
  assert.match(sql,/row_security = off/);assert.match(sql,/search_path = pg_catalog/);
  assert.throws(()=>p.snapshotSql(['public',"auth');delete"]),/schema/);
});

test('capture refuses incomplete, duplicate and writable database evidence',()=>{
  const metadata={kind:'snapshot',read_only:true,all_schemas_present:true,schemas:['public']};
  for(const rows of [[{kind:'table',...table},{...metadata,read_only:false}],[{kind:'table',...table},{...metadata,all_schemas_present:false}],[{kind:'table',...table},{kind:'table',...table},metadata]]){
    assert.throws(()=>p.captureDatabase(local,'local',{spawnSync:()=>({status:0,stdout:rows.map(row=>JSON.stringify(row)).join('\n')})}));
  }
});

test('comparison detects data edits, removed rows, missing tables, new objects and changed file bytes',()=>{
  const before=snapshot(),after=snapshot();assert.equal(p.compareSnapshots(before,after).result,'passed');
  after.database.tables[0].rows='1';after.database.tables[0].content_sha256=other;after.storage.objects[0].content_sha256=digest;
  const result=p.compareSnapshots(before,after);assert.equal(result.result,'failed');assert.ok(result.issues.some(i=>i.kind==='table'&&i.fields.includes('rows')));assert.ok(result.issues.some(i=>i.kind==='object'));
  after.database.tables=[{...table,table:'different'}];assert.ok(p.compareSnapshots(before,after).issues.some(i=>i.kind==='table'&&i.result==='missing'));
});

test('storage privacy key changes and incomplete evidence fail closed; an explicit visibility migration excludes only the flag',()=>{
  const before=snapshot(),after=snapshot();after.storage.evidence_key_id='different';assert.equal(p.compareSnapshots(before,after).result,'failed');
  after.storage.evidence_key_id=before.storage.evidence_key_id;after.storage.buckets[0].public=false;
  assert.equal(p.compareSnapshots(before,after).result,'failed');assert.equal(p.compareSnapshots(before,after,{allowBucketVisibilityChange:true}).result,'passed');
  delete after.storage;assert.equal(p.compareSnapshots(before,after).result,'failed');assert.equal(p.compareSnapshots(before,after,{databaseOnly:true}).database_only,true);
});

test('storage capture reads every folder and binary body without exposing object paths or bearer secrets',async()=>{
  const calls=[];
  const storage=await p.captureStorage('staging','PRIVATE_SERVICE_KEY','e'.repeat(32),{fetch:async(url,init)=>{
    calls.push({url,init});assert.equal(init.redirect,'error');
    if(url.endsWith('/bucket'))return new Response(JSON.stringify([{id:'documents',public:true}]));
    if(url.includes('/object/list/')){
      const body=JSON.parse(init.body);assert.equal(init.method,'POST');
      return new Response(JSON.stringify(body.prefix?[{id:'uuid',name:'PRIVATE_PERSON.pdf',metadata:{size:3}}]:[{id:null,name:'private-folder'}]));
    }
    assert.match(url,/private-folder\/PRIVATE_PERSON.pdf$/);return new Response(Buffer.from('abc'));
  }});
  assert.equal(calls.length,4);assert.equal(storage.objects[0].bytes,3);assert.equal(storage.objects[0].content_sha256,p.sha('abc'));
  assert.ok(!JSON.stringify(storage).includes('PRIVATE'));assert.ok(!JSON.stringify(storage).includes('private-folder'));assert.equal(storage.path_protection,'HMAC-SHA256');
});

test('storage capture rejects metadata/byte drift',async()=>{
  let pages=0;
  await assert.rejects(p.captureStorage('production','key','e'.repeat(32),{fetch:async url=>{
    if(url.endsWith('/bucket'))return new Response(JSON.stringify([{id:'documents',public:false}]));
    if(url.includes('/list/')){pages++;return new Response(JSON.stringify([{id:'id',name:'x',metadata:{size:4}}]));}
    return new Response('abc');
  }}),/changed|size/);assert.equal(pages,1);
});

test('storage pagination retains objects beyond the first full page',async()=>{
  const offsets=[];
  const storage=await p.captureStorage('staging','key','e'.repeat(32),{pageSize:2,fetch:async(url,init)=>{
    if(url.endsWith('/bucket'))return new Response(JSON.stringify([{id:'documents',public:false}]));
    if(url.includes('/list/')){const body=JSON.parse(init.body);offsets.push(body.offset);return new Response(JSON.stringify((body.offset?[3]:[1,2]).map(i=>({id:'id'+i,name:'file'+i,metadata:{size:3}}))));}
    return new Response('abc');
  }});
  assert.deepEqual(offsets,[0,2]);assert.equal(storage.objects.length,3);
});

test('empty or untrusted database evidence cannot yield a passing preservation report',()=>{
  const before=snapshot(),after=snapshot();after.database.tables=[];assert.throws(()=>p.compareSnapshots(before,after),/Complete/);
  after.database=snapshot().database;after.database.read_only=false;assert.throws(()=>p.compareSnapshots(before,after),/read-only/);
});

test('remote, production, replay and override restore targets are rejected before any command',async()=>{
  for(const value of ['postgresql://postgres:secret@db.'+p.refs.production+'.supabase.co/postgres',local.replace('127.0.0.1','remote'),local.replace('auris360_security_recovery','auris360_migration_replay'),local+'?host=remote']){
    let commands=0;await assert.rejects(r.rehearse({databaseUrl:value,confirmation:'RESTORE DISPOSABLE LOCAL COPY'}, {spawnSync:()=>{commands++;}}));assert.equal(commands,0);
  }
});

test('recovered object corpus detects replacement, missing and unexpected files',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'auris-recovery-'));
  try{
    const storage=snapshot().storage;fs.writeFileSync(path.join(directory,other),'abc');assert.equal((await r.verifyRecoveredObjects(directory,storage)).result,'passed');
    fs.writeFileSync(path.join(directory,other),'xyz');await assert.rejects(r.verifyRecoveredObjects(directory,storage),/bytes/);
    fs.unlinkSync(path.join(directory,other));await assert.rejects(r.verifyRecoveredObjects(directory,storage),/missing/);
    fs.writeFileSync(path.join(directory,'unexpected'),'abc');await assert.rejects(r.verifyRecoveredObjects(directory,storage),/unexpected/);
  }finally{for(const name of fs.readdirSync(directory))fs.unlinkSync(path.join(directory,name));fs.rmdirSync(directory);}
});

test('restore requires empty database, retains the restored copy, and uses one transactional restore without cleaning',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'auris-recovery-')),archive=path.join(directory,'copy.dump');fs.writeFileSync(archive,'PGDMPtest');
  try{
    const calls=[],config={databaseUrl:local,confirmation:'RESTORE DISPOSABLE LOCAL COPY',baseline:snapshot(),archive,databaseOnly:true};
    await assert.rejects(r.rehearse(config,{spawnSync:()=>({status:0,stdout:JSON.stringify({objects:1,recovery_marker:true})})}),/not empty/);
    const result=await r.rehearse(config,{spawnSync:(name,args,options)=>{calls.push({name,args,options});return {status:0,stdout:calls.length===1?JSON.stringify({objects:0,recovery_marker:true}):''};},captureDatabase:()=>snapshot().database});
    assert.equal(result.result,'passed');assert.equal(result.storage.result,'not_tested');assert.equal(calls.length,2);
    assert.ok(calls[1].args.includes('--single-transaction'));assert.ok(calls[1].args.includes('--exit-on-error'));assert.ok(!calls[1].args.includes('--clean'));
    assert.ok(!JSON.stringify(calls.map(call=>call.args)).includes('PRIVATE_PASSWORD'));assert.match(result.limits.join(' '),/ACLs|PITR/);
  }finally{fs.unlinkSync(archive);fs.rmdirSync(directory);}
});

test('private evidence writes never overwrite the only baseline',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'auris-evidence-')),file=path.join(directory,'baseline.json');
  try{p.privateWrite(file,{evidence:true});assert.throws(()=>p.privateWrite(file,{evidence:false}));assert.deepEqual(JSON.parse(fs.readFileSync(file)),{evidence:true});}
  finally{fs.unlinkSync(file);fs.rmdirSync(directory);}
});
