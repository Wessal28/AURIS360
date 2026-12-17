const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const core = fs.readFileSync(path.join(__dirname, '..', 'auris-core.js'), 'utf8');
function between(start, end) {
  const a = core.indexOf(start), b = core.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'Missing authentication boundary: ' + start);
  return core.slice(a, b);
}
const source = [
  between('// -- Auth state', 'async function authLoadCompanyDropdown'),
  between('async function loadProf(', 'function pwChangeShow('),
].join('\n');

const userId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const companyId = '33333333-3333-4333-8333-333333333333';
const user = {id: userId, email: 'workspace-user@example.test'};
const company = {id: companyId, name: 'Fictional Engineering'};
const profile = {id: userId, company_id: companyId, companies: company, role: 'admin', status: 'active', full_name: 'Fictional User', email: user.email};
function session(overrides = {}) {
  return {access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_at: Date.now()/1000 + 3600, ...overrides};
}

function harness(stored = session({user_id: userId})) {
  // The workspace tests isolate the session-transport boundary. Cookie
  // establishment, legacy migration and token races have their own behavior tests.
  let secureStored = stored;
  const nodes = new Map(), storage = new Map(), paints = [], calls = [], timers = [], requests = [];
  let profileRead = async () => [profile], authUserRead = async () => user, reloads = 0;
  function element(id) {
    const classes = new Set(), attrs = new Map();
    return {
      id, value: '', textContent: '', innerHTML: '', dataset: {}, style: {}, hidden: false, disabled: false,
      classList: {
        add(...names) { for (const name of names) { classes.add(name); if (id === 'app' && /auris-display-(?:block|flex)/.test(name)) paints.push('workspace'); } },
        remove(...names) { for (const name of names) classes.delete(name); },
        contains(name) { return classes.has(name); },
        toggle(name, force) { const enabled = force ?? !classes.has(name); if (enabled) classes.add(name); else classes.delete(name); return enabled; },
      },
      setAttribute(key, value) { attrs.set(key, String(value)); }, getAttribute: key => attrs.get(key), removeAttribute: key => attrs.delete(key),
      addEventListener() {}, appendChild() {}, insertAdjacentElement() {}, querySelector() { return null; }, focus() {},
    };
  }
  function node(id) { if (!nodes.has(id)) nodes.set(id, element(id)); return nodes.get(id); }
  if (stored) storage.set('auris360_session', JSON.stringify(stored));
  node('app').classList.add('auris-display-none');
  node('login-email').value = user.email;
  node('login-pw').value = 'fictional-password';
  node('sb-user').textContent = '-';
  node('sb-role').textContent = '-';
  node('sb-company').textContent = 'AURIS360';
  const c = {
    tok: null, prof: null, co: null, rolePreview: null, people: [], sephsCompanyContext: null, saCompanyList: [],
    AURIS_RUNTIME_CONFIG_READY: true, SB: 'https://auth.fixture.test', KEY: 'fixture-public-key',
    URL, URLSearchParams, Date, atob, AbortController, navigator: {},
    console: {error() {}, warn() {}, log() {}},
    location: {pathname: '/', search: '', hash: '', reload() { reloads++; }}, history: {replaceState() {}},
    document: {getElementById: node, createElement: element, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: element('body')},
    addEventListener() {},
    localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key)},
    AurisSecureSession: {get:()=>secureStored,save:value=>{secureStored=value;return value;},clear:()=>{secureStored=null;},restore:async()=>secureStored},
    AurisAccountSecurity: {ensure:async value=>value},
    setTimeout(fn, delay) { const timer = {fn, delay, cleared: false}; timers.push(timer); return timer; },
    clearTimeout(timer) { if (timer) timer.cleared = true; },
    fetch: async (url, options = {}) => {
      const pathname = new URL(url).pathname;
      requests.push({pathname, method: options.method || 'GET', authorized: options.headers?.Authorization === 'Bearer fixture-access'});
      assert.equal(pathname, '/auth/v1/user', 'Only legacy identity verification may call Auth in this test');
      const response = await authUserRead();
      if (response && response.ok === false) return response;
      return {ok: true, status: 200, json: async () => response};
    },
    authQ: async () => session({user}),
    authLoadCompanyDropdown() {},
    api: async (route, opts = {}) => {
      const url = new URL(route, 'https://db.fixture.test');
      calls.push({route: url.pathname, id: url.searchParams.get('id'), method: opts.m || 'GET'});
      if (url.pathname === '/profiles' && (!opts.m || opts.m === 'GET')) {
        if (url.searchParams.get('select') !== '*,companies:companies!profiles_company_id_fkey(*)') {
          throw Object.assign(new Error('The profiles–companies relationship is ambiguous without the owning-company foreign key'), {code: 'PGRST201'});
        }
        return profileRead(url, opts);
      }
      return [];
    },
    loadRolloutRuntimeConfig: async () => {},
    applyRoles() { calls.push('roles'); },
    sidebarApplyState() {}, sidebarGetState() {}, devModeUpdateUI() {},
    isPersonalDashRole: () => false, isSA: () => false, activeRole: () => c.prof?.role || 'employee',
    ccid: () => c.prof?.company_id,
    Brand: {loadFromCompany() {}, reset() {}}, sidebarApplyCompanyLogo() {}, myProfileRenderAvatar() {}, myProfileOpenDialog() {},
    dashRouteView() {}, dashRenderControlCentre() {}, saCompanyInit: async () => {}, workflowHydrateTenant: async () => {},
    loadPeopleCache: async () => {}, loadLocationSitesCache: async () => {}, loadDash: async () => { calls.push('dashboard'); },
    genDashAI() {}, auditLogEvent() {}, deepLinkScheduleResume() {}, wsFinishWindowLoading() {},
  };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(source, c, {filename: 'auris-core.js (authentication)'});
  return {
    c, node, paints, calls, requests, timers,
    readProfile(fn) { profileRead = fn; }, readAuthUser(fn) { authUserRead = fn; },
    stored: () => secureStored, reloads: () => reloads,
  };
}
function profileReads(h) { return h.calls.filter(call => call?.route === '/profiles' && call.method === 'GET'); }
function assertRecovery(h) {
  assert.deepEqual(h.paints, [], 'The unverified workspace must never be exposed, even briefly');
  assert.equal(h.node('app').classList.contains('auris-display-none'), true);
  assert.equal(h.node('login-screen').classList.contains('auris-display-flex'), true);
  assert.match(h.node('login-err').textContent, /profile|account|workspace|connection|sign in|session/i);
  assert.equal(h.node('login-panels').inert, false, 'Sign-in or recovery controls must be available');
  assert.equal(h.calls.includes('roles'), false);
  assert.equal(h.calls.includes('dashboard'), false);
  assert.equal(h.calls.some(call => call?.method && call.method !== 'GET'), false);
  assert.equal(h.c.prof, null);
  assert.equal(h.reloads(), 0);
}

