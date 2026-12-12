# Fleet Management review — 12 December 2026

The register previously labelled the latest inspection of any type as the last monthly check. A newer pre-use or passing check could also hide an older unresolved failure in the displayed operating state. Vehicle details showed lifecycle separately without that restriction. This release uses one Fleet projection for monthly freshness, operating restriction, lifecycle and fuel scope across the register, saved records and reports.

The source is the supplied Fleet Management review and its four illustrations. The proposed visual is treated as a layout requirement, not a new permission or release policy. Existing company scope, roles, Tools access, inspection identity, repair history and independent Action closure remain authoritative.

## Requirement coverage

| Finding | Result |
| --- | --- |
| FL-01 | Vehicle and inspection records show lifecycle and operating restriction independently, with exact source inspection and release links. Archived failures and later pass-to-fail audit transitions remain relevant. Unavailable or incomplete evidence cannot establish an unrestricted state. |
| FL-02 | Lifecycle active counts the saved lifecycle. Checks needing attention breaks down overdue, due today and never monthly checked; drill-downs use the same model. Counts state their company scope and remain separate from operating restrictions. |
| FL-03 | A monthly check requires the existing `periodic` / `Fleet monthly check` identity. Pre-use is selected separately. Saved monthly due dates govern freshness; no inferred grace window is introduced. Date, creation timestamp and immutable ID provide deterministic ordering. |
| FL-04 | Tables, records and print use strict calendar dates and readable result labels. Native date inputs retain ISO values. Unanswered, N/A, Pass and Fail remain distinct; saved checklist labels and notes are retained. |
| FL-05 | Log fuel opens the existing ESG creation form through one guarded asset read. Exact same-company vehicle identity wins over similar labels. Fuel records is a separate Fleet section. The existing navigation trail captures the originating Fleet section and controls. |
| FL-06 | Vehicles, Inspections and Fuel records share one section picker. The existing compact Views toolbar hides grouping outside Board and retains saved layouts. Records and editors share one scoped Fleet surface with explicit Cancel/Back and connected focus restoration. |
| FL-07 | Fuel has a visible reporting month, separate recorded units and recorded CO₂e estimate scope. Exact equipment IDs take precedence; ambiguous legacy text is not counted twice. Missing values are distinct from zero. Unproven meter units do not produce an inferred distance consumption rate. |
| FL-08 | Fleet edits preserve recorded category, frequency and assignment unless those fields are deliberately managed through their existing source. No new vehicle taxonomy is introduced. |

## Record and write contracts

The seven-argument monthly create and eight-argument saved-edit RPCs retain their UUID return contracts. Edits retain the original fourteen-field expected snapshot, saved checklist, creator, creation time, sign-off and repair-chain identity. A confirmed ID survives a failed refresh; confirmation retries read the same record instead of sending another create/update. Unknown outcomes retain a write barrier. Cancelling a pending operation invalidates its UI callback without treating cancellation as a database rollback.

Vehicle and service writes require exact saved-field and company/parent confirmation. A confirmed service release and an unconfirmed vehicle activation are reported separately. Passing a check is not release, and no finding or corrective Action is closed implicitly.

## Database repair

Read-only deployment inventories established missing service scheduling, release and fuel assurance prerequisites in both environments; staging additionally lacked the monthly save/edit functions and audit tables. Existing production monthly functions were compared with the latest canonical bodies before replacement.

The scoped installer and migration add only the observed prerequisites and reviewed guard repairs. They preserve existing data, owners, ACLs, policies and unrelated guards. Existing Action source constraints are unchanged. The newer incident handler retains draft/submission behavior, deterministic Action identity and permitted frontline reporting; ambiguous vehicle registration matches are refused.

Vehicle activation checks every transition into active, including an intermediate maintenance state. Unknown failure times cannot establish release. Service release validates both insertion and updates. A server-maintained nullable `fleet_released_at` prevents a descriptive service edit from becoming a later release decision. Historical rows are not backfilled; unrelated edits pin the prior decision time. Existing Fleet service equipment/company identity is retained.

Fuel provenance columns and the canonical assurance guard preserve legacy recorded estimates on unrelated edits. No factor or equipment relationship is inferred into saved records. New audit reads intersect the existing tenant, Fleet and Tools access rules; anonymous RPC execution remains blocked.

Files: `outputs/AURIS360-fleet-review-setup-20261212.sql` and `supabase/migrations/20261212060000_fleet_review_workflow_repair.sql`. The original read-only inventory remains separately reproducible at `outputs/AURIS360-fleet-review-preflight-20261212.sql`.

## Validation checkpoint

The focused actual-source core/monthly group passed 64 cases, including async scope changes, exact save confirmation, ambiguous outcomes, partial service activation and fuel entry. Separate loader, ordering and Chrome-blur regression checks cover the final entry/focus corrections. The ESG entry group passed five cases. Pure model checks cover monthly/pre-use ordering, independent restriction/lifecycle, unavailable sources, date/result vocabulary and unit-safe fuel matching.

The disposable database verifier passed full ordered replay and the captured staging/production schema variants, repeat installation and preservation. Its regressions cover intermediate activation, historical release timestamp edits, retained service identity, missing/nonfinite times, frontline incident reporting and rejection/rollback of unknown setup definitions. The full ordered schema has 287 tables, 1,219 policies and 261 routines; two restrictive audit read policies are additive.

The exact installer was installed in staging and production. Before/after comparisons verified all captured original columns, IDs, timestamps, RLS, ACLs, policies, helpers, independent guards and Action source constraints. Eight reviewed function bodies and six bindings match; new audit records remain empty. The authenticated staging rollback batch passed seven workflow groups, with all nine source residue counts zero and its temporary function/trigger absent after rollback. No production workflow fixtures were written.

Native frontend acceptance passed Vehicles, Inspections, Fuel records, saved drawers and monthly editors at 1440, 1024, 768 and 390 pixels, both contextual fuel returns and all seven branded report variants. A separate final CSS check verified visible record search and exact 5 → 1 → 5 row filtering at desktop/phone widths. No Fleet domain records were written. The fresh deep link eventually opened the exact record after one retryable rollout warning; no visible error was observed at the checkpoints, which do not continuously capture transient toasts.

Release CI and live production verification remain release gates. Their final receipts and deployment identifiers belong in the seven-module release report. Local fixtures do not certify physical vehicle condition, a physical printer, or notification delivery.
