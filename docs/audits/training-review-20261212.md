# Training review — 12 December 2026

Source: `AURIS_360_Training_Review.docx`, including its three embedded illustrations. This is the first of seven ordered module releases authorized by the user, including necessary SQL, PR merges and production promotion.

## Resulting behavior

- **TR01:** The active Training section drives its selector, hierarchy breadcrumb, document title and `trainingView` deep link. E-Learning subviews retain their parent in the hierarchy. Navigation history remains available through Back. Existing section permissions apply to their corresponding new navigation entries. Concurrent loads commit only the newest matching company, actor and role.
- **TR02:** Display references retain existing labels and the complete canonical record ID. Same-prefix IDs and duplicate legacy labels remain distinguishable without rewriting stored identifiers. Planned timing uses the tenant calendar and readable overdue/due text.
- **TR03:** Each section has one primary creation command and one report launcher. The Training Plan has scoped filters, a compact personal-view menu and phone cards. Edit cancellation retains its originating section, filters, row focus and scroll; stale returns cannot override a newer navigation.
- **TR04:** Attachment preview and Record evidence review are distinct actions. Learner, practical, competency, enrolment and certificate surfaces show independently sourced attendance, evidence, practical competency and work-permission stages. Course completion and certificates never imply practical approval or live permission eligibility.
- **TR05:** Report previews echo report type, period, scope/filter choices and selected columns. Company reports read saved records; displayed-list reports preserve the current filtered ordering and columns.

## Data and validation

The display-reference changes retain stored identifiers and canonical links. Staging prerequisite inspection found missing columns and both attendance/evidence RPCs from the existing canonical Training workflow. The approved staging installer restores that setup; it introduces no replacement Training data model. Production inspection found the required columns, RLS and both RPCs already installed, so no production Training SQL repair was performed.