for (const [label, result] of [
  ['a missing record', []],
  ['a mismatched identity', [{...profile, id: otherId}]],
  ['an inactive account', [{...profile, status: 'inactive'}]],
  ['a suspended account', [{...profile, status: 'suspended'}]],
]) {
  test('loadProf rejects '+label+' without publishing account data', async () => {
    const h = harness();
    h.readProfile(async () => result);
    await assert.rejects(h.c.loadProf(userId), /profile|account|access/i);
    assert.equal(h.c.prof, null);
    assert.equal(h.c.co, null);
    assert.equal(h.node('sb-user').textContent, '-');
  });
}

test('a stored ID is never accepted with a mismatching returned profile', async () => {
  const h = harness(session({user_id: otherId}));
  h.readProfile(async () => [profile]);
  await h.c.authInitSession();
  assertRecovery(h);
  assert.deepEqual(profileReads(h).map(call => call.id), ['eq.' + otherId]);
  assert.equal(h.stored()?.user_id, otherId);
});

test('an existing signed-in profile can still reload itself without an explicit ID', async () => {
  const h = harness();
  h.c.prof = {...profile, full_name: 'Previous name'};
  await h.c.loadProf();
  assert.deepEqual(profileReads(h).map(call => call.id), ['eq.' + userId]);
  assert.equal(h.c.prof.full_name, profile.full_name);
});

