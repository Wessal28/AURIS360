# Interim UI audit implementation — 9 December 2026

Status: first implementation batch; comprehensive live audit and product acceptance remain incomplete.

Source: `AURIS_360_Codex_Interim_Audit.md`, supplied by the product owner. This document tracks the implemented changes separately from proposed standards and unverified live findings.

| Requirement | Implemented in this batch | Remaining acceptance |
|---|---|---|
| RA-01 | Current form/section route replaces tab-history accumulation; readable breadcrumb labels; separate Back; creation/record context replaces misleading Dashboard selector. | Staging assessor journey and keyboard/unsaved-work review. |
| RA-02 | Optional compact workspace, selected matrix and status/revision visible, labelled workflow/tools/completeness/guidance disclosures and missing-field links. Full workspace stays default. | Product owner and risk assessor review with realistic staging assessment. |
| RA-03 | Hazard summaries/full table switch; grouped row editor, same matrix options and risk helper, staged Apply, owner/date, original source rows and exports. Stale drawer/library responses are blocked across company, record, user and role changes. | Representative staging matrices/types, approvals, exports and text zoom. |
| BBS-01 | Optional Context/Observe/Discuss and respond/Review flow using the same mounted controls; complete form default; response/privacy review; failed validation reveals the relevant step and original field; duplicate Observe now hidden in form. | Field-user/touch and staging submission/privacy review. No speed claim is made. |
| INC-01 | Responsive wrapping, persistent filter labels, More filters, active summary, Reset; original filter nodes/events/values retained, including company-driven option refreshes. | Live register filtering against representative authorised data. |
| INC-02 | Duplicate create actions hidden in active form, dashboard and register contexts; emergency gate and draft/submit commands retained. | Staging create/edit journey and role checks. |
| MAP-01 | Safe loading/unavailable state, spatial overlays hidden while unavailable, placement blocked, unchanged-source Retry, old-image event protection. Locations and coordinates retained. | Original live failed request/storage/access cause still needs an authorised trace. No storage fix is claimed. |
| MAP-02 | Optional session-only map-first workspace, same controls moved/restored, Current plan/Layers/Manage plans/Map summary, location details and unpositioned list; high **initial** risk labels retained. | Product review, real saved plans/markers and tenant-boundary checks in staging. |
| AUD-01 | Verified both inspection buttons resolve to the same report catalogue; shared header retains the entry point and duplicate toolbar entry is hidden. Existing report/viewer/print contents and permissions retained. | Viewer keyboard/print comparison on staging; broad viewer migration remains open. |
| SYS-01 | Shared spacing/colour/focus/surface tokens, incremental surface patterns, neutral brand-coloured incident form header and stable selector layout. | Full module visual migration, contrast/zoom review, complete icon/font request audit. |

## Local automated evidence

The full Node suite passed 2,599 tests. The release-critical checks also passed (1,699 tests), along with offline asset freshness, the unchanged 90-file migration baseline and existing performance budgets. Additional focused UI regressions cover repeated section navigation, original filter/control identity, stale asynchronous responses, validation targeting, unchanged row values and safe failed-image recovery.

No database migration or SQL installation is required. This batch changes presentation and client-side navigation only; it does not change database schemas, production records, workflow transitions, scoring contracts, permissions, audit logs or export collectors.

## Browser preview evidence and limits

`tests/fixtures/interim-audit-preview.html` provides fictional local previews with selectable frame widths. Serve the repository locally over HTTP. The incident and RA fixtures use checked-in form markup; BBS uses its actual renderer; Site Map uses the actual extension with a small explicitly mocked host. Save/submit operations are disabled or rejected in these previews. They do not establish live backend acceptance.

Observed in native Chrome on 9 December:

- Incident controls at 1366 × 768 and 1280 × 720, with More filters expanded: all seven controls remained reachable without page-level horizontal overflow. At 360 × 844 the controls stacked without page-level horizontal overflow.
- BBS guided Context, Observe and Review rendered with the same fictional values. All four response categories remained named, including distinct Not Observed and Not Applicable outcomes.
- Site Map rendered the embedded fictional plan in the optional map-first workspace. Switching to the deliberately unavailable image removed the spatial canvas, disabled positioning and showed Retry while retaining the locations list, including the unpositioned location.
- RA full and compact workspaces rendered with fictional task rows. The refined compact view displayed status/revision, matrix context and scope fields without opening utility panels; hazard summaries opened the grouped editor with initial/residual criteria and staged Apply/Cancel. Product acceptance in the complete application remains pending.

These are local prototype observations, not a completed responsive audit of the signed-in application. Screenshots were inspected during the session; a final annotated/anonymised screenshot pack has not been produced.

## Icon investigation

The source explicitly uses `ti-circle-dot` and help glyphs in several choice cards; this alone does not prove a missing glyph. The shell references the Tabler webfont CDN and a separate checked-in illustrated icon atlas. This batch does not replace either icon system based on appearance alone. Network/font loading and the complete module-to-icon mapping still require inspection before a broader icon change.

## Release and follow-up

Review the optional layouts before making them defaults. Run the staging acceptance checklist, verify real plan refresh/coordinates and a deliberately unavailable staging image, then verify governed workflows and report output. The remaining module inventory, unvisited create/edit/detail/report states, all proposed viewport sizes, touch, text zoom, contrast measurements, annotated screenshots and product acceptance remain outstanding. This audit must remain marked **interim**.
