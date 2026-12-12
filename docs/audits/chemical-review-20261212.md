# Chemical Control review — 12 December 2026

Source: `AURIS_360_Chemical_Control_Review.docx`, including its three embedded illustrations. This is the second module in the user's ordered review and release work, following Training. Product changes are implemented; production SQL repair, authenticated staging acceptance, the latest full CI result and application promotion remain pending at this checkpoint.

## Resulting behavior

- **CC-01:** Chemical detail retrieves SDS versions, related use approvals and inventory history independently with explicit company and chemical scope. Each source retains separate empty, unavailable and permission states, a support reference and its own Retry progress. Unavailable evidence cannot establish validation or approval; stale sessions cannot render another company's response.
- **CC-02:** Chemical, use-approval and inventory drawers expose the active record and mode in their visible and accessible names. Close actions identify their purpose, and dismissal restores the originating control where available.
- **CC-03:** List, detail and reports share the labels Assessment review, SDS file, SDS validation and SDS age. Reviewed emergency-summary status remains separate. An assessment date, available file or certificate-like document does not establish SDS validation or an authorised use.
- **CC-04:** The editor distinguishes Product & assessment from SDS validation & card, with separate save state and saved-product prerequisites. SDS saving uses one atomic RPC, exact product/version/current snapshots and the saved source identity. A changed source creates a new history row; a same-source review retains its ID. A rejected save retains pending editor values and cannot retire the previous SDS or suspend its approvals.
- **CC-05:** Report launchers use the same report family. Options and previews repeat their saved-record scope, filters, information selection and deliberate emergency-card selection. Source, draft and validation labels remain visible; printing does not validate an SDS, authorise a use or calculate stock from mixed-unit events. Compact tables and phone cards retain written evidence states and named actions.

These describe the implemented behavior, not a claim that every live acceptance scenario or release has completed.

## SQL scope and security

Read-only inspections found the same prerequisite gap in staging and production: three SDS emergency-summary columns, five use-approval link/review columns, all five canonical Chemical guard functions and their six trigger bindings were absent. Both environments retained RLS and existing module/section/Action guards. Their Action source constraints also omitted Chemical identities; production additionally allowed `legal`, which must remain allowed.

The narrow transactional [installer](../../outputs/AURIS360-chemical-sds-save-setup-20261212.sql) restores canonical missing fields and guards, appends only reviewed Chemical source values, validates those two constraints and installs [the ordered atomic-save migration](../../supabase/migrations/20261212010000_chemical_sds_atomic_save.sql). Unknown existing definitions or source-value variants abort the transaction. Installation does not rewrite business records, IDs or timestamps, table ACLs, RLS policies or unrelated guards.

`save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb)` is `SECURITY INVOKER`, with execution enabled for `authenticated` and disabled for `PUBLIC`/`anon`. Existing table permissions and tenant policies remain authoritative. Active human identity, reviewer role, edit/create access, exact saved-source binding and optimistic snapshots are checked. The server derives actor and review timestamps. Duplicate, stale, tenant, access and late-trigger failures roll back the entire replacement, including prior supersession and approval effects.

The reviewed `chemical_sds_review_action()` correction records validation evidence in the linked Master Action Plan action's progress notes. It does not close the action or change its completion, verification or approval decisions. Existing Action create/edit and closure guards remain effective. This avoids the original canonical auto-close conflicting with the independently enforced Action closure workflow.

| Frozen artifact | SHA-256 |
| --- | --- |
| [Installer](../../outputs/AURIS360-chemical-sds-save-setup-20261212.sql) | `b57680466524c4225c9ffc3c11b65058ddd67dc511f7993f2c5d419742a6a047` |
| [Ordered migration](../../supabase/migrations/20261212010000_chemical_sds_atomic_save.sql) | `01d663f854858dfadfa3e491cfdf675c537ed1122a92ecd7cdeac7bb06830ff4` |
| [Read-only before/after check](../../outputs/AURIS360-chemical-sds-save-check-20261212.sql) | `5d4ccf4eb7d80057af668d3ecd94d44bef5ff6de528326f59cee045d048a57a2` |

## Additive stale-conflict response repair