Candidate `594af54` passed the [Release readiness CI job](https://github.com/Wessal28/AURIS360/actions/runs/48950249490/job/150555486233) and the repaired [authenticated staging acceptance job](https://github.com/Wessal28/AURIS360/actions/runs/48950284849/job/150557413104). The retained Training smoke reports `passed_with_limitations`: attendance creation/idempotency, separate outcome/evidence decisions, review invalidation, explicit competency evidence, draft course and pending practical edits, and anonymous denials passed. Cleanup passed with no remaining fixtures. Missing pre-provisioned restricted-role and second-tenant identities remain explicitly untested; no permissions were changed to manufacture those accounts.

Local browser harness: actual frontend assets and functions, native pointer/keyboard interactions, isolated Chrome profile and fictional loopback Auth/REST only. Ten sections, three online subviews, deep links/Back, same-prefix identities, filtered edit cancellation and focus, View → Edit → Cancel, evidence Cancel, separate assurance stages and a real filtered A3 report preview passed. Layouts passed at 1440/1024/768/390 CSS px; the final phone rerun verifies labelled cards, no shifted inner viewport and visible, uncovered editor actions. Zero domain writes or runtime exceptions occurred. Remote fonts/icons were blocked in this isolated harness; it does not establish live database behavior or a physical printer result. The optional assistant was parked through its existing position utility to avoid interception. Application merge/promotion and read-only live checks remain pending.

## Staging setup and preservation

The [staging prerequisite inspection](https://supabase.com/dashboard/project/beoutmqttgfyyzndcdxu/sql/a26be5c5-e0c7-4129-b390-3c0a6ee3ea0c) identified the parity gap. The root agent applied the reviewed installer through the staging SQL editor and observed “Success. No rows returned.” The read-only postcheck then confirmed both exact RPC argument lists, `SECURITY INVOKER`, authenticated execution enabled, anonymous execution disabled, four enabled canonical workflow triggers, no missing canonical columns and RLS enabled on all six checked tables.

Before/after table ACL MD5 `851b17cd83c27d9998d60ae82327b880`, policy MD5 `77c35d61c3b0f4d7a509b7cb78fa3aae`, and all six row-count/ordered-ID/available-`updated_at` fingerprints matched. The root agent retains the external before/after result in the workspace-local `outputs/module-reviews-20261212/Training/staging-installed-receipt.json`; this receipt is outside the repository.

The installer retains existing records, IDs, table privileges, RLS policies and unrelated module/section/custom guards. It installs only canonical Training columns/index, three invoker functions and four workflow trigger names, with execution on the two canonical RPCs limited to authenticated callers. Existing caller privileges, tenant policies, manager checks and per-user access restrictions remain authoritative. Unknown existing function/trigger definitions, incompatible partial-column types and missing reviewed prerequisites cause transactional failure rather than an automatic data repair.

| Reviewed artifact | SHA-256 |
| --- | --- |
| [Staging installer](../../outputs/AURIS360-training-review-setup-20261212.sql) | `1b68fef1a093bd56ea280861815032a1b277cbb64ea8bbee12cffe1cbbc869fa` |
| [Read-only before/after check](../../outputs/AURIS360-training-review-setup-check-20261212.sql) | `9b7af036fd7d85a1e9ba0e64af6ec8c317466c680bfd2905f9e32d82d818d936` |

The [production prerequisite inspection](https://supabase.com/dashboard/project/iarfxjhahzbhncsaohbg/sql/94ce350c-f53d-41f8-9e1d-9f39f0678d74) was read-only. Its workspace-local receipt is `outputs/module-reviews-20261212/Training/production-prerequisite-receipt.json` outside the repository. Production’s existing workflow was left unchanged.

## Local SQL proof and limits

The [local PostgreSQL verifier](../../scripts/verify-training-review-setup.cjs) executed the installer in fresh in-memory PostgreSQL through the existing PGlite runtime. The workspace-local [verification proof](../../../../outputs/module-reviews-20261212/Training/installer-local-verification.json) records the installer/postcheck hashes and the actual passing checks:

- First and repeated installation retain existing IDs, saved values, table ACLs, every fixture policy and six pre-existing guards; legacy work-authorisation classifications remain unset.
- The existing `tests/sql/training_workflow.sql` fixture passes pending attendance, idempotent retry, tenant/person isolation, explicit evidence review/invalidation, independent competency decisions and induction completion gates.
- Denied section creation, non-manager evidence review and anonymous RPC execution are rejected. Preserved guards continue rejecting writes. Already installed canonical functions are accepted, while unknown functions, incompatible column types and missing RLS roll back installation.
- The single-result postcheck executes before, after and after repeat installation; preservation/ACL/policy hashes match. A fixture without `people.updated_at` also executes and reports an ID-only fingerprint.

These local tests use baseline table definitions and disposable auth/access/RLS fixtures. They do not exercise the live project’s PostgREST schema cache, live policy combinations or competing multi-session concurrency. The live fingerprints cover counts, IDs and available timestamps, not every content field; comparisons require equivalent administrative visibility/timezone and can change during legitimate concurrent edits.

The disposable authenticated staging acceptance receipt now establishes attendance/evidence writes, an explicit evidence link, draft course and pending practical records, and exact fixture cleanup. Restricted-role and two-tenant identities were unavailable and remain untested live. Metadata parity and local SQL proof do not establish those unexecuted checks or production application deployment. Actual course publishing/playback, final practical decisions, work-authorisation issuance, physical printing and live evidence-storage access are not claimed by these checks.

## Application release receipt

[PR #276](https://github.com/Wessal28/AURIS360/pull/276) merged as `363785cde05494426fd6a0accd267cf2c7be12d4`. Its Vercel production build `EUK2mu3ixvTvir8XnJEf3JMDaQis` was verified Ready/Staged with the exact production project and SHA, then promoted through the deployment controls. The [canonical production smoke](https://github.com/Wessal28/AURIS360/actions/runs/48951857343/job/150560729417) passed; the local retained receipt verified all 74 critical assets and exact merge identity on auris360.app.

Read-only native live checks refreshed the signed-in Voltbyte workspace, opened Training Plan with ten saved records and full references, and generated the correctly scoped 2026 company report. Chrome's Print / Save as PDF dialog rendered one page. It was cancelled without saving a file or changing business data. This establishes print-dialog rendering, not a physical printer result. The workspace-local module release ledger and production-smoke receipt retain the observed outcomes; the earlier pending deployment statements above describe the pre-release checkpoint.
