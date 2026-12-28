const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { buildMeetingsRpcIsolationFixture } = require('./meetings-rpc-isolation-fixture.cjs');
const { buildSchemaValidationSql, assertSchemaValidationResult } = require('./verify-print-catalogue-schema.cjs');

const root = path.resolve(__dirname, '..');
const migrationDir = path.join(root, 'supabase', 'migrations');
const manifestPath = path.join(migrationDir, 'manifest.json');
const expectationsPath = path.join(migrationDir, 'replay-expectations.json');
const bootstrapPath = path.join(root, 'scripts', 'migration-replay-bootstrap.sql');
const args = process.argv.slice(2);
const checkOnly = args.includes('--check');

function option(name, fallback = '') {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
}

function fail(message) {
  console.error(`Migration replay: ${message}`);
  process.exit(1);
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    fail(`cannot read ${path.relative(root, filePath)}: ${error.message}`);
  }
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    encoding: 'utf8',
    stdio: 'pipe',
    input: options.input,
    maxBuffer: 32 * 1024 * 1024,
    env: process.env
  });
  if (result.error) fail(`${command} could not start: ${result.error.message}`);
  if (result.status !== 0) {
    const label = options.label || command;
    const diagnostic = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    if (process.env.GITHUB_ACTIONS === 'true' && diagnostic) {
      const escaped = diagnostic.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
      console.error(`::error title=${label}::${escaped}`);
    }
    if (diagnostic) console.error(diagnostic);
    fail(`${label} failed with exit code ${result.status}.`);
  }
  if (!options.capture && !options.quiet) {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
  }
  return options.capture ? result.stdout.trim() : '';
}

function buildRiskApprovalReplayFixture(source) {
  if (!/^begin;[ \t]*\r?$/im.test(source) || !/rollback;\s*$/i.test(source)) {
    throw new Error('Risk approval acceptance must retain its BEGIN and final ROLLBACK.');
  }
  // The vanilla PostgreSQL bootstrap supplies an ID-only auth.users and a null
  // auth.uid(). Supply Supabase caller compatibility inside the exact fixture's
  // rollback scope; retain every public policy, trigger and approval guard.
  const callerCompatibility = `
-- Disposable replay compatibility only; the fixture's ROLLBACK restores it.
alter table auth.users
  add column if not exists aud text,
  add column if not exists role text,
  add column if not exists email text,
  add column if not exists raw_app_meta_data jsonb,
  add column if not exists raw_user_meta_data jsonb,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create or replace function auth.role() returns text language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),
   case when current_setting('role',true) in ('anon','authenticated','service_role') then current_setting('role',true)
     when nullif(current_setting('request.jwt.claim.sub',true),'') is not null then 'authenticated' end)
$$;
grant usage on schema public,auth to authenticated;
grant select on public.profiles,public.people,public.workflow_policy_versions to authenticated;
grant select,insert,update,delete on public.risk_assessments,public.jsa_records,
  public.ra_revisions,public.risk_assessment_operational_records,
  public.approval_workflows,public.approval_workflow_steps,
  public.approval_requests,public.approval_decisions to authenticated;
`;
  return source.replace(/^begin;[ \t]*\r?$/im, (begin) => begin + callerCompatibility);
}

const databaseUrl = option('--database-url', process.env.MIGRATION_REPLAY_DATABASE_URL || '');
if (!databaseUrl) fail('MIGRATION_REPLAY_DATABASE_URL or --database-url is required.');

let parsedUrl;
try {
  parsedUrl = new URL(databaseUrl);
} catch {
  fail('database URL is invalid.');
}

const allowedHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\//, ''));
if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol)) fail('only PostgreSQL URLs are accepted.');
if (!allowedHosts.has(parsedUrl.hostname)) fail('target must be a disposable PostgreSQL server on localhost.');
if (databaseName !== 'auris360_migration_replay') fail('target database must be named auris360_migration_replay.');
if (!checkOnly && process.env.AURIS360_MIGRATION_REPLAY_CONFIRM !== 'REPLAY LOCAL MIGRATIONS') {
  fail('AURIS360_MIGRATION_REPLAY_CONFIRM must equal "REPLAY LOCAL MIGRATIONS".');
}

const manifest = readJson(manifestPath);
const expectations = readJson(expectationsPath);
if (expectations.format_version !== 1) fail('unsupported replay expectations format.');
for (const key of ['tables', 'policies', 'routines']) {
  if (!Number.isInteger(expectations[key]) || expectations[key] < 0) fail(`invalid expected ${key} count.`);
}

run(process.execPath, ['scripts/validate-migrations.cjs'], { label: 'ordered migration validation' });