Authenticated staging acceptance reached pending-to-current validation with the linked Master Action Plan action still open, then timed out before receiving the stale-snapshot rejection. This exposed an error-contract defect in v1: eight intentional business conflicts used SQLSTATE `40001`. Supabase documents that affected PostgREST versions can retry such errors indefinitely and recommends a `PT409` business conflict response. The live PostgREST version and any remaining retrying backend were not determined by the local tests. [Supabase troubleshooting guidance](https://supabase.com/kb/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b), [PostgREST custom HTTP errors](https://docs.postgrest.org/en/stable/references/errors.html#raise-errors-with-http-status-codes).

The first installer remains immutable. The [additive repair](../../outputs/AURIS360-chemical-sds-conflict-response-repair-20261212.sql) and [second ordered migration](../../supabase/migrations/20261212020000_chemical_sds_conflict_response.sql) are identical: SHA-256 `125602e9cf4851501f334d769182b132af868093995ef49651568a66a3576972`. They accept only the exact reviewed v1/v2 body hashes and existing signature/security/settings, change those eight exception codes to `PT409`, preserve the function's owner and ACL, and update its version comment. Every validation, lock, snapshot comparison, tenant/access check and trigger stays unchanged. Unknown source/security variants abort. The [read-only v2 check](../../outputs/AURIS360-chemical-sds-conflict-response-check-20261212.sql), SHA-256 `396bda39441693df4547160f14d020e3136279ba16e58697dbee563f5ecda223`, reports the reviewed body, zero business serialization codes, eight conflict codes, argument names and execution privileges.

The [companion PGlite verifier](../../scripts/verify-chemical-sds-conflict-response.cjs) passed all six groups of checks with the real canonical Chemical and Action closure/log guards. It executes all eight conflict paths and asserts exact `PT409` codes, including ambiguous current history and three late confirmation/invariant failures with full rollback. Tenant/edit/duplicate denials retain their original codes; successful replacement and pending-to-current behavior remain correct. Full values, IDs, timestamps, ACLs, policies, routine bodies and guards match across repair/repeat repair. An attempted v1 rerun refuses to downgrade v2 and rolls back. The [saved proof](../../../../outputs/module-reviews-20261212/Chemical_Control/conflict-response-local-verification.json) includes official source links, hashes and limitations.

Apply only the additive repair to staging, where v1 is already installed. Production requires the original narrow installer followed by this repair before deploying the dependent frontend. Re-running the v1 installer after v2 is deliberately rejected. Live v2 installation/postcheck and an authenticated HTTP `409`/`PT409` acceptance result remain separate from the local proof. Supabase notes that previously looping backends can persist after a function correction; any operational handling requires confirming the exact backend rather than broadly terminating sessions.

## Staging installation and retained receipts

The root agent applied the frozen installer through the [staging SQL editor](https://supabase.com/dashboard/project/beoutmqttgfyyzndcdxu/sql/cd827e08-428e-46aa-8cfe-005add917b4a) and observed “Success. No rows returned.” The read-only postcheck confirmed no missing columns, six enabled canonical guards, the seven exact RPC argument names, invoker execution, authenticated execution enabled and anonymous execution disabled. Both Action source checks retain every previous value and append only `chemical` module plus `chemical`/`sds_validation` types.

All five table counts and ordered-ID/available-`updated_at` fingerprints matched before and after. RLS remained enabled. Table ACL MD5 `c1cf464f6bbbc8aabb39e1fa5def51ea`, policy MD5 `01cc30f5829e42f9ac34125e82196c3e` and pre-existing guard MD5 `28d7d87621b36bddee3c383e0b2ccf98` were unchanged.

Receipts are retained outside the repository at workspace `outputs/module-reviews-20261212/Chemical_Control/`:

- [Staging prerequisite metadata](../../../../outputs/module-reviews-20261212/Chemical_Control/staging-preflight.json), [compact baseline](../../../../outputs/module-reviews-20261212/Chemical_Control/staging-before.json) and [installed postcheck](../../../../outputs/module-reviews-20261212/Chemical_Control/staging-after.json).
- [Production prerequisite metadata](../../../../outputs/module-reviews-20261212/Chemical_Control/production-preflight.json) and [compact baseline](../../../../outputs/module-reviews-20261212/Chemical_Control/production-before.json). Production inspection was read-only; the same repair is still required, preserving its additional `legal` values. No production install or postcheck is claimed here.
- [Local SQL verification proof](../../../../outputs/module-reviews-20261212/Chemical_Control/atomic-sds-local-verification.json), recording both executed suites and frozen hashes.

## Local proof and remaining checks

The [local verifier](../../scripts/verify-chemical-sds-atomic-save.cjs) executed the installer and ordered migration separately in fresh in-memory PostgreSQL through PGlite. Both passed all 14 checks: repeat installation and preservation; exact additive source variants including production `legal`; duplicate/stale/source/spoofed-actor/tenant denial; reviewer and per-user access restrictions; a deliberately late failure rolling back supersession and approval effects; successful new-source replacement; same-source ID retention; pending review Action creation; and unknown-constraint transactional rollback. Read-only preflight/postcheck execution and RPC security were checked too.

The tests execute the actual `guard_action_closure()` and `log_action_closure()` definitions, triggers and closure-checklist schema from the existing Action reliability migration. Pending-to-current validation succeeds while the linked action remains open, uncompleted and unapproved; a direct unsupported close remains rejected. Denied Action create/edit access rolls back the SDS transition.

These local tests did not connect to a live database or exercise Supabase PostgREST/cache, competing database sessions or every live policy combination. Preservation fingerprints cover counts, IDs and available timestamps, not every content field, and require equivalent visibility and a stable comparison interval. Authenticated staging writes with exact cleanup, restricted-role/two-tenant live coverage, production repair and preservation postcheck, latest full CI and application release remain separate acceptance steps. Physical printing, real file-storage access and live emergency-card release are not established by the SQL proof.
