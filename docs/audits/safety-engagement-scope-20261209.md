# Safety Engagement scope investigation — 9 December 2026

Scope: checked-in source, isolated in-memory regression fixtures, and read-only database-security metadata receipts from staging and production. This is not live tenant-isolation certification or an assertion of customer-data exposure.

## Confirmed client causes

The filter label came from `co.name`, which can remain the administrator's home company. Reads instead called `ccid()`, the selected client. The visible mismatch is therefore reproducible without a database failure. The company field now identifies the global company selection by ID, uses matching selected-company metadata, and cannot independently switch scope. A privileged portfolio context requires a single global company selection.

The module also cached its data independently of company/user/role. Pending requests could commit after a switch, local drafts shared one unfiltered storage key, and several update paths filtered by record ID without an explicit selected-company predicate. These are client risks found in source; no live exploit or cross-customer test was performed.

## Implemented controls

- A company/user/active-role scope token invalidates old caches and closes stale drawers synchronously when global selection changes. Late successful or failed requests cannot replace newer results.
- Unsaved form changes require confirmation before normal global selection or a direct-link context change. A cancelled switch retains both the current company and fields. Device-storage failure leaves a hazard form open instead of reporting a durable draft save.
- Every module read and mutation uses one company-filtered transport. Foreign company payloads and returned rows fail closed; empty represented writes cannot be reported as successful updates. Existing server authorisation remains authoritative.
- Record lookup, retained actions, cached CSV reports, history results, QR confirmation and draft synchronisation use the current scope. History rendering additionally retains the exact original target.
- Local drafts use company/user storage keys. Legacy drafts are filtered by both identities and moved only during current-owner writes; other company/user drafts are retained. Local storage is not represented as encrypted.

## Server source review and open gate

The production-schema baseline enables RLS on Engagement relations. Programme/configuration/report predicates generally use authenticated profiles, company membership and role checks. Result/coaching/activity scopes add ownership or supervisory conditions. Drafts require current-user ownership and company membership. The `sephs_admin` cross-company role branch is explicit and must be tested as privileged administrative scope, separately from least-privilege users.

Two deployed SELECT predicates deserve an explicit policy decision: `engagement_notifications_scope` and `engagement_calendar_scope` allow a matching recipient/person ID as an OR arm without a company-membership condition in that arm. Both predicates were confirmed in the staging and production metadata receipts. This could permit a matching user to read a foreign-company row addressed to that user via direct API access, if such a row exists. Intended transferred-user behaviour and actual data are unknown; no recipient-row query or exploit test was performed. Client-side filters do not certify or replace server enforcement. No policy or schema was changed in this batch.

Related identifiers also need server-side verification: several checked-in foreign keys reference a globally unique related ID without a composite company key. Row-company RLS alone does not prove every related programme/template/source ID belongs to that company. Inspect deployed validation triggers and test foreign-related-ID rejection before certifying those relationships.

## Confirmed deployed metadata

The read-only `outputs/AURIS360-safety-engagement-scope-check-20261209.sql` was run in staging at **9 December 2026, 21:52:42 +04:00** and production at **21:59:09 +04:00**. Private receipts are retained under `release-evidence/live-diagnostics-20261209/`; they are not included in the public source change.

- Both environments returned the same **20 Engagement tables** and **40 policy definitions**. Table security flags, table-level SELECT grants and the complete returned policy metadata matched exactly; no staging-only or production-only policy was present.
- RLS was enabled on all 20 tables. `FORCE ROW LEVEL SECURITY` was false on all 20. This metadata does not establish how owner, service-role or security-definer execution paths behave.
- The `authenticated` and `anon` roles both had table-level SELECT grants on all 20 tables. A table grant is not evidence that RLS permits anonymous rows. Effective anonymous and least-privilege API access was not exercised.
- The notification/calendar ownership OR branches described above are present in both environments. Other returned policies retain explicit profile, company, role and ownership predicates, including privileged `sephs_admin` branches. Their effective combinations still require role-specific tests.

The receipt does not include row contents, foreign-key/trigger validation for related IDs, column-level grants, effective role impersonation, notification delivery or API/export results. Decide any separate server-policy repair from approved access rules and isolated role tests rather than treating identical metadata as proof of isolation.

## Verification and remaining work

Focused tests exercise mismatched home/selected labels, concurrent A/B loads, foreign payload/response rejection, role/session changes, retained report actions, local-draft isolation and late audit responses. Existing configuration and selected-company workspace contracts pass.

Required before commercial release: use two authorised isolated staging tenants and least-privilege accounts; verify direct reads/writes, reports/exports, programmes, cache refreshes, ownership, notifications, QR and history against approved rules. Record build, environment, role, exact requests/results and reviewer. Do not perform real notification delivery, user changes or customer-data mutation as a diagnostic shortcut. Deployed policy metadata is confirmed; effective role/tenant enforcement and complete integration behaviour remain unverified.
