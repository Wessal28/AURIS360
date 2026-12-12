# Training review — 12 December 2026

Source: `AURIS_360_Training_Review.docx`, including its three embedded illustrations. This is the first of seven ordered module releases authorized by the user, including necessary SQL, PR merges and production promotion.

## Resulting behavior

- **TR01:** The active Training section drives its selector, hierarchy breadcrumb, document title and `trainingView` deep link. E-Learning subviews retain their parent in the hierarchy. Navigation history remains available through Back. Existing section permissions apply to their corresponding new navigation entries. Concurrent loads commit only the newest matching company, actor and role.
- **TR02:** Display references retain existing labels and the complete canonical record ID. Same-prefix IDs and duplicate legacy labels remain distinguishable without rewriting stored identifiers. Planned timing uses the tenant calendar and readable overdue/due text.
- **TR03:** Each section has one primary creation command and one report launcher. The Training Plan has scoped filters, a compact personal-view menu and phone cards. Edit cancellation retains its originating section, filters, row focus and scroll; stale returns cannot override a newer navigation.
- **TR04:** Attachment preview and Record evidence review are distinct actions. Learner, practical, competency, enrolment and certificate surfaces show independently sourced attendance, evidence, practical competency and work-permission stages. Course completion and certificates never imply practical approval or live permission eligibility.
- **TR05:** Report previews echo report type, period, scope/filter choices and selected columns. Company reports read saved records; displayed-list reports preserve the current filtered ordering and columns.

## Data and validation

No database change is introduced by this Training presentation and navigation update. Existing Training RPCs and access policies are retained. Disposable authenticated staging checks exercise attendance idempotency, evidence review/invalidation, an explicit evidence link, draft course and pending practical records, and exact fixture cleanup. Additional restricted-role and two-tenant accounts are optional; missing accounts are recorded as untested rather than treated as passing evidence.

Focused reference, reporting, assurance, navigation and context-race tests pass. Final full-suite, native-browser, authenticated staging and production deployment results are being collected before merge/promotion; this document will be updated with their receipts.

Local browser harness: actual frontend assets and functions, native pointer/keyboard interactions, isolated Chrome profile and fictional loopback Auth/REST only. It does not establish live database behavior.
