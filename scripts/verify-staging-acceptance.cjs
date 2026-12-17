const fs = require('node:fs');
const path = require('node:path');
const { verifyMeetingsRpc } = require('./verify-meetings-rpc.cjs');
const { deployedLazyAssetUrl } = require('./deployed-lazy-asset.cjs');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const APPROVED_STAGING_REF = 'beoutmqttgfyyzndcdxu';
const PRODUCTION_REF = 'iarfxjhahzbhncsaohbg';
const PRODUCTION_HOSTS = new Set(['auris360.app', 'www.auris360.app', 'auris-360.vercel.app']);

function fail(message) {
  const detail = `Staging acceptance: ${message}`;
  console.error(detail);
  if (process.env.GITHUB_ACTIONS === 'true') {
    console.error(`::error title=Staging acceptance failed::${detail.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
  }
  process.exit(1);
}

function required(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) fail(`${name} is required.`);
  return value;
}

function parseHttpsUrl(value, label) {
  let url;
  try { url = new URL(value); } catch (_) { fail(`${label} must be a valid URL.`); }
  if (url.protocol !== 'https:') fail(`${label} must use HTTPS.`);
  return url;
}

function projectRef(value) {
  const url = parseHttpsUrl(value, 'STAGING_SUPABASE_URL');
  if (!url.hostname.endsWith('.supabase.co')) return '';
  return url.hostname.slice(0, -'.supabase.co'.length);
}

async function responseText(url, options = {}) {
  const controller = new AbortController();
  const requestOptions = { ...options };
  const timeoutMs = Number(requestOptions.timeoutMs || 15000);
  delete requestOptions.timeoutMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...requestOptions, signal: controller.signal, redirect: 'follow' });
    const text = await response.text();
    if (response.url.startsWith('https://vercel.com/login') && new URL(url).hostname.endsWith('.vercel.app')) {
      throw new Error('Preview deployment protection rejected the automation bypass secret');
    }
    if (!response.ok) {
      // Retain only these public setup codes, never raw response bodies or
      // credentials, so database setup and server configuration are distinct.
      let setupCode = '';
      if (new URL(url).pathname === '/api/user-administration') {
        try { const code = JSON.parse(text).code; if (['linking_setup_required', 'administration_setup_required'].includes(code)) setupCode = ` [${code}]`; } catch (_) {}
      }
      const error = new Error(`${response.status} ${response.statusText}${setupCode}`);
      error.status = response.status;
      throw error;
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function jsonRequest(url, options = {}) {
  const text = await responseText(url, options);
  try { return text ? JSON.parse(text) : null; } catch (_) { throw new Error('received invalid JSON'); }
}

function retryableRequestError(error) {
  const status = Number(error && error.status || 0);
  return error && error.name === 'AbortError' || status === 429 || status >= 500;
}

async function retryJsonRequest(url, options = {}, retry = {}) {
  const attempts = Math.max(1, Number(retry.attempts || 3));
  const delayMs = Math.max(0, Number(retry.delayMs || 2000));
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try { return await jsonRequest(url, options); }
    catch (error) {
      lastError = error;
      if (attempt === attempts || !retryableRequestError(error)) throw error;
      console.warn(`Staging request attempt ${attempt} failed (${error.message}); retrying.`);
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
  throw lastError;
}

function runtimeConfig(script) {
  const match = String(script).match(/Object\.freeze\((\{[\s\S]*\})\)\s*;/);
  if (!match) fail('Preview /api/runtime-config did not return a valid public configuration.');
  try { return JSON.parse(match[1]); } catch (_) { fail('Preview runtime configuration could not be parsed.'); }
}

function deployedAssetUrl(html, preview, fileName) {
  const escaped = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = String(html).match(new RegExp(`(?:src|href)=["']([^"']*${escaped}(?:\\?[^"']*)?)["']`, 'i'));
  if (!match) fail(`Preview does not publish ${fileName}.`);
  return new URL(match[1], preview).href;
}

function requireMarkers(source, label, markers) {
  for (const marker of markers) {
    if (!String(source).includes(marker)) fail(`${label} is missing its ${marker} functional marker.`);
  }
}

async function verifyLegalReviewAssets(assetSources, preview, previewHeaders) {
  const fileName = 'auris-legal-review-workspace.js';
  const url = deployedLazyAssetUrl({ registrySource: assetSources.get('auris-module-registry.js'), extractionSource: assetSources.get('auris-module-extraction.js'), base: preview, fileName, moduleKey: 'legal', requiredVersion: 'action-legal-review-20261216-1' });
  const source = await responseText(url, { headers: previewHeaders });
  if (source.length < 100) fail(`${fileName} was returned without usable application code.`);
  requireMarkers(source, fileName, ['AurisLegalReviewWorkspace', 'openActionOrigins', 'save_legal_gap']);
  assetSources.set(fileName, source);
  // The helper owns this lazy stylesheet declaration. Do not substitute a local
  // source or send the preview bypass header to a different origin or version.
  const styleName = 'auris-legal-review-workspace.css';
  const styleUrl = new URL(deployedAssetUrl(source, preview, styleName));
  if (styleUrl.origin !== new URL(preview).origin || styleUrl.pathname !== '/' + styleName || styleUrl.username || styleUrl.password || styleUrl.hash) fail(`${styleName} must use its deployment origin and exact asset path.`);
  if (styleUrl.search !== '?v=20261216-1') fail(`${styleName} is missing its 20261216-1 release version.`);
  const style = await responseText(styleUrl.href, { headers: previewHeaders });
  if (style.length < 100) fail(`${styleName} was returned without usable application styles.`);
  requireMarkers(style, styleName, ['#page-legal', 'legal-review']);
  assetSources.set(styleName, style);
}

function reportPathFromArgs() {
  const index = process.argv.indexOf('--report');
  if (index === -1) return '';
  const requested = process.argv[index + 1];
  if (!requested) fail('--report requires a file path.');
  const resolved = path.resolve(root, requested);
  if (!resolved.startsWith(root + path.sep)) fail('Report path must stay inside the repository.');
  return resolved;
}

async function verifyReadOnlyStaging(options = {}) {
  const env = options.env || process.env, fetchImpl = options.fetchImpl || fetch;
  function setting(name) { const value=String(env[name]||'').trim();if(!value)throw Error(`${name} is required for read-only staging verification.`);return value; }
  const preview=new URL(setting('STAGING_APP_URL')),configuredSupabase=new URL(setting('STAGING_SUPABASE_URL'));
  const knownProductionDeployment='auris-360-gdo6m18c6-salomon-wesley-s-projects.vercel.app';
  if(preview.protocol!=='https:'||preview.username||preview.password||preview.port||preview.pathname!=='/'||preview.search||preview.hash||PRODUCTION_HOSTS.has(preview.hostname)||preview.hostname===knownProductionDeployment||!/^auris-360-[a-z0-9-]+-salomon-wesley-s-projects\.vercel\.app$/.test(preview.hostname))throw Error('Read-only verification requires an approved AURIS360 team Preview URL.');
  if(configuredSupabase.protocol!=='https:'||configuredSupabase.username||configuredSupabase.password||configuredSupabase.port||configuredSupabase.origin!==`https://${APPROVED_STAGING_REF}.supabase.co`||configuredSupabase.pathname!=='/'||configuredSupabase.search||configuredSupabase.hash)throw Error('Read-only verification requires the approved isolated staging Supabase project.');
  const bypass=setting('VERCEL_AUTOMATION_BYPASS_SECRET'),checks=[];
  async function request(resource, expectedStatus, input = {}) {
    const target=new URL(resource,preview);
    if(target.origin!==preview.origin||target.username||target.password)throw Error('Preview credentials cannot be sent to another origin.');
    const headers={'x-vercel-protection-bypass':bypass,...input.headers};
    const response=await fetchImpl(target.href,{method:input.method||'GET',headers,body:input.body,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
    if(response.status>=300&&response.status<400)throw Error(`Preview request redirected unexpectedly: ${target.pathname}.`);
    if(response.url&&new URL(response.url).origin!==preview.origin)throw Error('Preview response escaped its approved origin.');
    if(response.status!==expectedStatus)throw Error(`Read-only Preview check ${target.pathname} returned ${response.status}; expected ${expectedStatus}.`);
    return response;
  }
  // Qualify the runtime before any API smoke request. A generated Vercel URL
  // may belong to Production even when its hostname resembles a Preview.
  const runtimeResponse=await request('/api/runtime-config',200),runtimeText=await runtimeResponse.text();
  const runtimeMatch=runtimeText.match(/Object\.freeze\((\{[\s\S]*\})\)\s*;/);
  let runtime;try{runtime=runtimeMatch&&JSON.parse(runtimeMatch[1]);}catch(_){throw Error('Preview runtime configuration could not be parsed.');}
  if(!runtime||runtime.error||runtime.environment!=='preview'||String(runtime.supabaseUrl||'').replace(/\/$/,'')!==configuredSupabase.origin)throw Error('Preview runtime is not connected exclusively to the approved staging environment.');
  if(!require('../api/runtime-config.js').safePublicKey(runtime.supabaseAnonKey))throw Error('Preview runtime has no safe public key.');
  if(!/no-store/i.test(runtimeResponse.headers.get('cache-control')||''))throw Error('Preview runtime must not be cached.');
  const expectedSha=String(env.EXPECTED_DEPLOYMENT_SHA||'').trim().toLowerCase(),deployedSha=String(runtime.releaseSha||'').toLowerCase();
  if(expectedSha&&(!/^[a-f0-9]{7,40}$/.test(expectedSha)||!(deployedSha.startsWith(expectedSha)||expectedSha.startsWith(deployedSha)&&deployedSha.length>=7)))throw Error('Preview does not identify the requested release commit.');
  checks.push({label:'Preview environment and isolated data project',passed:true,read_only:true});
  const shellResponse=await request('/',200),html=await shellResponse.text();
  for(const marker of ['id="login-screen"','id="auris-core-runtime"','auris-account-security-loader.js'])if(!html.includes(marker))throw Error('Preview did not serve the reviewed security application shell.');
  if(shellResponse.headers.get('x-content-type-options')?.toLowerCase()!=='nosniff'||shellResponse.headers.get('x-frame-options')?.toUpperCase()!=='DENY'||!/frame-ancestors\s+'none'/i.test(shellResponse.headers.get('content-security-policy')||''))throw Error('Preview is missing its enforced browser security headers.');
  checks.push({label:'Application shell and enforced security headers',passed:true,read_only:true});
  const hash=text=>crypto.createHash('sha256').update(String(text).replace(/\r\n?/g,'\n')).digest('hex');
  for(const fileName of ['auris-core.js','auris-account-security-loader.js','auris-account-security.js','auris-secure-session.js','auris-private-files.js']){
    const escaped=fileName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),match=html.match(new RegExp(`(?:src|href)=["']([^"']*${escaped}(?:\\?[^"']*)?)["']`,'i'));
    if(!match)throw Error(`Preview does not publish ${fileName}.`);
    const target=new URL(match[1],preview);if(target.origin!==preview.origin||target.pathname!=='/'+fileName||target.username||target.password)throw Error('A security asset does not use its exact Preview origin and path.');
    const response=await request(target.href,200),text=await response.text();
    if(!/javascript|ecmascript/i.test(response.headers.get('content-type')||'')||hash(text)!==hash(fs.readFileSync(path.join(root,fileName),'utf8')))throw Error(`${fileName} does not match the reviewed checkout.`);
    checks.push({label:fileName,passed:true,read_only:true,sha256:hash(text)});
  }
  const jsonHeaders={'Content-Type':'application/json',Origin:preview.origin};
  const smoke=[
    ['Session method restriction','/api/auth-session',405,{}],
    ['Session restore without a cookie','/api/auth-session',401,{method:'POST',headers:jsonHeaders,body:JSON.stringify({action:'restore'})}],
    ['Session unknown action','/api/auth-session',400,{method:'POST',headers:jsonHeaders,body:JSON.stringify({action:'unknown_probe'})}],
    ['Session non-JSON denial','/api/auth-session',403,{method:'POST',headers:{'Content-Type':'text/plain',Origin:preview.origin},body:'restore'}],
    ['Session cross-origin denial','/api/auth-session',403,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://invalid.example'},body:JSON.stringify({action:'restore'})}],
    ['Account API requires authentication','/api/user-administration',401,{method:'POST',headers:jsonHeaders,body:JSON.stringify({action:'list_account_links'})}],
    ['AI API requires authentication','/api/ai',401,{method:'POST',headers:jsonHeaders,body:'{}'}],
    ['Document extraction requires authentication','/api/extract-document',401,{method:'POST',headers:jsonHeaders,body:'{}'}]
  ];
  for(const [label,resource,status,input] of smoke){
    const response=await request(resource,status,input),text=await response.text();
    let body;try{body=JSON.parse(text);}catch(_){throw Error(`Security denial did not return JSON: ${resource}.`);}
    if(!body||body.access_token||body.refresh_token||typeof body.error!=='string')throw Error(`Security denial returned unexpected session data: ${resource}.`);
    checks.push({label,passed:true,read_only:true,http_status:response.status});
  }
  return {generated_at:new Date().toISOString(),status:'passed',mode:'read_only_security_smoke',preview_host:preview.hostname,staging_project_ref:APPROVED_STAGING_REF,deployed_release_sha:runtime.releaseSha||null,checks,mutation_scope:'No sign-in, tenant records, uploads, invitations, MFA enrollment, bucket changes or activation requested.',limitations:['Authenticated cookie persistence and successful sessions were not tested.','MFA enrollment/recovery, tenant denial and private Storage HTTP acceptance remain separate gates.','No existing application credentials or browser cookies were read or extracted.']};
}

async function main(options = {}) {
  const args=options.args||process.argv;
  if(!args.includes('--synthetic-fixtures')){
    const evidence=await verifyReadOnlyStaging(options),reportPath=options.report===false?'':reportPathFromArgs();
    if(reportPath){fs.mkdirSync(path.dirname(reportPath),{recursive:true});fs.writeFileSync(reportPath,`${JSON.stringify(evidence,null,2)}\n`,{flag:'wx'});}
    if(options.log!==false)console.log(`Read-only staging security smoke passed: ${evidence.checks.length} checks on ${evidence.preview_host}; synthetic fixtures were not enabled.`);
    return evidence;
  }
  const preview = parseHttpsUrl(required('STAGING_APP_URL'), 'STAGING_APP_URL');
  const configuredSupabase = parseHttpsUrl(required('STAGING_SUPABASE_URL'), 'STAGING_SUPABASE_URL');
  const anonKey = required('STAGING_SUPABASE_ANON_KEY');
  const email = required('STAGING_TEST_EMAIL');
  const password = required('STAGING_TEST_PASSWORD');
  const vercelBypassSecret = required('VERCEL_AUTOMATION_BYPASS_SECRET');
  const previewHeaders = { 'x-vercel-protection-bypass': vercelBypassSecret };

  if (PRODUCTION_HOSTS.has(preview.hostname.toLowerCase())) fail('Production application URLs are forbidden.');
  const expectedRef = projectRef(configuredSupabase.href);
  if (expectedRef === PRODUCTION_REF) fail('The production Supabase project is forbidden.');
  if (expectedRef !== APPROVED_STAGING_REF) fail(`Expected approved staging project ${APPROVED_STAGING_REF}.`);

  const appHtml = await responseText(new URL('/', preview).href, { headers: previewHeaders })
    .catch((error) => fail(`preview shell verification failed (${error.message}).`));
  requireMarkers(appHtml, 'Preview shell', ['name="auris-build"', 'id="page-executive"', 'id="page-kpi"', 'id="page-documents"']);

  const assetSources = new Map();
  const emergencyRecordSource=await responseText(deployedAssetUrl(appHtml,preview,'auris-emergency-records.js'),{headers:previewHeaders});
  requireMarkers(emergencyRecordSource,'Emergency equipment records',['emEqOpenRecordRequest','emEqAssertEditor']);
  assetSources.set('auris-emergency-records.js',emergencyRecordSource);
  const chemicalRecordSource=await responseText(deployedAssetUrl(appHtml,preview,'auris-chemical-records.js'),{headers:previewHeaders});
  requireMarkers(chemicalRecordSource,'Chemical records',['chemOpenRecordRequest','chemAssertEditor']);
  assetSources.set('auris-chemical-records.js',chemicalRecordSource);
  for(const [fileName,markers] of [['chemical-review-status.js',['AurisChemicalStatus','provenance:provenance','evidence:evidence']],['chemical-review-workspace.css',['chem-status-summary','chem-filter-sheet']],['auris-chemical-product-save.js',['async function chemSave()','ccuProductSaveState']]]){
    const source=await responseText(deployedAssetUrl(appHtml,preview,fileName),{headers:previewHeaders});
    requireMarkers(source,fileName,markers);assetSources.set(fileName,source);
  }
  const fireRecordSource=await responseText(deployedAssetUrl(appHtml,preview,'auris-fire-records.js'),{headers:previewHeaders});
  requireMarkers(fireRecordSource,'Fire certificate records',['fireOpenRecordRequest','fireAssertEditor']);
  assetSources.set('auris-fire-records.js',fireRecordSource);
  for(const [fileName,markers] of [
    ['fire-review-status.js',['AurisFireStatus','renewalPending:pending','expiryDate:dateText']],
    ['fire-review-workspace.js',['AurisFireRecordUI','assertIntent:assertIntent','restoreOrigin:restoreOrigin']],
    ['auris-fire-layout-workspace.js',['fireLayoutAssert','fireSaveLayoutState','fireSelectLayoutPlan']],
    ['auris-fire-workflow.js',['fireViewInspection','fireViewEquipment']],
    ['fire-review-workspace.css',['#page-fire','fire-filter-sheet','fire-review-detail']]
  ]){
    const source=await responseText(deployedAssetUrl(appHtml,preview,fileName),{headers:previewHeaders});
    requireMarkers(source,fileName,markers);assetSources.set(fileName,source);
  }
  for(const [fileName,markers] of [
    ['ppe-review-status.js',['AurisPpeStatus','expiryScope:expiryScope','metricLabels:metricLabels']],
    ['ppe-review-workspace.js',['AurisPpeRecordUI','assertIntent:assertIntent','restoreOrigin:restoreOrigin']],
    ['auris-ppe-core-workspace.js',['ppePersistEditor','ppeExpiryFilter','ppeLoadInventory']],
    ['auris-ppe-workflow.js',['AurisPpeStock','recordStock','submitStock']],
    ['auris-ppe-records.js',['AurisPpeRecords','ppeBeginEditor','ppeAssertEditor']],
    ['ppe-review-workspace.css',['#page-ppe','ppe-stock-dialog','ppe-filter-sheet']]
  ]){
    const source=await responseText(deployedAssetUrl(appHtml,preview,fileName),{headers:previewHeaders});
    requireMarkers(source,fileName,markers);assetSources.set(fileName,source);
  }
  for(const fileName of ['auris-atex-records.js','auris-atex-records.css']){
    const source=await responseText(deployedAssetUrl(appHtml,preview,fileName),{headers:previewHeaders});
    requireMarkers(source,fileName,fileName.endsWith('.js')?['atexOpenRecordRequest','atexAssertEditor']:['atex-record-dialog']);
    assetSources.set(fileName, source);
  }
  for(const fileName of ['auris-fleet-records.js','auris-fleet-records.css']){
    const source=await responseText(deployedAssetUrl(appHtml,preview,fileName),{headers:previewHeaders});
    requireMarkers(source,fileName,fileName.endsWith('.js')?['fleetOpenLinkedRecord','fleetAssertEditor']:['fleet-readonly-window']);
    assetSources.set(fileName,source);
  }
  for(const fileName of ['auris-tools-records.js','auris-tools-records.css']){
    const source=await responseText(deployedAssetUrl(appHtml,preview,fileName),{headers:previewHeaders});
    requireMarkers(source,fileName,fileName.endsWith('.js')?['toolsOpenLinkedRecord','assertSession','AurisToolsRecords','beginIntent','assertView','beginEditor']:['equipment-window','equipment-fields']);
    assetSources.set(fileName,source);
  }
  {
    const fileName='auris-audit-records.css',source=await responseText(deployedAssetUrl(appHtml,preview,fileName),{headers:previewHeaders});
    requireMarkers(source,fileName,['#page-inspection','#audit-register-list','audit-review-filters']);assetSources.set(fileName,source);
  }
  for (const fileName of ['auris-work-schedule-workspace.js','auris-work-schedule-workspace.css','auris-work-gantt.js','auris-work-gantt.css']) {
    const url=deployedAssetUrl(appHtml,preview,fileName);if(fileName==='auris-work-schedule-workspace.js'&&!new URL(url).search.includes('audits-review-20261212-1'))fail('Linked Work inspection asset is missing its Audits release version.');
    const source = await responseText(url, { headers: previewHeaders });
    requireMarkers(source, fileName, fileName==='auris-work-gantt.js' ? ['AurisWorkGantt','mount:mount'] : fileName==='auris-work-gantt.css' ? ['.awg-shell','.awg-bar'] : fileName.endsWith('.js') ? ['wsOpenRecordRequest','assertSession'] : ['ws-record-window','ws-record-fields']);
    assetSources.set(fileName, source);
  }
  for (const fileName of ['auris-module-registry.js', 'auris-platform-services.js', 'auris-module-runtime.js', 'auris-application-lifecycle.js', 'auris-application-lifecycle-persistence.js', 'auris-command-centre.js', 'auris-view-engine.js', 'auris-record-workspace.js', 'auris-action-record-workspace.js', 'auris-record-edit-session.js', 'auris-form-draft.js', 'kpi-editor-drafts.js', 'auris-action-editor.js', 'auris-action-list-workspace.js', 'auris-moc-list-workspace.js', 'auris-moc-record-workspace.js', 'auris-toolbox-list-workspace.js', 'auris-toolbox-record-workspace.js', 'auris-permit-list-workspace.js', 'auris-permit-record-workspace.js', 'auris-risk-list-workspace.js', 'auris-incident-list-workspace.js', 'auris-tools-list-workspace.js', 'auris-audit-list-workspace.js', 'auris-contractor-list-workspace.js', 'auris-fleet-list-workspace.js', 'auris-atex-list-workspace.js', 'auris-fire-list-workspace.js', 'auris-chemical-list-workspace.js', 'auris-legal-list-workspace.js', 'auris-ppe-list-workspace.js', 'auris-ohealth-list-workspace.js', 'auris-emergency-list-workspace.js', 'auris-esg-list-workspace.js', 'auris-noise-list-workspace.js', 'auris-meetings-list-workspace.js', 'auris-reporting-engine.js', 'auris-dashboard-designer.js', 'auris-automation-engine.js', 'auris-automation-centre.js', 'auris-integration-engine.js', 'auris-integration-centre.js', 'auris-module-extraction.js', 'auris-extracted-module-adapters.js', 'auris-module-layout.js', 'auris-workflow-service.js', 'auris-approval-centre.js', 'auris-priority-module-adapters.js', 'auris-applications-admin.js', 'auris-workflow-studio.js', 'auris-work-centre.js', 'auris-core.js', 'kpi-definition-editor.js', 'kpi-module-upgrade.js', 'kpi-workflow.js', 'kpi-data-source.js', 'safety-engagement.js', 'document-control-upgrade.js']) {
    const source = await responseText(deployedAssetUrl(appHtml, preview, fileName), { headers: previewHeaders })
      .catch((error) => fail(`${fileName} deployment verification failed (${error.message}).`));
    if (source.length < 100) fail(`${fileName} was returned without usable application code.`);
    assetSources.set(fileName, source);
  }
  const trainingPlanSource = await responseText(deployedAssetUrl(appHtml, preview, 'auris-training-plan-list-workspace.js'), { headers: previewHeaders })
    .catch((error) => fail(`auris-training-plan-list-workspace.js deployment verification failed (${error.message}).`));
  if (trainingPlanSource.length < 100) fail('auris-training-plan-list-workspace.js was returned without usable application code.');
  assetSources.set('auris-training-plan-list-workspace.js', trainingPlanSource);
  await verifyLegalReviewAssets(assetSources, preview, previewHeaders);
  for (const [fileName, markers] of [
    ['auris-navigation-trail.js', ['AurisNavigationTrail', 'handlePopState:handlePopState', 'back:back']],
    ['auris-source-action-sync.js', ['AurisSourceActions', 'create:create', 'synchronize:synchronize']],
    ['meeting-action-status.js', ['AurisMeetingActions', "version:'1.0.0'", 'load:load', 'project:project']]
  ]) {
    const source = await responseText(deployedAssetUrl(appHtml, preview, fileName), { headers: previewHeaders });
    requireMarkers(source, fileName, markers);
    assetSources.set(fileName, source);
  }
  for (const [fileName, moduleKey, requiredVersion, markers] of [
    ['incident-management-upgrade.js', 'events', 'incident-ui-20261128-1', ['async function loadAll', 'window.imv2SaveForm']],
    ['incident-record-reports.js', 'events', 'record-views-20261128-1', ['AurisIncidentReports', 'load:load', 'print:print']],
    ['inspection-print-reports.js', 'inspection', 'record-views-20261128-1', ['AurisInspectionReports', 'print:print']]
  ]) {
    const url = deployedLazyAssetUrl({ registrySource: assetSources.get('auris-module-registry.js'), extractionSource: assetSources.get('auris-module-extraction.js'), base: preview, fileName, moduleKey, requiredVersion });
    const source = await responseText(url, { headers: previewHeaders });
    if (source.length < 100) fail(`${fileName} was returned without usable application code.`);
    requireMarkers(source, fileName, markers);
    assetSources.set(fileName, source);
  }
  for (const [fileName, marker] of [['tools-equipment-upgrade.js', 'AurisToolsWorkflow'], ['tools-print-reports.js', 'AurisToolsPrint'], ['fleet-print-reports.js', 'AurisFleetPrint'], ['module-print-catalogue.js','AurisPrintCatalogue'], ['operational-print-catalogue.js',"register('events'"], ['specialist-print-catalogue.js',"register('ohealth'"], ['governance-print-catalogue.js',"register('settings'"], ['platform-print-catalogue.js',"register('dashboard'"]]) {
    const url = ['tools-equipment-upgrade.js','tools-print-reports.js'].includes(fileName)
      ? deployedLazyAssetUrl({registrySource:assetSources.get('auris-module-registry.js'),extractionSource:assetSources.get('auris-module-extraction.js'),base:preview,moduleKey:'tools',fileName,requiredVersion:'tools-review-20261212-1'})
      : deployedAssetUrl(appHtml, preview, fileName);
    const source = await responseText(url, { headers: previewHeaders })
      .catch((error) => fail(`${fileName} deployment verification failed (${error.message}).`));
    requireMarkers(source, fileName, [marker]);
    assetSources.set(fileName, source);
  }

  requireMarkers(assetSources.get('module-print-catalogue.js'),'PPE captured report scopes',['scopeHeading','data-ppe-report-summary']);
  requireMarkers(assetSources.get('tools-print-reports.js'),'Tools captured report scopes',['AurisToolsPrint','data-tools-report-summary']);
  {
    const fileName='auris-audit-records.js',url=deployedLazyAssetUrl({registrySource:assetSources.get('auris-module-registry.js'),extractionSource:assetSources.get('auris-module-extraction.js'),base:preview,moduleKey:'inspection',fileName,requiredVersion:'audits-review-20261212-1'});
    const source=await responseText(url,{headers:previewHeaders});requireMarkers(source,fileName,['AurisAuditRecords','beginIntent:beginIntent','assertView:assertView','beginEditor:beginEditor','syncWorkspace:syncWorkspace']);assetSources.set(fileName,source);
  }
  const functionalViews = [
    ['Executive Dashboard', 'auris-core.js', ['async function loadExecutive()', 'No open incidents']],
    ['Objective and KPI definition editor', 'kpi-definition-editor.js', ['function openObjModal(', 'async function kpiSaveObjective(', 'function openKpiAddModal(', 'async function kpiSaveKPI(', 'function kpiDefinitionCheckContext(']],
    ['Monthly KPI Follow-up', 'kpi-module-upgrade.js', ['No KPI data is available.', 'kpiXRenderMonthly']],
    ['Safety Engagement', 'safety-engagement.js', ['page-engagement', 'No engagement results for']],
    ['Document Control', 'document-control-upgrade.js', ['Loading Document Control', 'No documents']]
  ];
  for (const [label, asset, markers] of functionalViews) requireMarkers(assetSources.get(asset), label, markers);
  requireMarkers(assetSources.get('kpi-data-source.js'), 'Governed KPI data sources', [
    "version:'1.0.0'", 'configure_kpi_indicator_source', 'refresh_kpi_indicator_month', 'override_kpi_monthly_result', 'function showFailure('
  ]);
  requireMarkers(assetSources.get('kpi-workflow.js'), 'Governed KPI workflow controls', [
    "version:'1.1.2'", 'Submit for verification', 'Retry workflow', 'function enhanceDrawer(', 'function retryWorkflow('
  ]);

  const registrySource = assetSources.get('auris-module-registry.js');
  requireMarkers(registrySource, 'Module registry', [
    "version:'2.2.0'", 'platformVersion:platformVersion', 'module.compatibility=freezeCompatibility',
    "key:'executive'", "loader:'loadExecutive'",
    "key:'kpi'", "loader:'kpiLoadAll'",
    "key:'engagement'", "loader:'loadSafetyEngagement'",
    "key:'documents'", "loader:'loadDocs'"
  ]);
  requireMarkers(assetSources.get('auris-application-lifecycle.js'), 'Application lifecycle', [
    "version:'1.0.0'", 'planUpgrade:planUpgrade', 'compatibility:compatibility', 'redactError:redactError', 'renderOperations:renderOperations'
  ]);
  requireMarkers(assetSources.get('auris-application-lifecycle-persistence.js'), 'Application lifecycle persistence', [
    "version:'1.0.0'", 'begin_application_upgrade', 'finish_application_upgrade', 'rollback_application_release'
  ]);
  requireMarkers(assetSources.get('auris-command-centre.js'), 'Command centre', [
    "version:'1.0.0'", 'catalogue:catalogue', 'execute:execute', 'toggleFavourite:toggleFavourite', 'diagnostics:diagnostics'
  ]);
  requireMarkers(assetSources.get('auris-view-engine.js'), 'Application view engine', [
    "version:'1.2.0'", 'definition:definition', 'model:model', 'mount:mount', 'diagnostics:diagnostics'
  ]);
  requireMarkers(assetSources.get('auris-record-workspace.js'), 'Record workspace engine', [
    "version:'1.2.0'", 'registerAdapter:registerAdapter', 'exactSource:exactSource', 'model:model', 'open:open', 'diagnostics:diagnostics', 'assertCurrentSession', 'data-record-feedback'
  ]);
  requireMarkers(assetSources.get('auris-form-draft.js'), 'Form draft session', ["version:'1.0.0'", 'function protect(']);
  requireMarkers(assetSources.get('kpi-editor-drafts.js'), 'KPI draft controls', ['function begin(', 'function canSave(', 'Restore draft']);
  requireMarkers(assetSources.get('auris-record-edit-session.js'), 'Record edit session', ["version:'1.0.0'", 'assertCurrent', 'return=representation']);
  requireMarkers(assetSources.get('auris-action-editor.js'), 'Master Action editor', ['mapEditorCommit', 'mapEditorWorkflow', 'mapEditorLeave']);
  requireMarkers(assetSources.get('auris-action-record-workspace.js'), 'Master Action record workspace', [
    "version:'1.0.0'", 'explicitOnly:true', 'assertSession', 'availableActions', 'open:open', 'load:load'
  ]);
  requireMarkers(assetSources.get('auris-action-list-workspace.js'), 'Master Action list workspace', [
    "version:'1.1.0'", 'assertSession', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-moc-list-workspace.js'), 'Management of Change list workspace', [
    "version:'1.0.0'", 'assertSession', 'legacyRecord:legacyRecord', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-moc-record-workspace.js'), 'Management of Change record workspace', [
    "version:'1.0.0'", 'explicitOnly:true', 'assertRecord', 'assertSession', 'availableActions', 'open:open', 'load:load'
  ]);
  requireMarkers(assetSources.get('auris-permit-list-workspace.js'), 'Permit to Work list workspace', [
    "version:'1.0.0'", 'assertSession', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-risk-list-workspace.js'), 'Risk Assessment list workspace', [
    "version:'1.0.0'", 'assertSession', 'riskSummary:riskSummary', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-incident-list-workspace.js'), 'Incident Management list workspace', [
    "version:'1.0.0'", 'assertSession', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-tools-list-workspace.js'), 'Tools & Equipment list workspace', [
    "version:'1.1.0'", 'assertSession', 'inspectionFor:inspectionFor', 'project:project', 'mount:mount', 'describe:describe', 'readiness:readiness', 'restriction:restriction', 'custody:custody', 'dateText:dateText', 'resultLabel:resultLabel', 'checklist:checklist'
  ]);
  requireMarkers(assetSources.get('auris-audit-list-workspace.js'), 'Audits & Inspections list workspace', [
    "version:'1.0.0'", 'assertSession', 'scoreSummary:scoreSummary', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-contractor-list-workspace.js'), 'Contractor Management list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-fleet-list-workspace.js'), 'Fleet Management list workspace', [
    "version:'1.0.0'", 'assertSession', 'checkState:checkState', 'project:project', 'mount:mount', 'describeVehicle:describeVehicle', 'isMonthly:isMonthly', 'fuelSummary:fuelSummary', 'periodScope:periodScope'
  ]);
  for(const [fileName,markers] of [['auris-esg-module.js',['function esgFuelNew(options)','options.equipmentId','esgEditingContext===context']],['auris-esg-followup.js',['function esgLoadFuelAssets(row,options)','options.requireAvailable']]]){
    const source=await responseText(deployedAssetUrl(appHtml,preview,fileName),{headers:previewHeaders});requireMarkers(source,'Fleet guarded ESG entry · '+fileName,markers);assetSources.set(fileName,source);
  }
  requireMarkers(assetSources.get('auris-atex-list-workspace.js'), 'ATEX Areas list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-fire-list-workspace.js'), 'Fire Certificates list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-chemical-list-workspace.js'), 'Chemical Control list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'sdsState:sdsState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-legal-list-workspace.js'), 'Legal Compliance list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-ppe-list-workspace.js'), 'PPE list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-ohealth-list-workspace.js'), 'Occupational Health list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-emergency-list-workspace.js'), 'Emergency equipment list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-esg-list-workspace.js'), 'Environmental inspection list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-noise-list-workspace.js'), 'Noise survey list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-meetings-list-workspace.js'), 'HSE meeting list workspace', [
    "version:'1.0.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-training-plan-list-workspace.js'), 'Training plan list workspace', [
    "version:'1.1.0'", 'assertSession', 'dateState:dateState', 'project:project', 'mount:mount', 'referenceFor:referenceFor', 'timingFor:timingFor'
  ]);
  requireMarkers(assetSources.get('auris-toolbox-record-workspace.js'), 'Toolbox talk record workspace', [
    "version:'1.0.0'", 'explicitOnly:true', 'assertRecord', 'assertSession', 'availableActions', 'open:open', 'load:load'
  ]);
  requireMarkers(assetSources.get('auris-toolbox-list-workspace.js'), 'Toolbox talk list workspace', [
    "version:'1.0.0'", 'assertSession', 'project:project', 'mount:mount'
  ]);
  requireMarkers(assetSources.get('auris-permit-record-workspace.js'), 'Permit to Work record workspace', [
    "version:'1.0.0'", 'explicitOnly:true', 'assertRecord', 'assertSession', 'availableActions', 'open:open', 'load:load'
  ]);
  requireMarkers(assetSources.get('auris-reporting-engine.js'), 'Reporting and analysis engine', [
    "version:'1.0.0'", 'definition:definition', 'aggregate:aggregate', 'csv:csv', 'mount:mount', 'diagnostics:diagnostics'
  ]);
  requireMarkers(assetSources.get('auris-dashboard-designer.js'), 'Dashboard designer', [
    "version:'1.0.0'", 'configuration:configuration', 'mount:mount', 'diagnostics:diagnostics'
  ]);
  requireMarkers(assetSources.get('auris-automation-engine.js'), 'Automation engine', [
    "version:'1.0.0'", 'definition:definition', 'plan:plan', 'execute:execute', 'diagnostics:diagnostics'
  ]);
  requireMarkers(assetSources.get('auris-automation-centre.js'), 'Automation Centre', [
    "version:'1.0.0'", 'mount:mount', 'load:load', 'canManage:canManage'
  ]);
  requireMarkers(assetSources.get('auris-integration-engine.js'), 'Integration engine', [
    "version:'1.5.0'", 'connection:connection', 'event:event', 'delivery:delivery', 'exportCsv:exportCsv', 'parseCsv:parseCsv', 'importPlan:importPlan', 'stagedImport:stagedImport', 'stagedReconciliation:stagedReconciliation', 'mappingProfile:mappingProfile', 'mappedImport:mappedImport', 'stagedMappedImport:stagedMappedImport', 'exchangeSchedule:exchangeSchedule', 'scheduledMappedImport:scheduledMappedImport', 'genericMappedRows:genericMappedRows'
  ]);
  requireMarkers(assetSources.get('auris-integration-centre.js'), 'Integration Centre', [
    "version:'1.4.0'", 'mount:mount', 'load:load', 'canManage:canManage', 'Governed recurring data intake', 'queue_data_exchange_run', 'Save schedule draft', 'Safe rollback'
  ]);
  requireMarkers(assetSources.get('auris-module-runtime.js'), 'Module runtime', [
    "version:'2.0.0'", 'activate:activate', 'readiness:readiness', "'auris:module-'+phase"
  ]);
  requireMarkers(assetSources.get('auris-module-extraction.js'), 'Module extraction boundary', [
    "version:'1.0.0'", 'prepare:prepare', 'isolateFailure:isolateFailure', 'safeAsset:safeAsset'
  ]);
  requireMarkers(assetSources.get('auris-extracted-module-adapters.js'), 'Extracted module adapters', [
    "version:'1.0.0'", 'contextFor:contextFor', 'auris:extracted-module-ready'
  ]);
  requireMarkers(assetSources.get('auris-platform-services.js'), 'Platform services', [
    "version:'1.0.0'", 'configure:configure', 'notifications:facade'
  ]);
  requireMarkers(assetSources.get('auris-module-layout.js'), 'Module layout', [
    "version:'1.0.0'", 'mount:mount', 'setView:setView', 'normaliseViews:normaliseViews'
  ]);
  requireMarkers(assetSources.get('auris-workflow-service.js'), 'Workflow service', [
    "version:'3.0.0'", 'review:review', 'simulate:simulate', 'requireTransition:requireTransition', 'transition:transition'
  ]);
  requireMarkers(assetSources.get('auris-approval-centre.js'), 'Approval Centre service', [
    "version:'3.0.0'", 'registerAdapters:registerAdapters', 'assertSource:assertSource', 'decide:decide'
  ]);
  requireMarkers(assetSources.get('auris-priority-module-adapters.js'), 'Priority module adapters', [
    "version:'1.0.0'", "risk:{", "permit:{", "documents:{", "moc:{", "actions:{"
  ]);
  requireMarkers(assetSources.get('auris-applications-admin.js'), 'Applications administration', [
    "version:'1.0.0'", 'planEnable:planEnable', 'planDisable:planDisable', 'renderPortfolio:renderPortfolio'
  ]);
  requireMarkers(assetSources.get('auris-workflow-studio.js'), 'Visual Workflow Studio', [
    "version:'1.0.0'", 'Save draft', 'Simulate transition', 'Export reviewed JSON', 'Import reviewed JSON'
  ]);
  requireMarkers(assetSources.get('auris-work-centre.js'), 'Unified Work and Activity Centre', [
    "version:'1.0.0'", 'Offline read-only view', 'addActivity:addActivity', 'delegate:delegate', 'openSource:openSource'
  ]);
  const coreSource = assetSources.get('auris-core.js');
  requireMarkers(coreSource, 'Module navigation', [
    'function moduleLoaderFor(pageKey)',
    'window.AurisModuleRegistry',
    'pageLoader=navigationTicket?.reuse?function(){}:moduleLoaderFor(name)',
    'reuseView:!!navigationTicket?.reuse'
  ]);
  requireMarkers(coreSource, 'Workspace profile', ['companies:companies!profiles_company_id_fkey(*)']);

  const runtime = runtimeConfig(await responseText(new URL('/api/runtime-config', preview).href, {
    headers: previewHeaders
  }).catch((error) => fail(`preview runtime verification failed (${error.message}).`)));
  if (runtime.error) fail(`Preview rejected its runtime configuration: ${runtime.error}`);
  if (runtime.environment !== 'preview') fail(`Expected a Preview deployment, received ${runtime.environment || 'unknown'}.`);
  if (projectRef(runtime.supabaseUrl) !== APPROVED_STAGING_REF) fail('Preview is not connected to the approved staging project.');
  if (runtime.supabaseUrl.replace(/\/$/, '') !== configuredSupabase.href.replace(/\/$/, '')) fail('Preview and acceptance secret reference different staging URLs.');

  const base = configuredSupabase.href.replace(/\/$/, '');
  const auth = await retryJsonRequest(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    timeoutMs: 30000
  }, { attempts: 3, delayMs: 2000 }).catch((error) => fail(`staging sign-in failed (${error.message}).`));
  if (!auth || !auth.access_token || !auth.user || !auth.user.id) fail('Staging sign-in returned no authenticated identity.');

  const headers = { apikey: anonKey, Authorization: `Bearer ${auth.access_token}`, Accept: 'application/json' };
  const rest = async (resource) => jsonRequest(`${base}/rest/v1/${resource}`, { headers });
  const restWrite = async (resource, body) => jsonRequest(`${base}/rest/v1/${resource}`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(body)
  });
  const profiles = await rest(`profiles?id=eq.${encodeURIComponent(auth.user.id)}&select=*,companies:companies!profiles_company_id_fkey(*)`)
    .catch((error) => fail(`workspace profile and owning-company verification failed (${error.message}).`));
  const profile = Array.isArray(profiles) && profiles.length === 1 ? profiles[0] : null;
  if (profile?.id !== auth.user.id || !profile.company_id || !profile.role) fail('Staging identity has no usable application profile.');
  if (String(profile.status || '').toLowerCase() !== 'active') fail('Staging test profile is not active.');

  const company = profile.companies;
  if (company?.id !== profile.company_id || company.name !== 'AURIS360 Staging Test') {
    fail('Authenticated profile is not assigned to the dedicated staging tenant.');
  }

  const minutesRpc = await verifyMeetingsRpc({
    supabaseUrl: runtime.supabaseUrl, publicKey: anonKey, accessToken: auth.access_token,
    expectedProjectRef: APPROVED_STAGING_REF
  }).catch((error) => fail(error.message));

  const companyFilter = `company_id=eq.${encodeURIComponent(profile.company_id)}`;
  const sources = [
    ['Permit approval document snapshots (apply 20261013100000_permit_reference_approval_snapshot.sql if missing)', `permits?select=id,company_id,linked_reference_snapshot&${companyFilter}&limit=1`],
    ['Equipment inspection lifecycle (apply 20260911030000_tool_inspection_record_lifecycle.sql if missing)', `tool_inspections?select=id,tool_id,inspection_date,overall_result,status,archived_at,archived_by,archived_by_name,archive_reason,updated_at&status=eq.active&${companyFilter}&order=inspection_date.desc&limit=1`],
    ['Pre-start inspection forms (apply 20260909180000_inspection_prestart_form_fields.sql if missing)', `inspections?select=id,items,activity,location,inspection_time,duration_hours,supervisor,team_members,ra_ref,ptw_ref,tbt_done,tbt_topics,stop_work_briefed,decision,decision_notes,hazards,controls,ppe_required,ppe_extra,prestart_signed_at&${companyFilter}&limit=1`],
    ['Executive Dashboard', `events?select=id&${companyFilter}&limit=1`],
    ['Executive Dashboard actions', `action_tracker?select=id&${companyFilter}&limit=1`],
    ['Toolbox Talks (apply 20260907010000_toolbox_talk_save_fields.sql if missing)', `toolbox_talks?select=id,tbt_ref,topic_category,presenter,duration_mins,incidents_referenced&${companyFilter}&limit=1`],
    ['Monthly KPI Follow-up', `kpi_monthly_data?select=id&${companyFilter}&limit=1`],
    ['Governed KPI definitions', `kpis_v2?select=id,description,data_provider,data_source,reviewer,approver,approval_status,lifecycle_revision,lifecycle_reason,submitted_by,submitted_at,verified_by,verified_at,approved_by,approved_at,locked_by,locked_at&${companyFilter}&limit=1`],
    ['Planned KPI months (apply 20260911010000_kpi_planned_reporting_months.sql if missing)', `kpis_v2?select=id,frequency,planned_months&${companyFilter}&limit=1`],
    ['Retained chemical SDS (apply 20260911020000_chemical_sds_document_storage.sql if missing)', `chemical_register?select=id,sds_file_url,sds_file_path,sds_file_mime&${companyFilter}&limit=1`],
    ['Retained SDS versions (apply 20260911020000_chemical_sds_document_storage.sql if missing)', `chemical_sds_versions?select=id,file_url,file_path,file_mime&${companyFilter}&limit=1`],
    ['Completed meeting minutes', `hse_meetings?select=id,title,series_id,scheduled_date,status,meeting_date,minutes,agenda_items,recommendations&${companyFilter}&limit=1`],
    ['Removed meeting occurrences (apply 20261125010000_meeting_occurrences.sql if missing)', `meeting_occurrence_exceptions?select=id,company_id,series_id,scheduled_date,status&${companyFilter}&limit=1`],
    ['Governed KPI sources', `kpi_indicators?select=id,source_mode,source_metric,source_revision&${companyFilter}&limit=1`],
    ['Workflow governance', `workflow_policy_versions?select=id,module_key,status,version,revision&${companyFilter}&limit=1`],
    ['Approval governance', `approval_requests?select=id,module_name,source_record_id,source_page,source_adapter_key,from_state,to_state,status,revision&${companyFilter}&limit=1`],
    ['Safety Engagement', `engagement_configuration_versions?select=id&${companyFilter}&limit=1`],
    ['Document Control', `documents?select=id&${companyFilter}&limit=1`],
    ['Staging site', `sites?select=id,name,updated_at&${companyFilter}&limit=1`]
  ];
  const checks = [
    { label: 'Workspace profile and owning company', accessible: true, read_only: true },
    { label: 'Atomic HSE minutes save RPC installation', ...minutesRpc }
  ];
  // Preview only: exercise the deployed administrator endpoint and its service
  // RPC without creating a login, sending an invitation or applying a link.
  const identityPreview = await jsonRequest(new URL('/api/user-administration', preview).href, {
    method: 'POST', headers: { ...previewHeaders, 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.access_token },
    body: JSON.stringify({ action: 'preview_user_person', user_id: profile.id })
  }).catch((error) => fail(`People/user linking preview is unavailable (${error.message}); apply the People/user linking database migration and verify the staging administrator service configuration.`));
  if (!identityPreview || identityPreview.ok !== true || identityPreview.preview !== true || identityPreview.user_id !== profile.id) fail('People/user linking preview did not confirm the authenticated staging account.');
  checks.push({ label: 'People/user linking administrator preview', accessible: true, read_only: true });
  const minutesId = 'c2400000-0000-4000-8000-000000000001';
  const minutesTitle = 'QA Improvement 260910 minutes save fixture';
  const minutesNotes = 'Fictional staging acceptance minutes. Atomic draft save and readback only; no operational meeting, approval, distribution or notification.';
  const existingMinutes = await rest(`hse_meetings?select=id,company_id,title,updated_at&id=eq.${encodeURIComponent(minutesId)}&${companyFilter}&limit=2`)
    .catch((error) => fail(`atomic minutes fixture lookup failed (${error.message}).`));
  if (!Array.isArray(existingMinutes) || existingMinutes.length > 1) fail('Ambiguous synthetic minutes fixture; no minutes were saved.');
  const previousMinutes = existingMinutes[0];
  if (previousMinutes && (previousMinutes.company_id !== profile.company_id || previousMinutes.title !== minutesTitle || previousMinutes.id !== minutesId || !previousMinutes.updated_at)) fail('Synthetic minutes fixture identity or update token is invalid; no minutes were saved.');
  const minutesCalendarDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const minutesPayload = {
    company_id: profile.company_id, title: minutesTitle, meeting_type: 'other', status: 'draft',
    meeting_date: minutesCalendarDate + 'T05:00:00.000Z', meeting_timezone: 'Asia/Dubai',
    location: 'Fictional staging verification', chaired_by: '', attendees: '', apologies: '',
    minutes: minutesNotes, series_id: null, next_meeting_date: null, chair_person_id: null,
    attendee_person_ids: [], agenda_items: [], recommendations: []
  };
  const minutesSaved = await jsonRequest(`${base}/rest/v1/rpc/save_hse_minutes_occurrence`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_id: minutesId, p_minutes: minutesPayload, p_expected_updated_at: previousMinutes ? previousMinutes.updated_at : null })
  }).catch((error) => fail(`atomic minutes draft save failed (${error.message}).`));
  function matchesMinutes(row) {
    return row && row.id === minutesId && row.company_id === profile.company_id && row.title === minutesTitle && row.status === 'draft' && row.meeting_timezone === 'Asia/Dubai' && row.minutes === minutesNotes && new Date(row.meeting_date).getTime() === new Date(minutesPayload.meeting_date).getTime();
  }
  if (!matchesMinutes(minutesSaved && minutesSaved.minutes)) fail('Atomic minutes draft save did not confirm the exact staging record.');
  const minutesReloaded = await rest(`hse_meetings?select=id,company_id,title,status,meeting_date,meeting_timezone,minutes&id=eq.${encodeURIComponent(minutesId)}&${companyFilter}&limit=1`)
    .catch((error) => fail(`atomic minutes draft readback failed (${error.message}).`));
  if (!Array.isArray(minutesReloaded) || minutesReloaded.length !== 1 || !matchesMinutes(minutesReloaded[0])) fail('Atomic minutes draft did not survive a tenant-scoped readback.');
  checks.push({ label: 'Atomic minutes draft save/readback', accessible: true, record_id: minutesId, operation: 'fictional Draft minutes RPC and exact readback' });
  const sourceRows = new Map();
  for (const [label, resource] of sources) {
    const rows = await rest(resource).catch((error) => fail(`${label} data source is unavailable (${error.message}).`));
    if (!Array.isArray(rows)) fail(`${label} data source returned an invalid response.`);
    sourceRows.set(label, rows);
    checks.push({ label, accessible: true, sample_rows: rows.length, presentation_state: rows.length ? 'populated' : 'controlled_empty' });
  }

  const site = (sourceRows.get('Staging site') || [])[0];
  if (!site || !site.id || !site.name) fail('The staging tenant needs one dedicated site for the persistence probe.');
  const writeRows = await restWrite(
    `sites?id=eq.${encodeURIComponent(site.id)}&${companyFilter}&select=id,name,updated_at`,
    { name: site.name }
  ).catch((error) => fail(`staging write persistence probe failed (${error.message}).`));
  if (!Array.isArray(writeRows) || writeRows.length !== 1 || writeRows[0].id !== site.id || writeRows[0].name !== site.name) {
    fail('Staging write persistence probe did not return the exact tenant-scoped site.');
  }
  checks.push({ label: 'Tenant-scoped write persistence', accessible: true, record_id: site.id, operation: 'same-value site PATCH' });

  const storedFiles = await jsonRequest(base + '/storage/v1/object/list/documents', {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefix: profile.company_id + '/chemical-sds/', limit: 1, offset: 0 })
  }).catch(error => fail('Chemical SDS documents bucket is unavailable (' + error.message + ').'));
  if (!Array.isArray(storedFiles)) fail('Chemical SDS storage returned an invalid listing.');
  checks.push({ label: 'Chemical SDS storage listing', accessible: true, sample_rows: storedFiles.length });

  const probePath = profile.company_id + '/chemical-sds/qa-pr118-storage-probe.pdf';
  const probe = fs.readFileSync(path.join(root, 'tests/fixtures/qa-pr118-sds.pdf'));
  const uploadResponse = await fetch(base + '/storage/v1/object/documents/' + probePath, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/pdf', 'x-upsert': 'true' }, body: probe
  });
  if (!uploadResponse.ok) {
    const detail = await uploadResponse.json().catch(() => ({}));
    fail('Synthetic SDS upload failed (' + uploadResponse.status + '): ' + String(detail.message || detail.error || 'Storage rejected upload'));
  }
  const previewResponse = await fetch(base + '/storage/v1/object/public/documents/' + probePath);
  if (!previewResponse.ok) fail('Retained SDS public preview unavailable (' + previewResponse.status + ').');
  if (!Buffer.from(await previewResponse.arrayBuffer()).equals(probe)) fail('Retained SDS preview bytes do not match the uploaded fixture.');
  checks.push({ label: 'Synthetic SDS upload and retained preview', accessible: true });

  // Synthetic round-trip records are restricted to the verified staging tenant above.
  const matrix = { version: 1, kind: 'matrix', name: 'QA completion matrix', severity: ['Negligible','Minor','Moderate','Major','Extreme'], likelihood: ['Rare','Unlikely','Possible','Likely','Almost Certain'], cells: [['Very Low','Very Low','Low','Low','Medium'],['Very Low','Low','Low','Medium','High'],['Low','Low','Medium','High','High'],['Low','Medium','High','High','Very High'],['Medium','High','High','Very High','Very High']] };
  const photo = { data: 'data:image/jpeg;base64,' + fs.readFileSync(path.join(root, 'tests/fixtures/qa-attendance.jpg')).toString('base64'), name: 'qa-attendance.jpg', uploaded_by: profile.id };
  async function completionProbe(table, title, field, value, extra) {
    const riskProbe = table === 'risk_assessments';
    if (riskProbe && (title !== 'QA Improvement 260910 matrix snapshot fixture' || field !== 'risk_matrix_snapshot')) fail('Risk command probe must use the exact synthetic matrix fixture.');
    const found = await rest(`${table}?select=${riskProbe ? 'id,updated_at' : 'id'}&${companyFilter}&title=eq.${encodeURIComponent(title)}&limit=2`);
    if (!Array.isArray(found) || found.length > 1) fail(`Ambiguous synthetic ${table} fixture.`);
    const body = {company_id: profile.company_id, title, status: 'draft', ...extra, [field]: value};
    const resource = table + (found.length ? `?id=eq.${encodeURIComponent(found[0].id)}&${companyFilter}` : '');
    let saved;
    if (riskProbe) {
      const previous = found[0] || null;
      if (previous && (!previous.id || !Object.prototype.hasOwnProperty.call(previous, 'updated_at') || previous.updated_at === undefined)) fail('Synthetic risk fixture is missing its exact update token.');
      const payload = {...body, company_id: profile.company_id, title};
      delete payload.status;
      let confirmed = await jsonRequest(`${base}/rest/v1/rpc/risk_assessment_command`, {method:'POST', headers:{...headers, 'Content-Type':'application/json'}, body:JSON.stringify({p_company_id:profile.company_id, p_table:'risk_assessments', p_id:previous ? previous.id : null, p_expected_updated_at:previous ? previous.updated_at : null, p_command:'save', p_body:payload, p_reason:'Fictional staging risk-matrix persistence probe'})});
      if (Array.isArray(confirmed) && confirmed.length === 1) confirmed = confirmed[0];
      const record = confirmed?.record;
      if (confirmed?.command !== 'save' || !record?.id || record.company_id !== profile.company_id || record.title !== title || record.status !== 'draft' || !record.updated_at || previous && record.id !== previous.id) fail('Risk command did not confirm the exact synthetic Draft fixture.');
      saved = [record];
    } else {
      saved = await jsonRequest(`${base}/rest/v1/${resource}`, {method: found.length ? 'PATCH' : 'POST', headers: {...headers, 'Content-Type':'application/json', Prefer:'return=representation'}, body:JSON.stringify(body)});
    }
    if (!Array.isArray(saved) || saved.length !== 1 || saved[0].company_id !== profile.company_id) fail(`Synthetic ${table} save was not confirmed.`);
    const fetched = await rest(`${table}?select=id,company_id,${field}&id=eq.${encodeURIComponent(saved[0].id)}&${companyFilter}&limit=1`);
    if (riskProbe && (!Array.isArray(fetched) || fetched.length !== 1 || fetched[0].id !== saved[0].id || fetched[0].company_id !== profile.company_id)) fail('Synthetic risk command readback returned a different fixture.');
    const assert = require('node:assert/strict');
    assert.deepEqual(fetched[0]?.[field], value, `${table}.${field} did not survive reload`);
    checks.push({label:`Completion ${table}.${field} authenticated round trip`,accessible:true,record_id:saved[0].id,...(riskProbe ? {operation:'risk_assessment_command save and exact Draft readback'} : {})});
  }
  await completionProbe('toolbox_talks', 'QA Improvement 260910 attendance fixture', 'attendance_photo', photo, {talk_date:'2026-09-13', presenter:'Synthetic QA', topic_category:'safety_general'});
  await completionProbe('documents', 'QA Improvement 260910 matrix fixture', 'template_definition', matrix, {document_type:'risk_assessment',doc_type:'risk_assessment',category:'Company Risk Matrix',approval_status:'draft'});
  await completionProbe('risk_assessments', 'QA Improvement 260910 matrix snapshot fixture', 'risk_matrix_snapshot', matrix, {ra_type:'task',ra_type_v2:'task'});

  const trainingReview = await require('./verify-training-review-staging.cjs').verify({reportPath:path.join(root,'release-evidence','training-review-staging.json')});
  if(trainingReview.status==='failed')fail(trainingReview.error||'Training disposable fixture verification failed.');
  checks.push({label:'Training authenticated disposable workflows',accessible:true,checks:trainingReview.checks.length,cleanup:trainingReview.cleanup.status,limitations:trainingReview.limitations});

  const chemicalReview = await require('./verify-chemical-review-staging.cjs').verify({reportPath:path.join(root,'release-evidence','chemical-review-staging.json')});
  if(chemicalReview.status==='failed')fail(chemicalReview.error||'Chemical disposable fixture verification failed.');
  checks.push({label:'Chemical authenticated disposable workflows',accessible:true,checks:chemicalReview.checks.length,cleanup:chemicalReview.cleanup.status,limitations:chemicalReview.limitations});

  const fireReview = await require('./verify-fire-review-staging.cjs').verify({reportPath:path.join(root,'release-evidence','fire-review-staging.json')});
  if(!['passed','passed_with_limitations'].includes(fireReview.status)||fireReview.cleanup.status!=='pass')fail(fireReview.error||'Fire disposable fixture verification or exact cleanup failed.');
  checks.push({label:'Fire authenticated disposable workflows',accessible:true,checks:fireReview.checks.length,cleanup:fireReview.cleanup.status,limitations:fireReview.limitations});

  const ppeReview = await require('./verify-ppe-review-staging.cjs').verify({reportPath:path.join(root,'release-evidence','ppe-review-staging.json')});
  if(!['passed','passed_with_limitations'].includes(ppeReview.status)||ppeReview.cleanup.status!=='not_required'||ppeReview.cleanup.remaining.length||!ppeReview.checks.every(check=>check.read_only===true))fail(ppeReview.error||'PPE read-only prerequisite verification failed.');
  checks.push({label:'PPE authenticated read-only prerequisites',accessible:true,read_only:true,checks:ppeReview.checks.length,mutation_scope:ppeReview.mutation_scope,limitations:ppeReview.limitations});

  const fleetReview = await require('./verify-fleet-review-staging.cjs').verify({reportPath:path.join(root,'release-evidence','fleet-review-staging.json')});
  if(!['passed','passed_with_limitations'].includes(fleetReview.status)||fleetReview.cleanup.status!=='not_required'||fleetReview.cleanup.remaining.length||!fleetReview.checks.every(check=>check.read_only===true))fail(fleetReview.error||'Fleet read-only prerequisite verification failed.');
  checks.push({label:'Fleet authenticated read-only prerequisites',accessible:true,read_only:true,checks:fleetReview.checks.length,mutation_scope:fleetReview.mutation_scope,limitations:fleetReview.limitations});

  const toolsReview = await require('./verify-tools-review-staging.cjs').verify({reportPath:path.join(root,'release-evidence','tools-review-staging.json')});
  if(!['passed','passed_with_limitations'].includes(toolsReview.status)||toolsReview.cleanup.status!=='not_required'||toolsReview.cleanup.remaining.length||!toolsReview.checks.every(check=>check.read_only===true))fail(toolsReview.error||'Tools read-only prerequisite verification failed.');
  checks.push({label:'Tools authenticated read-only prerequisites',accessible:true,read_only:true,checks:toolsReview.checks.length,mutation_scope:toolsReview.mutation_scope,limitations:toolsReview.limitations});

  const auditsReview = await require('./verify-audits-review-staging.cjs').verify({reportPath:path.join(root,'release-evidence','audits-review-staging.json')});
  if(!['passed','passed_with_limitations'].includes(auditsReview.status)||auditsReview.cleanup.status!=='not_required'||auditsReview.cleanup.remaining.length||!auditsReview.checks.every(check=>check.read_only===true))fail(auditsReview.error||'Audits read-only prerequisite verification failed.');
  checks.push({label:'Audits authenticated read-only prerequisites',accessible:true,read_only:true,checks:auditsReview.checks.length,mutation_scope:auditsReview.mutation_scope,limitations:auditsReview.limitations});

  const emptySources = checks.filter((check) => check.presentation_state === 'controlled_empty').map((check) => check.label);

  const evidence = {
    generated_at: new Date().toISOString(),
    status: emptySources.length ? 'passed_with_controlled_empty_states' : 'passed',
    mode: 'synthetic_fixtures',
    mutation_scope: 'Explicit --synthetic-fixtures opt-in: dedicated staging tenant records, file upsert and disposable workflow fixtures.',
    preview_host: preview.hostname,
    staging_project_ref: APPROVED_STAGING_REF,
    tenant_name: company.name,
    profile_role: profile.role,
    checks,
    deployed_functional_views: functionalViews.map((view) => view[0]),
    controlled_empty_sources: emptySources
  };
  const reportPath = reportPathFromArgs();
  if (reportPath) {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(evidence, null, 2)}\n`);
    console.log(`Staging acceptance evidence written to ${path.relative(root, reportPath)}.`);
  }
  if (emptySources.length) console.warn(`Controlled empty states verified for: ${emptySources.join(', ')}.`);
  console.log(`Staging functional acceptance passed: ${functionalViews.length} rendered module contracts and ${checks.length} tenant-scoped checks verified on ${preview.hostname}.`);
}

if(require.main===module)main().catch((error) => fail(error && error.message ? error.message : 'unexpected verification failure.'));
module.exports={verifyReadOnlyStaging,main};
