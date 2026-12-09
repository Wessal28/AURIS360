# Expanded interim audit implementation — 9 December 2026

Status: implementation and local regression evidence; commercial release remains unverified.

Source: the expanded `AURIS_360_Codex_Interim_Audit (1).md`. The original batch is merged in PR #270; this follow-up adds the continued-review requirements. Proposals, checked-in fixes and live acceptance are tracked separately.

| Finding | Implemented | Evidence still needed |
|---|---|---|
| SE-01 / CR-01 | Selected-company label, scoped transport/caches/drafts, stale-response and review-chain guards, unsaved-company-switch protection, explicit failed-save handling. | Deployed policies/triggers and least-privilege two-tenant staging tests, including related IDs, notifications, exports and AI. See scope investigation note. |
| CR-02 | Friendly exposure/target source errors, explicit sourced-zero denominator state, stale executive response rejection; verified-hours and rate calculations retained. Both required relations were missing; installed and verified in staging after approval. | Verify actual HTTP recovery and reconcile authorised known staging data; production decision remains separate. |
| FIRE-01 | Per-section related-record Retry with exact parent/company filtering, retained parent, separate unavailable/empty states and stale-view rejection. Missing relationship columns and reference guard installed and verified in staging. | Authenticated runtime relationship/access checks and separate production decision. |
| NOISE-01 | Capability labels and classified recovery guidance; retry only failed sources, retain successful data, enforce client scope/role fences and restricted clinical request gating. Six supporting relations installed and verified in staging. | Clinical authorisation and runtime recovery tests; separate production decision. |
| PTW-01 | Shared searchable checkbox people control across permits, work orders, training and pre-start inspections. Original native options, IDs, handlers, manual names and validation retained. Duplicate New Permit hidden in form; confirmed icon placeholders replaced with local labelled SVGs. | Keyboard/touch/zoom review and actual governed staging records/approvals. |
| DOC-01 | Named document dialog, initial focus, parent focus trap, Escape close and return focus including disabled-page-button focus loss; company/exact-ID/stale detail-request checks. A newer attachment or closed viewer invalidates delayed lookups/text loads. Existing PDF renderer, page controls, status warnings, media rules and downloads unchanged. | Actual PDF/Office/video keyboard and permission review; Escape inside cross-origin Office content cannot be handled by the parent. Intentional Open in new tab remains labelled. |
| ESG-01 | Caption/subtitle overrides separate metric notes from values, preserving source/coverage qualifications. | Responsive/zoom visual acceptance; reporting-completeness loading cause remains unverified. |
| MEET-01 | Quarter/month focus with Previous/Next, Today and readable dated, labelled occurrence buttons; Annual overview retains original nodes and schedule administration. Same projected occurrence IDs/dates/statuses are used. Duplicate creation controls verified to call the same handler and consolidated in agenda context. | Staging schedule/minutes review and screen-reader acceptance across year/period boundaries. |
| REG-01 | Eight default Fleet/Legal columns; every optional field and saved personal selection retained. Visible Columns label, contained-scroll hint, identity/actions stay reachable on desktop, readable People badges. Matching Fleet/ATEX/People report aliases consolidated; equivalent Legal register add control consolidated. | Real saved views, responsive records, filters, reports and least-privilege actions in staging. Existing users can choose Reset columns to adopt new defaults. |
| CR-03 / CR-04 | Qualified AI pattern-review copy, duplicate SWMS/SOP creation controls hidden in active forms; existing approval-stage/source-status distinction retained. | Approved business examples and isolated end-to-end workflow, AI, provider/confidentiality and notification validation. No emergency/approval/notification was activated. |

## Local validation

The current full Node suite passes 2,641 tests. Release-critical checks include the new scope, source-recovery, selector, focused-agenda, viewer, repair-contract and saved-column regressions. Existing migration baseline remains unchanged at 90 files. Offline manifest and existing initial-JavaScript/core budgets pass without increasing their limits.

Application changes retain scoring contracts, approval rules and existing records. The user subsequently approved the source-setup repair in staging only, as recorded below. Production remains unchanged. Diagnostic SQL in `outputs/AURIS360-expanded-source-check-20261209.sql` and `outputs/AURIS360-safety-engagement-scope-check-20261209.sql` reads metadata only.

## Authorised staging and production setup checks

On 9 December 2026 the user authorised running the read-only SQL through the open Supabase SQL Editor. Both environments were checked successfully without reading business records or applying DDL during diagnosis. The initial findings were:

- `hse_exposure_periods` and `hse_rate_targets` are absent.
- Fire lacks `supersedes_certificate_id`, both required `site_id` columns and `fire_reference_scope()`. Production has four enabled module/section access triggers; staging has none of those triggers. The proposed repair retains existing triggers exactly.
- Noise maps and assessment profiles exist; configuration, map versions, points, layers, surfaces and reviews are absent.
- Safety Engagement metadata matches exactly across environments: 20 tables, 40 policies and RLS enabled. Calendar/notification ownership branches lack a company-membership condition. This is a confirmed policy-review concern, not proof of exposed customer rows. Effective anonymous access and least-privilege runtime isolation remain untested.

