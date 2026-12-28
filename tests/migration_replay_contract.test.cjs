const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const test = require('node:test');
const fs = require('fs');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const replay = path.join(root, 'scripts', 'replay-migrations.cjs');
const expectations = JSON.parse(fs.readFileSync(path.join(root, 'supabase', 'migrations', 'replay-expectations.json'), 'utf8'));

test('reviewed migration inventory includes preserved Legal controls and additive security preparation', () => {
  assert.deepEqual(expectations, { format_version: 1, tables: 289, policies: 1221, routines: 284 });
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'supabase/migrations/manifest.json'),'utf8'));
  assert.deepEqual(manifest.migrations.slice(-5).map(item=>item.file),['20261216020000_account_security_mfa.sql','20261216030000_private_document_layout_storage.sql','20261216040000_profile_administration_boundary.sql','20261216050000_trusted_account_provisioning.sql','20261216060000_photo_inspections.sql']);
  assert.match(fs.readFileSync(replay,'utf8'), /'tests', 'sql', 'photo_inspections.sql'/);
});

function run(databaseUrl) {
  return spawnSync(process.execPath, [replay, '--check', '--database-url', databaseUrl], {
    cwd: root,
    encoding: 'utf8'
  });
}

test('migration replay executes the generated investigation-action identity install and rollback-only behavior fixture',()=>{
  const source=fs.readFileSync(replay,'utf8');
  assert.match(source,/20261128010000_investigation_action_identity\.sql/);
  assert.match(source,/'tests', 'sql', 'investigation_action_identity\.sql'/);
  assert.match(fs.readFileSync(path.join(root,'tests/sql/investigation_action_identity.sql'),'utf8'),/rollback;/i);
});

test('migration replay verifies exact meeting-action identity and retained closure status using the rollback-only SQL fixture',()=>{
  const source=fs.readFileSync(replay,'utf8');
  assert.match(source,/20261129010000_meeting_action_link_identity\.sql/);
  assert.match(source,/'tests', 'sql', 'meeting_action_link_identity\.sql'/);
  assert.match(fs.readFileSync(path.join(root,'tests/sql/meeting_action_link_identity.sql'),'utf8'),/rollback;/i);
});

test('migration replay executes the Audits rollback fixture before its independent-session identity proof',()=>{
  const source=fs.readFileSync(replay,'utf8');
  const fixture=fs.readFileSync(path.join(root,'tests/sql/audits_inspections_review.sql'),'utf8');
  const portable=source.indexOf("'audits_inspections_review.sql'");
  const concurrency=source.indexOf("'scripts/verify-audits-action-concurrency.cjs'");
  assert.ok(portable>source.indexOf("'tools_equipment_review.sql'"));
  assert.ok(concurrency>portable);
  assert.match(fixture,/rollback;\s*[\s\S]*audits_inspections_review_staging_rollback_verification/i);
  assert.match(fixture,/verified_with_fictional_independent_CI_actor/);
});

test('migration replay runs the exact risk command fixture after inventory and restores its CI caller compatibility',()=>{
  const source=fs.readFileSync(replay,'utf8');
  const fixture=fs.readFileSync(path.join(root,'outputs','AURIS360-risk-approval-staging-verify-20261210.sql'),'utf8');
  const begin=source.indexOf('function buildRiskApprovalReplayFixture(');
  const end=source.indexOf('\nconst databaseUrl',begin);
  assert.ok(begin>=0&&end>begin);
  const build=vm.runInNewContext('('+source.slice(begin,end).trim()+')');
  const generated=build(fixture);
  const originalBegin=/^begin;[ \t]*\r?$/im.exec(fixture);
  const insertAt=originalBegin.index+originalBegin[0].length;
  const compatibilityLength=generated.length-fixture.length;
  assert.equal(generated.slice(0,insertAt)+generated.slice(insertAt+compatibilityLength),fixture,'The live-verified SQL is unchanged apart from caller setup immediately after BEGIN');
  const compatibility=generated.slice(insertAt,insertAt+compatibilityLength);
  assert.match(compatibility,/alter table auth\.users/i);
  assert.match(compatibility,/request\.jwt\.claim\.sub/);
  assert.match(compatibility,/current_setting\('role',true\) in \('anon','authenticated','service_role'\)/);
  assert.doesNotMatch(compatibility,/coalesce\(nullif\(current_setting\('request\.jwt\.claim\.role',true\),''\),'authenticated'\)/);
  assert.match(compatibility,/grant usage on schema public,auth to authenticated/i);
  assert.doesNotMatch(compatibility,/alter\s+table\s+public\.|disable\s+trigger|drop\s+(policy|trigger)|commit\s*;/i);
  assert.match(generated,/rollback;\s*$/i);
  assert.throws(()=>build(fixture.replace(/^begin;/im,'')),/BEGIN/);
  assert.throws(()=>build(fixture.replace(/rollback;\s*$/i,'commit;')),/ROLLBACK/);
  const execution=source.indexOf('input: buildRiskApprovalReplayFixture(');
  assert.ok(execution>source.indexOf('if (drift.length)'));
  assert.ok(execution<source.indexOf("'inspection_follow_up.sql'"));
  assert.match(source,/if \(riskState\(\) !== riskBefore\) fail/);
  for(const restored of ['auth_uid','auth_role','auth_columns','schema_acls','auth_routine_acls','table_acls','public_policy_count','fixture_policies','row_counts'])assert.ok(source.includes("'"+restored+"'"),'Rollback checks restore '+restored);
});

test('accepts only the named disposable local replay database', () => {
  const result = run('postgresql://postgres:test@127.0.0.1:5432/auris360_migration_replay');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /localhost-only target/i);
});

test('rejects production, staging and arbitrary remote database targets', () => {
  for (const url of [
    'postgresql://postgres:test@db.iarfxjhahzbhncsaohbg.supabase.co:5432/postgres',
    'postgresql://postgres:test@db.beoutmqttgfyyzndcdxu.supabase.co:5432/postgres',
    'postgresql://postgres:test@example.com:5432/auris360_migration_replay'
  ]) {
    const result = run(url);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /localhost/i);
  }
});

test('rejects a local database with any other name', () => {
  const result = run('postgresql://postgres:test@localhost:5432/postgres');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must be named auris360_migration_replay/i);
});
