const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function deployedAssetRuntime(overrides = {}) {
  const source = read('scripts/verify-staging-acceptance.cjs');
  const helpersStart = source.indexOf('function deployedAssetUrl('), helpersEnd = source.indexOf('function reportPathFromArgs(', helpersStart);
  const start = source.indexOf('  const assetSources = new Map();'), end = source.indexOf('  const runtime = runtimeConfig(', start);
  assert.ok(helpersStart > 0 && helpersEnd > helpersStart && start > 0 && end > start);
  const requests = [], preview = new URL('https://review-preview.vercel.app/'), previewHeaders = { 'x-vercel-protection-bypass': 'fictional-preview-header' };
  const context = vm.createContext({ URL, preview, previewHeaders, appHtml: read('index.html'),
    deployedLazyAssetUrl: require('../scripts/deployed-lazy-asset.cjs').deployedLazyAssetUrl,
    fail: message => { throw Error(message); },
    responseText: async (value, options) => {
      const url = new URL(value);
      assert.equal(url.origin, preview.origin, 'The bypass header never leaves the selected preview');
      assert.equal(options.headers, previewHeaders);assert.equal(url.username + url.password + url.hash, '');
      assert.match(url.pathname, /^\/[a-z0-9-]+\.(?:js|css)$/);
      requests.push(url);const file = url.pathname.slice(1);return overrides[file] ?? read(file);
    }
  });
  vm.runInContext(source.slice(helpersStart, helpersEnd), context);
  return { requests, context, run: () => vm.runInContext(`(async function(){${source.slice(start, end)} return {assetSources,functionalViews};})()`, context) };
}

test('the actual staging asset phase accepts the current Action list and versioned lazy Legal workspace after its dependencies', async (t) => {
  const h = deployedAssetRuntime(), result = await h.run();
  assert.ok(result.assetSources.get('auris-action-list-workspace.js').includes("version:'1.1.0'"));
  const js = h.requests.filter(url => url.pathname === '/auris-legal-review-workspace.js'), css = h.requests.filter(url => url.pathname === '/auris-legal-review-workspace.css');
  assert.equal(js.length, 1);assert.equal(css.length, 1);assert.equal(js[0].searchParams.get('v'), '20260901-12');assert.equal(js[0].searchParams.has('action-legal-review-20261216-1'), true);assert.equal(css[0].search, '?v=20261216-1');
  const at = file => h.requests.findIndex(url => url.pathname === '/' + file);
  for (const dependency of ['auris-module-registry.js', 'auris-module-extraction.js']) assert.ok(at(dependency) >= 0 && at(dependency) < at('auris-legal-review-workspace.js'));
  assert.ok(at('auris-legal-review-workspace.js') < at('auris-legal-review-workspace.css'));
  assert.equal(result.functionalViews.length, 5);assert.equal(result.assetSources.size, 106);t.diagnostic(`${result.assetSources.size} unique deployed assets checked by the actual staging asset phase`);
  const stale = deployedAssetRuntime({ 'auris-action-list-workspace.js': read('auris-action-list-workspace.js').replace("version:'1.1.0'", "version:'1.0.0'") });
  await assert.rejects(stale.run(), /Master Action list workspace is missing its version:'1\.1\.0'/);
});

test('staging rejects missing or stale Legal lazy declarations before requesting helper code', async () => {
  const registry = read('auris-module-registry.js'), extraction = read('auris-module-extraction.js');
  const missing = registry.replace("'legal-assessment-viewer.js','auris-legal-review-workspace.js'", "'legal-assessment-viewer.js'");assert.notEqual(missing, registry);
  for (const [overrides, message] of [
    [{ 'auris-module-registry.js': missing }, /auris-legal-review-workspace\.js is not declared exactly once by legal extraction/],
    [{ 'auris-module-extraction.js': extraction.replaceAll('action-legal-review-20261216-1', 'action-legal-review-20261215-1') }, /missing its action-legal-review-20261216-1 release version/]
  ]) {
    const h = deployedAssetRuntime(overrides);await assert.rejects(h.run(), message);
    assert.equal(h.requests.filter(url => /auris-legal-review-workspace\.(?:js|css)$/.test(url.pathname)).length, 0, 'No undeclared, stale or local-source fallback');
  }
});