Private metadata receipts are retained under ignored `release-evidence/live-diagnostics-20261209/`. `outputs/AURIS360-fire-reference-check-20261209.sql` records supplemental Fire/default-privilege metadata. After explicit user approval, `outputs/AURIS360-expanded-source-setup-repair-20261209.sql` was **applied to staging only** at approximately 22:30 +04:00 on 9 December. It restores only the missing contracts from existing migrations and leaves production and Safety Engagement policies unchanged.

The complete transaction returned a successful installation receipt with all seven verification flags true. Independent read-only postchecks confirm all eight sources have RLS, authenticated SELECT and the expected policies; three Fire UUID foreign keys are validated; and both Fire reference triggers and the invoker helper match the reviewed definitions. Existing parent security/grants and the staging access-guard baseline are retained. Staging originally had zero module/section Fire access triggers; this repair does not install production's four triggers.

The original metadata capture flattened indentation in Noise policy expressions, causing an initial exact-text comparison to fail. The exact CSV readback and corrected `outputs/AURIS360-expanded-source-staging-postcheck-20261209.sql` compare policy identities/roles/commands exactly and known predicates independently of whitespace. All seven original policies match with zero predicate mismatches. Initial and corrected receipts are both retained. No business rows were read, inserted, updated or deleted by these checks or the installer.

This verifies staging database setup, not authenticated browser recovery, populated hours/targets, record-count reconciliation or end-to-end workflow acceptance. No production installation, PR merge or production promotion was performed.

The installer passed isolated PostgreSQL 17.5 tests for installation, idempotent rerun, retained records/policies/access triggers, fictional tenant and anonymous boundaries, Fire reference rejection, and complete rollback on dependency/definition drift. These are fresh in-memory databases, not staging acceptance.

## Preview and viewing patterns

- Record details stay in the existing in-app record workspace with exact source identity and current permissions.
- Read-only report previews retain their report shell, full content and print/export controls.
- Documents retain their dedicated preview and status warning; explicit external Open remains intentional. Parent controls now share dialog naming, keyboard handling and focus restoration.
- Long forms retain their original save collectors and governed transitions. Shared people controls progressively enhance the same native selects.

Fictional local fixtures: `tests/fixtures/expanded-people-selector.html` and `tests/fixtures/expanded-agenda-preview.html`. They cannot save, approve, notify, upload or access production APIs. The latter uses a simulated two-page document and does not establish actual PDF rendering or cross-origin Office accessibility. Local automated checks are not substituted for live acceptance.

Native Chrome checks at the available desktop viewport verified people search retaining existing selections, checkbox mouse/Space selection, quarter navigation and exact occurrence identity, and simulated document page 1→2 with draft warning retained. Reaching the last page exposed a focus-loss Escape defect, which was corrected and retested: Escape closes the viewer and visibly returns focus to its opener. Touch, screen reader, zoom and full responsive acceptance remain outstanding.

## Release gate execution record

Use one row per case with build SHA, environment, company/test fixture, role, exact steps, expected result, observed result, evidence link, owner and retest date. Allowed states: Pass, Fail, Blocked, Not tested. Do not mark a source review as a live Pass.

| Gate | Current state | Required next evidence |
|---|---|---|
| Local regression, source scope fences, recovery states | Pass | Retain full-suite and release-readiness evidence for the final commit. |
| Deployed setup/policy diagnosis | Pass for staging setup and metadata; runtime unverified | Both environments diagnosed; approved staging repair verified. Production unchanged. Actual authenticated HTTP recovery remains required. |
| Tenant and least-privilege permissions | Not tested live | Two isolated staging tenants; list/detail/direct-link/search/attachment/export/notification/AI/cache and related-ID rejection tests. |
| Core record lifecycle | Not tested live | Named isolated test records; draft/edit/submit/reject/approve/reopen/export/audit and failure paths. |
| RA, Incident/BBS, permits and emergency | Not tested live | Approved known examples, confidentiality, links and governed transitions. Emergency simulation requires separate authorised recipients. |
| Documents, actions and executive calculations | Not tested live | Real staging document/page/revision and linked-action reconciliation; known exposure/incident/target dataset. |
| Integrations, AI and data handling | Not tested live | Authorised provider/data-flow review, human review, factual traceability and failure cases. |
| Reliability, backup/restore and rollback | Not tested live | Controlled non-production rehearsal and retained recovery evidence. |
| Full UX/accessibility/module inventory | Not tested comprehensively | Remaining states, screen reader, keyboard, touch, 200% zoom, contrast and agreed viewport screenshots. |
| Commercial go/no-go | Blocked by missing evidence | Product-owner/technical sign-off after release gates and server-policy decisions. |

The baseline recipient/calendar policy and related-ID questions described in the scope note require a separate server-authorisation decision after the deployed receipts are reviewed. No live breach is inferred from those source findings. This expanded audit remains **interim**.
