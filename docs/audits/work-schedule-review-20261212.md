# Work Schedule review implementation — 12 December 2026

Source: `AURIS_360_Work_Schedule_Review.docx`, including its four illustrations. The document supplies product requirements; it does not grant permission to merge, deploy or change live business records.

## Requirement coverage

| Requirement | Implementation | Verification |
| --- | --- | --- |
| WS-01: exclusive register, preview, create, edit and Manage states | One surface ticket invalidates older reads; New clears the editor; child screens use the same state controller. Preview is a desktop drawer and a modal on narrower screens. Close restores the originating action, filters, view and scroll. | Actual View → Edit → Back → New, delayed A/B responses, Cancel, role/company changes, focus and Escape; workspace and surface-action regressions. |
| WS-02: calendar dates | ISO days remain stored/exported; UI, Timeline and Work Schedule print columns show `10 Jun 2026`. Native date inputs have explicit labels and adjacent date hints. End-before-start is rejected without losing entries. Undated work remains visible. | US/GB locales, Los Angeles/Dubai time zones, leap days and month boundaries; actual filtered CSV and branded report HTML. |
| WS-03: consistent HSE return paths | Linked assessments/permits, register browsing, pre-start/site creation, Toolbox and Equipment have contextual Back actions. Work identity, register context and unsaved work-editor values survive a linked preview. New/Browse/Open actions have distinct labels. Navigation awaits module readiness rather than timers. | Real frontend routes and callbacks with fictional records; delayed lazy loading; canceled returns; changed account/role/company; independent non-Work RA/PTW links. |
| WS-04: simpler register | Register / Week / Timeline switch. Register Layout offers Table, Cards and Board; grouping appears only for Board. Columns and personal views are in Views. Default columns emphasize reference/title, schedule, status and timing; secondary metadata is optional. | Shared-engine compatibility and Work-specific toolbar tests; filter parity in Week, Timeline, CSV and print. |
| WS-05: focused editor | Details / Schedule and people / HSE requirements sections; register chrome is hidden. Sticky Back/Save actions; permission-aware More actions contains Delete. Save failures retain fields, prevent duplicate submissions and require the exact saved record/version acknowledgement. | Actual editor at 1440, 1024, 768 and 390 px; 44 px touch controls, 14 px text; dirty leave, date errors, REST failure/retry, conditional-update conflicts and duplicate-click tests. |

## Data and workflow boundaries

Existing work-order statuses, soft HSE applicability confirmations, equipment allocation/release rules and backend permissions remain in use. A linked HSE record is labelled **Linked**; it does not imply completion or authorization to start work. Exact RA/PTW IDs are retained when a legacy reference remains unchanged.

This change needs no SQL migration. It does not bulk-edit existing work orders. Saves and status changes remain subject to the database's existing permissions and policies; the new UI checks do not replace those policies.

Work Schedule JavaScript is loaded through its module preparation path. Cold links await preparation, and the existing startup content fingerprint and generated service-worker manifest are updated. Existing performance budgets are retained.

## Evidence and release boundary

- `node --test`: 2,854 tests passed at the final full-suite checkpoint.
- `node scripts/release-readiness.cjs`: automated checks passed, including 1,968 tests and the existing asset/security/performance checks.
- Additional navigation regressions cover standalone RA/PTW use before Work Schedule has loaded, canceled Back followed by retry, and preservation of unsaved editor fields.
- `node scripts/check-work-review-preview.cjs` runs the actual frontend, delegates, module loaders and report renderers in a fresh isolated Chrome profile against fictional loopback Auth/REST. Its results and screenshots are written to `release-evidence/work-review-20261212/`.
- The final main browser run passed 23 checks with no uncaught exceptions. Separate `--scroll-only` and `--phone-return-only` runs verified sticky actions and native tabs at all four widths, plus exact phone document-scroll restoration through Edit/Back/Close and HSE navigation. `--search-only` verified visible desktop/phone search using native typing and clearing, with the exact matching row and no work-order writes. Compact probes dismiss/park the floating assistant through its normal UI preference controls to keep the tested controls unobscured.

The browser fixture does not establish production RLS, real attachment/storage behavior, equipment custody transactions, physical printer pagination or production deployment acceptance. Those environment gates remain part of staging acceptance before release. No production record was modified for this review.

Code rollback target: pre-change `main` commit `3446501`. Roll back the application assets as one release; no database rollback is needed for this change.
