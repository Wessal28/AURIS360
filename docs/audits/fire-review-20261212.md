# Fire Certificates review — 12 December 2026

## Scope and release status

Implements the five findings and acceptance checks in the supplied Fire Certificates review, following the verified Training and Chemical releases. Base: Chemical merge `56c9de4a55989cb8a03dad60616c9057b8b88655`; branch `codex/fire-review-261212`. Both reference and service/finding repairs are installed and preservation-verified in staging and production. Frontend acceptance and release remain in progress.

| Requirement | Intended result | Verification status |
| --- | --- | --- |
| FC-01 | Scoped successor history distinguishes loaded, empty, restricted and retryable failure; parent stays visible | Reference repair installed in both environments; local SQL proof passed; HTTP/native acceptance pending |
| FC-02 | Validity, relative expiry and renewal progress remain independent and consistent across views and reports | Implementation pending acceptance |
| FC-03 | Saved plans open in view mode; authorised edit controls and every mutation retain exact context | Implementation pending acceptance |
| FC-04 | Distinct Compliance summary and Reports and print outputs retain their scopes | Implementation pending acceptance |
| FC-05 | In-context viewing, dedicated editing, explicit new-tab link and reliable return focus | Implementation pending acceptance |

## Observed database prerequisites

The read-only successor diagnostic is `outputs/AURIS360-fire-successor-preflight-20261212.sql`, SHA256 `79cefa96ce4dc7e571f3d6971583a707ec4c652c1ed4d3e426e4c59c23633747`. Complete receipts and original CSV hashes are retained outside the checkout under `outputs/module-reviews-20261212/Fire_Certificates/`.

- Staging query: `e91de2c7-4073-4b45-9ac6-b05644948062`, approved project `beoutmqttgfyyzndcdxu`. All successor/site fields and the corrected `previous_certificate` reference guard are installed. Certificates, equipment and inspections each have zero rows.
- Production query: `6cd5162f-6eff-4730-b405-c54256e38c5c`, approved project `iarfxjhahzbhncsaohbg`. `fire_certificates.supersedes_certificate_id`, `fire_certificates.site_id` and `fire_equipment.site_id` are absent, as are the reference helper and its two bindings. Existing module/section guards, RLS and policies are present. Baseline counts are 2 certificates, 13 equipment records and 2 inspections.

This establishes a database cause for the reported successor-history query failure; it does not establish whether any real predecessor has an issued replacement. Existing validity and submitted-renewal information must remain unchanged.

The frozen reference installer `outputs/AURIS360-fire-successor-setup-20261212.sql` and migration `20261212030000_fire_reference_scope_repair.sql` share SHA256 `bf460069d2c167411e0426279cd6ef5c3c51c18f53ae74fdd74cd314237e133f`. Independent local tests passed seven focused checks, and the actual-baseline/access-policy verifier passed five behavior groups, including repeat installation, unknown-definition refusal, same-company history, renewal independence and denied cross-company links.

Staging installation `2019f3ae-d50a-45ff-a7b0-923c54dab4f5` succeeded; postcheck `0126158d-537e-4dc1-9749-307e9adeb9bb` retained all table/policy/ACL/prior-guard fingerprints. Production installation `4696f38f-f81a-4a85-ac1f-7f05e52e5e56` succeeded after a fresh baseline `f8101202-30f1-4ed3-9b20-f333a967573f`. Postcheck `7d13c8c6-150a-47e0-aa24-f8c79f757c7e` preserved all three complete table metadata/count/fingerprint objects and policy/ACL/prior-guard hashes. It confirms no missing fields, corrected invoker helper `3c43dffd749d1a64830bff5702c72f7d` and both exact enabled bindings. See the outer `production-successor-preservation-root.json` receipt. This installation did not create or edit a successor certificate.

The supplemental read-only workflow diagnostic is `outputs/AURIS360-fire-workflow-preflight-20261212.sql`, SHA256 `61bedb78934037df681c55d0e7ca9907ce3d0c253d4eaa7e4b121211ba5e066b`. Staging query `f69bd559-657c-49e9-8723-e1027de2ce37` and production query `7fa2eb7a-5093-4aca-80fc-a078bfe14ff0` both show the service-history relation absent. Findings and Action tables exist. Full helper, permission and guard inventory informs the scoped repair; no unrelated reminder job is scheduled by this work.

The frozen service/finding installer `outputs/AURIS360-fire-workflow-setup-20261212.sql` and ordered migration `20261212040000_fire_followup_workflow_repair.sql` share SHA256 `0330bbef018581a578fd67e6e8c9ba82744124d30a966480d2f9e2670a261c1b`. It restores the empty immutable service ledger, explicit tenant/module/section access checks, atomic service recording, pending inspection defaults and server-assigned finding Action links. Finding closure does not close a Master Action; existing approval and log guards remain independent. Unknown existing helpers, triggers and policies—including missing policy qualifications—refuse installation.

