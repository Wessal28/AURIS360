'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {verifyTarget,verifyCloneName}=require('../scripts/verify-legal-gap-concurrency.cjs');
test('Legal concurrency accepts only the named local disposable source',()=>{
 for(const host of ['localhost','127.0.0.1','[::1]'])assert.equal(verifyTarget('postgresql://test:test@'+host+':5432/auris360_migration_replay').pathname,'/auris360_migration_replay');
 for(const url of ['postgresql://db.example.com/auris360_migration_replay','postgresql://localhost/postgres','postgresql://localhost/auris360_migration_replay?options=-csearch_path=evil','postgresql://localhost/auris360_migration_replay#override','https://localhost/auris360_migration_replay','postgresql://localhost/auris360_migration_replay_other'])assert.throws(()=>verifyTarget(url));
});
test('Legal concurrency cleanup accepts only this run’s generated clone name',()=>{
 const owned='auris360_legal_gap_concurrency_0123456789abcdef';assert.equal(verifyCloneName(owned,owned),owned);
 for(const name of ['auris360_migration_replay','postgres','auris360_legal_gap_concurrency_wrong','auris360_legal_gap_concurrency_ffffffffffffffff',owned+';drop database postgres'])assert.throws(()=>verifyCloneName(name,owned));
});
