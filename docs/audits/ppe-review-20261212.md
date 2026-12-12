# PPE review — 12 December 2026

Implements PPE-01 through PPE-05 in the supplied PPE review, based on verified Fire merge `1eedda3cbefedb63d11e82ca83b1d4c9008c4579` on `codex/ppe-review-261212`. Implementation, local release gates, authenticated staging SQL and native acceptance are complete. Exact-candidate CI, production installation and live release verification remain release gates.

| Requirement | Implemented and verified behavior |
| --- | --- |
| PPE-01 | One visual and accessible expiry window, correct boundaries, scoped empty text and explicit missing dates |
| PPE-02 | One named Receive/Adjust surface, atomic stock confirmation, Cancel/Escape/focus, no stale or duplicate movement |
| PPE-03 | Honest recorded-balance and active-issuance definitions with the same selected catalogue scope |
| PPE-04 | Compact registers, intact identifiers/dates/actions, friendly enum labels and responsive detail/filter surfaces |
| PPE-05 | Seven existing reports, three scopes, A3/A4 landscape, captured scope/paper headings and preserved employee-history permissions |

## Observed prerequisites

The read-only diagnostic `outputs/AURIS360-ppe-review-preflight-20261212.sql`, SHA256 `6935f84d34aad5d53bb848bc765590cb149a50e51b0adeba627bc489dbf291f3`, ran in staging (`786603ba-7711-4ff4-a264-20fa34ef4ef7`) and production (`b43a8e0d-2736-4390-b017-8868903012fc`). Complete exported JSON, CSV digests and query provenance are retained outside the checkout under `outputs/module-reviews-20261212/PPE/`.

Both environments have the four catalogue/issuance/inspection/replacement tables with RLS, but lack the stock ledger, stock RPC, eight canonical workflow helpers/bindings and two replacement links. New inspections currently default to `pass`. Staging counts are 1/1/1/1; production counts are 53/50/7/30. Production has seven existing module/section guards and 23 policies; staging has four tenant policies and no such triggers. This is metadata inventory, not effective anonymous-access proof.

Existing records, balances, identifiers, timestamps, relationships, policies, ACLs and stronger/custom guards must be retained. Do not replay the historical opening-ledger INSERT in the old canonical stock migration or fabricate custody from illustrative review values. Manual stock movements and issuance/return history have different sources. No reminder integration is requested.

## Acceptance and release gates

Use actual-source execution tests for expiry/calendar boundaries, source failure/retry, late identity/navigation changes, duplicate and uncertain saves, dirty-only discard, connected return focus and exact stock receipts. Verify atomic stock/issue/return/inspection/replacement behavior using disposable local SQL and a reviewed existing-manager staging transaction that rolls back; immutable histories must not gain cleanup DELETE privileges.

Native acceptance requires 1440, 1363, 1024, 768 and 390 CSS pixels, keyboard/zoom, the complete View/Receive/Cancel/Adjust/Cancel/Edit sequence, honest filtered metrics, all seven report variants and captured scopes/papers. Then require standard PostgreSQL replay, deployed authenticated staging evidence, exact candidate CI, preservation postchecks, merge/promotion, canonical production smoke and signed-in live read-only checks. Distinguish unavailable independent role/tenant accounts and physical printing from verified coverage.

## Staging and ordered replay checkpoint

The reviewed installer ran in staging in query `53732839-aa3c-460f-b2bb-39839c812222`. The independent postcheck `430bf57d-792c-4541-a50e-20bd9111ae30` preserved all four existing rows in full, catalogue balances, identifiers/timestamps, prior guards, policies, ACLs and RLS. The new stock ledger remained empty. Nine exact routines, eight enabled bindings, named RPC arguments, authenticated-only execution and additive replacement links were verified.

The actual authenticated staging transaction `e89f3209-dcdf-4255-95c6-97b20f00e9ba` passed seven workflow groups: stock receipt/adjustment and exact ledger; negative and late-failure atomic rollback; immutable-ledger/direct-balance protection; exact issuance and one-time good return; pending/failure quarantine; explicit replacement decisions and exact source links; anonymous RPC denial. The transaction rolled back. All five fixture counts returned zero, its fixture-only trigger/function were absent, and no account or permission was changed. Complete receipts and SQL/CSV hashes are retained outside the checkout.

