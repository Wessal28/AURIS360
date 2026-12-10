# RA-06: status actions and existing authorisation — 10 December 2026

This note records the initial client-only review and its reproduced server gap. The subsequently authorised server repair and current acceptance contract are documented in [Risk server approval repair](risk-server-approval-20261210.md). The old gap runner deliberately omits that new migration to reproduce the previous behavior.

Scope: the focused Risk Assessment review's RA-06. Changes are limited to the risk-assessment editor's status display, saved/new status handling and permitted-action presentation. No workflow policy, role, permission, database function, enum or live record was changed. JSA handlers are owned by the separate view/edit task.

## Current model and implemented client changes

`risk_assessments.status` already defaults to `draft`. The existing status migration adds the application’s review/approval states. `AurisModuleRegistry`/`AurisWorkflowService` provide the current company workflow; `CORE_WORKFLOW_TRANSITIONS`, `CORE_WORKFLOW_DEDICATED_TRANSITIONS`, `controlledRecordCanEdit`, approval-route matching and `raApprovalStepAllows` define the existing client paths. These rules were not broadened.

New assessments must first save as Draft, obtaining a saved identity before submission. A tampered select or direct `raSave('active')` / initial submission request cannot create a client assessment in another state. The status control displays only the recorded state and explains that workflow actions perform transitions. Save Draft on an existing non-Draft record is labelled Save changes and retains its stored status; it does not implicitly release an Active assessment. Existing content edit locks and module restrictions still apply.

Submission is enabled only for a saved editable record whose current workflow permits the existing direct submission path. Existing completeness/control prerequisites remain. For HIRA, a missing category additionally blocks a submission transition; Draft fact entry remains possible. Metadata-only edits do not rewrite or reject a historical nonempty custom category merely because it is not canonical.

Approve/Reject are displayed after the approval route is resolved and only for the existing permitted role/transition. Release for edit is shown only when the current workflow permits its dedicated Draft transition and the existing administrator rule allows it. An unavailable approval route displays an unavailable message rather than presenting an inferred default approval route. Approval, rejection, signatures, revision history, MAP synchronisation and server handlers retain their existing implementation.

The existing removal control now explicitly names Archive or Delete permanently according to its existing operation. Archive is offered only when the existing manager UI role, module edit access and current published transition permit it. Its handler calls the existing transition guard before and after confirmation; a changed policy, account, company, selected record or record version prevents transport. The PATCH is bound to the captured record/company and changes only archive metadata. Physical deletion retains its separate allowed statuses, permanent-deletion confirmation and delete permission; it is not authorised by archive/edit permission. No server policy was added by this client check.

## Server source audit and confirmed limitation

The checked-in baseline defines tenant RLS on both `risk_assessments` and `jsa_records`. The People/user-access migrations add restrictive view/create/edit/delete policies and the `guard_module_user_access('risk')` trigger. The latest `user_access_allowed` helper restricts inactive accounts and per-user action settings, supplements tenant policies, and retains its existing SEPHS administrator behavior. A CHECK constraint limits valid status strings. These are access/enum controls, not a complete status-transition approval guard.

No table status-transition guard for RA/JSA was found in the checked-in migrations. The disposable PostgreSQL test confirms this gap: an actor with existing edit permission can directly change a same-company RA from Draft to Active through SQL while remaining within the enum. Therefore **server enforcement of the RA approval transition is not demonstrated and is not fixed by this UI work**. A product/security decision and separately reviewed server workflow contract are required before that gap can be closed; this task does not invent one.

The local test installs the actual table definitions, actual latest access helper, actual existing module trigger and actual restrictive policies from source in a fresh in-memory PostgreSQL. It verifies same-company visibility, cross-company denial, denied create/edit, the trigger under a definer fixture, Draft default, status retention for a content-only update and rejection of an invalid enum. It then explicitly observes and reports the permitted direct Draft-to-Active request. No live database URL is accepted by the runner.

Run locally with:

```text
node scripts/verify-risk-workflow-access.cjs <local @electric-sql/pglite module path>
```

For an authorised live installation check, [the metadata-only SQL](../../outputs/AURIS360-risk-workflow-metadata-check-20261210.sql) inventories installed status columns, constraints, policies, triggers and relevant function definitions without reading assessments. It performs no writes. Live metadata, direct API behavior, role composition, actual published workflows and audit delivery remain unknown until separately checked.

## Evidence and remaining acceptance

Behavior tests exercise new Draft creation, requested/tampered status blocking, content-only Active/Rejected preservation, existing activation denial, permitted submission effects, published workflow denial, HIRA category scope, unavailable/foreign identity, per-user restrictions and approval-button roles. Existing control/governance tests continue to cover residual-control evidence and exact linked-action behavior.

Controlled staging acceptance remains required for each role, configured approval route, direct REST request, rejected/released revision, saved reload, signatures, audit history, exports and retry behavior. Client tests do not establish server security, successful notifications or release readiness.