test('staging reads the Legal CSS from the deployed helper literal and blocks foreign, credentialed, stale or malformed assets', async () => {
  const helper = read('auris-legal-review-workspace.js'), cssLiteral = "link.href='/auris-legal-review-workspace.css?v=20261216-1'";assert.ok(helper.includes(cssLiteral));
  for (const [replacement, message] of [
    ["link.href='https://other.example/auris-legal-review-workspace.css?v=20261216-1'", /deployment origin and exact asset path/],
    ["link.href='https://user:secret@review-preview.vercel.app/auris-legal-review-workspace.css?v=20261216-1'", /deployment origin and exact asset path/],
    ["link.href='/auris-legal-review-workspace.css?v=20261215-1'", /missing its 20261216-1 release version/],
    ["link.href='/auris-legal-review-workspace.css?v=20261216-1#other'", /deployment origin and exact asset path/],
    ["link.href='/removed-workspace.css?v=20261216-1'", /Preview does not publish auris-legal-review-workspace\.css/]
  ]) {
    const h = deployedAssetRuntime({ 'auris-legal-review-workspace.js': helper.replace(cssLiteral, replacement) });await assert.rejects(h.run(), message);assert.equal(h.requests.filter(url => url.pathname === '/auris-legal-review-workspace.css').length, 0);
  }
  for (const [file, message] of [['auris-legal-review-workspace.js', /AurisLegalReviewWorkspace functional marker/], ['auris-legal-review-workspace.css', /#page-legal functional marker/]]) {
    const h = deployedAssetRuntime({ [file]: 'invalid'.repeat(30) });await assert.rejects(h.run(), message);
  }
  const h = deployedAssetRuntime({ 'auris-legal-review-workspace.js': helper + '\nglobalThis.__deployedHelperExecuted=true;throw Error("must not execute");' });await h.run();assert.equal(h.context.__deployedHelperExecuted, undefined, 'Fetched application JavaScript is parsed as text only');
});

test('permit reminder deployment requires readable tenant-scoped approval snapshots',()=>{
  const source=read('scripts/verify-staging-acceptance.cjs');
  assert.match(source,/20261013100000_permit_reference_approval_snapshot\.sql if missing/);
  assert.match(source,/permits\?select=id,company_id,linked_reference_snapshot&\$\{companyFilter\}&limit=1/);
});

test('administrator preview diagnostics distinguish setup prerequisites without logging response details', async()=>{
  const source=read('scripts/verify-staging-acceptance.cjs'),start=source.indexOf('async function responseText('),end=source.indexOf('async function jsonRequest(',start);
  for(const code of ['linking_setup_required','administration_setup_required','private-token-secret']){
    const context=vm.createContext({URL,AbortController,setTimeout,clearTimeout,fetch:async()=>({ok:false,status:503,statusText:'Service Unavailable',url:'https://preview.vercel.app/api/user-administration',text:async()=>JSON.stringify({code,error:'do-not-log-private-details'})})});
    vm.runInContext(source.slice(start,end),context);
    await assert.rejects(context.responseText('https://preview.vercel.app/api/user-administration'),error=>{
      assert.doesNotMatch(error.message,/private-token-secret|do-not-log-private-details/);
      if(code!=='private-token-secret')assert.ok(error.message.includes(code));
      return true;
    });
  }
});

test('People linking release verification previews only the authenticated isolated tenant account', () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  const preview = source.indexOf('const identityPreview =');
  assert.ok(preview > source.indexOf('Authenticated profile is not assigned to the dedicated staging tenant.'));
  const check = source.slice(preview, source.indexOf('const minutesId =', preview));
  assert.match(check, /new URL\('\/api\/user-administration', preview\)/);
  assert.match(check, /action: 'preview_user_person', user_id: profile.id/);
  assert.match(check, /identityPreview.preview !== true/);
  assert.match(check, /identityPreview.user_id !== profile.id/);
  assert.match(check, /read_only: true/);
  assert.doesNotMatch(check, /invite_user|create_user|link_user_person|onboard_person/);
});

test('staging acceptance rejects production and requires the approved staging project', () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  assert.match(source, /::error title=Staging acceptance failed::/);
  assert.match(source, /APPROVED_STAGING_REF = 'beoutmqttgfyyzndcdxu'/);
  assert.match(source, /PRODUCTION_REF = 'iarfxjhahzbhncsaohbg'/);
  assert.match(source, /Production application URLs are forbidden/);
  assert.match(source, /Expected a Preview deployment/);
});

