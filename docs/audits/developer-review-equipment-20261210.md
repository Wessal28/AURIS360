# Equipment and ATEX follow-up

Local code and fictional tests only. No remote record, issue, maintenance, defect, release or classification was changed.

## EQ-01 — Equivalent creation actions

Source tracing confirmed the Tools header and panel defect controls both call `teuOpenDefect()` without an ID; maintenance controls both call `teuOpenMaintenance()` without an ID. Both generic inspection controls call `toolsNewInspection()`. Suppressed only the equivalent header action on these three routes, retaining the contextual panel action and existing workflow/permission checks. The eleven-route navigation tests include a company switch and remain passing.

## EQ-02 — Lifecycle status and readiness

Added a display-only readiness summary using existing readiness evidence and reasons. The register has a visible **Work readiness** state plus an optional **Readiness basis** column; vehicle data is excluded from the equipment projection as before. The equipment detail displays state, reason and the distinction between Active lifecycle status and readiness. The issue drawer shows the same current readiness summary when equipment is selected and retains its existing save checks. Missing/loading/stale evidence says **Readiness unavailable**. A clear state says **No loaded readiness blockers**, with task/user verification still required, rather than authorising use. No readiness calculation, defect/quarantine/release rule or server policy was changed.

Server enforcement remains a separate acceptance gate. Repository inspection found module-access guards, and the approved equipment setup file defines tables/RLS; this does not establish that a live server checks every readiness/eligibility condition on direct issue writes. No direct issue or release test was performed. This change does not certify server-side issue safety.

## EQ-03 — Explicit equipment selection

The new lazy `equipment-inspection-picker.js` replaces the generic prompt after Tools assets load. It provides native search and a labelled selection list showing reference, name, lifecycle status and location. Typing a name never chooses an ambiguous first match. Only the selected exact ID is passed to the existing inspection form. Company/user/role changes reject the selection. Cancel/Escape before starting leaves inspection data untouched and restores focus. The core inspection start additionally scopes fallback reads by company and exact ID and rejects stale asynchronous responses.

Required release integration: add `equipment-inspection-picker.js` to Tools extraction assets after `tools-equipment-upgrade.js`. Its styles are scoped within `auris-tools-records.css`. No new initial script tag is required. Existing inspection fields, checklist/defaults, save rules and return-to-register behavior are retained. Native keyboard/touch browser acceptance remains outstanding; tests use a DOM fixture and actual production functions.

## ATEX-01 — In-app record navigation

The source already had a scoped in-app read-only viewer and editor loader. Only its outer entry wrapper opened an additional app tab. It now invokes the existing exact-company request/viewer in the current app, with an explicit mode that takes precedence over a stale URL query. Deep-link URL generation remains available; next-inspection links retain their existing edit intent and manager check. Tests verify fresh read-only versus edit selection, no `window.open`, exact company ownership and stale contexts. Classification, controls, reports and write logic are unchanged.

## Verification

Equipment, ATEX, dashboard startup, KPI annual/governed-entry and inspection lifecycle checks passed together: 58 tests. The dashboard harness now executes the real company-date helpers and the KPI source contracts recognise the new single-due-period edit condition. Full-suite, asset-manifest and platform-budget checks remain with release integration. No commit or deployment was made by this task.
