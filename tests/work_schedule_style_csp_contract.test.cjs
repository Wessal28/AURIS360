const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'auris-work-schedule.css'), 'utf8');
const start = index.indexOf('<div id="page-workschedule"');
const end = index.indexOf('<div id="page-events"', start);
const section = index.slice(start, end);

test('Work Schedule uses external legacy and semantic styles without inline CSS or event handlers', () => {
  assert.match(index, /<link rel="stylesheet" href="auris-work-schedule\.css\?v=\d+-\d+">/);
  assert.equal((section.match(/\sstyle=(?:"[^"]*"|'[^']*')/gi) || []).length, 0);
  assert.doesNotMatch(section,/<style\b|\son(?:click|input|change|submit|keydown)=/i);
  for(const asset of ['auris-work-schedule-review.css','auris-work-order-editor.css'])assert.ok(index.includes('<link rel="stylesheet" href="'+asset+'?v='),asset);
  const editor=fs.readFileSync(path.join(root,'auris-work-order-editor.css'),'utf8'),register=fs.readFileSync(path.join(root,'auris-work-schedule-review.css'),'utf8');
  for(const name of ['ws-order-editor','ws-order-editor-header','ws-order-editor-body','ws-order-tabs','ws-order-panel']){assert.ok(section.includes(name),'External semantic form class '+name+' must be used');assert.ok(editor.includes('.'+name),'External semantic form class '+name+' must be styled');}
  for(const name of ['ws-review-header','ws-review-mode-switch','ws-review-metrics','ws-review-filters']){assert.ok(section.includes(name),'External semantic register class '+name+' must be used');assert.ok(register.includes('.'+name),'External semantic register class '+name+' must be styled');}
});

test('Work Schedule views, forms and inspections remain runtime-controlled', () => {
  for (const id of ['ws-add-btn', 'ws-week-view', 'ws-detail-view', 'ws-form3view', 'ws-del-btn', 'ws-tbt-form', 'ws-te-form', 'ws-te-checklist-view']) {
    assert.match(section, new RegExp(`<[^>]*id="${id}"[^>]*class="[^"]*auris-work-s-|<[^>]*class="[^"]*auris-work-s-[^"]*"[^>]*id="${id}"`));
    assert.match(css, new RegExp(`#${id}\\.auris-work-s-[a-f0-9]{10}\\{`));
  }
  assert.match(css, /grid-template-columns:repeat\(5,1fr\)/);
  assert.match(css, /transition:background \.15s/);
  assert.doesNotMatch(css, /!important/i);
});
