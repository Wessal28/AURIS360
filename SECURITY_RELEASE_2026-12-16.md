# AURIS360 account and file security release

Prepared against released commit `42696db` on 16 December 2026. Production is
unchanged by this checkout. The change is deliberately split into compatible
application deployment, additive preparation and separately reviewed activation.

## Initial local validation completed 17 December 2026

- Full application regression suite: **3,408 passed, zero failed or skipped**.
- Automated release-readiness suite: **2,397 passed, zero failed or skipped**;
  the report retains the environment acceptance gates as pending.
- Frozen-source local PostgreSQL replay: **103 migrations**, matching manifest
  hashes before and after execution; **289 tables, 1,220 policies, 283 routines**.
  Existing People access and user-linking SQL fixtures also passed.
- Deployment bundle: **340 allowlisted files**; offline manifest **338 routes**.
- Existing platform budgets and `git diff --check` passed. Initial JavaScript
  is **5,237,541 bytes**, within the unchanged 5 MiB limit.

These initial receipts describe application commit `16f2679`. The later staging
review corrected Storage policy widening, closed browser profile creation and
signup-metadata membership paths, and retained company onboarding through the
protected server API. Focused correction suites passed (42 onboarding/account
checks, 26 migration/Storage checks and 16 profile/provisioning checks). The
current inventory is 104 migrations; expected public counts remain 289 tables,
1,220 policies and 283 routines. Current initial JavaScript is 5,237,799 bytes.
The corrected application candidate passed all 3,448 local regression tests,
with zero failures or skips. Disposable replay fixtures now use explicit caller
context for owner setup while retaining browser authorization assertions; 14
affected SQL fixture executions and 19 targeted Node checks passed locally.
Hosted PostgreSQL 17 replay remains a separate CI gate.