test('staging acceptance authenticates without exposing credentials and verifies tenant scope', () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  assert.match(source, /auth\/v1\/token\?grant_type=password/);
  assert.match(source, /AURIS360 Staging Test/);
  assert.match(source, /Authorization: `Bearer \$\{auth\.access_token\}`/);
  assert.doesNotMatch(source, /console\.log\([^\n]*(password|access_token|anonKey)/i);
});

test('staging startup loads the authenticated profile through the owning-company foreign key', async () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  const start = source.indexOf('const profiles = await rest(');
  const end = source.indexOf('const minutesRpc =', start);
  assert.ok(start > 0 && end > start);
  const run = (profiles) => vm.runInNewContext(`(async () => { ${source.slice(start, end)} return company.name; })()`, {
    auth: { user: { id: 'staging-user' } },
    rest: async (resource) => {
      assert.equal(resource, 'profiles?id=eq.staging-user&select=*,companies:companies!profiles_company_id_fkey(*)');
      return profiles;
    },
    fail: (message) => { throw new Error(message); }
  });
  const company = { id: 'staging-company', name: 'AURIS360 Staging Test' };
  const profile = { id: 'staging-user', company_id: company.id, role: 'admin', status: 'active', companies: company };
  assert.equal(await run([profile]), company.name);
  await assert.rejects(run([{ ...profile, id: 'other-user' }]), /no usable application profile/);
  await assert.rejects(run([{ ...profile, status: 'inactive' }]), /profile is not active/);
  for (const companies of [null, [company], { ...company, id: 'other-company' }, { ...company, name: 'Another company' }]) {
    await assert.rejects(run([{ ...profile, companies }]), /not assigned to the dedicated staging tenant/);
  }
  assert.match(source, /requireMarkers\(coreSource, 'Workspace profile', \['companies:companies!profiles_company_id_fkey\(\*\)'\]\)/);
});

test('staging acceptance verifies atomic minutes RPC only after sign-in and exact staging tenant checks', () => {
  const source=read('scripts/verify-staging-acceptance.cjs');
  assert.match(source,/const \{ verifyMeetingsRpc \} = require\('\.\/verify-meetings-rpc\.cjs'\)/);
  assert.ok(source.indexOf('await verifyMeetingsRpc(')>source.indexOf("projectRef(runtime.supabaseUrl) !== APPROVED_STAGING_REF"));
  assert.ok(source.indexOf('await verifyMeetingsRpc(')>source.indexOf('const auth = await retryJsonRequest'));
  assert.ok(source.indexOf('await verifyMeetingsRpc(')>source.indexOf('Authenticated profile is not assigned to the dedicated staging tenant.'));
  assert.ok(source.indexOf('await verifyMeetingsRpc(')<source.indexOf('const minutesPayload ='));
  assert.match(source,/accessToken: auth\.access_token/);
  assert.match(source,/expectedProjectRef: APPROVED_STAGING_REF/);
  assert.match(source,/Atomic HSE minutes save RPC/);
});

