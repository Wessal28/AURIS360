# Security change preservation and recovery evidence

These tools produce verifiable evidence without printing business records, user details, storage paths or credentials. They do not establish that a platform backup exists or that disaster recovery has succeeded. Keep generated evidence and any backup files in the ignored `release-evidence/` directory, outside source control and public build output.

## Before and after a security change

Use a quiet, agreed capture window. Existing cron workers, user sessions and uploads can legitimately change rows while evidence is collected. A difference requires investigation; do not rewrite a baseline to make a result pass.

Configure these environment variables privately through the approved secret store:

| Variable | Purpose |
| --- | --- |
| `SECURITY_SNAPSHOT_DATABASE_URL` | Read-capable PostgreSQL connection for the selected project. Direct project connections and project-qualified Supabase pooler connections are accepted. Put credentials here, never in command arguments. |
| `SECURITY_SNAPSHOT_SERVICE_KEY` | Server-side key used only to list buckets/objects and read object bytes. |
| `SECURITY_EVIDENCE_KEY` | A random secret of at least 32 bytes, retained securely and reused for both captures. It HMACs bucket/path identities so reports do not reveal tenant or personal filenames. |
| `PSQL_COMMAND` | Optional absolute path to a trusted `psql` executable. |
| `PGSSLROOTCERT` | Trusted CA bundle when required by the installed PostgreSQL client. Remote database capture uses `verify-full` TLS. |

The environment name must match the repository's existing approved staging or production project. The tool rejects arbitrary remote hosts, URL query overrides and mismatched projects. It never sends an API key to a redirect or unapproved storage host.

```powershell
node scripts/security-preservation.cjs capture --environment staging --out release-evidence/security-hardening-20261216/staging-before.json
# Apply and verify the reviewed staging security migration separately.
node scripts/security-preservation.cjs capture --environment staging --out release-evidence/security-hardening-20261216/staging-after.json
node scripts/security-preservation.cjs compare --before release-evidence/security-hardening-20261216/staging-before.json --after release-evidence/security-hardening-20261216/staging-after.json --out release-evidence/security-hardening-20261216/staging-comparison.json
```

After staging acceptance and authorized production rollout, repeat with `--environment production` and distinct `production-before`, `production-after` and comparison files. All output paths must be new: an existing baseline is never overwritten. Report files request owner-only permissions on platforms that support POSIX modes; verify the containing folder's Windows ACL before retaining confidential backup material there.

Each complete capture records:

- A read-only, repeatable-read snapshot of every ordinary/partitioned table in `public`, `auth` and `storage`. Each table has a row count, column-definition fingerprint, and SHA256 fingerprint of all canonical row values. Sorted per-row hashes retain duplicate multiplicity while ignoring physical row order. Plain rows and individual row hashes never leave PostgreSQL. Time, date and float formatting are normalized.
- The capture sets `row_security=off` so a restricted connection fails instead of silently hashing an RLS-filtered subset. This setting does not grant bypass privileges or change policies. Use a connection authorized to inspect the complete selected schemas.
- Sequence values and called-state. Sequence state is not MVCC transactional; activity during the capture can cause a real difference.
- Every listed storage bucket and object, across folders and pages. Bucket/path identities are HMAC tokens. Each object records byte count and SHA256 of the actual downloaded bytes. Listing size must match the downloaded size.
- A second storage-metadata fingerprint after the byte scan. Changed metadata makes capture fail rather than recording a passing inventory.

Storage metadata and byte reads are separate API operations, not one atomic storage snapshot. A quiet window and before/after comparisons remain necessary. API pagination/read failures, inaccessible objects, missing schemas and incomplete evidence fail closed. Large databases require adequate PostgreSQL memory/disk for the sorted hash aggregation; each table statement has a ten-minute timeout. No partial report is marked complete.