The complete 96-file local ordered replay measured 287 tables, 1,217 policies and 261 routines. All 287 prior table ACL/RLS definitions, 1,216 prior policies and 261 prior routine owners/ACL/security settings remained identical. The sole added policy restricts authenticated PPE stock-history reads. This local PGlite result supplements the required real PostgreSQL CI replay.

The final installer SHA256 is `5af8de4e425156261faa7d54877c90465c045373a01345bca8e1b8aa63549a38`; its migration mirror is identical. A final validation-only refinement parses temporary comparison policies so an unknown, differently grouped Boolean predicate cannot be mistaken for the canonical predicate. All persistent policy statements, runtime function bodies, grants, bindings and constraints remain byte-identical to the first staging installation. Ten local installer groups, three policy-recognition groups and the complete 96-file replay passed on this final file.

Final staging reapplication `518e716d-ccd6-4556-8d96-11bfb1d0be91` returned “Success. No rows returned”. Independent read-only postcheck `8965d006-7031-43e7-933b-b7ae243a4cd4` exported 25,278 bytes, SHA256 `40f90a9bc67d9f81cee2d299f2ddda0d1a5e3b2d0fa7ff34050af47ff1cd87bd`, exactly matching the earlier postcheck: all records, balances, permissions, row security, guards and routine contracts remained unchanged and the new ledger remained empty. See `staging-final-preservation-after.json` in the external PPE evidence directory.

Actual-source and native checks retain the existing frontend role hierarchy (`manager`, `admin`, `sephs_admin`). The historical canonical SQL manager guard also recognises `hse_manager` and `site_manager`; that server permission does not establish frontend support for these aliases. No role expansion is included. Native expiry windows and keyboard selection, and the complete View/Receive/Cancel/Adjust/Cancel/Edit plus clean/dirty Back sequence, passed with fictional data and zero domain writes.

Native presentation passed all seven reports, full/current/exact scope choices and A3/A4 settings, the 60-day full expiry preset versus the selected current window, filtered recorded balances versus custody quantities, and fresh record links. Final visual checks covered 1440, 1363, 1024, 768 and 390 CSS pixels, actual date/action cell bounds, 125% visual zoom and a separate CSS reflow check. A final invalid quantity/reason retained the stock form with no mutation; correction and a repeated click produced exactly one fictional RPC, one ledger receipt and the expected fresh balance. These local browser results are distinct from the authenticated staging transaction. Per-run source fingerprints and partial driver failures are retained in `ppe-management-qa-findings.md` and the native evidence directory.

The final lazy entry and fresh record deep link loaded with the page interactive, no visible loading notice and no busy state. Initial controls remain inert until all assets and hooks are ready. Network failures can retry without reinstalling completed assets; initialization failures require reload. The full 60-day report retains due quarantined/expired records and its original terminal exclusions; Current All Active remains active-only. A scoped `matchAll` report-filter option leaves other modules' default behavior unchanged. The final source fingerprint is core `2fa21df99a7c`, helper `2eb0d0825f8c`, workflow `97cb6ae22611`, shared reports `c63a1bfd850a`, specialist reports `f7645db53bde`, CSS `2f83e88043ee`.

All 2,097 local release-readiness tests passed, with 329 offline routes, 96 ordered migrations and startup budgets passing (5,156,835 initial JavaScript bytes; 17 bounded critical assets). Final focused shared/PPE report regressions passed 83/83, the main actual-source workflow batch passed 37/37, and the final loader batch passed 7/7. The combined test-source helper includes the extracted PPE file so verified work-order and risk-assessment identity checks still inspect the real implementation. Final deployed staging and production receipts remain separate from these local results.

Final staging of new files removed trailing blank lines only from the lazy PPE helper and its test runtime. Executable text is identical after trimming; the before/after hashes are retained in the external whitespace-normalization receipt.