for (const entry of ['stored', 'fresh']) {
  test(entry+' authentication keeps the workspace hidden until profile verification completes', async () => {
    const h = harness(entry === 'fresh' ? null : undefined);
    let releaseProfile, enterProfile;
    const requested = new Promise(resolve => { enterProfile = resolve; });
    h.readProfile(() => { enterProfile(); return new Promise(resolve => { releaseProfile = resolve; }); });
    const start = entry === 'fresh' ? h.c.doLogin() : h.c.authInitSession();
    await Promise.race([requested, start]);
    assert.equal(typeof releaseProfile, 'function');
    assert.deepEqual(h.paints, []);
    assert.equal(h.calls.includes('dashboard'), false);
    assert.equal(h.calls.some(call => call?.method && call.method !== 'GET'), false);
    releaseProfile([profile]);
    await start;
    assert.deepEqual(h.paints, ['workspace']);
    assert.equal(h.c.prof?.id, userId);
    assert.equal(h.c.co?.id, companyId);
    assert.equal(h.node('sb-user').textContent, profile.full_name);
    assert.equal(h.node('sb-company').textContent, company.name);
    assert.equal(h.node('sb-role-select').value, profile.role, 'The verified profile supplies the sidebar role');
    assert.equal(typeof h.c.sbInitRoleSelect, 'undefined', 'Startup must not depend on a nonexistent role helper');
    assert.equal(h.calls.filter(call => call === 'dashboard').length, 1);
    assert.equal(profileReads(h).length, 1);
  });

  test(entry+' authentication recovers from a profile API failure without opening the shell', async () => {
    const h = harness(entry === 'fresh' ? null : undefined);
    h.readProfile(async () => { throw Error('Fictional connection failure'); });
    if (entry === 'fresh') await h.c.doLogin(); else await h.c.authInitSession();
    assertRecovery(h);
    assert.equal(profileReads(h).length, 1);
    assert.equal(h.stored()?.access_token, 'fixture-access', 'Transient profile failure must preserve the stored token');
    assert.equal(h.node('auth-retry-workspace').classList.contains('auris-display-block'), true, 'Retry Workspace must remain visible for a retained session');
    assert.equal(h.timers.some(timer => !timer.cleared && timer.delay === 12000), false, 'Loading indicator must not continue after recovery');
    h.readProfile(async () => [profile]);
    await h.c.authInitSession();
    assert.deepEqual(h.paints, ['workspace']);
    assert.equal(h.c.prof?.id, userId);
    assert.equal(profileReads(h).length, 2, 'An explicit retry should perform a fresh profile read');
    assert.equal(h.calls.filter(call => call === 'dashboard').length, 1);
  });
}

test('an old stored session without a usable user ID resolves identity through Auth before reading its profile', async () => {
  const h = harness(session({user: null}));
  await h.c.authInitSession();
  assert.deepEqual(h.requests, [{pathname: '/auth/v1/user', method: 'GET', authorized: true}]);
  assert.deepEqual(profileReads(h).map(call => call.id), ['eq.' + userId]);
  assert.equal(h.stored()?.user_id, userId, 'Successful verification repairs the legacy session record');
  assert.equal(h.c.prof?.id, userId);
  assert.deepEqual(h.paints, ['workspace']);
});

test('failed verification of an old session leaves the shell hidden and does not query an undefined profile', async () => {
  const h = harness(session({user: null}));
  h.readAuthUser(async () => { throw Error('Fictional Auth connection failure'); });
  await h.c.authInitSession();
  assertRecovery(h);
  assert.equal(profileReads(h).length, 0);
  assert.equal(h.requests.length, 1);
  assert.equal(h.stored()?.access_token, 'fixture-access');
});

test('an invite verifies the Auth identity and exact active profile before flagging password setup or opening the workspace', async () => {
  for (const status of ['active', 'inactive']) {
    const h = harness(null), order = [];
    h.c.location.hash = '#type=invite&access_token=fixture-access&refresh_token=fixture-refresh';
    h.readAuthUser(async () => { order.push('verified Auth user'); return user; });
    h.readProfile(async url => {
      assert.equal(url.searchParams.get('id'), 'eq.' + userId);
      order.push('exact profile');
      return [{...profile, status}];
    });
    const api = h.c.api;
    h.c.api = async (route, opts) => {
      if (opts?.m === 'PATCH' && opts.b?.must_change_password === true) {
        assert.equal(new URL(route, 'https://db.fixture.test').searchParams.get('id'), 'eq.' + userId);
        assert.deepEqual(h.paints, [], 'The workspace remains hidden while password setup is flagged');
        order.push('password setup flag');
      }
      return api(route, opts);
    };
    await h.c.authInitSession();
    assert.deepEqual(h.requests, [{pathname: '/auth/v1/user', method: 'GET', authorized: true}]);
    if (status === 'inactive') {
      assertRecovery(h);
      assert.deepEqual(order, ['verified Auth user', 'exact profile']);
    } else {
      assert.deepEqual(order, ['verified Auth user', 'exact profile', 'password setup flag']);
      assert.deepEqual(h.paints, ['workspace']);
      assert.equal(h.c.prof?.id, userId);
      assert.equal(h.c.prof?.must_change_password, true);
      assert.equal(h.stored()?.user_id, userId);
    }
  }
});