Comparison fails on missing or added tables/objects, changed rows, schema-column changes, sequence changes, changed object bytes or a changed evidence key. New security tables and intentional Auth/MFA configuration changes will therefore appear as differences too. Review those differences against the exact migration, retain the unmodified strict report, and capture separate scoped acceptance evidence. The tool does not silently waive expected changes.

`--allow-bucket-visibility-change` excludes only the bucket visibility flag from the API-manifest comparison and records that exclusion in the result. It does not suppress changes to the database's `storage.buckets` fingerprint or object bytes. `--database-only` captures or compares database evidence without storage bytes and labels that limitation. A database-only result cannot close a full preservation gate.

`node scripts/security-preservation.cjs sql` prints the credential-free SQL for review. It contains the `psql` `\gexec` command and must run through `psql`, not the browser SQL editor.

## Disposable logical recovery rehearsal

Use an existing trusted, access-controlled PostgreSQL **custom-format logical archive**, taken at the same quiescent point as its source preservation evidence. A Supabase physical backup is not a `pg_restore` archive. Database backups do not include object-storage bytes; retain a separate storage backup. A locally retained copy of a sensitive dump is confidential even though its filename is harmless.

Provision an isolated local PostgreSQL service with the compatible version, extensions and required platform roles. The repository's `scripts/migration-replay-bootstrap.sql` documents the existing `anon`, `authenticated` and `service_role` compatibility roles. Do not apply that entire bootstrap before restoring a full Auth archive: its synthetic Auth tables/functions would conflict with the archive. Use real compatible platform prerequisites for the chosen backup. Restore errors leave no partial SQL transaction committed.

Create a dedicated empty database named **`auris360_security_recovery`**. Configure `SECURITY_RECOVERY_DATABASE_URL` privately to that localhost database and set `AURIS360_SECURITY_RECOVERY_CONFIRM` to `RESTORE DISPOSABLE LOCAL COPY`. The source environment may be production, but the destination must always be this empty localhost database. The existing migration-replay database, all remote hosts, production and staging destinations are rejected before restoration.

```powershell
node scripts/security-recovery-rehearsal.cjs --archive release-evidence/private-backup.dump --baseline release-evidence/security-hardening-20261216/staging-before.json --database-only --out release-evidence/security-hardening-20261216/database-restore-rehearsal.json
```

The runner performs an empty-target read-only preflight, restores in one transaction with `--exit-on-error`, and captures the restored database with the same read-only fingerprint code. It never passes credentials in command arguments, uses a shell, invokes `--clean`, drops a database or deletes a failed target. The copy remains available for investigation. Do not put this runner in a production migration or automatic deployment hook.

To verify separately restored object bytes too, prepare a private directory containing exactly one file per source manifest `path_token`, named by that 64-character token. Those files must come from the separate storage-backup restore, not a fresh production download. Replace `--database-only` with `--storage-corpus <private-restored-object-directory>`. The verifier rejects unexpected/missing files, directories, symlinks, changed sizes and changed bytes. It does not create a backup or restore objects to a hosted bucket.

The successful report proves only logical database content and, when supplied, restored object bytes at that source snapshot. `--no-owner --no-privileges` intentionally avoids importing cluster ownership/ACLs. Hosted Auth, RLS enforcement, role grants, signed-URL access, storage paths/policies, application workflows and production-equivalent extension behavior require separate acceptance on an approved disposable Supabase environment. A local content rehearsal does not replace the existing ordered migration replay or an actual Supabase backup/PITR exercise. Its measured elapsed time is not an RTO guarantee.

## Verification status for this change

Automated tests exercise host/identity restrictions, credential redaction, read-only/incomplete-evidence refusal, strict data/object differences, pagination, byte verification, non-overwriting reports and transactional empty-target restoration through controlled process doubles.

At authoring time this checkout had no `psql`/`pg_restore` on `PATH`, no PostgreSQL evidence connection, no storage service key/evidence key and no source backup archive supplied to this task. No live snapshot, actual database restore, object-backup restore or production restore has been performed by these tools. Keep those gates open until their real receipts are recorded.
