const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const html = require('./application_source.cjs')(root);

function functionSource(name) {
  const start = html.indexOf(`function ${name}(`);
  assert(start >= 0, `function ${name} is missing`);
  const brace = html.indexOf('{', start);
  let depth = 0;
  for (let index = brace; index < html.length; index += 1) {
    if (html[index] === '{') depth += 1;
    if (html[index] === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(start, index + 1);
    }
  }
  throw new Error(`function ${name} is incomplete`);
}

// Incident Management keeps its authoritative register independent from
// investigations, evidence, statistics and corrective-action tabs.
assert.match(functionSource('loadEvents'), /imsSwitchTab\(['"]register['"]/);
assert.match(functionSource('imsLoadRegister'), /api\(['"]\/events\?select=/);
assert.match(functionSource('imsLoadRegister'), /catch\(e\)[\s\S]*el\.innerHTML/);
assert.match(functionSource('imsLoadInlineEvidence'), /catch\(e\)[\s\S]*Could not load evidence/);

// Audits reads the complete exact-company register under a current-scope guard,
// with a controlled local Retry. Optional findings never turn read failure into
// a zero count, and built-in new-form templates remain available separately.
const auditRegister=functionSource('auditLoad'),auditTemplates=functionSource('auditLoadTemplates');
assert.match(auditRegister, /auditReadGuard\(['"]register['"]\)/);
assert.match(auditRegister, /auditReadAll\(['"]\/inspections\?select=\*&company_id=eq\.['"]\+encodeURIComponent\(company\)/);
assert.match(auditRegister, /catch\(error\)\{try\{valid\(\);[\s\S]*auditSourceError\(el,[\s\S]*auditLoad\(typeFilter\)/);
assert.match(auditRegister, /auditFilter\(\);[\s\S]*\/audit_findings\?/);
assert.match(auditRegister, /auditSourceState\.findings=\{loaded:false,error:true,denied:[\s\S]*Not accessible[\s\S]*Unavailable/);
assert.match(auditTemplates, /auditReadGuard\(['"]templates['"]\)[\s\S]*company_id=eq\.[\s\S]*encodeURIComponent\(company\)/);
assert.match(auditTemplates, /catch\(error\)\{try\{valid\(\);auditTemplates=\[\];auditSourceState\.templates=\{loaded:false,error:true\}/);
assert.match(auditTemplates, /!auditEditor\?\.original[\s\S]*auditBuiltinTemplateOptions\(\)/);

// Risk Assessment separates the core assessment register from optional JSA
// data; failure of the latter resolves to an empty optional data set.
assert.match(functionSource('raShowList'), /raLoadList\(\);[\s\S]*raLoadJSAList\(\)/);
assert.match(functionSource('raLoadList'), /registerErrorHtml\(['"]Risk Assessment register/);
assert.match(functionSource('raLoadJSAList'), /catch\(e\)\{if\(scope===jsaScope\(\)&&request===jsaListLoad\)raAllJSA=\[\];\}/);

// Master Action Plan protects the core list with a visible controlled error,
// while the cosmetic legacy-reference backfill is non-blocking.
assert.match(functionSource('mapLoadList'), /api\(['"]\/action_tracker\?select=/);
assert.match(functionSource('mapLoadList'), /Master Action Plan could not be loaded/);
assert.match(functionSource('mapQueueRefBackfill'), /api\(['"]\/action_tracker\?id=eq\.[\s\S]*\.catch\(function\(\)\{\}\)/);

// The landing dashboard isolates each source. A failed source remains visibly
// unavailable; it must not repeatedly replace the whole screen during login.
assert.match(functionSource('loadDash'), /var safe = async function\(p,key\)[\s\S]*sourceFailures\[key\]=true[\s\S]*return \[\]/);
assert.match(functionSource('loadDash'), /safe\(apiAllRows\(['"]\/events/);
assert.match(functionSource('loadDash'), /safe\(apiAllRows\(['"]\/chemical_register/);
assert.doesNotMatch(functionSource('loadDash'), /setTimeout|_dashInitialRetryTimer/);

console.log('Core Control resilience contract passed (dashboard plus four primary registers and optional dependencies).');
