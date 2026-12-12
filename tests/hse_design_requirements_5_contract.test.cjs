const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const core = read('auris-core.js');
const css = read('requirements-5.css');
const enhancements = read('requirements-5.js');
const chemical = read('chemical-control-upgrade.js');
const incidents = read('incident-management-upgrade.js');
const html = read('index.html');
const migration = read('supabase/migrations/20260824010000_requirements_5_rcd_fleet.sql');

test('RCD register separates devices from test instruments and supports make, DB reference and both print modes', () => {
  assert.match(core, /isTestInstrument=.*rcd/si);
  const toolsWorkflow=read('tools-equipment-upgrade.js');
  assert.match(toolsWorkflow, /rcda-make/);
  assert.match(toolsWorkflow, /distribution_board_reference/);
  assert.match(core, /function toolsPrintRCDHistory/);
  assert.match(core, /function toolsPrintRCDRegister/);
  assert.match(migration, /add column if not exists distribution_board_reference text/);
});

test('Fleet has a read-only four-tab vehicle viewer and persistent servicing records', async () => {
  const {runtime}=require('./helpers/fleet_review_runtime.cjs');
  const service={id:'f2400000-0000-4000-8000-000000000020',company_id:'company-a',equipment_id:'vehicle-a',reference:'Fictional saved service',status:'planned'};
  const h=runtime({api:async(url,options,next)=>url.startsWith('/equipment_maintenance_events?')&&!options.m?[service]:next(url,options)});
  try{
    assert.equal(/function fleetOpenVehicleDetail\(id\)\{return fleetRecordWindow\(id,'view'\);\}/.test(core),true,'Vehicle entry delegates to the fresh read-only record route');
    await h.c.fleetOpenVehicleDetail(h.vehicle.id);const viewer=h.doc.getElementById('fleet-detail-modal');assert.equal(!!viewer,true);
    const tabs=viewer.querySelectorAll('[data-tab]');assert.deepEqual(tabs.map(button=>button.dataset.tab),['details','inspections','fuel','services']);
    for(const tab of tabs){await tab.trigger('click');assert.equal(viewer.querySelector('[data-panel="'+tab.dataset.tab+'"]').hidden,false,'Each saved-record section opens');}
    const request=h.requests.find(call=>call.path.startsWith('/equipment_maintenance_events?'));const query=new URL(request.path,'https://example.test').searchParams;
    assert.equal(query.get('company_id'),'eq.company-a');assert.equal(query.get('equipment_id'),'eq.vehicle-a');
    const openService=viewer.querySelector('[data-fleet-service]');assert.equal(openService.dataset.fleetService,service.id);await openService.trigger('click');
    assert.equal(!!h.doc.getElementById('fleet-service-record-modal'),true);assert.match(h.doc.getElementById('fleet-service-record-modal').textContent,/Fictional saved service/);
    assert.equal(h.requests.some(call=>['POST','PATCH','DELETE'].includes(call.request.m)),false,'Viewing saved history performs no business write');
  }finally{h.dispose();}
});

test('Site Map is map-first, supports record positioning and opens incident/location details', () => {
  assert.match(css, /#page-sitemap \.auris-site-map-s-2b25fa4835\{display:flex;flex-direction:column/);
  assert.match(core, /data-sitemap-canvas="true"/);
  assert.match(core, /function smPositionRecord/);
  assert.match(core, /record_type==='event'/);
  assert.match(core, /imv2OpenIncidentReadOnly/);
  assert.match(core, /sitemap-location-modal/);
});

test('requested module records open read-only before explicit edit', () => {
  for (const id of ['fire-cert-tbody','fire-insp-tbody','fire-equip-tbody','fire-layout-plan-list','lca-list','swms-list','con-pa-list','con-ev-list','con-atw-list']) assert.match(enhancements, new RegExp(id));
  assert.match(enhancements, /Read-only record/);
  assert.match(enhancements, /bindDocumentCards/);
  assert.match(core, /function mtgViewMomReadOnly/);
});

test('chemical approvals are read-only first and emergency cards print by selection', () => {
  assert.match(chemical, /window\.ccuViewUse/);
  assert.match(chemical, /window\.ccuPrintSelectedEmergencyCards/);
  assert.match(chemical, /ccu-emergency-select:checked/);
  assert.match(chemical, /ccuCloseDrawer\(\);window\.chemEdit/);
});

test('incident lessons create a linked Safety Bulletin and e-learning uses visual cards', () => {
  assert.match(read('incident-safety-communication.js'), /safety_bulletins/);
  assert.match(incidents, /AurisIncidentCommunication\.generate/);
  assert.match(incidents, /Safety Communication and linked Safety Bulletin/);
  assert.match(core, /lcu-course-grid/);
  assert.match(core, /thumbnail_url/);
  assert.match(core, /i\.ytimg\.com/);
});

test('requirements assets are cache-busted and Main Dashboard remains outside this override', () => {
  assert.match(html, /requirements-5\.css\?v=20260824-1/);
  assert.match(html, /requirements-5\.js\?v=20260824-1/);
  assert.doesNotMatch(css, /#page-dashboard/);
  assert.doesNotMatch(enhancements, /page-dashboard/);
});
