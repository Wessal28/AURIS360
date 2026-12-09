# Expanded audit source recovery — 9 December 2026

This source investigation, authorised metadata evidence and local regression testing address CR-02, FIRE-01 and NOISE-01. On 9 December 2026 the staging and production metadata checks confirmed the same missing schema prerequisites. The user subsequently approved applying the tested repair to staging only, which committed successfully. Production and existing customer records remain unchanged. The original failed HTTP response and end-to-end recovery remain unverified.

## Exposure evidence

Home and Executive Dashboard query `hse_exposure_periods` and `hse_rate_targets`, filtered by the selected company and reporting year. Both relations, required source/approval references, grants and company-scoped row-security policies are defined in the existing migration `20261012010000_verified_hse_hours_and_safetyos_release.sql`. Both relations were confirmed absent in staging and production; the prerequisite authentication helpers were present. This is a concrete missing-prerequisite cause for these requests, without ruling out further runtime or role-specific issues.

The API wrapper previously discarded HTTP status and PostgREST error code. It now retains those fields, allowing presentation code to distinguish access/session, setup, connection and otherwise unknown request failures. Ordinary-user messages do not expose raw backend collection names. The Executive evidence panel now also distinguishes unavailable targets from absent targets. A fully sourced period totalling zero hours explicitly states that rates are unavailable because the denominator is zero. Missing periods remain unavailable; headcount is not substituted for exposure hours and rate formulas are unchanged. Late Executive responses cannot commit after the active account/company scope changes.

## Fire certificate related records

The replacement query uses the exact parent certificate, company filter and `supersedes_certificate_id` relationship. That column and same-company succession guard are defined in the existing migration `20261014040000_fire_certificate_followup.sql`. Both environments lacked that column, the two Fire `site_id` prerequisites and `fire_reference_scope()` helper. Production additionally had four enabled module/section access triggers; these are retained by the prepared installer. The query remains intentionally strict; a failed relationship query is not replaced by an unfiltered or inferred list.

Each failed history section now offers its own Retry control. Retrying only rereads that source, keeps the parent certificate mounted, preserves company/parent filtering, returns focus to the updated section, and discards responses for a closed or changed-company viewer. Empty, unavailable/access and connection states remain distinct.

## Noise capability failures

Map relations and configuration are defined in the existing `20260822010000_noise_management_schema_completion.sql`; approval protections are extended by `20261018020000_noise_approval_assurance.sql`. Both environments contained the maps and assessment-profile relations but lacked configuration, map versions, points, layers, surfaces and reviews. A partial failure no longer implies a globally empty module. Each source uses a user-facing capability label and classified recovery guidance. Administrator diagnostics remain restricted to administrator roles.

Retry unavailable data now rereads only failed sources while retaining successful datasets. Loads capture company, user and role, reject foreign rows, skip restricted health-status requests for unauthorised roles, and prevent stale results from overwriting a newer scope. This is client-side defence and regression evidence, not a certification of live database policies or clinical-data isolation.

## Verification and next evidence

Focused Node tests cover API error metadata, friendly failure categories, exposure failure/absence/zero states, unchanged complete-period rate calculation, exact Fire retry scope, parent retention and stale viewer rejection, Noise failed-only recovery, role changes, clinical request gating and stale company responses.

`outputs/AURIS360-expanded-source-check-20261209.sql` is a read-only metadata diagnostic. It returns relation/column availability, authenticated SELECT grants, row-security flags, policy definitions and prerequisite helper presence without reading customer records or changing schema/data. Run it in authorised staging and compare its receipt with the actual failed request's status/code. Metadata alone cannot establish tenant isolation or the original live cause. No new migration or production write was performed.

## Additive repair — applied to staging only

`outputs/AURIS360-expanded-source-setup-repair-20261209.sql` installs only the missing eight relations from the three existing migrations, three Fire UUID relationship columns, the reviewed same-company/self-reference/site guard and two reference triggers. The Fire SQL alias `old` is renamed to `previous_certificate`: real PostgreSQL testing found that `old.id` conflicts with the trigger's `OLD` pseudo-record. The predicates and business rules are unchanged.

The installer is transactional and idempotent. It checks dependencies and reviewed column types, refuses unknown Fire helper definitions, installs RLS/policies only on newly created tables, and verifies existing policies, relation privileges and Fire module/section triggers are unchanged. Noise retains the original migration's default-privilege behaviour; missing authenticated SELECT privileges abort the entire transaction rather than adding a broader grant. The authorised metadata receipts confirmed authenticated Noise CRUD/default privileges in both environments. Exposure uses its existing migration's explicit authenticated grants. It inserts no fictional exposure hours, targets, replacements or map records.

The SQL was exercised on fresh in-memory PostgreSQL 17.5 through PGlite 0.3.14, including missing prerequisites, a second idempotent run, retained sentinel records and four access triggers, fictional tenant read/write boundaries, anonymous row denial, Fire self/cross-company/site rejections, and rollback when default grants or an existing helper differ. Test command:

```text
node scripts/verify-expanded-source-setup-repair.cjs <local-@electric-sql/pglite-module-path>
```

The verifier accepts a local test module and creates only fresh in-memory databases; it accepts no staging or production connection string. The temporary runtime was installed outside the repository and is not an application dependency.

After explicit user approval, the unchanged tested installer was run completely in AURIS360-Staging on 9 December 2026 at approximately 22:30 +04:00. The committed receipt returned all seven verification flags true and requested a PostgREST schema reload. The SQL Editor's static RLS warning did not recognise security initialization inside the DO blocks; the unchanged transaction enables and verifies RLS before committing.

Independent read-only verification (`outputs/AURIS360-expanded-source-staging-postcheck-20261209.sql`) confirms eight installed sources with RLS, authenticated SELECT and the expected policy counts, three validated UUID foreign keys, two exact enabled Fire guard definitions, an invoker helper matching the reviewed body, and retained parent security/privileges. The original diagnostic now reports all 13 sources present with no missing required columns.

All seven pre-existing source policies retain their identities, commands, roles and predicates. The initial baseline comparison failed because the earlier UI snapshot flattened Noise expression indentation. Exact CSV readback and a corrected whitespace-independent comparison resolve that formatting difference, with zero policy mismatches; the initial evidence is retained rather than discarded. The transaction itself also checked exact policy/privilege/trigger preservation against its execution-time snapshot. Staging had zero module/section Fire access triggers before installation and still does; the repair does not copy production's four access guards into staging.

Private receipts are retained under `release-evidence/live-diagnostics-20261209/`. This is staging setup verification, not authenticated browser, clinical-access, populated source-data or end-to-end workflow acceptance. No production SQL, PR merge or production promotion was performed. Actual authenticated staging workflows, HTTP recovery, backup/rollback planning and any separately approved production rollout remain release gates.
