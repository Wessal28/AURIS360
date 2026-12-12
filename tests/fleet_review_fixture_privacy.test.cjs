'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('committed Fleet live shapes contain only schema metadata and no business fingerprints or private provenance',()=>{
 const text=fs.readFileSync(path.join(__dirname,'fixtures/fleet-review-live-shapes-20261212.json'),'utf8'),fixture=JSON.parse(text);
 assert.equal(fixture.version,2);
 for(const environment of Object.values(fixture.environments)){
  assert.deepEqual(Object.keys(environment),['inventory']);
  for(const table of environment.inventory.tables)assert.deepEqual(Object.keys(table).sort(),['acl','anon','authenticated','content_columns','force_rls','installed','rls','table'].sort());
  for(const key of ['policy_md5','table_acl_md5','preexisting_guard_md5','checked_by','timezone'])assert.ok(!Object.hasOwn(environment.inventory,key));
 }
 assert.doesNotMatch(text,/supabase\.com\/dashboard|[Cc]:[\\/]Users[\\/]|Supabase Snippet Untitled query/);
 assert.doesNotMatch(text,/"(?:rows|full_content_md5|ids_updated_at_md5|fingerprint_fields|source_csv|query)"\s*:/);
 assert.doesNotMatch(text,/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}/i,'No actual record or private SQL-query UUID is committed');
});