test('atomic minutes functional acceptance uses one isolated Draft fixture, optimistic update token and exact tenant readback',()=>{
  const source=read('scripts/verify-staging-acceptance.cjs');
  assert.match(source,/minutesId = 'c2400000-0000-4000-8000-000000000001'/);
  assert.match(source,/QA Improvement 260910 minutes save fixture/);
  assert.match(source,/hse_meetings\?select=id,company_id,title,updated_at&id=eq\.\$\{encodeURIComponent\(minutesId\)\}&\$\{companyFilter\}&limit=2/);
  assert.match(source,/previousMinutes\.title !== minutesTitle/);assert.match(source,/!previousMinutes\.updated_at/);
  assert.match(source,/p_expected_updated_at: previousMinutes \? previousMinutes\.updated_at : null/);
  assert.match(source,/meeting_type: 'other', status: 'draft'/);assert.match(source,/T05:00:00\.000Z/);assert.match(source,/meeting_timezone: 'Asia\/Dubai'/);
  assert.match(source,/series_id: null/);assert.match(source,/agenda_items: \[\], recommendations: \[\]/);assert.match(source,/!matchesMinutes\(minutesReloaded\[0\]\)/);
  assert.match(source,/Atomic minutes draft save\/readback/);assert.doesNotMatch(source,/console\.(log|warn|error)\([^\n]*(minutesPayload|minutesSaved|headers|access_token|anonKey|password)/);
});

test('the synthetic 09:00 Dubai meeting uses the Dubai calendar date across UTC midnight boundaries',()=>{
  const source=read('scripts/verify-staging-acceptance.cjs'),assignment=source.match(/const minutesCalendarDate = [^\n]+;/)[0];
  for(const [instant,expected] of [['2026-10-20T19:30:00.000Z','2026-10-20'],['2026-10-20T21:30:00.000Z','2026-10-21']]){
    const CalendarDate=class extends Date{constructor(){super(instant);}};
    const day=vm.runInNewContext(assignment+'\nminutesCalendarDate;',{Intl,Date:CalendarDate});
    assert.equal(day,expected);assert.equal(new Date(day+'T05:00:00.000Z').toLocaleString('en-GB',{timeZone:'Asia/Dubai',hour:'2-digit',minute:'2-digit',hour12:false}),'09:00');
  }
});

test('staging authentication tolerates transient cold starts without masking credential failures', () => {
  const script = read('scripts/verify-staging-acceptance.cjs');
  assert.match(script, /retryableRequestError/);
  assert.match(script, /error\.name === 'AbortError'/);
  assert.match(script, /status === 429 \|\| status >= 500/);
  assert.match(script, /timeoutMs: 30000/);
  assert.match(script, /attempts: 3/);
});

test('staging acceptance verifies governed KPI workflow UI and persistence dependencies', () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  assert.match(source, /Governed KPI workflow controls/);
  assert.match(source, /version:'1\.1\.2'/);
  assert.match(source, /kpi-workflow\.js/);
  assert.match(source, /workflow_policy_versions\?select=id,module_key,status,version,revision/);
  assert.match(source, /approval_requests\?select=id,module_name,source_record_id,source_page,source_adapter_key,from_state,to_state,status,revision/);
});

