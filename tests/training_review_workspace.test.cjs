'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(file, 'utf8');
const workspace = read('training-review-workspace.js');
const labels = { dashboard: 'Dashboard', sessions: 'Training Plan', records: 'Training Records', inductions: 'Inductions', elearning: 'E-Learning', mylearning: 'My online learning', catalogue: 'Learner catalogue', studio: 'Course governance', external: 'External Training', assessments: 'Practical Assessments', competency: 'Competency', certificates: 'Certificates', gaps: 'Gap Analysis' };
function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; }
function dataKey(key) { return key.slice(5).replace(/-([a-z])/g, (_all, character) => character.toUpperCase()); }

// This harness implements only DOM facilities used by the real workspace. It
// deliberately queues animation frames so a stale frame can be tested separately
// from its preceding asynchronous register reload.
class Element {
  constructor(tag, document) {
    this.tagName = tag.toUpperCase(); this.document = document; this.children = []; this.dataset = {}; this.style = {}; this.attributes = {}; this.listeners = {}; this._text = ''; this.value = ''; this.hidden = false;
    this.classList = { contains: name => (this.className || '').split(/\s+/).includes(name), add: (...names) => { this.className = [...new Set((this.className || '').split(/\s+/).filter(Boolean).concat(names))].join(' '); }, remove: name => { this.className = (this.className || '').split(/\s+/).filter(value => value !== name).join(' '); }, toggle: (name, force) => { const next = force === undefined ? !this.classList.contains(name) : force; this.classList[next ? 'add' : 'remove'](name); return next; } };
  }
  appendChild(child) { child.remove(); child.parentElement = this; this.children.push(child); return child; }
  append(...children) { children.forEach(child => this.appendChild(child)); }
  before(child) { const parent = this.parentElement; child.remove(); child.parentElement = parent; parent.children.splice(parent.children.indexOf(this), 0, child); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(node => node !== this); this.parentElement = null; }
  get textContent() { return this._text + this.children.map(node => node.textContent).join(''); }
  set textContent(value) { this._text = String(value); this.children.forEach(node => { node.parentElement = null; }); this.children = []; }
  setAttribute(key, value) { value = String(value); if (key === 'id') this.id = value; else if (key === 'class') this.className = value; else if (key.startsWith('data-')) this.dataset[dataKey(key)] = value; else this.attributes[key] = value; }
  getAttribute(key) { if (key === 'id') return this.id || null; if (key === 'class') return this.className || null; if (key.startsWith('data-')) return this.dataset[dataKey(key)] ?? null; return this.attributes[key] ?? null; }
  all() { return this.children.flatMap(node => [node, ...node.all()]); }
  matches(selector) {
    const tag = selector.match(/^[a-z][\w-]*/i); if (tag && this.tagName !== tag[0].toUpperCase()) return false;
    const id = selector.match(/#([\w-]+)/); if (id && this.id !== id[1]) return false;
    for (const name of selector.matchAll(/\.([\w-]+)/g)) if (!this.classList.contains(name[1])) return false;
    for (const attr of selector.matchAll(/\[([\w-]+)(?:([*$]?=)"([^"]*)")?\]/g)) { const value = this.getAttribute(attr[1]); if (value === null || attr[2] === '=' && value !== attr[3] || attr[2] === '*=' && !value.includes(attr[3]) || attr[2] === '$=' && !value.endsWith(attr[3])) return false; }
    return true;
  }
  querySelectorAll(selector) {
    return this.all().filter(node => selector.split(',').some(part => {
      const chain = part.trim().split(/\s+/); if (!node.matches(chain.pop())) return false;
      let ancestor = node.parentElement; while (chain.length) { const previous = chain.pop(); while (ancestor && ancestor !== this && !ancestor.matches(previous)) ancestor = ancestor.parentElement; if (!ancestor || !ancestor.matches(previous)) return false; ancestor = ancestor.parentElement; } return true;
    }));
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  get isConnected() { return this === this.document.body || Boolean(this.parentElement?.isConnected); }
  getClientRects() { for (let node = this; node; node = node.parentElement) { if (node.hidden || node.style.display === 'none') return []; if (node.tagName === 'DETAILS' && !node.open && node !== this) { let inSummary = false; for (let child = this; child && child !== node; child = child.parentElement) if (child.tagName === 'SUMMARY' && child.parentElement === node) inSummary = true; if (!inSummary) return []; } } return this.isConnected ? [{}] : []; }
  focus(options) { this.document.activeElement = this; this.document.focusCalls.push({ node: this, options }); }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatchEvent(event) { this.document.events.push({ node: this, type: event.type }); for (const fn of this.listeners[event.type] || []) fn({ ...event, target: this }); return true; }
}
function runtime(options = {}) {
  const listeners = {}, frames = [], routeCalls = [], switches = [], notices = [], policyCalls = [], headers = [], backs = [], baseCalls = [], state = { tab: options.tab || 'sessions' }, identity = { company: 'company-a', role: 'admin' }, denied = new Set(options.denied || []);
  const document = { title: 'Initial Training', activeElement: null, focusCalls: [], events: [], createElement: tag => new Element(tag, document), createTextNode: text => { const node = new Element('text', document); node.textContent = text; return node; }, getElementById: id => document.body.all().find(node => node.id === id) || null, querySelectorAll: selector => document.body.querySelectorAll(selector), querySelector: selector => document.body.querySelector(selector), addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); } };
  document.body = new Element('body', document);
  const add = (tag, id, parent = document.body, className = '') => { const node = document.createElement(tag); if (id) node.id = id; node.className = className; parent.appendChild(node); return node; };
  const main = add('main', '', document.body, 'main'), page = add('section', 'page-training', main, 'page active'), tabs = add('nav', 'lcu-tabs', page), toolbar = add('div', '', page, 'lcu-toolbar');
  const moduleReport = options.moduleReport === false ? null : add('button', 'auris-module-print', page);
  const report = add('button', '', toolbar); report.setAttribute('data-auris-module-onclick', 'e0001');
  const primary = add('button', '', toolbar); primary.setAttribute('data-auris-module-onclick', 'e0002');
  for (const tab of Object.keys(labels).filter(tab => !['mylearning', 'catalogue', 'studio'].includes(tab))) { const button = add('button', '', tabs); button.dataset.tab = tab; button.textContent = labels[tab]; }
  const duplicates = ['ind-add-btn', 'tp-add-btn', 'tf-add-btn', 'auth-add-btn', 'elc-add-btn'].map(id => add('button', id, page));
  const custom = {};
  for (const tab of ['studio', 'external', 'assessments']) { const host = add('section', 'lcu-view-' + tab, page), head = add('header', '', host, 'lcu-panel-head'); custom[tab] = add('button', '', head, 'primary'); }
  // Prebuilt controls exercise capture/restore directly without teaching this
  // harness an HTML parser unrelated to the navigation race under test.
  add('div', 'training-plan-filters', page);
  const search = add('input', 'tp-search', page); search.value = 'Original filter';
  const type = add('select', 'tp-filter-type', page); type.value = 'external';
  const status = add('select', 'tp-filter-status', page); status.value = 'planned';
  add('div', 'tp-table', page);
  const forms = {}, formParts = {};
  for (const id of ['tp-form', 'tf-form', 'ind-form', 'auth-form', 'elc-form', 'ele-form']) {
    const form = forms[id] = add('form', id, page), header = add('header', '', form), save = add('button', id.replace('-form', '-save-btn'), header), destructive = add('button', id.replace('-form', '-del-btn'), header);
    form.style.display = 'none'; save.textContent = 'Save'; destructive.textContent = 'Delete'; destructive.style.display = 'none'; destructive.addEventListener('click', () => baseCalls.push(['originalDelete', id]));
    formParts[id] = { header, save, destructive };
  }
  const row = add('button', 'origin-row', page); row.dataset.viewRow = 'saved-row'; row.dataset.viewAction = 'open';
  const other = add('button', 'current-row', page); other.dataset.viewRow = 'new-row'; other.dataset.viewAction = 'open';
  row.focus(); main.scrollTop = 240;
  const scope = { URL, Object, Event: class { constructor(type, options) { this.type = type; Object.assign(this, options); } }, Date, document, console, setTimeout, clearTimeout, requestAnimationFrame: fn => { frames.push(fn); }, prof: { id: 'user-a', company_id: 'company-a' }, ccid: () => identity.company, activeRole: () => identity.role, trainYear: 2026, L: {}, authAllData: [{ id: 'certificate-a', company_id: 'company-a', reference: 'SAVED-AUTHORITY' }], location: { href: options.url || 'https://example.test/?goto=training&trainingView=' + state.tab }, history: { state: { retained: true }, replaceState(value, _unused, url) { assert.equal(value.retained, true); scope.location.href = new URL(url, scope.location.href).href; routeCalls.push(scope.location.href); } }, toast: message => notices.push(message), AurisUserAccess: { currentProfile: () => scope.prof, sectionAllowed: (profile, module, section) => { policyCalls.push({ profile, module, section }); return !denied.has(section); } }, AurisModuleHeader: { refresh: () => headers.push(state.tab) }, AurisNavigationTrail: { sectionChange: module => baseCalls.push(['sectionChange', module]) }, AurisTrainingReportState: () => ({ tab: state.tab, company: identity.company }), lcuSwitch: tab => { switches.push(tab); state.tab = tab; return tab; }, loadTraining: async () => { baseCalls.push(['load']); if (options.load) await options.load.promise; }, tpLoad: () => baseCalls.push(['tpLoad']) };
  for (const [kind, prefix] of [['plan', 'tp'], ['record', 'tf']]) {
    for (const name of [prefix + 'New', prefix + 'Open']) scope[name] = (...args) => { baseCalls.push([name, ...args]); forms[prefix + '-form'].style.display = 'block'; formParts[prefix + '-form'].destructive.style.display = name.endsWith('New') ? 'none' : 'inline-flex'; return name; };
    scope[prefix + 'Back'] = () => { forms[prefix + '-form'].style.display = 'none'; const pending = deferred(); backs.push({ kind, ...pending }); return pending.promise; };
  }
  scope.lcuNewExternal = () => { scope.lcuSwitch('sessions'); return scope.tpNew(); };
  scope.lcuOpenPlan = id => { scope.lcuSwitch('sessions'); return scope.tpOpen(id); };
  scope.authOpen = id => { baseCalls.push(['authOpen', id]); forms['auth-form'].style.display = 'block'; formParts['auth-form'].destructive.style.display = 'inline-flex'; return 'opened-certificate'; };
  scope.authNew = () => { baseCalls.push(['authNew', forms['auth-form'].querySelector('.training-record-assurance')]); forms['auth-form'].style.display = 'block'; formParts['auth-form'].destructive.style.display = 'none'; return 'new-certificate'; };
  for (const prefix of ['ind', 'elc', 'ele']) for (const mode of ['New', 'Edit']) scope[prefix + mode] = (...args) => { baseCalls.push([prefix + mode, ...args]); forms[prefix + '-form'].style.display = 'block'; formParts[prefix + '-form'].destructive.style.display = mode === 'New' ? 'none' : 'inline-flex'; return prefix + mode; };
  scope.eleRenderWatchSummary = () => 'watch-summary';
  scope.TrainingWorkflow = { appendAssurance: (host, kind, record) => { host.querySelector('.training-record-assurance')?.remove(); const section = add('div', '', host, 'training-record-assurance'); section.textContent = kind + ' ' + record.reference; } };
  scope.window = scope; vm.createContext(scope); vm.runInContext(workspace, scope);
  function flush() { while (frames.length) frames.shift()(); }
  function event(type, detail) { for (const fn of listeners[type] || []) fn({ detail }); }
  return { scope, document, add, page, main, tabs, toolbar, moduleReport, report, primary, duplicates, custom, forms, formParts, search, type, status, row, other, identity, denied, state, switches, notices, policyCalls, headers, backs, baseCalls, frames, routeCalls, flush, event };
}

test('invalid or prototype-like training routes cannot invoke a section and valid deep links retain exact record parameters', async () => {
  for (const invalid of ['invalid', '__proto__', 'constructor', 'toString', '<script>']) {
    const r = runtime({ url: 'https://example.test/?goto=training&trainingView=' + encodeURIComponent(invalid) });
    assert.equal(r.scope.AurisTrainingRoute.fromUrl(), null); const before = r.switches.length; assert.equal(r.scope.lcuSwitch(invalid), undefined); assert.equal(r.switches.length, before);
    await r.scope.loadTraining(); assert.equal(r.state.tab, 'sessions'); assert.equal(new URL(r.scope.location.href).searchParams.get('trainingView'), 'sessions'); assert.equal(r.document.title, 'Training Plan · Training & Competency · AURIS360');
  }
  for (const tab of ['records', 'assessments', 'mylearning', 'studio']) {
    const r = runtime({ url: `https://example.test/app?record=exact-record&company=company-a&trainingView=${tab}#saved-fragment` });
    assert.equal(r.scope.AurisTrainingRoute.fromUrl(), tab); await r.scope.loadTraining();
    const url = new URL(r.scope.location.href); assert.equal(url.searchParams.get('trainingView'), tab); assert.equal(url.searchParams.get('record'), 'exact-record'); assert.equal(url.searchParams.get('company'), 'company-a'); assert.equal(url.hash, '#saved-fragment'); assert.equal(r.page.dataset.trainingView, tab); assert.equal(r.document.title, labels[tab] + ' · Training & Competency · AURIS360');
    assert.equal(r.scope.L.training, r.scope.loadTraining);
  }
});

test('mapped denied sections cannot be labelled or routed as if they were opened', () => {
  const mapped = { sessions: 'plan', records: 'followup', inductions: 'induction', external: 'plan', assessments: 'competency', competency: 'matrix', certificates: 'auth', gaps: 'tna', elearning: 'elearning', mylearning: 'elearning', catalogue: 'elearning', studio: 'elearning' };
  for (const [tab, section] of Object.entries(mapped)) {
    const r = runtime({ tab: 'dashboard', denied: [section] }); assert.equal(r.scope.lcuSwitch(tab), false);
    assert.deepEqual(r.switches, []); assert.equal(r.state.tab, 'dashboard'); assert.equal(r.page.dataset.trainingView, 'dashboard'); assert.equal(new URL(r.scope.location.href).searchParams.get('trainingView'), 'dashboard'); assert.equal(r.document.title, 'Dashboard · Training & Competency · AURIS360');
    assert.ok(r.policyCalls.some(call => call.profile === r.scope.prof && call.module === 'training' && call.section === section)); assert.equal(r.tabs.querySelector(`[data-tab="${tab}"]`).hidden, true); assert.equal(r.notices.length, 1);
  }
});

test('denied initial deep link falls back to its real permitted section and same-account reload does not replay an old URL', async () => {
  const denied = runtime({ url: 'https://example.test/?goto=training&trainingView=assessments', denied: ['competency'] });
  await denied.scope.loadTraining(); assert.equal(denied.state.tab, 'dashboard'); assert.deepEqual(denied.switches, ['dashboard']); assert.equal(denied.page.dataset.trainingView, 'dashboard'); assert.equal(denied.notices.length, 0);
  const r = runtime({ url: 'https://example.test/?goto=training&trainingView=external' }); await r.scope.loadTraining(); r.scope.lcuSwitch('records');
  r.scope.location.href = 'https://example.test/?goto=training&trainingView=external'; await r.scope.loadTraining(); assert.equal(r.state.tab, 'records'); assert.equal(r.page.dataset.trainingView, 'records');
});

test('a stale initial load cannot apply a previous account/company/role deep link', async () => {
  for (const change of ['company', 'role', 'user']) {
    const pending = deferred(), r = runtime({ url: 'https://example.test/?trainingView=external', load: pending });
    const opening = r.scope.loadTraining(); if (change === 'user') r.scope.prof.id = 'user-b'; else r.identity[change] = change + '-b';
    r.state.tab = 'records'; r.scope.AurisTrainingRoute.sync('records'); const count = r.routeCalls.length; pending.resolve(); await opening;
    assert.equal(r.state.tab, 'records'); assert.equal(r.routeCalls.length, count); assert.equal(r.page.dataset.trainingView, 'records'); assert.ok(!r.switches.includes('external'));
  }
});

for (const [prefix, kind] of [['tp', 'plan'], ['tf', 'record']]) {
  test(`${prefix}Back restores the captured origin after its real reload promise resolves, including filters, scroll and replacement row focus`, async () => {
    const r = runtime({ tab: kind === 'plan' ? 'external' : 'records' }), origin = r.scope.AurisTrainingRoute.captureOrigin();
    r.scope.lcuSwitch('sessions'); r.scope[prefix + 'New'](); r.flush(); r.scope.AurisTrainingRoute.setOrigin(kind, origin);
    r.search.value = 'Edited while reviewing'; r.type.value = 'internal'; r.status.value = 'completed'; r.main.scrollTop = 12; r.other.focus(); r.row.remove();
    const replacement = r.add('button', '', r.page); replacement.dataset.viewRow = 'saved-row'; replacement.dataset.viewAction = 'open';
    const back = r.scope[prefix + 'Back'](); assert.equal(back, r.backs[0].promise); assert.equal(r.frames.length, 0); assert.equal(r.main.scrollTop, 12);
    r.backs[0].resolve(); await back; r.flush();
    assert.equal(r.state.tab, origin.tab); assert.equal(new URL(r.scope.location.href).searchParams.get('trainingView'), origin.tab); assert.equal(r.search.value, 'Original filter'); assert.equal(r.type.value, 'external'); assert.equal(r.status.value, 'planned'); assert.equal(r.main.scrollTop, 240); assert.equal(r.document.activeElement, replacement); assert.equal(r.document.focusCalls.at(-1).options.preventScroll, true);
  });

  test(`late ${prefix}Back completion cannot restore old route, filters, scroll or focus after new navigation or identity changes`, async () => {
    for (const change of ['section', 'company', 'role', 'user', 'inactive', 'same-section-intent']) {
      const r = runtime({ tab: 'external' }); r.scope[prefix + 'New'](); const back = r.scope[prefix + 'Back']();
      if (change === 'section') r.scope.lcuSwitch('records');
      else if (change === 'same-section-intent') r.scope.lcuSwitch('external');
      else if (change === 'inactive') r.page.classList.remove('active');
      else { if (change === 'user') r.scope.prof.id = 'user-b'; else r.identity[change] = change + '-b'; r.state.tab = 'records'; r.scope.AurisTrainingRoute.sync('records'); }
      r.search.value = 'Current user filter'; r.main.scrollTop = 999; r.other.focus(); const routes = r.routeCalls.length, focusCalls = r.document.focusCalls.length, selected = r.state.tab;
      r.backs[0].resolve(); await back; r.flush();
      assert.equal(r.state.tab, selected, change); assert.equal(r.routeCalls.length, routes, change); assert.equal(r.search.value, 'Current user filter', change); assert.equal(r.main.scrollTop, 999, change); assert.equal(r.document.activeElement, r.other, change); assert.equal(r.document.focusCalls.length, focusCalls, change);
    }
  });

  test(`queued ${prefix}Back animation frame cannot steal scroll or focus after a later section, company or role change`, async () => {
    for (const change of ['section', 'company', 'role', 'user', 'inactive']) {
      const r = runtime({ tab: 'external' }); r.scope[prefix + 'New'](); r.flush(); r.main.scrollTop = 11; r.other.focus();
      const back = r.scope[prefix + 'Back'](); r.backs[0].resolve(); await back; assert.equal(r.frames.length, 1);
      if (change === 'section') r.scope.lcuSwitch('records'); else if (change === 'inactive') r.page.classList.remove('active'); else if (change === 'user') r.scope.prof.id = 'user-b'; else r.identity[change] = change + '-b';
      r.main.scrollTop = 777; r.other.focus(); const routes = r.routeCalls.length, focusCalls = r.document.focusCalls.length; r.flush();
      assert.equal(r.main.scrollTop, 777, change); assert.equal(r.document.activeElement, r.other, change); assert.equal(r.document.focusCalls.length, focusCalls, change); assert.equal(r.routeCalls.length, routes, change);
    }
  });
}

test('an older Back promise cannot override a more recent editor origin or return', async () => {
  const r = runtime({ tab: 'external' }); r.scope.tpNew(); const oldBack = r.scope.tpBack();
  r.scope.lcuSwitch('records'); r.main.scrollTop = 460; r.other.focus(); r.search.value = 'New origin'; r.scope.tfOpen('record-b'); const newBack = r.scope.tfBack();
  r.backs[1].resolve(); await newBack; r.flush(); assert.equal(r.main.scrollTop, 460); assert.equal(r.document.activeElement, r.other);
  const route = r.scope.location.href, focusCalls = r.document.focusCalls.length; r.backs[0].resolve(); await oldBack; r.flush();
  assert.equal(r.scope.location.href, route); assert.equal(r.state.tab, 'records'); assert.equal(r.search.value, 'New origin'); assert.equal(r.main.scrollTop, 460); assert.equal(r.document.focusCalls.length, focusCalls);
});

test('external workflow captures its pre-handoff route and stale foreign origins cannot replace a fresh editor origin', async () => {
  for (const name of ['lcuNewExternal', 'lcuOpenPlan']) {
    const r = runtime({ tab: 'external' }); r.scope[name]('plan-a'); assert.equal(r.state.tab, 'sessions'); const back = r.scope.tpBack(); r.backs[0].resolve(); await back; r.flush(); assert.equal(r.state.tab, 'external');
  }
  const r = runtime({ tab: 'external' }), foreign = r.scope.AurisTrainingRoute.captureOrigin(); r.identity.company = 'company-b'; r.scope.lcuSwitch('records'); r.scope.tpNew(); r.scope.AurisTrainingRoute.setOrigin('plan', foreign);
  const back = r.scope.tpBack(); r.backs[0].resolve(); await back; r.flush(); assert.equal(r.state.tab, 'records'); assert.ok(!r.switches.slice(1).includes('external'));
});

test('authNew removes previous saved authority assurance before invoking the original blank editor', () => {
  const r = runtime(); assert.equal(r.scope.authOpen('certificate-a'), 'opened-certificate');
  const previous = r.forms['auth-form'].querySelector('.training-record-assurance'); assert.ok(previous.textContent.includes('SAVED-AUTHORITY'));
  assert.equal(r.scope.authNew(), 'new-certificate'); assert.equal(previous.isConnected, false); assert.equal(r.forms['auth-form'].querySelector('.training-record-assurance'), null); assert.deepEqual(r.baseCalls.at(-1), ['authNew', null]);
  r.scope.authNew(); assert.equal(r.forms['auth-form'].querySelector('.training-record-assurance'), null);
});

test('real form decorators move the original destructive button away from Save and reveal its menu only while editing', () => {
  const routes = [['tp-form', 'tpNew', 'tpOpen'], ['tf-form', 'tfNew', 'tfOpen'], ['auth-form', 'authNew', 'authOpen'], ['ind-form', 'indNew', 'indEdit'], ['elc-form', 'elcNew', 'elcEdit'], ['ele-form', 'eleNew', 'eleEdit']];
  for (const [id, create, edit] of routes) {
    const r = runtime(), form = r.forms[id], { header, save, destructive } = r.formParts[id];
    const note = r.add('div', id + '-assurance-note', form, 'training-record-assurance'); note.textContent = 'Saved evidence information';
    assert.equal(save.matches('[id$="-del-btn"]'), false); assert.equal(note.matches('[id$="-del-btn"]'), false); assert.equal(destructive.matches('[id$="-del-btn"]'), true);
    assert.equal(header.querySelector('[id$="-del-btn"]'), destructive);
    r.scope[create]();
    const menu = form.querySelector('.training-record-actions'); assert.equal(menu.tagName, 'DETAILS', id); assert.equal(menu.querySelector('summary').textContent, 'More record actions');
    assert.equal(menu.hidden, true, 'New records have no destructive menu: ' + id); assert.equal(menu.getClientRects().length, 0);
    assert.equal(destructive.parentElement, menu); assert.equal(header.querySelector('[id$="-del-btn"]'), null); assert.equal(save.parentElement, header); assert.equal(header.children.includes(destructive), false);
    assert.equal(form.all().filter(node => node === destructive).length, 1, 'Moving a native button cannot leave a duplicate in its old header');
    r.scope[edit]('certificate-a');
    assert.equal(form.querySelector('.training-record-actions'), menu, 'The same menu is reused across modes'); assert.equal(menu.hidden, false); assert.equal(menu.getClientRects().length, 1);
    assert.equal(destructive.getClientRects().length, 0, 'The destructive action remains inside collapsed disclosure'); menu.open = true; assert.equal(destructive.getClientRects().length, 1);
    destructive.dispatchEvent({ type: 'click' }); assert.deepEqual(r.baseCalls.at(-1), ['originalDelete', id], 'Moving preserves the original governed event handler');
    r.scope[create](); assert.equal(menu.hidden, true, 'Returning to a new record hides previously visible destructive actions'); assert.equal(destructive.style.display, 'none');
    r.scope.AurisTrainingRoute.sync('sessions'); assert.equal(form.querySelectorAll('.training-record-actions').length, 1); assert.equal(form.all().filter(node => node === destructive).length, 1); assert.equal(header.querySelector('button'), save);
  }
});

test('repeated section sync keeps one reachable create/report command and correct selected navigation', () => {
  const r = runtime();
  for (const tab of Object.keys(labels)) {
    r.duplicates.forEach(node => { node.hidden = false; }); Object.values(r.custom).forEach(node => { node.hidden = false; });
    r.scope.lcuSwitch(tab); r.scope.AurisTrainingRoute.sync(tab);
    assert.equal(r.tabs.querySelectorAll('button[data-tab]').filter(node => node.getAttribute('aria-current') === 'page').length, 1);
    assert.equal(r.tabs.querySelectorAll(`[data-tab="${tab}"]`).length, 1); assert.equal(r.tabs.querySelector(`[data-tab="${tab}"]`).getAttribute('aria-current'), 'page');
    assert.ok(r.duplicates.every(node => node.hidden && node.dataset.trainingDuplicate === 'true')); assert.ok(Object.values(r.custom).every(node => node.hidden && node.dataset.trainingDuplicate === 'true'));
    assert.equal(r.primary.hidden, ['dashboard', 'mylearning', 'catalogue', 'competency', 'gaps'].includes(tab)); assert.equal(r.report.hidden, true); assert.equal(r.report.textContent, 'Reports and print');
  }
  r.moduleReport.remove(); r.scope.AurisTrainingRoute.sync('sessions'); assert.equal(r.report.hidden, false, 'The module report remains available if no universal report launcher exists');
  const css = read('training-review-workspace.css');
  assert.match(css, /\[data-training-duplicate="true"\][^{]*[\s\S]*?display:none!important/);
  for (const section of ['studio', 'external', 'assessments']) assert.ok(css.includes('#lcu-view-' + section + ' .lcu-panel-head button.primary'));
});

test('navigation-restored events synchronise the actual section without changing another module', () => {
  const r = runtime({ tab: 'records' }); r.event('auris:navigation-restored', { module: 'training' }); assert.equal(r.page.dataset.trainingView, 'records'); const count = r.routeCalls.length;
  r.event('auris:navigation-restored', { module: 'other-module' }); assert.equal(r.routeCalls.length, count);
});
