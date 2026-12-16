const fs = require('node:fs');
const path = require('node:path');
const { deployedLazyAssetUrl } = require('./deployed-lazy-asset.cjs');

const root = path.resolve(__dirname, '..');
const PRODUCTION_REF = 'iarfxjhahzbhncsaohbg';
const PRODUCTION_HOSTS = new Set(['auris360.app', 'www.auris360.app']);
const REQUEST_TIMEOUT_MS = 15000;
const PRODUCTION_SHELL_MARKERS = Object.freeze([
  'name="auris-build"',
  'id="login-screen"',
  'id="page-dashboard"',
  'id="page-events"',
  'id="page-risk"'
]);

function fail(message) {
  throw new Error(message);
}

function required(name, env = process.env) {
  const value = String(env[name] || '').trim();
  if (!value) fail(`${name} is required.`);
  return value;
}

function productionUrl(value) {
  let url;
  try { url = new URL(value); } catch (_) { fail('PRODUCTION_APP_URL must be a valid URL.'); }
  if (url.protocol !== 'https:') fail('PRODUCTION_APP_URL must use HTTPS.');
  if (!PRODUCTION_HOSTS.has(url.hostname.toLowerCase())) fail('PRODUCTION_APP_URL must use the canonical AURIS360 production domain.');
  if (url.username || url.password || (url.port && url.port !== '443')) fail('PRODUCTION_APP_URL must not contain credentials or a custom port.');
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  return url;
}

function reportPathFromArgs(args = process.argv) {
  const index = args.indexOf('--report');
  if (index === -1) return '';
  const requested = args[index + 1];
  if (!requested) fail('--report requires a file path.');
  const resolved = path.resolve(root, requested);
  if (!resolved.startsWith(root + path.sep)) fail('Report path must stay inside the repository.');
  return resolved;
}

async function request(url, label, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'AURIS360-production-smoke/1.0' }
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    return { response, text, duration_ms: Date.now() - startedAt, label };
  } catch (error) {
    fail(`${label} request failed (${error.name === 'AbortError' ? 'timed out' : error.message}).`);
  } finally {
    clearTimeout(timer);
  }
}

function runtimeConfig(script) {
  const match = String(script).match(/Object\.freeze\((\{[\s\S]*\})\)\s*;/);
  if (!match) fail('/api/runtime-config did not return a valid public configuration.');
  try { return JSON.parse(match[1]); } catch (_) { fail('/api/runtime-config returned invalid JSON.'); }
}

function projectRef(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && url.hostname.endsWith('.supabase.co')
      ? url.hostname.slice(0, -'.supabase.co'.length)
      : '';
  } catch (_) { return ''; }
}

function requireMarkers(source, label, markers) {
  for (const marker of markers) {
    if (!String(source).includes(marker)) fail(`${label} is missing its ${marker} release marker.`);
  }
}

function deployedAssetUrl(html, base, fileName) {
  const escaped = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = String(html).match(new RegExp(`(?:src|href)=["']([^"']*${escaped}(?:\\?[^"']*)?)["']`, 'i'));
  if (!match) fail(`Production shell does not publish ${fileName}.`);
  const asset = new URL(match[1], base);
  if (asset.origin !== base.origin) fail(`${fileName} must be served from the production origin.`);
  return asset.href;
}

function expectedReleaseMatches(actual, expected) {
  const cleanActual = String(actual || '').trim().toLowerCase();
  const cleanExpected = String(expected || '').trim().toLowerCase();
  return cleanActual.length >= 7 && cleanExpected.length >= 7 &&
    (cleanActual === cleanExpected || cleanActual.startsWith(cleanExpected) || cleanExpected.startsWith(cleanActual));
}

