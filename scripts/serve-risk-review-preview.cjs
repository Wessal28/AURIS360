/* Fictional, GET-only, loopback QA fixture. Production sources are read fresh per request. */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
function between(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  if (a < 0 || b < 0) throw new Error('Fixture source boundary changed: ' + start);
  return source.slice(a, b);
}
const styles = ['auris-base.css', 'auris-runtime-state.css', 'auris-module-layout.css', 'auris-risk-assessment-static.css', 'risk-assessment-upgrade.css', 'risk-assessment-compact.css'];
const assets = new Set([...styles, 'auris-risk-library.js', 'risk-hazard-editor.js', 'risk-assessment-compact.js', 'tests/fixtures/risk-review-preview.js', 'tests/fixtures/risk-review-preview.css']);
function coreSource() {
  const source = read('auris-core.js'), host = read('risk-assessment-upgrade.js');
  return [
    between(source, 'const RL_CFG=', 'const RA_STATUS_CFG='),
    between(source, 'const HOC_LEVELS=', 'const HAZARD_CATEGORIES='),
    between(source, 'function raRiskLevelFromScore(', 'function raRiskMatrixHtml('),
    between(source, 'function raCriterionLabels(', 'function raBaselineRender('),
    between(host, 'var drawerTrigger=null,drawerCloseCheck=null;', 'window.raxOpenVerification=')
  ].join('\n');
}
function framePage() {
  const form = between(read('index.html'), '<div id="ra-form3view"', '<!-- -- JSA FORM -- -->');
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fictional HIRA native preview</title>' +
    styles.map(name => '<link rel="stylesheet" href="/' + name + '">').join('') +
    '<link rel="stylesheet" href="/tests/fixtures/risk-review-preview.css"></head><body class="risk-preview-frame"><header class="risk-preview-banner"><strong>FICTIONAL LOCAL QA — unsaved rows only</strong><p>No sign-in, real records, API or persistence. Cancel/Escape checks staged edits; Apply updates only this local row.</p><button disabled>Save disabled in preview</button> <button disabled>Submit disabled in preview</button><output id="risk-preview-status" aria-live="polite">Starting actual source components…</output><output id="risk-preview-metrics"></output><output id="risk-preview-focus"></output><button id="risk-preview-refresh" type="button">Refresh QA status</button></header><main id="page-risk">' + form + '</main><script src="/tests/fixtures/risk-review-preview.js"></script><script src="/auris-risk-library.js"></script><script src="/fixture-core.js"></script><script src="/risk-hazard-editor.js"></script><script>window.startRiskReviewPreview();</script><script src="/risk-assessment-compact.js"></script></body></html>';
}
function indexPage() {
  return '<!doctype html><html><head><meta charset="utf-8"><title>Risk review responsive QA</title><link rel="stylesheet" href="/tests/fixtures/risk-review-preview.css"></head><body><header class="risk-preview-banner"><h1>Risk assessment: actual production row editor</h1><p>Fictional Chemical row plus an unmapped category row. Initial 4 × 3; residual not assessed. Resize the same frame without reloading to verify unsaved values and native controls at each exact CSS viewport. Open the frame alone for keyboard QA.</p></header>' +
    '<nav class="risk-preview-banner" aria-label="Preview viewport width">' + [320, 375, 768, 1024, 1440].map(width => '<button type="button" aria-pressed="' + (width === 320) + '" onclick="riskPreviewResize(' + width + ',this)">' + width + ' px</button>').join(' ') + ' <strong id="risk-preview-width">CSS viewport: 320 px</strong> <a href="/assessment">Open frame alone</a></nav><section class="risk-preview-viewport"><iframe id="risk-preview-frame" title="Risk assessment at 320 pixels" src="/assessment" width="320" height="650" style="width:320px"></iframe></section><script>function riskPreviewResize(width,button){var frame=document.getElementById("risk-preview-frame");frame.style.width=width+"px";frame.width=width;frame.title="Risk assessment at "+width+" pixels";document.getElementById("risk-preview-width").textContent="CSS viewport: "+width+" px — same unsaved assessment";document.querySelectorAll("nav button").forEach(function(item){item.setAttribute("aria-pressed",String(item===button));});}</script></body></html>';
}
function createServer() {
  return http.createServer((req, res) => {
    if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET' }); res.end('GET only'); return; }
    const name = new URL(req.url, 'http://127.0.0.1').pathname.slice(1);
    let body, type;
    try {
      if (!name) { body = indexPage(); type = 'text/html'; }
      else if (name === 'assessment') { body = framePage(); type = 'text/html'; }
      else if (name === 'fixture-core.js') { body = coreSource(); type = 'text/javascript'; }
      else if (assets.has(name)) { body = read(name); type = name.endsWith('.css') ? 'text/css' : 'text/javascript'; }
      else { res.writeHead(404); res.end('Not an allowlisted preview asset'); return; }
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; img-src 'self' data:; font-src 'self'; object-src 'none'", 'X-Content-Type-Options': 'nosniff' });
      res.end(body);
    } catch (error) { res.writeHead(500); res.end(error.message); }
  });
}
if (require.main === module) createServer().listen(Number(process.env.RISK_PREVIEW_PORT || 30881), '127.0.0.1', function () { process.stdout.write('Fictional risk preview: http://127.0.0.1:' + this.address().port + '/\n'); });
module.exports = { createServer, coreSource, framePage, indexPage, assets };
