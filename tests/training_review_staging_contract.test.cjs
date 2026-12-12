'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { verify, config, transport, runtimeConfig, reportFile } = require('../scripts/verify-training-review-staging.cjs');
const publicKey = 'sb_publishable_fictional_test_key';
const env = { STAGING_APP_URL: 'https://auris-training-review-fixture.vercel.app', STAGING_SUPABASE_URL: 'https://beoutmqttgfyyzndcdxu.supabase.co', STAGING_SUPABASE_ANON_KEY: publicKey, STAGING_TEST_EMAIL: 'fictional-manager@example.test', STAGING_TEST_PASSWORD: 'fictional-secret-password', VERCEL_AUTOMATION_BYPASS_SECRET: 'fictional-protection-secret' };
const a = 'a1111111-1111-4111-8111-111111111111', b = 'b2222222-2222-4222-8222-222222222222';
const users = {
  [env.STAGING_TEST_EMAIL]: { id: 'a1111111-1111-4111-8111-111111111112', company: a, name: 'AURIS360 Staging Test', role: 'admin', token: 'fictional-primary-token' },
  'fictional-second@example.test': { id: 'b2222222-2222-4222-8222-222222222223', company: b, name: 'AURIS360 Staging Isolation Test', role: 'admin', token: 'fictional-second-token' },
  'fictional-viewer@example.test': { id: 'a1111111-1111-4111-8111-111111111113', company: a, name: 'AURIS360 Staging Test', role: 'employee', token: 'fictional-restricted-token' }
};
function harness(options = {}) {
  const state = new Map(), calls = [], actors = structuredClone(users);
  function table(name) { if (!state.has(name)) state.set(name, []); return state.get(name); }
  function response(status, body) { return { ok: status >= 200 && status < 300, status, text: async () => typeof body === 'string' ? body : JSON.stringify(body) }; }
  function error(code = 'P0001', status = 400) { return response(status, { code, message: `Private backend detail ${env.STAGING_TEST_PASSWORD} ${publicKey} fictional-primary-token` }); }
  function scoped(rows, url) {
    return rows.filter(row => [...url.searchParams].every(([key, val]) => key === 'select' || val.startsWith('eq.') && String(row[key]) === val.slice(3) || val.startsWith('in.(') && val.slice(4, -1).split(',').includes(String(row[key]))));
  }
  const fetch = async (urlValue, request = {}) => {
    const url = new URL(urlValue), method = request.method || 'GET'; calls.push({ url, method, request });
    assert.equal(request.redirect, 'error', 'Secrets cannot follow redirects');
    if (url.origin === env.STAGING_APP_URL) {
      assert.equal(request.headers['x-vercel-protection-bypass'], env.VERCEL_AUTOMATION_BYPASS_SECRET);
      return response(200, url.pathname === '/' ? '<meta name="auris-build" content="fictional">' : `window.AURIS_RUNTIME=Object.freeze(${JSON.stringify({ environment: options.runtimeEnvironment || 'preview', supabaseUrl: env.STAGING_SUPABASE_URL })});`);
    }
    assert.equal(url.origin, env.STAGING_SUPABASE_URL);
    assert.equal(request.headers.apikey, publicKey);
    if (url.pathname.startsWith('/auth/')) {
      const account = JSON.parse(request.body), actor = actors[account.email];
      return actor ? response(200, { access_token: actor.token, user: { id: actor.id } }) : error('42501', 401);
    }
    const token = request.headers.Authorization?.replace('Bearer ', ''), actor = Object.values(actors).find(user => user.token === token);
    const name = url.pathname.slice('/rest/v1/'.length), body = request.body ? JSON.parse(request.body) : null;
    if (name === 'profiles') return response(200, actor ? [{ id: actor.id, company_id: actor.company, role: actor.role, status: 'active', companies: { id: actor.company, name: options.companyName || actor.name } }] : []);
    if (!actor) return error('42501', 403);
    if (name === 'rpc/create_training_attendance') {
      if (options.missingRpc) return error('PGRST202', 404);
      const plan = table('training_plan').find(row => row.id === body.p_plan_id && row.company_id === actor.company);
      if (!plan || actor.role !== 'admin') return error();
      if (body.p_people.some(id => !table('people').some(p => p.id === id && p.company_id === actor.company))) return error();
      const saved = body.p_people.map(person_id => {
        const existing = table('training_followup').find(row => row.company_id === actor.company && row.plan_id === plan.id && row.person_id === person_id);
        if (existing) return existing;
        const person = table('people').find(p => p.id === person_id);
        const row = { id: randomUUID(), company_id: actor.company, plan_id: plan.id, person_id, person_name: person.first_name + ' ' + person.last_name, training_topic: plan.training_topic, training_date: body.p_date, trainer: body.p_trainer || plan.trainer, provider_snapshot: plan.training_provider, location_snapshot: plan.location, duration_hours: plan.duration_hours, attendance_status: 'pending', passed: null, evidence_review_status: 'pending', evidence_review_note: null, evidence_reviewed_by: null, evidence_reviewed_at: null };
        table('training_followup').push(row); return row;
      });
      return response(200, options.duplicateAttendance ? saved.concat(saved[0]) : saved);
    }
    if (name === 'rpc/review_training_evidence') {
      const row = table('training_followup').find(r => r.id === body.p_id && r.company_id === actor.company);
      if (!row || actor.role !== 'admin' || row.passed === null || !row.certificate) return error();
      Object.assign(row, { evidence_review_status: body.p_decision, evidence_review_note: body.p_note, evidence_reviewed_by: actor.id, evidence_reviewed_at: new Date().toISOString() }); return response(200, row);
    }
    const rows = scoped(table(name).filter(row => row.company_id === actor.company), url);
    if (method === 'GET') return response(200, rows);
    if (options.failPracticalUpdate && name === 'learning_practical_assessments' && method === 'PATCH') return error('', 503);
    if (method === 'DELETE') {
      if (name === options.failCleanupTable) return error('', 503);
      state.set(name, table(name).filter(row => !rows.includes(row))); return response(200, rows);
    }
    if (name === 'competency_matrix' && (method === 'POST' || method === 'PATCH')) {
      const next = { ...rows[0], ...body }, evidence = table('training_followup').find(row => row.id === next.supporting_training_id && row.company_id === actor.company && row.person_id === next.person_id);
      if (!evidence || evidence.evidence_review_status !== 'reviewed' || evidence.passed !== true) return error();
    }
    if (method === 'POST') { assert.equal(body.company_id, actor.company); table(name).push(structuredClone(body)); return response(201, [body]); }
    if (method === 'PATCH') {
      rows.forEach(row => {
        if (name === 'training_followup' && Object.keys(body).some(key => ['certificate', 'certificate_url', 'evidence_url', 'passed', 'expiry_date'].includes(key) && body[key] !== row[key])) Object.assign(row, { evidence_review_status: 'pending', evidence_review_note: null, evidence_reviewed_by: null, evidence_reviewed_at: null });
        Object.assign(row, body);
      }); return response(200, rows);
    }
    throw Error('Unexpected fixture request');
  };
  const run = (extra = {}) => verify({ env: { ...env, ...extra.env }, fetch, reportPath: '', ...extra });
  return { run, calls, state, actors };
}
test('configuration refuses production, other projects, privileged keys and incomplete optional credentials before requests', () => {
  assert.equal(config(env).db, env.STAGING_SUPABASE_URL);
  for (const patch of [
    { STAGING_APP_URL: 'https://auris360.app' }, { STAGING_APP_URL: 'https://auris-360.vercel.app' },
    { STAGING_APP_URL: 'https://user:password@preview.vercel.app' }, { STAGING_APP_URL: 'https://preview.vercel.app/?secret=x' },
    { STAGING_SUPABASE_URL: 'https://iarfxjhahzbhncsaohbg.supabase.co' }, { STAGING_SUPABASE_URL: 'https://other.supabase.co' },
    { STAGING_SECOND_TEST_EMAIL: 'only-email@example.test' }, { STAGING_RESTRICTED_TEST_PASSWORD: 'only-password' },
    { STAGING_SUPABASE_ANON_KEY: `header.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.signature` }
  ]) assert.throws(() => config({ ...env, ...patch }));
});
test('preview and dedicated tenant checks fail before any fixture mutation', async () => {
  for (const options of [{ runtimeEnvironment: 'production' }, { companyName: 'Real business company' }]) {
    const h = harness(options), report = await h.run(); assert.equal(report.status, 'failed'); assert.equal(report.cleanup.status, 'pass');
    assert.ok(!h.calls.some(call => call.url.pathname.startsWith('/rest/v1/') && call.method !== 'GET'));
  }
});
test('authenticated attendance, evidence invalidation, competency, draft course and practical workflows clean up every fixture', async () => {
  const h = harness(), report = await h.run();
  assert.equal(report.status, 'passed_with_limitations'); assert.equal(report.cleanup.status, 'pass'); assert.deepEqual(report.cleanup.remaining, []);
  for (const label of ['Attendance RPC creates two exact linked pending learners', 'Attendance repeated submission is idempotent and reloads exactly', 'Changing supporting evidence invalidates its previous review', 'Pending evidence cannot support a new competency decision', 'Changed unreviewed evidence cannot support an updated competency decision', 'Draft course creation/edit/readback retains lesson metadata without publishing', 'Practical schedule/edit/readback remains pending without inferred permission', 'Anonymous attendance RPC is denied']) assert.ok(report.checks.some(check => check.label === label && check.status === 'pass'), label);
  assert.equal(report.limitations.filter(x => /Restricted-role|Two-tenant/.test(x.label)).length, 2);
  for (const rows of h.state.values()) assert.equal(rows.length, 0, 'Disposable fixtures must be removed');
  for (const call of h.calls.filter(call => call.method === 'DELETE')) {
    assert.equal(call.url.searchParams.get('company_id'), 'eq.' + a);
    assert.ok(call.url.searchParams.has('id') || call.url.searchParams.has('plan_id'));
    assert.ok(call.url.searchParams.size >= 3, 'Cleanup requires identity, tenant and marker/relationship');
  }
  assert.ok(!h.calls.some(call => call.method !== 'GET' && /profiles|companies|notifications|authorisations|elearning_enrolments/.test(call.url.pathname)));
});
test('real optional pre-provisioned identities exercise restricted roles and both tenant directions without changing profiles', async () => {
  const h = harness(), report = await h.run({ env: { ...env, STAGING_SECOND_TEST_EMAIL: 'fictional-second@example.test', STAGING_SECOND_TEST_PASSWORD: 'fictional-second-password', STAGING_RESTRICTED_TEST_EMAIL: 'fictional-viewer@example.test', STAGING_RESTRICTED_TEST_PASSWORD: 'fictional-viewer-password' }, args: ['--require-two-tenant', '--require-restricted-role'] });
  assert.equal(report.status, 'passed_with_limitations'); assert.equal(report.cleanup.status, 'pass'); assert.equal(report.limitations.length, 1);
  for (const label of ['Restricted-role attendance RPC is denied', 'Restricted-role evidence review is denied', 'Cross-tenant attendance session is rejected', 'Cross-tenant attendance learner is rejected', 'Cross-tenant evidence-review RPC is rejected', 'Two authenticated dedicated tenants isolate session and learner fixtures']) assert.ok(report.checks.some(x => x.label === label), label);
  for (const rows of h.state.values()) assert.equal(rows.length, 0);
  assert.ok(h.calls.some(call => call.method === 'DELETE' && call.url.searchParams.get('company_id') === 'eq.' + b));
});
test('missing RPC setup is a failure rather than a permission pass, with previously created fixtures removed', async () => {
  const h = harness({ missingRpc: true }), report = await h.run(); assert.equal(report.status, 'failed'); assert.match(report.error, /PGRST202/); assert.equal(report.cleanup.status, 'pass');
  assert.ok(!report.checks.some(check => /Attendance RPC creates/.test(check.label))); for (const rows of h.state.values()) assert.equal(rows.length, 0);
});
test('incomplete or duplicated attendance confirmation fails and exact plan/person cleanup handles RPC-created IDs', async () => {
  const h = harness({ duplicateAttendance: true }), report = await h.run(); assert.equal(report.status, 'failed'); assert.equal(report.cleanup.status, 'pass');
  const deletion = h.calls.find(call => call.method === 'DELETE' && call.url.pathname.endsWith('/training_followup'));
  assert.ok(deletion.url.searchParams.get('plan_id').startsWith('eq.')); assert.ok(deletion.url.searchParams.get('person_id').startsWith('in.('));
  for (const rows of h.state.values()) assert.equal(rows.length, 0);
});
test('late workflow failure still cleans every earlier fixture and never echoes server details or credentials', async () => {
  const h = harness({ failPracticalUpdate: true }), report = await h.run(); assert.equal(report.status, 'failed'); assert.equal(report.cleanup.status, 'pass');
  const output = JSON.stringify(report); for (const value of [env.STAGING_TEST_PASSWORD, publicKey, env.VERCEL_AUTOMATION_BYPASS_SECRET, 'fictional-primary-token', 'Private backend detail']) assert.ok(!output.includes(value));
  for (const rows of h.state.values()) assert.equal(rows.length, 0);
});
test('cleanup failures are explicit and retain only generated fixture identities while other cleanup continues', async () => {
  const h = harness({ failCleanupTable: 'learning_practical_assessments' }), report = await h.run(); assert.equal(report.status, 'failed'); assert.equal(report.cleanup.status, 'failed');
  assert.equal(report.cleanup.remaining.length, 1); assert.equal(report.cleanup.remaining[0].table, 'learning_practical_assessments'); assert.match(report.cleanup.remaining[0].fixture_id, /^[a-f0-9-]{36}$/);
  for (const [table, rows] of h.state) if (table !== 'learning_practical_assessments') assert.equal(rows.length, 0);
});
test('required extended acceptance cannot silently pass with only one administrator account', async () => {
  for (const flag of ['--require-two-tenant', '--require-restricted-role']) { const h = harness(), report = await h.run({ args: [flag] }); assert.equal(report.status, 'failed'); assert.match(report.error, /was required/); assert.equal(report.cleanup.status, 'pass'); }
});
test('transport refuses redirects, sanitises invalid/failed responses and does not expose private errors', async () => {
  for (const fetch of [async () => { throw Error(env.STAGING_TEST_PASSWORD); }, async () => ({ ok: true, text: async () => { throw Error(env.STAGING_TEST_PASSWORD); } }), async () => ({ ok: false, status: 403, text: async () => JSON.stringify({ message: env.STAGING_TEST_PASSWORD, code: 'private_secret_code' }) })]) {
    await assert.rejects(transport(fetch)('https://example.test', {}, 'Known request'), error => !error.message.includes(env.STAGING_TEST_PASSWORD) && !error.message.includes('private_secret_code'));
  }
  assert.throws(() => runtimeConfig('window.secret = "private"'), /invalid/);
  assert.throws(() => reportFile(['--report', '../outside.json'], path.resolve(__dirname, '..')), /inside/);
});
test('manual protected staging workflow uses existing secrets and the shared noncancelling fixture lock', () => {
  const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/training-review-acceptance.yml'), 'utf8');
  assert.match(workflow, /workflow_dispatch:/); assert.match(workflow, /environment: staging/);
  assert.match(workflow, /group: staging-acceptance-beoutmqttgfyyzndcdxu-tenant-persistence\r?\n      cancel-in-progress: false/);
  for (const secret of ['STAGING_SUPABASE_URL', 'STAGING_SUPABASE_ANON_KEY', 'STAGING_TEST_EMAIL', 'STAGING_TEST_PASSWORD', 'VERCEL_AUTOMATION_BYPASS_SECRET']) assert.ok(workflow.includes('secrets.' + secret));
  assert.match(workflow, /verify-training-review-staging\.cjs --report/); assert.match(workflow, /if: always\(\)/); assert.match(workflow, /upload-artifact@v4/);
  assert.doesNotMatch(workflow, /pull_request_target|SERVICE_KEY|service_role|secrets\.STAGING_SECOND/);
});