async function verifyProduction(options, evidence) {
  const env = options.env || process.env;
  const requestAsset = (url, label) => request(url, label, options.fetchImpl);
  const base = productionUrl(required('PRODUCTION_APP_URL', env));
  const expectedSha = required('EXPECTED_DEPLOYMENT_SHA', env);
  if (!/^[a-f0-9]{7,40}$/i.test(expectedSha)) fail('EXPECTED_DEPLOYMENT_SHA must be a Git commit SHA.');
  evidence.production_host = base.hostname;
  evidence.expected_release_sha = expectedSha;

  evidence.stage = 'shell';
  const shell = await requestAsset(base.href, 'production shell');
  evidence.shell_duration_ms = shell.duration_ms;
  requireMarkers(shell.text, 'Production shell', PRODUCTION_SHELL_MARKERS);

  evidence.stage = 'security_headers';
  const headers = Object.fromEntries([...shell.response.headers].map(([name, value]) => [name.toLowerCase(), value]));
  if (!/^no-store\b/i.test(headers['cache-control'] || '')) fail('Production shell must be served with no-store cache control.');
  if ((headers['x-content-type-options'] || '').toLowerCase() !== 'nosniff') fail('Production shell is missing X-Content-Type-Options: nosniff.');
  if ((headers['x-frame-options'] || '').toUpperCase() !== 'DENY') fail('Production shell is missing X-Frame-Options: DENY.');
  if (!/frame-ancestors\s+'none'/i.test(headers['content-security-policy'] || '')) fail('Production shell is missing its enforced frame-ancestors policy.');

  evidence.stage = 'runtime';
  const runtimeResponse = await requestAsset(new URL('/api/runtime-config', base).href, 'runtime configuration');
  const runtime = runtimeConfig(runtimeResponse.text);
  evidence.runtime_duration_ms = runtimeResponse.duration_ms;
  if (runtime.error) fail(`Production runtime rejected its configuration: ${runtime.error}`);
  if (runtime.environment !== 'production') fail(`Expected the production runtime, received ${runtime.environment || 'unknown'}.`);
  if (projectRef(runtime.supabaseUrl) !== PRODUCTION_REF) fail('Production is not connected to the approved Supabase project.');
  evidence.stage = 'release_identity';
  evidence.deployed_release_sha = runtime.releaseSha;
  if (!expectedReleaseMatches(runtime.releaseSha, expectedSha)) {
    fail(`Canonical production is serving ${runtime.releaseSha || 'an unidentified release'}, expected ${expectedSha}.`);
  }

  // A public smoke check has no authenticated tenant identity. An anonymous
  // request may be rejected by the API guard and cannot verify authenticated
  // database readiness or execution grants.
  evidence.verification_scope = 'public_deployment_smoke';
  evidence.minutes_rpc = { installed: null, verified: false, result: 'database_not_verified', required_check: 'authenticated_staging_check_required' };

  const assetChecks = evidence.assets;
  const assetSources = new Map();
  const lazyAssets = new Map([
    ['auris-legal-review-workspace.js', { moduleKey: 'legal', requiredVersion: 'action-legal-review-20261216-1' }],
    ['incident-management-upgrade.js', { moduleKey: 'events', requiredVersion: 'incident-ui-20261128-1' }],
    ['incident-record-reports.js', { moduleKey: 'events', requiredVersion: 'record-views-20261128-1' }],
    ['inspection-print-reports.js', { moduleKey: 'inspection', requiredVersion: 'audits-review-20261212-1' }],
    ['auris-audit-records.js', { moduleKey: 'inspection', requiredVersion: 'audits-review-20261212-1' }],
    ['tools-equipment-upgrade.js', { moduleKey: 'tools', requiredVersion: 'tools-review-20261212-1' }],
    ['tools-print-reports.js', { moduleKey: 'tools', requiredVersion: 'tools-review-20261212-1' }]
  ]);
  const assets = [
    ['auris-module-registry.js', ["version:'2.2.0'", 'platformVersion:platformVersion', 'module.compatibility=freezeCompatibility']],
    ['auris-platform-services.js', ["version:'1.0.0'", 'configure:configure', 'notifications:facade']],
    ['auris-module-layout.js', ["version:'1.0.0'", 'mount:mount', 'setView:setView']],
    ['auris-workflow-service.js', ["version:'3.0.0'", 'review:review', 'simulate:simulate', 'requireTransition:requireTransition']],
    ['auris-approval-centre.js', ["version:'3.0.0'", 'registerAdapters:registerAdapters', 'assertSource:assertSource']],
    ['auris-priority-module-adapters.js', ["version:'1.0.0'", "risk:{", "documents:{", 'mount:mount']],
    ['auris-applications-admin.js', ["version:'1.0.0'", 'planEnable:planEnable', 'renderPortfolio:renderPortfolio']],
    ['auris-workflow-studio.js', ["version:'1.0.0'", 'Save draft', 'Simulate transition', 'Export reviewed JSON']],
    ['auris-work-centre.js', ["version:'1.0.0'", 'Offline read-only view', 'openSource:openSource', 'addActivity:addActivity']],
    ['auris-module-runtime.js', ["version:'2.0.0'", 'activate:activate', 'readiness:readiness']],
    ['auris-application-lifecycle.js', ["version:'1.0.0'", 'planUpgrade:planUpgrade', 'redactError:redactError', 'renderOperations:renderOperations']],
    ['auris-application-lifecycle-persistence.js', ["version:'1.0.0'", 'begin_application_upgrade', 'rollback_application_release']],
    ['auris-command-centre.js', ["version:'1.0.0'", 'catalogue:catalogue', 'execute:execute', 'diagnostics:diagnostics']],
    ['auris-view-engine.js', ["version:'1.2.0'", 'definition:definition', 'model:model', 'mount:mount', 'diagnostics:diagnostics']],
    ['auris-record-workspace.js', ["version:'1.2.0'", 'registerAdapter:registerAdapter', 'exactSource:exactSource', 'model:model', 'open:open', 'diagnostics:diagnostics', 'assertCurrentSession', 'data-record-feedback']],
    ['auris-action-list-workspace.js', ["version:'1.1.0'", 'assertSession', 'project:project', 'mount:mount']],
    ['auris-moc-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'legacyRecord:legacyRecord', 'project:project', 'mount:mount']],
    ['auris-moc-record-workspace.js', ["version:'1.0.0'", 'explicitOnly:true', 'assertRecord', 'assertSession', 'availableActions', 'open:open', 'load:load']],
    ['auris-form-draft.js', ["version:'1.0.0'", 'function protect(']],
    ['kpi-editor-drafts.js', ['function begin(', 'function canSave(', 'Restore draft']],
    ['auris-record-edit-session.js', ["version:'1.0.0'", 'assertCurrent', 'return=representation']],
    ['auris-action-editor.js', ['mapEditorCommit', 'mapEditorWorkflow', 'mapEditorLeave', 'mapEditorConfirmTransition']],
    ['auris-action-editor.css', ['auris-action-edit-toolbar', 'aria-invalid']],
    ['auris-action-record-workspace.js', ["version:'1.0.0'", 'explicitOnly:true', 'assertSession', 'availableActions', 'open:open', 'load:load']],
    ['auris-permit-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'project:project', 'mount:mount']],
    ['auris-risk-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'riskSummary:riskSummary', 'project:project', 'mount:mount']],
    ['auris-incident-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'project:project', 'mount:mount']],
    ['auris-tools-list-workspace.js', ["version:'1.1.0'", 'assertSession', 'inspectionFor:inspectionFor', 'project:project', 'mount:mount', 'describe:describe', 'readiness:readiness', 'restriction:restriction', 'custody:custody', 'dateText:dateText', 'resultLabel:resultLabel', 'checklist:checklist']],
    ['auris-work-schedule-workspace.js', ['wsOpenRecordRequest', 'assertSession', 'project:project', 'mount:mount']],
    ['auris-work-schedule-workspace.css', ['ws-record-window', 'ws-record-fields']],
    ['auris-tools-records.js', ['toolsOpenLinkedRecord', 'assertSession', 'toolsReadHistory', 'AurisToolsRecords', 'beginIntent:beginIntent', 'assertView:assertView', 'beginEditor:beginEditor']],
    ['auris-tools-records.css', ['equipment-window', 'equipment-fields']],
    ['auris-module-extraction.js', ["version:'1.0.0'", 'prepare:prepare', 'isolateFailure:isolateFailure']],
    ['auris-legal-review-workspace.js', ['AurisLegalReviewWorkspace', 'openActionOrigins', 'save_legal_gap']],
    ['auris-legal-review-workspace.css', ['#page-legal', 'legal-review']],
    ['tools-equipment-upgrade.js', ['AurisToolsWorkflow', 'teuReadinessSummary']],
    ['tools-print-reports.js', ['AurisToolsPrint', 'data-tools-report-summary']],
    ['auris-audit-records.js', ['AurisAuditRecords','beginIntent:beginIntent','assertView:assertView','beginEditor:beginEditor','syncWorkspace:syncWorkspace']],
    ['auris-audit-records.css', ['#page-inspection','#audit-register-list','audit-review-filters']],
    ['auris-emergency-records.js', ['emEqOpenRecordRequest','emEqAssertEditor']],
    ['auris-chemical-records.js', ['chemOpenRecordRequest','chemAssertEditor']],
    ['chemical-review-status.js', ['AurisChemicalStatus', 'provenance:provenance', 'evidence:evidence']],
    ['chemical-review-workspace.css', ['chem-status-summary', 'chem-filter-sheet']],
    ['auris-chemical-product-save.js', ['async function chemSave()', 'ccuProductSaveState']],
    ['auris-fire-records.js', ['fireOpenRecordRequest','fireAssertEditor']],
    ['fire-review-status.js', ['AurisFireStatus', 'renewalPending:pending', 'expiryDate:dateText']],
    ['fire-review-workspace.js', ['AurisFireRecordUI', 'assertIntent:assertIntent', 'restoreOrigin:restoreOrigin']],
    ['auris-fire-layout-workspace.js', ['fireLayoutAssert', 'fireSaveLayoutState', 'fireSelectLayoutPlan']],
    ['auris-fire-workflow.js', ['fireViewInspection', 'fireViewEquipment']],
    ['fire-review-workspace.css', ['#page-fire', 'fire-filter-sheet', 'fire-review-detail']],
    ['ppe-review-status.js', ['AurisPpeStatus', 'expiryScope:expiryScope', 'metricLabels:metricLabels']],
    ['ppe-review-workspace.js', ['AurisPpeRecordUI', 'assertIntent:assertIntent', 'restoreOrigin:restoreOrigin']],
    ['auris-ppe-core-workspace.js', ['ppePersistEditor', 'ppeExpiryFilter', 'ppeLoadInventory']],
    ['auris-ppe-workflow.js', ['AurisPpeStock', 'recordStock', 'submitStock']],
    ['auris-ppe-records.js', ['AurisPpeRecords', 'ppeBeginEditor', 'ppeAssertEditor']],
    ['ppe-review-workspace.css', ['#page-ppe', 'ppe-stock-dialog', 'ppe-filter-sheet']],
    ['module-print-catalogue.js', ['AurisPrintCatalogue', 'scopeHeading', 'data-ppe-report-summary']],
    ['operational-print-catalogue.js', ['AurisPrintCatalogue', 'inspection', 'prestart']],
    ['auris-atex-records.js', ['atexOpenRecordRequest','atexAssertEditor']],
    ['auris-atex-records.css', ['atex-record-dialog']],
    ['auris-fleet-records.js', ['fleetOpenLinkedRecord','fleetAssertEditor']],
    ['auris-fleet-records.css', ['fleet-readonly-window']],
    ['auris-audit-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'scoreSummary:scoreSummary', 'project:project', 'mount:mount']],
    ['auris-contractor-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-fleet-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'checkState:checkState', 'project:project', 'mount:mount', 'describeVehicle:describeVehicle', 'isMonthly:isMonthly', 'fuelSummary:fuelSummary', 'periodScope:periodScope']],
    ['auris-esg-module.js', ['function esgFuelNew(options)', 'options.equipmentId', 'esgEditingContext===context']],
    ['auris-esg-followup.js', ['function esgLoadFuelAssets(row,options)', 'options.requireAvailable']],
    ['auris-atex-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-fire-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-chemical-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'sdsState:sdsState', 'project:project', 'mount:mount']],
    ['auris-legal-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-ppe-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-ohealth-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-emergency-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-esg-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-noise-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-meetings-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount']],
    ['auris-training-plan-list-workspace.js', ["version:'1.1.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount', 'referenceFor:referenceFor', 'timingFor:timingFor']],
    ['auris-toolbox-list-workspace.js', ["version:'1.0.0'", 'assertSession', 'project:project', 'mount:mount']],
    ['auris-toolbox-record-workspace.js', ["version:'1.0.0'", 'explicitOnly:true', 'assertRecord', 'assertSession', 'availableActions', 'open:open', 'load:load']],
    ['auris-permit-record-workspace.js', ["version:'1.0.0'", 'explicitOnly:true', 'assertRecord', 'assertSession', 'availableActions', 'open:open', 'load:load']],
    ['auris-reporting-engine.js', ["version:'1.0.0'", 'definition:definition', 'aggregate:aggregate', 'csv:csv', 'mount:mount', 'diagnostics:diagnostics']],
    ['auris-dashboard-designer.js', ["version:'1.0.0'", 'configuration:configuration', 'mount:mount', 'diagnostics:diagnostics']],
    ['auris-automation-engine.js', ["version:'1.0.0'", 'definition:definition', 'plan:plan', 'execute:execute', 'diagnostics:diagnostics']],
    ['auris-automation-centre.js', ["version:'1.0.0'", 'mount:mount', 'load:load', 'canManage:canManage']],
    ['auris-integration-engine.js', ["version:'1.5.0'", 'connection:connection', 'event:event', 'delivery:delivery', 'exportCsv:exportCsv', 'parseCsv:parseCsv', 'importPlan:importPlan', 'stagedImport:stagedImport', 'stagedReconciliation:stagedReconciliation', 'mappingProfile:mappingProfile', 'mappedImport:mappedImport', 'stagedMappedImport:stagedMappedImport', 'exchangeSchedule:exchangeSchedule', 'scheduledMappedImport:scheduledMappedImport', 'genericMappedRows:genericMappedRows']],
    ['auris-integration-centre.js', ["version:'1.4.0'", 'mount:mount', 'load:load', 'canManage:canManage', 'Governed recurring data intake', 'queue_data_exchange_run', 'Save schedule draft', 'Safe rollback']],
    ['auris-extracted-module-adapters.js', ["version:'1.0.0'", 'contextFor:contextFor']],
    ['auris-core.js', ['AURIS_RUNTIME_CONFIG_READY', 'async function loadDash']],
    ['auris-navigation-trail.js', ['AurisNavigationTrail', 'handlePopState:handlePopState', 'back:back']],
    ['auris-source-action-sync.js', ['AurisSourceActions', 'create:create', 'synchronize:synchronize']],
    ['meeting-action-status.js', ['AurisMeetingActions', "version:'1.0.0'", 'load:load', 'project:project']],
    ['kpi-definition-editor.js', ['function openObjModal(', 'async function kpiSaveObjective(', 'function openKpiAddModal(', 'async function kpiSaveKPI(', 'function kpiDefinitionCheckContext(']],
    ['incident-management-upgrade.js', ['async function loadAll', 'window.imv2SaveForm']],
    ['incident-record-reports.js', ['AurisIncidentReports', 'load:load', 'print:print']],
    ['inspection-print-reports.js', ['AurisInspectionReports', 'print:print']],
    ['risk-assessment-upgrade.js', ['function renderDashboard', 'window.loadRA']],
    ['sw.js', ['AURIS_SW_ASSET_MANIFEST']]
  ];
  for (const [fileName, markers] of assets) {
    evidence.stage = 'critical_assets';
    evidence.checking_asset = fileName;
    const lazy = lazyAssets.get(fileName);
    const url = lazy ? deployedLazyAssetUrl({ registrySource: assetSources.get('auris-module-registry.js'), extractionSource: assetSources.get('auris-module-extraction.js'), base, fileName, ...lazy }) : fileName === 'sw.js' ? new URL('/sw.js', base).href : deployedAssetUrl(fileName === 'auris-legal-review-workspace.css' ? assetSources.get('auris-legal-review-workspace.js') : shell.text, base, fileName);
    if (['auris-work-schedule-workspace.js', 'module-print-catalogue.js', 'operational-print-catalogue.js'].includes(fileName) && !new URL(url).search.includes('audits-review-20261212-1')) fail(`${fileName} is missing its Audits release version in the production shell.`);
    const result = await requestAsset(url, fileName);
    if (result.text.length < 100) fail(`${fileName} was returned without usable application code.`);
    requireMarkers(result.text, fileName, markers);
    assetSources.set(fileName, result.text);
    assetChecks.push({ asset: fileName, duration_ms: result.duration_ms, bytes: Buffer.byteLength(result.text) });
  }

  const buildMarker = (shell.text.match(/name="auris-build"\s+content="([^"]+)"/) || [])[1] || '';
  Object.assign(evidence, {
    generated_at: new Date().toISOString(),
    status: 'passed',
    production_host: base.hostname,
    expected_release_sha: expectedSha,
    deployed_release_sha: runtime.releaseSha,
    build_marker: buildMarker,
    production_project_ref: PRODUCTION_REF,
    shell_duration_ms: shell.duration_ms,
    runtime_duration_ms: runtimeResponse.duration_ms,
    security_headers: {
      cache_control_no_store: true,
      content_type_nosniff: true,
      framing_denied: true,
      frame_ancestors_none: true
    },
    assets: assetChecks
  });
  evidence.stage = 'complete';
  delete evidence.checking_asset;
  return evidence;
}

async function main(options = {}) {
  const reportPath = reportPathFromArgs(options.args || process.argv);
  const logger = options.logger || console;
  const evidence = { generated_at: new Date().toISOString(), status: 'failed', stage: 'configuration', assets: [] };
  try {
    await verifyProduction(options, evidence);
    logger.log(`Public production smoke passed: ${evidence.deployed_release_sha.slice(0, 12)} is live on ${evidence.production_host}; ${evidence.assets.length} critical assets verified. Database RPC readiness is not verified; the authenticated staging check is required.`);
    return evidence;
  } catch (error) {
    evidence.error = error && error.message ? error.message : 'unexpected verification failure.';
    throw error;
  } finally {
    if (reportPath) {
      fs.mkdirSync(path.dirname(reportPath), { recursive: true });
      fs.writeFileSync(reportPath, `${JSON.stringify(evidence, null, 2)}\n`);
      logger.log(`Production smoke evidence written to ${path.relative(root, reportPath)}.`);
    }
  }
}

module.exports = { expectedReleaseMatches, productionUrl, PRODUCTION_SHELL_MARKERS, main };

if (require.main === module) {
  main().catch((error) => {
    console.error(`Production smoke: ${error && error.message ? error.message : 'unexpected verification failure.'}`);
    process.exitCode = 1;
  });
}