test('a stalled profile request aborts and leaves recovery available without a retry loop', async () => {
  const h = harness();
  let requested, signal;
  const profileRequested = new Promise(resolve => { requested = resolve; });
  h.readProfile((_url, options) => {
    signal = options.signal;
    requested();
    return new Promise((_resolve, reject) => {
      if (signal) signal.addEventListener('abort', () => reject(Object.assign(Error('Request aborted'), {name: 'AbortError'})), {once: true});
    });
  });
  const start = h.c.authInitSession();
  await Promise.race([profileRequested, start]);
  assert.ok(signal, 'The profile read must be abortable');
  const deadline = h.timers.find(timer => !timer.cleared && timer.delay === 15000);
  assert.ok(deadline, 'A bounded profile load should have a deadline');
  deadline.fn();
  await start;
  assert.equal(signal.aborted, true);
  assertRecovery(h);
  assert.equal(profileReads(h).length, 1);
  assert.equal(h.stored()?.user_id, userId);
  assert.equal(h.timers.some(timer => timer !== deadline && !timer.cleared && timer.delay <= 15000), false);
});

test('a refreshed session returned in the stored shape still opens the exact verified profile', async () => {
  const h = harness(session({expires_at: 1, user_id: userId}));
  h.c.authRefreshSession = async () => session({user_id: userId});
  await h.c.authInitSession();
  assert.deepEqual(h.paints, ['workspace']);
  assert.deepEqual(profileReads(h).map(call => call.id), ['eq.' + userId]);
  assert.equal(h.c.prof?.id, userId);
  assert.equal(h.calls.filter(call => call === 'dashboard').length, 1);
});