Receipts are retained locally under ignored
`release-evidence/security-hardening-20261216/`. The candidate is published on
`codex/security-hardening-261216` in [draft PR #284](https://github.com/Wessal28/AURIS360/pull/284).
Protected Vercel Preview qualification uses the existing Git integration.
Production promotion and security activation remain separate gates.
The repository is public; live receipts and credentials remain outside Git.

Automatic staging verification now defaults to read-only security smoke. It
checks the isolated runtime, exact deployed security assets, enforced headers
and unauthenticated API denials without signing in or writing tenant records,
files or MFA factors. The older synthetic fixture suite requires explicit
`--synthetic-fixtures` opt-in; it has not been enabled for this rollout. Passing
read-only smoke does not establish authenticated workflow or recovery acceptance.

## Hosted Preview verification, 17 December 2026

Vercel Preview commit `1b7c851c91e62d422194b175a9090d88a1a931d5` deployed successfully.
[GitHub release-candidate CI](https://github.com/Wessal28/AURIS360/actions/runs/49983678701)
and [read-only staging verification](https://github.com/Wessal28/AURIS360/actions/runs/49983734874)
passed. The latter records 15 checks: isolated staging runtime, enforced browser
headers, five exact deployed security asset hashes and eight unauthenticated API
denials. The rendered staging sign-in page was also inspected in Chrome.

The corrected application build `2e1dbb1` also deployed successfully and passed
[all 15 read-only staging checks](https://github.com/Wessal28/AURIS360/actions/runs/49989223228).
Its retained artifact digest is
`f3937c64a0fdb5783d20ba0d73eea0a7e9fde25b93cd0599bf2ed973b065ac11`, verified
against GitHub's digest before inspecting the report.

The retained staging artifact has SHA256
`e5748885918d43e7f418a875f79db1707d639999b9c0038cff122ebe1a8fb2d6`, matching
GitHub's artifact digest. That automated job performed no sign-in, fixture
writes, uploads or security activation. The owner subsequently signed in to
staging build `06f8ca4`; a fresh reload restored the account, existing document
and chemical registers loaded, and a retained SDS PDF rendered through its
authorized signed URL. This representative check does not qualify all consumers.

After these checks, fingerprints match for 262 public tables and Storage object
metadata. Profile, login/audit and platform-managed Auth/Storage metadata changed
between snapshots; the strict differences and limits are retained locally.
No edit/save workflow or fixture writer was used. A physical staging backup dated
17 December 2026 04:18:32 UTC is visible in Supabase; it excludes stored file bytes
and no restore was attempted.

## Read-only staging inspection, 17 December 2026

The signed-in Chrome session confirmed the staging Supabase project. Read-only
catalog and complete database fingerprints were downloaded and retained locally:
302 tables across public/Auth/Storage and 17 sequences. These fingerprints are
comparison evidence, not a database backup or proof of restored object bytes.

Staging contains 265 public tables, 493 policies and 193 public routines. It is
behind the released source across several feature families; blanket replay of
all migrations is inappropriate. Detailed catalog comparison confirms profiles
matches released source, and all five present helper bodies/settings match after
normalizing line endings. Of 26 table column-fingerprint differences, five are
order-only and 21 contain missing feature columns; shared column types and
nullability match. Do not replace existing helpers because definition-header
hashes differ. The absent legacy request preflight remains an activation
prerequisite. `scripts/security-staging-prerequisites.sql` prepares only the
missing legacy guard/trigger, four profile policies and database-scoped RPC hook.
It refuses unexpected profiles, helper definitions or existing hooks and leaves
matching helpers and platform Auth functions unchanged. Nine local behavior
tests pass; PGlite's template1 database label is adapted only in the test copy,
while the shipped script retains its postgres-only hosted guard. This script
has not been applied to staging. One active privileged profile has no enrolled
MFA factor. Only the public documents bucket
exists; the layouts bucket required by private cutover is absent.

Read-only signup inspection confirms the released handler body but no bound
non-internal Auth-user trigger in staging; public signup is enabled. New profile
membership must go through the authorized server provisioning flow. Preparation
400 rejects browser profile INSERT as well as security edits/deletion, and 500
removes role/company assignment from signup metadata without changing existing
users, handler ownership/ACLs or Auth trigger bindings. Legitimate company
onboarding now uses the same protected provisioning API and retains the caller's
session and the new administrator's job title.

Vercel Standard Preview protection and branch tracking are enabled. Preview has
separate Supabase variables, but their saved values are write-only in the UI.
The successful build and retained smoke report confirm the approved isolated
staging project. Authenticated acceptance remains a separate gate.
No database mutation, bucket change or mandatory MFA activation has occurred.

## Existing data and behavior

No migration deletes, renames or moves a business record or Storage object.
Account IDs, existing file paths and persisted file references remain unchanged.
The Storage preparation retains bucket visibility. MFA preparation creates policy
helpers without requiring existing administrators to enroll immediately.
Existing offline drafts are untouched by secure-session migration.

User deactivation remains reversible. Account edits, invitations, temporary
passwords and reactivation retain their existing UI through the same protected
server permission checks. Login, invitation, recovery, page reload and session
refresh have behavioral regression tests. Access credentials remain briefly in
memory because the application uses Supabase directly; refresh credentials are
persisted only in a Secure HttpOnly host cookie after verified migration.

Private files require an authorized signed-in account. Previously exported
artifacts or outside integrations that depend on anonymous public-file URLs
require qualification or regeneration. Existing private Office attachments use
authorized local downloads rather than sending bearer links to Office Online.
These confidentiality changes must be explicitly accepted in staging before
activating private buckets; source tests alone cannot promise unchanged external
consumer behavior.

## Required rollout order

1. Retain the current application deployment, database backup receipt and Storage
   backup identity. Capture read-only database and object-byte preservation
   baselines using `SECURITY_RECOVERY_VERIFICATION.md` in a quiet test window.
2. Deploy this application to an isolated staging Preview using staging Supabase
   settings. `SUPABASE_ANON_KEY` and `SUPABASE_URL` must be configured server-side
   for `/api/auth-session`; privileged keys remain server-only. Preview must
   never connect to the production project. Refresh test PWAs to the new assets.
3. Replace the staging `admin-users` Edge Function with the checked-in
   `supabase/functions/admin-users/index.ts` compatibility forwarder, configured
   with the exact qualified Preview origin in both `AURIS_APP_ORIGIN` and
   `AURIS_TRUSTED_PREVIEW_ORIGIN`. Test old-route direct requests as well as the
   local API: inactive accounts, foreign tenants, restricted admins, own-access
   escalation and platform administrator targets must be denied as applicable.
   A protected Vercel Preview also requires approved server-to-server access;
   the forwarded Supabase bearer alone cannot pass Vercel deployment protection.
   Keep protection enabled and leave this gate pending until that path is proven.
4. Apply the four new preparation migrations in timestamp order, and rerun the
   exposure audits. They must retain all business data and object paths. Record
   intentional new security tables separately; never overwrite strict baseline
   evidence to hide differences.
5. Run authenticated desktop/mobile/PWA acceptance: existing and new sign-in,
   cookie migration, multiple tabs, logout during refresh, temporary-password
   setup, token-hash invitations/recovery, profile/company switching, offline
   drafts, account edits, notifications, document previews/downloads, prints,
   layouts and long video seeking. New browser-cookie requests require HTTPS
   and same-origin JSON; scripts never receive the stored refresh cookie.
6. Have each active privileged account holder enroll its own authenticator from
   My profile > Two-step verification and perform a fresh MFA sign-in. Verify
   account recovery with the platform owner. The agent must not enroll a user's
   authenticator or retain its setup secret as release evidence. Supabase,
   Vercel and GitHub owner-account MFA is separately managed by their holders.
7. Review `scripts/activate-account-security.sql`. In the same SQL session, set
   `auris.security_activation_confirm` to `VERIFIED MFA RECOVERY AND STAGING`,
   then run it only after the preceding receipts exist. It refuses unenrolled
   active administrators and unfamiliar request hooks or dynamic overrides.
   Verify hosted PostgREST rejects AAL1 table/RPC calls and permits legitimate
   AAL2 calls while retaining the previous module-access restrictions. The
   local PostgreSQL test does not establish the hosted router configuration.
8. Complete every Storage consumer gate in `PRIVATE_STORAGE_CUTOVER.md` before
   calling its owner-only private-bucket activation. Prove anonymous and foreign
   company reads/mutations are denied over the actual Storage HTTP API. Verify
   same-company access and archived/generated artifacts with existing references.
9. Capture after snapshots and investigate every strict difference. Perform a
   real restore into a disposable copy, including independently restored object
   bytes. Do not restore or rehearse destructive steps against production.
10. After staging acceptance and release-owner review, repeat the approved
    preparation, Edge Function replacement, enrollment and activation sequence
    in production. Promote the exact verified build and retain Production smoke,
    authenticated acceptance and preservation receipts. Observe login, API,
    notification, file and print failures during the pilot window.

## Activation and recovery limits

MFA activation changes authorization, not business content. It intentionally
denies privileged password-only sessions. Every active administrator must enroll
first, and recovery must be verified before enforcement. No unreviewed emergency
bypass, automatic account deactivation or MFA-factor deletion is installed.

The Storage rollback script restores previous visibility only after owner review;
doing so can re-expose old public links. It does not remove files. A rollback to
the old client can break private-file access and loses the new cookie migration.
Prefer rolling back to a verified security-compatible deployment. Keep the
new additive schema and records while investigating an application issue.

## Evidence status

Local tests cover accounts/permissions, secure cookie handling, concurrency,
MFA UI/assurance, invitation recovery, private files/printing, data comparison,
and disposable recovery-tool safety. Actual PostgreSQL-engine tests exercise
MFA activation and Storage RLS, including repeat runs and preservation checks.
The 103-file ordered local engine replay produced 289 tables, 1,220 policies
and 283 public routines before activation. Direct profile updates and
SECURITY DEFINER calls cannot bypass the server account-administration boundary;
ordinary personal contact, avatar and password-change completion remain usable.

Live staging acceptance, owner authenticator enrollment, deployed Edge Function
replacement, real before/after production snapshots, actual backup restoration,
production promotion and privacy/MFA activation remain open until their real
receipts are attached. Supabase staging access is confirmed through Chrome;
read-only database baselines are captured. No production security setting or
data has been changed merely by authoring this release.
Chrome's automation helper subsequently timed out during state capture, including
fresh-window selection and screenshot-only recovery. Hosted staging preparation
has not been run; an initial-state-only atomic preparation bundle is being
retained locally for reviewed execution after control is restored.
