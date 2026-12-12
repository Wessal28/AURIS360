const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, 'auris-ppe-workflow.js'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261014020000_ppe_safety_workflow.sql'), 'utf8');

test('inspection cannot be saved without an exact issued item', async () => {
  const {runtime,disposeAll}=require('./helpers/ppe_review_runtime.cjs');
  const h=runtime();
  try {
    await h.section('inspections');
    assert.equal(await h.c.ppeInspNew(),true);
    assert.equal(h.c.ppeInspSave(),false);
    assert.equal(h.writes().length,0);
    assert.match(h.messages.at(-1).message,/exact issued item/);
    assert.equal(h.document.activeElement===h.document.getElementById('piif-issuance-id'),true);
  } finally {disposeAll();}
});

test('database keeps stock and failure decisions in the same transaction', () => {
  assert.match(migration, /create trigger ppe_issuance_stock after insert or update of status,returned,return_condition/i);
  assert.match(migration, /coalesce\(c\.quantity_available,0\)\+available_delta>=0/i);
  assert.match(migration, /create trigger ppe_inspection_guard before insert or update/i);
  assert.match(migration, /Every inspection check needs an explicit result/i);
  assert.match(migration, /A failed check cannot be cleared for use/i);
  assert.match(migration, /create trigger ppe_inspection_quarantine after insert or update/i);
  assert.match(migration, /status in \('active','returned','quarantined'\)/i);
  assert.match(migration, /New replacement requests start pending/i);
  assert.match(migration, /Fulfilment requires a linked new issuance and date/i);
});
