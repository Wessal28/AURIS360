'use strict';

// Authenticated disposable REST/RPC fixtures only. No service key, SQL, profile,
// permission, tenant, notification, enrolment or work-authorisation mutations.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const APPROVED_STAGING_REF = 'beoutmqttgfyyzndcdxu';
const PRODUCTION_REF = 'iarfxjhahzbhncsaohbg';
const TENANT = 'AURIS360 Staging Test';
const SECOND_TENANT = 'AURIS360 Staging Isolation Test';
const MANAGERS = ['admin', 'company_admin', 'manager', 'hse_manager', 'hse_officer', 'site_manager'];
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const SAFE_CODES = new Set(['42501', 'P0001', '23514', '23503', '23505', '40001', 'PT409', '22023', '42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205']);
function ensure(condition, message) { if (!condition) throw Error(message); }
function required(env, key) { const value = String(env[key] || '').trim(); ensure(value, `${key} is required.`); return value; }
function https(value, label) {
  let url; try { url = new URL(value); } catch (_) { throw Error(`${label} must be a valid HTTPS URL.`); }
  ensure(url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/', `${label} must be an HTTPS origin without credentials or parameters.`);
  return url;
}
function config(env) {
  const app = https(required(env, 'STAGING_APP_URL'), 'STAGING_APP_URL');
  ensure(app.hostname.endsWith('.vercel.app') && !['auris-360.vercel.app'].includes(app.hostname), 'Only a Vercel Preview application is permitted.');
  const db = https(required(env, 'STAGING_SUPABASE_URL'), 'STAGING_SUPABASE_URL');
  ensure(db.hostname !== `${PRODUCTION_REF}.supabase.co`, 'The production Supabase project is forbidden.');
  ensure(db.hostname === `${APPROVED_STAGING_REF}.supabase.co`, 'Only the approved staging Supabase project is permitted.');
  const key = required(env, 'STAGING_SUPABASE_ANON_KEY');
  if (key.split('.').length === 3) {
    let claims; try { claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()); } catch (_) { throw Error('The staging public key has an invalid format.'); }
    ensure(claims.role === 'anon', 'Only the anonymous/public staging key is permitted.');
  } else ensure(key.startsWith('sb_publishable_'), 'Only the anonymous/public staging key is permitted.');
  const accounts = { primary: { email: required(env, 'STAGING_TEST_EMAIL'), password: required(env, 'STAGING_TEST_PASSWORD') } };
  for (const [kind, prefix] of [['second', 'STAGING_SECOND_TEST'], ['restricted', 'STAGING_RESTRICTED_TEST']]) {
    const email = String(env[`${prefix}_EMAIL`] || '').trim(), password = String(env[`${prefix}_PASSWORD`] || '').trim();
    ensure(Boolean(email) === Boolean(password), `${prefix}_EMAIL and ${prefix}_PASSWORD must be supplied together.`);
    if (email) accounts[kind] = { email, password };
  }
  return { app: app.origin, db: db.origin, key, bypass: required(env, 'VERCEL_AUTOMATION_BYPASS_SECRET'), accounts };
}
function reportFile(args, root = path.resolve(__dirname, '..')) {
  const index = args.indexOf('--report'); if (index < 0) return '';
  ensure(args[index + 1], '--report requires a path.');
  const file = path.resolve(root, args[index + 1]);
  ensure(file.startsWith(root + path.sep), 'Report path must stay inside the repository.'); return file;
}
function runtimeConfig(text) {
  const match = String(text).match(/Object\.freeze\((\{[\s\S]*\})\)\s*;/);
  ensure(match, 'Preview runtime configuration is invalid.');
  try { return JSON.parse(match[1]); } catch (_) { throw Error('Preview runtime configuration is invalid.'); }
}
function transport(fetchImpl) {
  return async function request(url, options = {}, label = 'Staging request') {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
    try {
      let response; try { response = await fetchImpl(url, { ...options, redirect: 'error', signal: controller.signal }); }
      catch (_) { throw Error(`${label} failed before a confirmed response; inspect staging availability.`); }
      let text; try { text = await response.text(); } catch (_) { throw Error(`${label} response could not be read.`); } let body = null;
      if (text) { try { body = JSON.parse(text); } catch (_) { if (response.ok && options.text !== true) throw Error(`${label} returned invalid JSON.`); } }
      if (!response.ok) {
        const code = SAFE_CODES.has(body?.code) ? body.code : '';
        const error = Error(`${label} returned HTTP ${response.status}${code ? ' [' + code + ']' : ''}.`);
        error.status = response.status; error.code = code; throw error;
      }
      return options.text === true ? text : body;
    } finally { clearTimeout(timer); }
  };
}
function one(value) { return Array.isArray(value) && value.length === 1 ? value[0] : !Array.isArray(value) && value?.id ? value : null; }
function safeFailure(error) { return error instanceof Error ? error.message : 'Training staging verification failed.'; }