for (const entry of manifest.migrations || []) {
  const filePath = path.join(migrationDir, entry.file);
  if (!filePath.startsWith(migrationDir + path.sep) || !fs.existsSync(filePath)) fail(`missing migration ${entry.file}.`);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(filePath, 'utf8')).digest('hex');
  if (hash !== entry.sha256) fail(`checksum mismatch for ${entry.file}.`);
}

if (checkOnly) {
  console.log(`Migration replay plan valid: ${manifest.migrations.length} migration(s), localhost-only target.`);
  process.exit(0);
}

const psql = process.env.PSQL_COMMAND || 'psql';
const commonArgs = [databaseUrl, '--set', 'ON_ERROR_STOP=1', '--no-psqlrc'];
const existingTableCount = run(psql, [...commonArgs, '--tuples-only', '--no-align', '--command',
  "select count(*) from pg_catalog.pg_tables where schemaname='public';"
], { capture: true, label: 'clean-target check' });
if (existingTableCount !== '0') fail(`target is not empty (${existingTableCount} public table(s)).`);

run(psql, [...commonArgs, '--file', bootstrapPath], { label: 'local Supabase compatibility bootstrap' });
for (const entry of manifest.migrations) {
  run(psql, [...commonArgs, '--file', path.join(migrationDir, entry.file)], { label: entry.file, quiet: true });
  console.log(`Applied ${entry.file}`);
}

run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261021010000_people_user_linking.sql')], {
  label: 'idempotent People/account linking installation', quiet: true
});

// Reapply the repair against a fully upgraded schema: it must restore the RPC
// without duplicate policies, routines or constraints, and without data writes.
run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261020020000_meetings_rpc_installation_repair.sql')], {
  label: 'idempotent HSE minutes RPC installation repair', quiet: true
});

// A repair of the earlier RPC is followed by its current workflow separation.
// Reapplying both must retain tenant policies, function grants and closure guards.
run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261123010000_minutes_action_workflow_status.sql')], {
  label: 'idempotent minutes and Master Action status separation', quiet: true
});

// Reproduce a partial deployment without optional communication features. The
// single rollback-only connection restores renamed tables, RPC, data and ACLs
// before inventory and all remaining behavior checks run.
run(psql, [...commonArgs, '--file', '-'], {
  label: 'HSE minutes repair without optional communication tables',
  quiet: true,
  input: buildMeetingsRpcIsolationFixture({
    repair: fs.readFileSync(path.join(migrationDir, '20261020020000_meetings_rpc_installation_repair.sql'), 'utf8'),
    installationAssertions: fs.readFileSync(path.join(root, 'tests', 'sql', 'meetings_rpc_installation.sql'), 'utf8'),
    behaviorAssertions: fs.readFileSync(path.join(root, 'tests', 'sql', 'meetings_rpc_optional_modules.sql'), 'utf8')
  })
});

// Restore the current Fleet workflow after an omitted named RPC, without
// downgrading the current CAS/release/incident guards to superseded versions.
run(psql, [...commonArgs, '--command', 'drop function public.record_fleet_monthly_check(uuid,uuid,date,text,jsonb,text,text);'], {
  label: 'simulate a missing Fleet inspection save function', quiet: true
});
for (let pass=0; pass<2; pass++) run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261212060000_fleet_review_workflow_repair.sql')], {
  label: pass?'idempotent current Fleet workflow repair':'restore missing Fleet inspection save RPC with current guards', quiet: true
});

run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261125010000_meeting_occurrences.sql')], {
  label: 'idempotent meeting occurrence identity and cancellation installation', quiet: true
});

// The ordered chain already applied the incident notification migration.
// Its optional Fleet helper is superseded by the current ambiguity guard;
// incident notification behavior remains covered below without a downgrade.

const inventorySql = [
  "select json_build_object(",
  "  'tables', (select count(*) from pg_catalog.pg_tables where schemaname='public'),",
  "  'policies', (select count(*) from pg_catalog.pg_policies where schemaname='public'),",
  "  'routines', (select count(*) from information_schema.routines where routine_schema='public')",
  ")::text;"
].join('\n');
const inventory = JSON.parse(run(psql, [...commonArgs, '--tuples-only', '--no-align', '--command', inventorySql], {
  capture: true,
  label: 'schema inventory check'
}));

const drift = ['tables', 'policies', 'routines']
  .filter((key) => Number(inventory[key]) !== expectations[key])
  .map((key) => `${key}: expected ${expectations[key]}, replayed ${inventory[key]}`);
if (drift.length) fail(`schema drift detected (${drift.join('; ')}).`);