Six local actual-baseline behavior groups passed, including partial-failure rollback, strict access checks and immutable linkage. All 95 ordered files replayed with 287 tables, 1,216 policies and 261 routines; the only added historical-replay policy is a restrictive service-history read scope. The earlier installer snapshot `82234ecf…` was superseded before any workflow installation; the installed source is the `0330bbef…` version.

Staging installation `ebb081e6-c60b-4c8f-9b96-11836a95f4e9` and postcheck `3be6bb9e-d0c1-448f-abcf-54e33d87c742` succeeded. The rollback-only verification `cb3c5e84-d1d0-44e5-8b0f-b4d6149ecb2d` exercised the actual backend under an existing authenticated staging profile, without changing profiles, permissions or authentication helpers. All seven assertion groups passed and all six fixture counts were zero after rollback; the temporary fixture function and trigger were absent. The source batch is `outputs/AURIS360-fire-workflow-staging-rollback-verify-20261212.sql`, SHA256 `f84e229c34e2d3d078af6a81fecc93b131a0d31edbf23fb1298f91c4c3e254a8`.

Production workflow installation `d19a7840-69b7-4e07-b4a9-db6afd711491` succeeded after fresh baseline `c4f409d5-d064-4b3f-a831-1c7c38630afa`. Postcheck `13c808f6-a28d-4ff0-9f49-7fee801f0301` preserves all existing Action/finding table objects, counts/ID/timestamp fingerprints, ACLs, policies, prior guards and closure/log function contracts. The new ledger is empty, has RLS, authenticated SELECT-only access and tenant/Fire/equipment view restrictions. The seven-argument service RPC has exact reviewed body `0d9e622f1a993fd9bf83158a14d07b22`, authenticated execution and anonymous denial. The finding helper is `2eb5d718050d4fee1ddc8a8185cd59de` with its exact enabled BEFORE INSERT OR UPDATE binding. No reminder job was installed. Complete `staging-workflow-after.json`, `staging-workflow-rollback-receipt.json` and `production-workflow-after.json` receipts are retained in the outer review folder.

Recovery uses the recent production physical backup observed before the Chemical release (`12 December 2026 05:12:48 UTC`) and the verified Chemical application deployment. The new schema remains backward compatible. Do not drop service history or relationships to roll back an application release.

## Frontend acceptance

The implemented register uses compact five-column data, separate validity/expiry and renewal progress, in-context View/Edit, accessible linked history and exact return focus. Saved layouts open read-only with explicit authorised editing. All writes capture actor, company, section, record and navigation context; late prompts and duplicate actions cannot write into a different context. Existing unverified device drafts remain labelled, read-only View/Print records; no automatic adoption or storage rewrite occurs.

The independent fictional loopback browser run passed all 11 full checkpoints, with additional deep-link refresh, linked-editor entry/cancel/reopen, actual visual plan print, separate company-wide Compliance summary and all six configured report variants. The final targeted 1440/1024/768/390 run and legacy-device run passed against the frozen helper/UI/CSS hashes with zero domain writes, exceptions, foreign rows or overflow. The native review caught and corrected a hidden search field, loading-state viewer heading, nested service prompt stacking, scrolled editor entry and a clipped legacy warning. Source fingerprints and honest earlier-run differences are retained in `release-evidence/fire-review-20261212/final-native-checkpoint.json` outside the commit. These fictional checks do not establish live RLS or physical printer output.

The production smoke gate now checks 82 critical assets, including the five lazy Fire helpers/styles. Release readiness includes the four new Fire behavior and staging-runner test files. The staging acceptance workflow executes the authenticated Fire HTTP runner with exact fixture cleanup and no persistent immutable service event; actual service transaction behavior is covered by the rollback-only backend proof above.

## Release acceptance still required

Finish frozen-source local tests, standard PostgreSQL replay and authenticated deployed-staging workflows. Then merge the exact passing candidate, inspect and promote its production build, verify canonical smoke and signed-in live read-only workflows. SQL installation and preservation postchecks are complete in both environments; native responsive and report checks are complete as described above.

An immutable service ledger must not receive disposable persistent writes when authenticated cleanup is unavailable. Use rollback-only transaction proof for that case and state its limits. Do not broaden DELETE access for testing. Restricted-role and second-tenant live checks require existing suitable accounts; simulated or SQL-fixture checks must be labelled separately.