async function verify(options = {}) {
  const env = options.env || process.env, args = options.args || [], report = { version: 1, suite: 'Training authenticated disposable fixture smoke', started_at: new Date().toISOString(), status: 'running', checks: [], limitations: [], cleanup: { status: 'not_started', remaining: [] } };
  let failure, settings, request, primary;
  const fixtures = [], run = randomUUID(), prefix = `QA Training Review ${run}`, now = new Date(), day = now.toISOString().slice(0, 10), expiry = new Date(now.getTime() + 30 * 86400000).toISOString().slice(0, 10);
  const file = options.reportPath === undefined ? reportFile(args) : options.reportPath;
  const pass = (label, details = {}) => report.checks.push({ label, status: 'pass', ...details });
  const limitation = label => report.limitations.push({ label, status: 'not_tested' });
  function rowValid(row, actor, id) { return row && row.id === id && row.company_id === actor.company; }
  async function actorFor(account, kind) {
    const auth = await request(`${settings.db}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: settings.key, 'Content-Type': 'application/json' }, body: JSON.stringify(account) }, 'Staging sign-in');
    ensure(auth?.access_token && UUID.test(auth?.user?.id || ''), 'Staging sign-in did not confirm an identity.');
    const actor = { token: auth.access_token, user: auth.user.id, headers: { apikey: settings.key, Authorization: `Bearer ${auth.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' } };
    const rows = await request(`${settings.db}/rest/v1/profiles?id=eq.${actor.user}&select=id,company_id,role,status,companies:companies!profiles_company_id_fkey(id,name)`, { headers: actor.headers }, 'Dedicated staging profile');
    const profile = one(rows), name = kind === 'second' ? SECOND_TENANT : TENANT;
    ensure(profile?.id === actor.user && profile.status === 'active' && UUID.test(profile.company_id || '') && profile.companies?.id === profile.company_id && profile.companies.name === name, 'The authenticated profile must belong to the exact dedicated staging test tenant.');
    ensure(kind === 'restricted' ? !MANAGERS.includes(profile.role) && profile.role !== 'sephs_admin' : MANAGERS.includes(profile.role), 'The staging account does not have the expected scoped test role.');
    actor.company = profile.company_id; actor.role = profile.role; return actor;
  }
  async function rest(actor, resource, method = 'GET', body) {
    return request(`${settings.db}/rest/v1/${resource}`, { method, headers: actor.headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, 'Training '+method+' '+resource.split('?')[0]+' fixture operation');
  }
  async function read(actor, table, id) { return one(await rest(actor, `${table}?select=*&id=eq.${encodeURIComponent(id)}&company_id=eq.${actor.company}`)); }
  async function create(actor, table, body, markerField, markerValue) {
    const id = body.id || randomUUID(), resource = `${table}?id=eq.${id}&company_id=eq.${actor.company}`;
    ensure(UUID.test(id), 'Fixture ID must be a fresh UUID.');
    ensure((await rest(actor, `${table}?select=id&id=eq.${id}`)).length === 0, 'Fixture ID collision; no existing record may be overwritten.');
    fixtures.push({ actor, table, id, filter: `${resource}&${markerField}=eq.${encodeURIComponent(markerValue)}` });
    const saved = one(await rest(actor, table, 'POST', { ...body, id, company_id: actor.company }));
    ensure(rowValid(saved, actor, id) && saved[markerField] === markerValue, 'Fixture creation did not confirm the exact generated identity.'); return saved;
  }
  async function patch(actor, table, row, changes) {
    const saved = one(await rest(actor, `${table}?id=eq.${row.id}&company_id=eq.${actor.company}`, 'PATCH', changes));
    ensure(rowValid(saved, actor, row.id), 'Fixture update did not confirm the exact scoped identity.'); return saved;
  }
  async function rpc(actor, name, body) { return rest(actor, `rpc/${name}`, 'POST', body); }
  async function denied(runRequest, label, allowEmpty = false) {
    try { const result = await runRequest(); ensure(allowEmpty && Array.isArray(result) && result.length === 0, `${label} unexpectedly succeeded.`); }
    catch (error) { if (!(error.status === 401 || error.status === 403 || error.status === 400 && ['42501', 'P0001'].includes(error.code))) throw error; }
    pass(label);
  }
  async function fixtureSet(actor) {
    const people = [];
    for (let index = 1; index <= 2; index++) people.push(await create(actor, 'people', { first_name: 'Fictional QA', last_name: `${run}-${index}`, employee_number: `${run}-${index}`, status: 'active', created_by: actor.user }, 'employee_number', `${run}-${index}`));
    const plan = await create(actor, 'training_plan', { training_topic: prefix, year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, planned_date: day, training_type: 'external', status: 'planned', trainer: 'Fictional QA trainer', training_provider: 'Fictional QA provider', location: 'Fictional QA room', duration_hours: 2, participant_ids: people.map(p => p.id), notes: prefix, created_by: actor.user }, 'training_topic', prefix);
    // Register this relationship before the RPC: timeout/partial confirmation may
    // still have committed, and exact plan/person filters remain cleanup-safe.
    fixtures.push({ actor, table: 'training_followup', id: plan.id, filter: `training_followup?company_id=eq.${actor.company}&plan_id=eq.${plan.id}&person_id=in.(${people.map(p => p.id).join(',')})` });
    return { people, plan };
  }
  try {
    settings = config(env); request = transport(options.fetch || global.fetch);
    const html = await request(`${settings.app}/`, { headers: { 'x-vercel-protection-bypass': settings.bypass }, text: true }, 'Preview shell');
    ensure(html.includes('name="auris-build"'), 'Preview shell does not identify an AURIS build.');
    const runtime = runtimeConfig(await request(`${settings.app}/api/runtime-config`, { headers: { 'x-vercel-protection-bypass': settings.bypass }, text: true }, 'Preview runtime'));
    ensure(runtime.environment === 'preview' && runtime.supabaseUrl?.replace(/\/$/, '') === settings.db, 'Preview must declare the exact approved staging database and preview environment.');
    pass('Preview runtime points to approved isolated staging', { read_only: true });
    primary = await actorFor(settings.accounts.primary, 'primary');
    pass('Dedicated active scoped manager identity', { read_only: true, role: primary.role });
    const { people, plan } = await fixtureSet(primary);
    const attendanceArgs = { p_plan_id: plan.id, p_people: people.map(p => p.id), p_date: day, p_trainer: null };
    const attendees = await rpc(primary, 'create_training_attendance', attendanceArgs);
    ensure(Array.isArray(attendees) && attendees.length === 2 && new Set(attendees.map(r => r.id)).size === 2 && attendees.every(r => UUID.test(r.id) && r.company_id === primary.company && r.plan_id === plan.id && people.some(p => p.id === r.person_id) && r.attendance_status === 'pending' && r.passed === null && r.evidence_review_status === 'pending' && r.training_topic === prefix && r.training_date === day && r.trainer === plan.trainer && r.provider_snapshot === plan.training_provider && r.location_snapshot === plan.location && Number(r.duration_hours) === 2), 'Attendance RPC did not retain exact session snapshots and pending defaults.');
    pass('Attendance RPC creates two exact linked pending learners');
    const retried = await rpc(primary, 'create_training_attendance', { ...attendanceArgs, p_date: expiry, p_trainer: 'Fictional changed retry' });
    ensure(Array.isArray(retried) && retried.length === 2 && retried.every(r => attendees.some(a => a.id === r.id) && r.training_date === day && r.trainer === plan.trainer), 'Attendance retry duplicated or overwrote learner records.');
    const persisted = await rest(primary, `training_followup?select=*&plan_id=eq.${plan.id}&company_id=eq.${primary.company}`);
    ensure(persisted.length === 2 && persisted.every(r => attendees.some(a => a.id === r.id)), 'Attendance readback contains duplicates or unexpected learners.');
    pass('Attendance repeated submission is idempotent and reloads exactly');
    let learner = attendees[0];
    await denied(() => rpc(primary, 'review_training_evidence', { p_id: learner.id, p_decision: 'reviewed', p_note: prefix }), 'Unassessed learner evidence review is rejected');
    learner = await patch(primary, 'training_followup', learner, { attendance_status: 'attended', passed: true, certificate: `${prefix} evidence A`, expiry_date: expiry });
    const reviewed = one(await rpc(primary, 'review_training_evidence', { p_id: learner.id, p_decision: 'reviewed', p_note: `${prefix} fictional evidence decision` }));
    ensure(rowValid(reviewed, primary, learner.id) && reviewed.evidence_review_status === 'reviewed' && reviewed.evidence_reviewed_by === primary.user && reviewed.evidence_reviewed_at && reviewed.evidence_review_note === `${prefix} fictional evidence decision`, 'Explicit evidence review did not persist its reviewer and note.');
    learner = await read(primary, 'training_followup', learner.id);
    ensure(learner?.attendance_status === 'attended' && learner.passed === true && learner.evidence_review_status === 'reviewed', 'Attendance/outcome/evidence decisions did not survive exact readback.');
    pass('Attendance, outcome and explicit evidence review persist separately');
    for (const table of ['competency_matrix', 'authorisations']) {
      ensure((await rest(primary, `${table}?select=id&person_id=eq.${learner.person_id}&company_id=eq.${primary.company}`)).length === 0, 'Evidence review unexpectedly created competency or work permission.');
    }
    pass('Reviewed course evidence does not create competency or work permission');
    learner = await patch(primary, 'training_followup', learner, { certificate: `${prefix} evidence B` });
    ensure(learner.evidence_review_status === 'pending' && learner.evidence_reviewed_by === null && learner.evidence_reviewed_at === null && learner.evidence_review_note === null, 'Changed evidence retained a previous review.');
    pass('Changing supporting evidence invalidates its previous review');
    const skill = await create(primary, 'competencies', { name: prefix, description: 'Disposable fictional assessment evidence check' }, 'name', prefix);
    const cellBody = { person_id: learner.person_id, competency_id: skill.id, current_level: 1, required_level: 2, supporting_training_id: learner.id, notes: prefix };
    await denied(() => create(primary, 'competency_matrix', cellBody, 'notes', prefix), 'Pending evidence cannot support a new competency decision');
    await rpc(primary, 'review_training_evidence', { p_id: learner.id, p_decision: 'reviewed', p_note: prefix });
    const cell = await create(primary, 'competency_matrix', cellBody, 'notes', prefix);
    ensure((await read(primary, 'competency_matrix', cell.id))?.supporting_training_id === learner.id, 'Explicit competency evidence link did not persist.');
    pass('An explicit competency decision can link current reviewed evidence');
    await patch(primary, 'training_followup', learner, { certificate: `${prefix} evidence C` });
    await denied(() => patch(primary, 'competency_matrix', cell, { current_level: 2 }), 'Changed unreviewed evidence cannot support an updated competency decision');
    ensure((await read(primary, 'competency_matrix', cell.id))?.current_level === 1, 'Rejected competency update changed the saved level.');
    const course = await create(primary, 'elearning_courses', { course_code: run, title: `${prefix} draft course`, status: 'draft', description: 'Disposable fictional course; no enrolments or deliveries.', learning_path: [], quiz_config: { enabled: false, questions: [] }, created_by: primary.user }, 'course_code', run);
    const courseChanged = await patch(primary, 'elearning_courses', course, { description: `${prefix} draft edit retained`, learning_path: [{ id: 'qa-note', sequence: 1, title: 'Fictional lesson metadata', description: 'No media or live instruction.' }] });
    const courseRead = await read(primary, 'elearning_courses', course.id);
    ensure(courseChanged.status === 'draft' && courseRead?.description === `${prefix} draft edit retained` && courseRead.learning_path?.[0]?.id === 'qa-note', 'Draft course edit did not survive reload.');
    pass('Draft course creation/edit/readback retains lesson metadata without publishing');
    const practical = await create(primary, 'learning_practical_assessments', { reference: run, candidate_id: learner.person_id, candidate_name: 'Fictional QA learner', course_id: course.id, course_title: course.title, competency_name: 'Fictional QA task', scope_text: 'Disposable simulated assessment only', assessor_name: 'Fictional QA assessor', assessor_scope_confirmed: false, status: 'scheduled', result: 'pending', criteria: [{ sequence: 1, observable_behaviour: 'Fictional observable check', outcome: 'pending' }], scheduled_at: `${day}T12:00:00Z`, created_by: primary.user }, 'reference', run);
    await patch(primary, 'learning_practical_assessments', practical, { status: 'in_progress', result: 'pending', assessor_comments: prefix });
    const practicalRead = await read(primary, 'learning_practical_assessments', practical.id);
    ensure(practicalRead?.status === 'in_progress' && practicalRead.result === 'pending' && practicalRead.criteria?.[0]?.outcome === 'pending' && practicalRead.assessor_scope_confirmed === false, 'Practical assessment edit did not preserve its independent pending decision.');
    ensure((await rest(primary, `authorisations?select=id&person_id=eq.${learner.person_id}&company_id=eq.${primary.company}`)).length === 0, 'Practical draft unexpectedly created work permission.');
    pass('Practical schedule/edit/readback remains pending without inferred permission');
    const anonymous = { headers: { apikey: settings.key, 'Content-Type': 'application/json' } };
    for (const [table, id] of [['training_plan', plan.id], ['training_followup', learner.id], ['elearning_courses', course.id], ['learning_practical_assessments', practical.id]]) await denied(() => rest(anonymous, `${table}?select=id&id=eq.${id}&company_id=eq.${primary.company}`), `Anonymous ${table} fixture read is denied`, true);
    await denied(() => rpc(anonymous, 'create_training_attendance', attendanceArgs), 'Anonymous attendance RPC is denied');
    await denied(() => rpc(anonymous, 'review_training_evidence', { p_id: learner.id, p_decision: 'reviewed', p_note: prefix }), 'Anonymous evidence-review RPC is denied');
    if (settings.accounts.restricted) {
      const restricted = await actorFor(settings.accounts.restricted, 'restricted');
      ensure(restricted.company === primary.company, 'Restricted test account must belong to the primary dedicated staging tenant.');
      await denied(() => rpc(restricted, 'create_training_attendance', attendanceArgs), 'Restricted-role attendance RPC is denied');
      await denied(() => rpc(restricted, 'review_training_evidence', { p_id: learner.id, p_decision: 'reviewed', p_note: prefix }), 'Restricted-role evidence review is denied');
      ensure((await read(primary, 'training_followup', learner.id))?.evidence_review_status === 'pending', 'Restricted operation changed the learner evidence decision.');
    } else limitation('Restricted-role authenticated writes: no pre-provisioned STAGING_RESTRICTED_TEST_EMAIL/PASSWORD supplied; no roles were altered.');
    if (settings.accounts.second) {
      const second = await actorFor(settings.accounts.second, 'second');
      ensure(second.company !== primary.company, 'Isolation test requires two distinct dedicated companies.');
      const foreign = await fixtureSet(second);
      ensure((await rest(primary, `training_plan?select=id&id=eq.${foreign.plan.id}&company_id=eq.${second.company}`)).length === 0, 'Primary identity can read a foreign tenant fixture.');
      ensure((await rest(second, `training_followup?select=id&id=eq.${learner.id}&company_id=eq.${primary.company}`)).length === 0, 'Second identity can read a foreign learner fixture.');
      await denied(() => rpc(primary, 'create_training_attendance', { ...attendanceArgs, p_plan_id: foreign.plan.id }), 'Cross-tenant attendance session is rejected');
      await denied(() => rpc(primary, 'create_training_attendance', { ...attendanceArgs, p_people: [foreign.people[0].id] }), 'Cross-tenant attendance learner is rejected');
      await denied(() => rpc(second, 'review_training_evidence', { p_id: learner.id, p_decision: 'reviewed', p_note: prefix }), 'Cross-tenant evidence-review RPC is rejected');
      pass('Two authenticated dedicated tenants isolate session and learner fixtures');
    } else limitation('Two-tenant authenticated isolation: bootstrap supplies one tenant; no pre-provisioned STAGING_SECOND_TEST_EMAIL/PASSWORD supplied.');
    limitation('Browser layout, focus, keyboard, reports, attachment preview, course publishing/playback, practical final decisions and work-authorisation issuance are outside this REST/RPC smoke.');
    if (args.includes('--require-two-tenant')) ensure(settings.accounts.second, 'Two-tenant acceptance was required but no second dedicated account was configured.');
    if (args.includes('--require-restricted-role')) ensure(settings.accounts.restricted, 'Restricted-role acceptance was required but no restricted account was configured.');
  } catch (error) { failure = error; report.error = safeFailure(error); }
  finally {
    report.cleanup.status = 'running';
    for (const fixture of fixtures.slice().reverse()) {
      try {
        await rest(fixture.actor, fixture.filter, 'DELETE');
        const remaining = await rest(fixture.actor, fixture.filter.replace('?', '?select=id&'));
        ensure(Array.isArray(remaining) && remaining.length === 0, 'Fixture remains after scoped cleanup.');
      } catch (_) { report.cleanup.remaining.push({ table: fixture.table, fixture_id: fixture.id }); }
    }
    report.cleanup.status = report.cleanup.remaining.length ? 'failed' : 'pass';
    if (report.cleanup.remaining.length) { failure ||= Error('Scoped fixture cleanup failed; use the recorded generated fixture IDs for manual staging cleanup.'); report.error ||= safeFailure(failure); }
    report.status = failure ? 'failed' : report.limitations.length ? 'passed_with_limitations' : 'passed';
    report.completed_at = new Date().toISOString(); report.fixture_run = run;
    if (file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n'); }
  }
  return report;
}
async function main() {
  const report = await verify({ args: process.argv.slice(2) });
  console.log(`Training staging smoke: ${report.status}; ${report.checks.length} checks passed; cleanup ${report.cleanup.status}; ${report.limitations.length} areas not tested.`);
  if (report.error) console.error(report.error);
  if (report.status === 'failed') process.exitCode = 1;
}
if (require.main === module) main().catch(() => { console.error('Training staging smoke could not complete or retain its report.'); process.exitCode = 1; });
module.exports = { verify, config, transport, runtimeConfig, reportFile };