// Exercise the exact live-verified rollback acceptance on real PostgreSQL too.
// Compare caller compatibility, grants, fixture rows and policies before/after
// so this check cannot leave auth stubs or fictional records for later tests.
const riskFixtureTables = ['companies', 'profiles', 'people', 'risk_assessments', 'jsa_records',
  'ra_revisions', 'risk_assessment_operational_records', 'approval_workflows',
  'approval_workflow_steps', 'approval_requests', 'approval_decisions',
  'workflow_policy_versions', 'risk_workflow_leases', 'risk_workflow_authorisations', 'risk_workflow_audit'];
const riskReplayStateSql = `select jsonb_build_object(
  'auth_uid',pg_get_functiondef('auth.uid()'::regprocedure),
  'auth_role',pg_get_functiondef(to_regprocedure('auth.role()')),
  'auth_columns',(select jsonb_agg(to_jsonb(c) order by ordinal_position) from information_schema.columns c where table_schema='auth' and table_name='users'),
  'schema_acls',(select jsonb_object_agg(nspname,coalesce(nspacl::text,'NULL')) from pg_namespace where nspname in('public','auth')),
  'auth_routine_acls',(select jsonb_object_agg(proname,coalesce(proacl::text,'NULL')) from pg_proc where oid in(to_regprocedure('auth.uid()'),to_regprocedure('auth.role()'))),
  'table_acls',(select jsonb_object_agg(n.nspname||'.'||c.relname,coalesce(c.relacl::text,'NULL')) from pg_class c join pg_namespace n on n.oid=c.relnamespace where (n.nspname='public' and c.relname in(${riskFixtureTables.map(name=>`'${name}'`).join(',')})) or (n.nspname='auth' and c.relname='users')),
  'public_policy_count',(select count(*) from pg_policies where schemaname='public'),
  'fixture_policies',(select coalesce(jsonb_agg(to_jsonb(p) order by tablename,policyname),'[]'::jsonb) from pg_policies p where schemaname='public' and policyname like 'risk_qa_%'),
  'row_counts',jsonb_build_object('auth.users',(select count(*) from auth.users),${riskFixtureTables.map(name=>`'${name}',(select count(*) from public.${name})`).join(',')})
)::text;`;
const riskState = () => run(psql, [...commonArgs, '--tuples-only', '--no-align', '--command', riskReplayStateSql], {
  capture: true, label: 'risk acceptance rollback state check'
});
const riskBefore = riskState();
run(psql, [...commonArgs, '--file', '-'], {
  label: 'server risk approval commands, protected evidence and source RLS (rollback only)',
  input: buildRiskApprovalReplayFixture(fs.readFileSync(path.join(root, 'outputs', 'AURIS360-risk-approval-staging-verify-20261210.sql'), 'utf8'))
});
if (riskState() !== riskBefore) fail('risk approval acceptance did not restore caller compatibility, ACLs, policies or fixture rows.');

console.log(assertSchemaValidationResult(JSON.parse(run(psql, [...commonArgs, '--quiet', '--tuples-only', '--no-align', '--file', '-'], {
  capture: true, label: 'print catalogue schema contract', input: buildSchemaValidationSql()
}))));

