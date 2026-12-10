# Developer review: data and display corrections

Local implementation and fictional/disposable verification. No staging or production records were changed for this work. This is not a completed live audit.

## KPI-01 — Period controls

The existing storage contract already supports `biannual`, two configurable planned reporting months, default June/December dates, existing YTD methods and monthly result writes. Added the missing **Twice yearly** scorecard filter and follow-up view with H1/H2 columns. Each single-date period opens its actual configured month, including an early reporting month. A summary containing several due dates is read only; the Monthly view retains individual entry controls. This prevents a summary total from being written into one result. Tests cover default/custom dates, zero, sum/average/last/min/max, cutoff behavior and unchanged stored data. Existing definition permissions and atomic result writes are retained.

## ENV-02 — Mass and reporting coverage

The ESG dashboard already converts tonnes to kilograms and excludes volume/count units. Fixed blank/null quantities being interpreted as measured zero; added converted, excluded and invalid record counts. Litres, cubic metres, bags and other units remain separately visible without density assumptions. No valid mass records now means unavailable, while recorded zero remains zero.

The executive dashboard incorrectly summed `quantity_kg`, which is absent from the approved `waste_records` contract. It now reads `quantity` plus `unit`, converts only kg/tonnes, uses the canonical hazardous category and discloses mass coverage. Other executive calculations are unchanged. Waste exports already preserve each raw quantity and unit; no incompatible aggregate was added.

## TRN-01 and HOME-01 — Scheduled dates

Upcoming lists now use the selected company's valid timezone (UTC explicitly displayed when unavailable/invalid), preserve date-only calendar values, and separate today/future dates from past dates. Active planned/confirmed/in-progress training sessions in the past appear under **Past sessions awaiting update**, with their actual status and existing session link to review attendance/reschedule. Completed and cancelled sessions remain in their registers. The home list uses actual scheduling/expiry dates, prefers a recorded next inspection, omits finished work without a next date, and no longer treats creation timestamps as scheduled activity. Past home entries are labelled **Past-dated activities**, without automatically changing or inferring an overdue status. Tests cover both sides of midnight, company/browser zone differences, invalid dates, today, future, past, completed and cancelled records.

## LEG-02 — Applicability source

The governed editor already reads the authoritative requirement decision/legacy applicability boolean. The read-only governance detail instead displayed a potentially older profile payload. Detail and form population now use the same requirement authority; a conflicting old profile cannot replace the current decision or rationale. Canonical decisions have consistent labels in list projection and the legal evidence report. Existing profiles and audit history are retained. Tests cover all four decisions and legacy true/false/unknown values. A live save/reopen and permission walkthrough remains a staging acceptance check; no legal decisions were saved locally or remotely.

## FLT-01 and FLT-02 — Record controls and labels

Confirmed the top vehicle control only dismisses its modal. It now explicitly announces **Close vehicle record**, supports Escape and restores focus to the opening control. No delete/write request is introduced. Vehicle detail uses readable labels for periodic inspections, failed/passed checks and maintenance/status values, preserving canonical storage. Print uses the same label formatter when available; report/filter/calculation tests remain passing. Remaining shared-form visual consistency and touch/assistive-technology assessment are not certified here.

## CHEM-02 — Related histories

Added independent retries for SDS versions, use approvals and inventory history. The parent chemical stays open; successful sources are retained. Setup, access/session, connection and other request failures have distinct safe messages and a local support reference matching console metadata. An error never says no history or infers validation/use approval. Results are bounded and filtered to exact company/chemical; retries reject changed user, company, role and closed/replaced modals. Tests cover success, genuine empty, malformed response, failure types, targeted recovery and stale scopes.

The live failure's cause is not established. `outputs/AURIS360-chemical-history-prerequisite-check-20261210.sql` is metadata-only: it checks all selected/ordered columns, table RLS/grants, policies, triggers and access-helper presence. No business rows are read and no setup/cache/security changes are made. Catalog checks cannot prove PostgREST availability, the user's row access or a successful live request. Missing setup must not be assumed until this check and the failed HTTP response are reviewed by an authorised operator.

Disposable diagnostic verification: `node scripts/verify-chemical-history-prerequisite.cjs ../../tmp/expanded-source-pg/node_modules/@electric-sql/pglite`. Passed against in-memory PostgreSQL for absent sources, complete query contracts, an exact missing column, RLS and role grants. No remote database or credentials were used.

## BCP-01 — Recovery target wording

The form now describes RTO as the target time to restore the business process and RPO as maximum targeted data loss measured in time. Existing hour fields, stored values and exports remain unchanged. No maximum tolerable downtime field or new validation policy was invented.

## Verification and release limits

Focused Node tests cover the changes and existing Chemical/Fleet/Legal/KPI/ESG behavior. The platform budget check remains required after final integration. Browser/touch/screen-reader checks, real role/tenant acceptance, live Chemical diagnosis and live write/print acceptance remain outstanding. Production has not been deployed or modified by this work.
