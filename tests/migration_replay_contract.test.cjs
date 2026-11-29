const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const test = require('node:test');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const replay = path.join(root, 'scripts', 'replay-migrations.cjs');
const expectations = JSON.parse(fs.readFileSync(path.join(root, 'supabase', 'migrations', 'replay-expectations.json'), 'utf8'));

test('reviewed migration inventory includes current controls and training matrix settings', () => {
  assert.deepEqual(expectations, { format_version: 1, tables: 284, policies: 1197, routines: 250 });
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