console.log(`Migration replay passed: ${inventory.tables} tables, ${inventory.policies} policies, ${inventory.routines} routines.`);
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'inspection_follow_up.sql')], {label: 'recurring inspection and finding verification'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'permit_reference_snapshot.sql')], {label: 'approval-bound permit snapshots and same-company revision protection'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'people_user_access.sql')], {label: 'People onboarding and user access protection'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'people_user_linking.sql')], {label: 'atomic account/People linking, ambiguity, history and company protection'});
run(process.execPath, ['scripts/verify-people-user-link-concurrency.cjs'], {label: 'competing account/People identity links'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'kpi_atomic_definition.sql')], {
  label: 'atomic KPI transaction behavior'
});
run(process.execPath, ['scripts/verify-kpi-definition-concurrency.cjs'], {label: 'competing KPI transaction sessions'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'objective_definition.sql')], {label: 'objective transaction behavior'});
run(process.execPath, ['scripts/verify-objective-concurrency.cjs'], {label: 'competing objective transaction sessions'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'kpi_monthly_atomic.sql')], {label: 'monthly KPI transaction behavior'});
run(process.execPath, ['scripts/verify-kpi-monthly-concurrency.cjs'], {label: 'competing monthly KPI transaction sessions'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'kpi_monthly_review.sql')], {label: 'monthly review workflow and protection'});
run(process.execPath, ['scripts/verify-kpi-review-concurrency.cjs'], {label: 'competing monthly review sessions'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'environmental_followup.sql')], {label: 'environmental reminder scope and emissions assurance'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'noise_assurance.sql')], {label: 'noise approval, immutable evidence, revisions and reports'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'meetings_reliability.sql')], {label: 'meeting timezone, stable action identity, atomic saves and awareness access'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'meetings_rpc_installation.sql')], {label: 'HSE minutes RPC named arguments, invoker policy and execution grants'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'meeting_minutes_action_status.sql')], {label: 'minutes edit saves without approving or reopening linked Master Actions'});
run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261129010000_meeting_action_link_identity.sql')], {label: 'idempotent exact meeting-action identity repair', quiet: true});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'meeting_action_link_identity.sql')], {label: 'retained exact meeting action IDs across edits, conflicting links and tenant access'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'training_workflow.sql')], {label: 'linked training attendance, evidence review and explicit competency decisions'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'training_matrix_reset.sql')], {label: 'company-scoped training matrix resets and retained competency history'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'action_closure.sql')], {label: 'action closure integrity and bounded notification cleanup'});
run(process.execPath, ['scripts/verify-action-closure-concurrency.cjs'], {label: 'action closure timeout rollback and retry'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'legal_assurance.sql')], {label: 'legal source, provisional assessments, approval, remediation and evidence decisions'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'legal_gap_action_identity.sql')], {label: 'exact Legal gap Action identity, authenticated roles, replay and retained assessment history'});
run(process.execPath, ['scripts/verify-legal-gap-concurrency.cjs'], {label: 'independent Legal gap writers preserve one Action and reject stale edits in an owned disposable clone'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'legal_requirement_reference_edit.sql')], {label: 'editable legal references, repeated labels and retained evidence, assessments and history'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'sop_workspace_drafts.sql')], {label: 'incomplete SOP drafts, metadata, consent and atomic evidence recovery'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'swms_controlled_release.sql')], {label: 'SWMS atomic rendition, independent approval, controlled release and exact work-pack revision'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'document_control_workflows.sql')], {label: 'PDF uploads, review decisions, revision history, distribution and recipient acknowledgement'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'settings_reliability.sql')], {label: 'atomic approval routes, tenant boundaries and personal notification preferences'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'fleet_monthly_check_repair.sql')], {label: 'Fleet inspection authenticated saving, tenant protection and atomic failed checks'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'fleet_inspection_edit.sql')], {label: 'Fleet saved inspection editing, immutable history, revision conflicts and retained repair chains'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'fleet_review_workflow.sql')], {label: 'Fleet current CAS conflicts, all-state restrictions, release evidence/time, exact incident actions, legacy-safe fuel and rollback'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'tools_equipment_review.sql')], {label: 'Tools exact issue/return, independent readiness/release, explicit checklist responses, protected history and rollback'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'audits_inspections_review.sql')], {label: 'Audits reviewer/rework/recurrence, exact finding evidence and Action identity, scoped reminder queue and rollback'});
run(process.execPath, ['scripts/verify-audits-action-concurrency.cjs'], {label: 'Audits independent writers retain one exact Action per supported source key without helper or permission changes'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'photo_inspections.sql')], {label: 'Photo pilot permissions, private evidence, publication replay, single live action, revision history and delivery isolation'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'meeting_occurrences.sql')], {label: 'stable meeting occurrence dates, reversible cancellation, retained minutes/actions and company protection'});

run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'incident_notifications.sql')], {label: 'incident draft saving, first-report notification relationships, deduplication and tenant protection'});

run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261126020000_investigation_workflow_status.sql')], {label: 'idempotent investigation workflow status alignment', quiet: true});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'investigation_workflow_status.sql')], {label: 'investigation workflow statuses, retained records and tenant protections'});
run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261128010000_investigation_action_identity.sql')], {label: 'idempotent generated investigation-action identity protection', quiet: true});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'investigation_action_identity.sql')], {label: 'unique generated source-action links, retained legacy identities and company/source isolation'});

run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261126025000_document_decision_guard_repair.sql')], {label: 'idempotent missing Document Control decision-guard repair', quiet: true});
run(psql, [...commonArgs, '--file', path.join(migrationDir, '20261126030000_document_record_metadata_edit.sql')], {label: 'idempotent Document Control metadata editor installation', quiet: true});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'document_record_metadata_edit.sql')], {label: 'atomic same-document metadata edits, draft gates and retained files/decisions/history'});
run(psql, [...commonArgs, '--file', path.join(root, 'tests', 'sql', 'document_control_guard_contract.sql')], {label: 'semantic decision guards, retained aliases and immutable controlled records'});
