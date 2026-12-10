# Risk Assessment review implementation — 10 December 2026

Source: the supplied `AURIS_Risk_Assessment_Review.docx`. This is a focused implementation and local verification record, not a complete live audit or release approval. The illustration's inconsistent matrix was not used as safety criteria.

## Requirement coverage

| Requirement | Implemented behavior | Verification and limits |
| --- | --- | --- |
| RA-01 | HIRA insertion maps supported categories and unambiguous aliases. Unknown or combined classifications require an explicit choice. Recorded custom categories survive edits. Category is included in the focused editor, collectors, read-only and printed reports. | Actual library insertion, CSV import, template validation, collection and report tests; live save/reload and saved audit comparison remain pending. |
| RA-02 | Library examples identify the assessment matrix; choosing another matrix clears stale examples. Examples never become actual initial/residual assessments. Display bands and colours use recorded bands or an explicit valid saved matrix. Missing context is disclosed. Cross-matrix dashboard cells show neutral factor counts instead of universal bands. | Full default/custom matrix cell comparisons, mixed-context dashboard and report tests. Existing numeric calculations and workflow route selection remain unchanged; see the legacy routing limitation below. |
| RA-03 | JSA has separate native View/Edit actions. Edit cannot bubble to a parent View. Dirty Back, header, page picker, legacy tabs and sidebar navigation can be cancelled. Current company, role, saved state and stale asynchronous reads are checked. | Actual generated handlers and both delegated listener orders, multiple records, keyboard activation, close/focus, failed saves and navigation tests. Browser reload/tab-close protection is outside these module navigation checks. |
| RA-04 | Focused row editing is the default at every width, with every applicable native source field, including category. Grouped initial/additional/residual/ownership fields retain original assessment data and the overview table. Apply updates the unsaved row only. | Actual source editor in isolated Chrome at five widths, category/score round trip, staged resize retention, Apply, Cancel/Escape and focus checks; source/context changes prevent stale application. |
| RA-05 | Matrix/template configuration, workflow, completeness and guidance use progressive disclosure. Header retains a clear primary submission action and recorded stage; completeness explicitly differs from approval readiness. Neutral surfaces and semantic text remain. | Original controls are moved rather than recreated, keeping input values and handlers. Focused/overview switching and disclosure behavior are tested. Product/HSE terminology and design approval remain pending. |
| RA-06 | New RA/JSA records begin as Draft. Content edits preserve the recorded stage. Only existing permitted workflow actions are presented; archive/delete are distinguished and rechecked before transport. | Client role/policy tests and isolated PostgreSQL access tests. A pre-existing direct server transition gap was confirmed and is unresolved; client checks do not establish server enforcement. |

The editor is a lazy module asset. Offline publication includes it, while the existing 5 MiB initial JavaScript budget is unchanged. No migration, numerical risk policy, permission grant, live business record or production deployment was changed.

## Verification evidence

- `node --test`: 2,768 passed, zero failed.
- `node scripts/release-readiness.cjs --report release-evidence/risk-review-20261210.json`: all checks passed, including 1,861 release-critical tests; manual environment gates remain pending. The unchanged 5 MiB initial JavaScript budget and 90-file migration baseline pass.
- `node scripts/check-risk-review-preview.cjs`: actual source components rendered in isolated system Chrome against a GET-only loopback fixture, with a fresh browser profile and no authenticated records. The same iframe was resized to exact CSS widths 320, 375, 768, 1024 and 1440. All fields remained reachable without horizontal clipping. Results and ten screenshots are retained in ignored `release-evidence/risk-review-headless-20261210/`.
- `node scripts/verify-risk-workflow-access.cjs <local @electric-sql/pglite module path>`: actual checked-in table definitions, access helper, restrictive policies and module guard in a disposable PostgreSQL instance. No live database URL is accepted.
- Detailed scope and control evidence: [control inventory](risk-review-controls-20261210.md), [category/matrix note](risk-library-category-matrix-20261210.md), [JSA note](jsa-view-edit-20261210.md), [status/access note](risk-status-actions-20261210.md).

## Remaining release gates

The isolated database test demonstrates that a same-company actor with existing edit permission can directly update Draft to Active. Existing RLS and enum controls do not enforce the entire approval workflow. Do not treat hidden status options as a server repair. A separately reviewed server transition contract and staging tests are required. The [metadata-only check](../../outputs/AURIS360-risk-workflow-metadata-check-20261210.sql) can inventory the installed controls; it is not a repair and makes no changes.

Legacy approval routing still calls the existing numeric aggregate helper when a historical row lacks a recorded band. Display-only corrections deliberately do not rewrite routing policy. Such records need a controlled route/approval review before release.

Staging must still verify create/save/reload, each actual role's direct REST requests, approval/rejection/release/revision/archive, audit delivery, signatures, linked MAP actions and saved export contents using authorised fictional records. Permanent deletion and production writes were not exercised. Physical touch devices, screen-reader announcements, final contrast review and installed remote icon fonts are not established by the local iframe checks. The product owner and HSE lead should approve terminology and design before merge/promotion.
