'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{spawnSync}=require('node:child_process');
const{verifyTarget}=require('../scripts/verify-audits-action-concurrency.cjs');
const script=path.resolve(__dirname,'../scripts/verify-audits-action-concurrency.cjs');
test('Audits concurrency accepts only the named loopback PostgreSQL replay target',()=>{
 for(const host of['127.0.0.1','localhost','[::1]'])assert.equal(verifyTarget('postgresql://fixture:private-password@'+host+':5432/auris360_migration_replay').pathname,'/auris360_migration_replay');
 for(const value of[undefined,'not a url','https://localhost/auris360_migration_replay','postgresql://live.supabase.co/auris360_migration_replay','postgresql://127.0.0.1/postgres','postgresql://localhost/auris360_migration_replay/','postgresql://localhost/%61uris360_migration_replay','postgresql://localhost/auris360_migration_replay?host=live.supabase.co','postgresql://localhost/auris360_migration_replay?dbname=postgres','postgresql://localhost/auris360_migration_replay#override'])assert.throws(()=>verifyTarget(value),/disposable localhost/);
});
test('Audits concurrency CLI cannot contact a real target or execute without explicit disposable confirmation',()=>{
 for(const database of['postgresql://fixture:private-password@live.supabase.co/postgres','postgresql://fixture:private-password@localhost/auris360_migration_replay?host=live.supabase.co','postgresql://fixture:private-password@127.0.0.1/auris360_migration_replay']){
  const result=spawnSync(process.execPath,[script],{encoding:'utf8',timeout:3000,env:{...process.env,MIGRATION_REPLAY_DATABASE_URL:database,AURIS360_MIGRATION_REPLAY_CONFIRM:'',PSQL_COMMAND:'__must_not_launch_psql__'}});
  assert.equal(result.status,1);assert.match(result.stderr,/disposable localhost|Explicit disposable migration replay confirmation/);assert.doesNotMatch(result.stderr,/ENOENT|private-password|live\.supabase\.co/);
 }
});
test('Audits concurrency check mode validates the local target without launching PostgreSQL or writing fixtures',()=>{
 const result=spawnSync(process.execPath,[script,'--check'],{encoding:'utf8',timeout:3000,env:{...process.env,MIGRATION_REPLAY_DATABASE_URL:'postgresql://fixture:private-password@127.0.0.1/auris360_migration_replay',AURIS360_MIGRATION_REPLAY_CONFIRM:'',PSQL_COMMAND:'__must_not_launch_psql__'}});
 assert.equal(result.status,0);assert.match(result.stdout,/target is the named disposable localhost/);assert.equal(result.stderr,'');assert.doesNotMatch(result.stdout,/private-password/);
});