test('an expired session without a refresh token returns to usable sign-in controls', async () => {
  const h = harness(session({expires_at: 1, refresh_token: null, user_id: userId}));
  await h.c.authInitSession();
  assertRecovery(h);
  assert.equal(h.stored(), null);
  assert.equal(h.node('auth-retry-workspace').classList.contains('auris-display-block'), false);
  assert.equal(profileReads(h).length, 0);
});
function callbackHarness(){
  const h=harness(null),requests=[],replaced=[],original=h.c.fetch;
  h.readProfile(async()=>[{...profile,must_change_password:false}]);
  h.c.history.replaceState=(_state,_title,path)=>replaced.push(path);
  h.c.fetch=async(url,options={})=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/auth/v1/verify'||parsed.pathname==='/auth/v1/token'){
      requests.push({path:parsed.pathname,body:JSON.parse(options.body),query:parsed.search});
      return {ok:true,status:200,json:async()=>session()};
    }
    return original(url,options);
  };
  return {...h,callbackRequests:requests,replaced};
}
test('token-hash invitations complete verified password setup, signup opens normally and recovery stays on password entry',async()=>{
  for(const type of ['invite','signup','recovery']){
    const h=callbackHarness();h.c.location.search='?token_hash=fixture-hash&type='+type;
    await h.c.authInitSession();assert.deepEqual(h.callbackRequests[0].body,{token_hash:'fixture-hash',type});assert.deepEqual(h.replaced,['/']);
    if(type==='recovery'){
      assert.equal(h.node('panel-update-pw').classList.contains('auris-display-block'),true);assert.equal(profileReads(h).length,0);assert.deepEqual(h.paints,[]);
    }else{
      assert.deepEqual(h.paints,['workspace']);assert.equal(h.c.prof.id,userId);assert.equal(h.c.prof.must_change_password,type==='invite');
    }
  }
});
test('PKCE rejects missing or invalid local verifiers before sending a provider exchange',async()=>{
  for(const verifier of [null,'short',JSON.stringify({code_verifier:'v'.repeat(64)})]){
    const h=callbackHarness();h.c.location.search='?code=fixture-code&type=recovery';
    if(verifier)h.c.localStorage.setItem('sb-auth-auth-token-code-verifier',verifier);
    await h.c.authInitSession();assert.equal(h.callbackRequests.length,0);assert.equal(profileReads(h).length,0);assert.match(h.node('login-err').textContent,/browser|new link/i);assert.deepEqual(h.paints,[]);
  }
});
test('standard auth-js PKCE verifier migrates once and preserves recovery versus invitation behavior',async()=>{
  for(const type of ['recovery','invite']){
    const h=callbackHarness(),verifier='v'.repeat(64),storageKey='sb-auth-auth-token-code-verifier';
    h.c.location.search='?code=fixture-code'+(type==='invite'?'&type=invite':'');h.c.localStorage.setItem(storageKey,JSON.stringify(verifier+(type==='recovery'?'/PASSWORD_RECOVERY':'')));
    await h.c.authInitSession();assert.deepEqual(h.callbackRequests[0].body,{auth_code:'fixture-code',code_verifier:verifier});assert.equal(h.c.localStorage.getItem(storageKey),null);
    if(type==='recovery'){assert.equal(h.node('panel-update-pw').classList.contains('auris-display-block'),true);assert.equal(profileReads(h).length,0);}
    else{assert.deepEqual(h.paints,['workspace']);assert.equal(h.c.prof.must_change_password,true);}
  }
});
test('callback cookie establishment failure returns to usable sign-in and never rejects startup unhandled',async()=>{
  for(const variant of ['hash','token_hash','pkce']){
    const h=callbackHarness();h.c.AurisSecureSession.save=async()=>{throw Error('Synthetic cookie outage');};
    if(variant==='hash')h.c.location.hash='#type=invite&access_token=fixture-access&refresh_token=fixture-refresh';
    else if(variant==='token_hash')h.c.location.search='?token_hash=fixture-hash&type=invite';
    else{h.c.location.search='?code=fixture-code';h.c.localStorage.setItem('sb-auth-auth-token-code-verifier',JSON.stringify('v'.repeat(64)));}
    await assert.doesNotReject(h.c.authInitSession());assert.deepEqual(h.paints,[]);assert.equal(profileReads(h).length,0);assert.match(h.node('login-err').textContent,/connection|new link/i);assert.equal(h.node('panel-signin').classList.contains('auris-display-block'),true);
  }
});
test('failed fresh cookie setup remains recoverable and does not open the workspace',async()=>{
  const h=harness(null),save=h.c.AurisSecureSession.save;h.c.AurisSecureSession.save=async()=>{throw Error('Synthetic cookie outage');};await h.c.doLogin();assert.equal(h.c.tok,null);assert.deepEqual(h.paints,[]);assert.match(h.node('login-err').textContent,/secured|connection/i);assert.equal(profileReads(h).length,0);
  h.c.AurisSecureSession.save=save;await h.c.doLogin();assert.deepEqual(h.paints,['workspace']);
});
test('an MFA completion after logout cannot publish its old identity or profile',async()=>{
  const h=harness(null);let finish,started;const ready=new Promise(resolve=>started=resolve);
  h.c.AurisAccountSecurity={ensure:async()=>{started();return new Promise(resolve=>finish=resolve);}};
  const login=h.c.authOnSignIn(session({user}));await ready;h.c.authClearSession();h.c.tok=null;finish(session({user}));await login;assert.equal(h.c.tok,null);assert.equal(h.c.prof,null);assert.equal(profileReads(h).length,0);assert.deepEqual(h.paints,[]);
});
test('MFA handoff schedules the verified session expiry on fresh and restored sign-in',async()=>{
  for(const entry of ['fresh','restore']){
    const h=harness(entry==='fresh'?null:session({user_id:userId})),strong=session({user_id:userId,access_token:'verified-mfa-token',expires_at:Date.now()/1000+7200});
    h.c.AurisAccountSecurity={ensure:async()=>strong};if(entry==='fresh')await h.c.authOnSignIn(session({user}));else await h.c.authInitSession();assert.equal(h.c.tok,'verified-mfa-token');assert.equal(h.c._authSession.access_token,'verified-mfa-token');assert.ok(h.c._authRefreshTimer.delay>6000000);assert.deepEqual(h.paints,['workspace']);
  }
});
test('missing or invalid initial MFA loader cannot open a fresh or stored workspace',async()=>{
  for(const entry of ['fresh','stored'])for(const boundary of [undefined,{}, {ensure:'not a function'}]){
    const h=harness(entry==='fresh'?null:session({user_id:userId}));
    if(boundary===undefined)delete h.c.AurisAccountSecurity;else h.c.AurisAccountSecurity=boundary;
    if(entry==='fresh')await h.c.doLogin();else await h.c.authInitSession();
    assertRecovery(h);assert.equal(profileReads(h).length,0);assert.match(h.node('login-err').textContent,/Account verification.*Reload/i);assert.equal(h.calls.includes('dashboard'),false);
  }
});
test('a missing MFA loader with no existing session leaves normal sign-in controls usable',async()=>{
  const h=harness(null);delete h.c.AurisAccountSecurity;await h.c.authInitSession();assert.equal(h.node('login-screen').classList.contains('auris-display-flex'),true);assert.equal(h.node('login-panels').inert,false);assert.equal(h.node('login-err').textContent,'');assert.equal(profileReads(h).length,0);assert.deepEqual(h.paints,[]);
});
