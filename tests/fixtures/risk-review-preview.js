/* Preview dependencies: no authentication, storage, API calls or production records. */
'use strict';
window.escH = window.e = function (value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
window.tenantPeople = function () { return [{ first_name: 'Fictional', last_name: 'Assessor' }, { first_name: 'Fictional', last_name: 'Owner' }]; };
window.raEditingType = 'hira';
window.raCurrentId = null;
window.raUpdateQualityPanel = function () { if (window.refreshRiskPreviewStatus) window.refreshRiskPreviewStatus(); };
window.api = function () { throw new Error('API disabled: fictional local fixture'); };
window.toast = function (message) { document.getElementById('risk-preview-status').textContent = message; };
window.empty = function (title, detail) { return '<p>' + e(title) + ' ' + e(detail) + '</p>'; };
window.getVal = function (id) { return document.getElementById(id)?.value || ''; };
window.startRiskReviewPreview = function () {
  raMatrixSnapshot = AurisRiskLibrary.defaultMatrix();
  var form = document.getElementById('ra-form3view');
  form.querySelectorAll('button').forEach(function (button) { button.disabled = true; button.title = 'Preview only: assessment persistence and external actions disabled'; });
  document.getElementById('ra-status-sel').value = 'draft';
  document.getElementById('ra-status-sel').disabled = true;
  document.getElementById('ra-form3title').textContent = 'Fictional HIRA — responsive QA';
  document.getElementById('ra-title').value = 'Fictional chemical handling';
  document.getElementById('ra-activity').value = 'Synthetic local preview only';
  var matrixLabel = document.createElement('span'); matrixLabel.id = 'ra-selected-matrix-label'; matrixLabel.textContent = raMatrixSnapshot.name; form.prepend(matrixLabel);
  var body = document.getElementById('ra-hira-body');
  raBaselineAddRow({ category: 'Chemical', hazard: 'FICTIONAL: handling a sealed test container', harm: 'Fictional skin or eye irritation', who: 'Fictional operators', controls: 'Inspect the sealed container and review the controlled instructions.', rs: 4, rop: 3, further_controls: 'Review additional controls before deciding residual risk.', hoc_level: 'engineering', legal_ref: 'Fictional reference only', action_by: 'Fictional Owner', target_date: '2026-12-31' }, body, 'hira');
  raBaselineAddRow({ library_category: 'Unknown fictional library category', hazard: 'FICTIONAL: unmapped hazard choice', harm: 'Not assessed', controls: 'Deliberately incomplete for category selection QA', rs: 4, rop: 3 }, body, 'hira');
  var editor = AurisRiskHazardEditor.create({ company: function () { return 'fictional-company'; }, currentId: function () { return null; }, me: function () { return { id: 'fictional-reviewer', role: 'company_admin' }; }, e: e, field: field, openDrawer: openDrawer, empty: empty, getVal: getVal, get closeCheck() { return drawerCloseCheck; }, set closeCheck(value) { drawerCloseCheck = value; } });
  window.raxOpenHazardRow = function (row) { editor.open(row); var library = document.getElementById('rax-row-find-controls'); if (library) { library.disabled = true; library.title = 'Control-library requests are disabled in the local preview'; } refreshRiskPreviewStatus(); };
  document.addEventListener('click', function (event) {
    var button = event.target.closest('button');
    if (button?.getAttribute('data-auris-module-onclick') === 'c0034') raxCloseDrawer();
    if (button?.classList.contains('ra-expand-row')) raxOpenHazardRow(button.closest('tr'));
    refreshRiskPreviewStatus();
  });
  document.addEventListener('change', function (event) { if (event.target.matches('#ra-hira-body .rs,#ra-hira-body .rop,#ra-hira-body .r-rs,#ra-hira-body .r-rop')) raCalcRL(event.target); });
  window.refreshRiskPreviewStatus = function () {
    var dialog = document.querySelector('#rax-drawer-bg.open .rax-drawer');
    var clipped = dialog ? Array.from(dialog.querySelectorAll('input,select,textarea,button')).filter(function (node) { if (!node.getClientRects().length) return false; var rect = node.getBoundingClientRect(), box = dialog.getBoundingClientRect(); return rect.left < Math.max(0, box.left) - 1 || rect.right > Math.min(innerWidth, box.right) + 1; }).length : 0;
    document.getElementById('risk-preview-status').textContent = 'CSS viewport: ' + innerWidth + 'px · horizontal clipped drawer controls: ' + clipped + ' · drawer: ' + (dialog ? 'open' : 'closed') + ' · unsaved fictional rows only';
    document.getElementById('risk-preview-metrics').textContent = Array.from(body.children).map(function (row, index) { var initial = row.querySelector('.rl'), residual = row.querySelector('.r-rl'); return 'Row ' + (index + 1) + ': category=' + (row.querySelector('.ra-hcat').value || '(unanswered)') + '; initial=' + (initial.dataset.score || 'Not assessed') + ' ' + initial.dataset.level + '; residual=' + (residual.dataset.score || 'Not assessed') + ' ' + residual.dataset.level; }).join(' | ');
    document.getElementById('risk-preview-focus').textContent = 'Active focus: ' + (document.activeElement?.id || document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim().slice(0, 70) || document.activeElement?.tagName);
  };
  ['focusin', 'input', 'change', 'keydown'].forEach(function (name) { document.addEventListener(name, function () { requestAnimationFrame(refreshRiskPreviewStatus); }); });
  window.addEventListener('resize', refreshRiskPreviewStatus);
  document.getElementById('risk-preview-refresh').addEventListener('click', refreshRiskPreviewStatus);
  refreshRiskPreviewStatus();
};