test('four previously blank modules verify deployed render and controlled empty-state contracts', () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  for (const table of ['events', 'kpi_monthly_data', 'engagement_configuration_versions', 'documents']) {
    assert.match(source, new RegExp(`${table}\\?select=id`));
  }
  for (const asset of ['auris-module-registry.js', 'auris-platform-services.js', 'auris-module-runtime.js', 'auris-application-lifecycle.js', 'auris-application-lifecycle-persistence.js', 'auris-command-centre.js', 'auris-view-engine.js', 'auris-record-workspace.js', 'auris-reporting-engine.js', 'auris-dashboard-designer.js', 'auris-automation-engine.js', 'auris-automation-centre.js', 'auris-integration-engine.js', 'auris-integration-centre.js', 'auris-module-layout.js', 'auris-workflow-service.js', 'auris-approval-centre.js', 'auris-priority-module-adapters.js', 'auris-applications-admin.js', 'auris-workflow-studio.js', 'auris-core.js', 'kpi-module-upgrade.js', 'safety-engagement.js', 'document-control-upgrade.js']) {
    assert.match(source, new RegExp(asset.replace(/\./g, '\\\.')));
  }
  assert.match(source, /Integration engine[\s\S]*version:'1\.5\.0'[\s\S]*genericMappedRows:genericMappedRows/);
  for (const marker of ['No open incidents', 'No KPI data is available.', 'No engagement results for', 'No documents']) {
    assert.match(source, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(source, /presentation_state: rows\.length \? 'populated' : 'controlled_empty'/);
});

test('deployed module navigation is verified through the canonical registry', () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  for (const marker of ["key:'executive'", "loader:'loadExecutive'", "key:'kpi'", "loader:'kpiLoadAll'", "key:'engagement'", "loader:'loadSafetyEngagement'", "key:'documents'", "loader:'loadDocs'"]) {
    assert.match(source, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(source, /function moduleLoaderFor\(pageKey\)/);
  for(const marker of ['pageLoader=navigationTicket?.reuse?function(){}:moduleLoaderFor(name)','reuseView:!!navigationTicket?.reuse']){
    assert.ok(source.includes(marker),'staging checks the retained-view loader contract');
    assert.ok(read('auris-core.js').includes(marker),'the checked-in core satisfies the actual deployed navigation marker');
  }
  assert.doesNotMatch(source, /executive:loadExecutive/);
  for (const marker of ['activate:activate', 'readiness:readiness', "'auris:module-'+phase"]) assert.match(source, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('staging acceptance safely proves tenant-scoped write persistence', () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  assert.match(source, /method: 'PATCH'/);
  assert.match(source, /sites\?id=eq\.\$\{encodeURIComponent\(site\.id\)\}&\$\{companyFilter\}/);
  assert.match(source, /\{ name: site\.name \}/);
  assert.match(source, /same-value site PATCH/);
  const persistenceProbe = source.match(/const restWrite[\s\S]*?const profiles/);
  assert.ok(persistenceProbe, 'tenant write helper must remain identifiable');
  assert.doesNotMatch(persistenceProbe[0], /method:\s*'(POST|PUT|DELETE)'/);
});

test('staging acceptance verifies the governed KPI migration without requiring schema-document access', () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  assert.match(source, /kpis_v2\?select=id,description,data_provider,data_source,reviewer,approver,approval_status,lifecycle_revision,lifecycle_reason,submitted_by,submitted_at,verified_by,verified_at,approved_by,approved_at,locked_by,locked_at/);
  assert.match(source, /kpi_indicators\?select=id,source_mode,source_metric,source_revision/);
  assert.doesNotMatch(source, /application\/openapi\+json/);
  assert.doesNotMatch(source, /PostgREST schema verification/);
});

test('successful Preview deployments trigger the governed acceptance workflow', () => {
  const workflow = read('.github/workflows/staging-acceptance.yml');
  assert.match(workflow, /deployment_status:/);
  assert.match(workflow, /deployment\.environment != 'Production'/);
  assert.match(workflow, /environment: staging/);
  for (const secret of ['STAGING_SUPABASE_URL', 'STAGING_SUPABASE_ANON_KEY', 'STAGING_TEST_EMAIL', 'STAGING_TEST_PASSWORD']) {
    assert.match(workflow, new RegExp(`secrets\\.${secret}`));
  }
  assert.match(workflow, /upload-artifact@v4/);
});

test('staging acceptance serializes the shared tenant job without changing per-deployment duplicate handling',()=>{
  const workflow=read('.github/workflows/staging-acceptance.yml');
  assert.match(workflow,/^concurrency:\r?\n  group: staging-acceptance-\$\{\{ github\.event\.deployment\.id \|\| github\.run_id \}\}\r?\n  cancel-in-progress: true/m);
  const jobConcurrency=workflow.match(/^    concurrency:\r?\n      group: ([^\r\n]+)\r?\n      cancel-in-progress: (true|false)/m);
  assert.ok(jobConcurrency,'The verify job must serialize writes to the shared staging tenant');
  assert.equal(jobConcurrency[1],'staging-acceptance-beoutmqttgfyyzndcdxu-tenant-persistence');assert.equal(jobConcurrency[2],'false');
  assert.doesNotMatch(jobConcurrency[1],/\$\{\{|deployment|run_id|sha/,'Every deployment must use the same tenant lock');
  assert.ok(workflow.indexOf(jobConcurrency[0])>workflow.indexOf('  verify:'));assert.ok(workflow.indexOf(jobConcurrency[0])<workflow.indexOf('    steps:'));
});

test('protected Vercel previews use the automation bypass without exposing it in the URL', () => {
  const source = read('scripts/verify-staging-acceptance.cjs');
  const workflow = read('.github/workflows/staging-acceptance.yml');
  assert.match(workflow, /secrets\.VERCEL_AUTOMATION_BYPASS_SECRET/);
  assert.match(source, /required\('VERCEL_AUTOMATION_BYPASS_SECRET'\)/);
  assert.match(source, /'x-vercel-protection-bypass': vercelBypassSecret/);
  assert.doesNotMatch(source, /x-vercel-protection-bypass=/);
});

function completionRuntime(options={}){
  const source=read('scripts/verify-staging-acceptance.cjs'),start=source.indexOf('  async function completionProbe('),end=source.indexOf("  await completionProbe('toolbox_talks'",start);assert.ok(start>0&&end>start);
  const library=vm.createContext({});vm.runInContext(read('auris-risk-library.js'),library);const matrix=structuredClone(library.AurisRiskLibrary.defaultMatrix()),requests=[],reads=[],checks=[],state={};
  const profile={id:'fictional-staging-actor',company_id:'fictional-staging-company'},headers={Authorization:'Bearer fictional-staging-token'};
  const c={profile,headers,companyFilter:'company_id=eq.'+profile.company_id,base:'https://beoutmqttgfyyzndcdxu.supabase.co',checks,require,fail:message=>{throw Error(message);},
    rest:async resource=>{reads.push(resource);if(reads.length===1)return options.found||[];return options.readback||[{id:options.found?.[0]?.id||'server-fixture-id',company_id:profile.company_id,[state.field]:state.value}];},
    jsonRequest:async(url,request)=>{requests.push({url,request});if(options.error)throw Error(options.error);if(Object.prototype.hasOwnProperty.call(options,'response'))return options.response;const record={id:options.found?.[0]?.id||'server-fixture-id',company_id:profile.company_id,title:state.title,status:'draft',updated_at:'2026-12-10T15:00:00Z',...options.record};return url.includes('/rpc/')?(options.wrapped?[{command:'save',record}]:{command:'save',record}):[record];}};
  vm.createContext(c);vm.runInContext(source.slice(start,end),c);
  return {profile,headers,requests,reads,checks,matrix,run:async(table='risk_assessments',title='QA Improvement 260910 matrix snapshot fixture',field='risk_matrix_snapshot',value=matrix,extra={ra_type:'task',ra_type_v2:'task'})=>{Object.assign(state,{table,title,field,value});return c.completionProbe(table,title,field,value,extra);}};
}

test('risk completion probes authenticate one Draft save RPC and read back the exact matrix fixture',async()=>{
  for(const found of [[],[{id:'existing-risk-fixture',updated_at:'2026-12-10T14:00:00Z'}],[{id:'legacy-risk-fixture',updated_at:null}]]){
    const h=completionRuntime({found,wrapped:!found.length});await h.run();assert.equal(h.requests.length,1);const {url,request}=h.requests[0],args=JSON.parse(request.body);assert.ok(url.endsWith('/rest/v1/rpc/risk_assessment_command'));assert.equal(request.method,'POST');assert.equal(request.headers.Authorization,h.headers.Authorization);assert.equal(args.p_command,'save');assert.equal(args.p_table,'risk_assessments');assert.equal(args.p_company_id,h.profile.company_id);assert.equal(args.p_id,found[0]?.id||null);assert.equal(args.p_expected_updated_at,found.length?found[0].updated_at:null);assert.equal(args.p_body.company_id,h.profile.company_id);assert.equal(args.p_body.title,'QA Improvement 260910 matrix snapshot fixture');assert.equal(args.p_body.status,undefined);assert.deepEqual(args.p_body.risk_matrix_snapshot,h.matrix);assert.match(h.reads[0],/select=id,updated_at&company_id=eq.fictional-staging-company&title=eq.QA%20Improvement/);assert.ok(h.reads[1].includes('id=eq.'+(found[0]?.id||'server-fixture-id')+'&company_id=eq.'+h.profile.company_id));assert.match(h.checks[0].operation,/risk_assessment_command save/);
  }
  const scoped=completionRuntime();await scoped.run('risk_assessments','QA Improvement 260910 matrix snapshot fixture','risk_matrix_snapshot',scoped.matrix,{company_id:'other-company',title:'Other record',status:'active'});const payload=JSON.parse(scoped.requests[0].request.body).p_body;assert.equal(payload.company_id,scoped.profile.company_id);assert.equal(payload.title,'QA Improvement 260910 matrix snapshot fixture');assert.equal(payload.status,undefined);
});

test('risk completion probes refuse ambiguous fixtures, missing tokens and nonfixture titles before writes',async()=>{
  for(const found of [[{id:'one',updated_at:null},{id:'two',updated_at:null}],[{id:'missing-token'}],[{id:'missing-id',updated_at:undefined}]]){const h=completionRuntime({found});await assert.rejects(h.run(),/Ambiguous|missing its exact update token/);assert.equal(h.requests.length,0);}
  const h=completionRuntime();await assert.rejects(h.run('risk_assessments','Existing business assessment'),/exact synthetic/);assert.equal(h.reads.length,0);assert.equal(h.requests.length,0);
});

test('risk RPC transport failures never fall back to a direct source write',async()=>{
  const h=completionRuntime({error:'Synthetic RPC unavailable'});await assert.rejects(h.run(),/Synthetic RPC unavailable/);assert.equal(h.requests.length,1);assert.equal(h.reads.length,1);assert.ok(h.requests[0].url.includes('/rpc/risk_assessment_command'));assert.equal(h.checks.length,0);
});

test('risk RPC confirmation rejects wrong identities, companies, commands and non-Draft lifecycle states',async()=>{
  for(const record of [{id:'other-id'},{company_id:'other-company'},{title:'Business record'},{status:'active'},{updated_at:null}]){const h=completionRuntime({found:[{id:'fixture',updated_at:null}],record});await assert.rejects(h.run(),/did not confirm the exact synthetic Draft fixture/);assert.equal(h.reads.length,1);assert.equal(h.checks.length,0);}
  for(const response of [null,{command:'approve',record:{id:'fixture'}},[{command:'save'},{command:'save'}]]){const h=completionRuntime({response});await assert.rejects(h.run(),/did not confirm/);assert.equal(h.checks.length,0);}
});

test('risk readback must match the fixture identity and the stored matrix before reporting success',async()=>{
  for(const readback of [[],[{id:'other',company_id:'fictional-staging-company'}],[{id:'server-fixture-id',company_id:'other-company'}]]){const h=completionRuntime({readback});await assert.rejects(h.run(),/readback returned a different fixture/);assert.equal(h.checks.length,0);}
  const h=completionRuntime({readback:[{id:'server-fixture-id',company_id:'fictional-staging-company',risk_matrix_snapshot:{}}]});await assert.rejects(h.run(),/did not survive reload/);assert.equal(h.checks.length,0);
});

test('document and toolbox completion probes retain their existing scoped POST/PATCH behavior',async()=>{
  for(const [table,title,field,value] of [['documents','QA Improvement 260910 matrix fixture','template_definition',{kind:'matrix'}],['toolbox_talks','QA Improvement 260910 attendance fixture','attendance_photo',{data:'fictional-photo'}]])for(const found of [[],[{id:'existing-fixture'}]]){const h=completionRuntime({found});await h.run(table,title,field,value,{});assert.equal(h.requests.length,1);assert.ok(!h.requests[0].url.includes('/rpc/'));assert.equal(h.requests[0].request.method,found.length?'PATCH':'POST');assert.equal(h.requests[0].request.headers.Prefer,'return=representation');assert.equal(JSON.parse(h.requests[0].request.body).status,'draft');assert.ok(h.reads[0].includes('?select=id&'));assert.equal(h.checks.length,1);}
});
