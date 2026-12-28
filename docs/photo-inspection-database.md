# Photo Inspection database operations

This pilot starts disabled. Installing the database objects creates no pilot membership, grants no project access, sends no notification and moves no existing inspection.

## Before installation

1. Confirm the target project and database owner. Test against an isolated staging copy first. Keep all external sends, scheduled workers and `AURIS_PHOTO_INSPECTIONS` off. Use synthetic records and photos for acceptance.
2. Take a restorable backup of the database, including grants, policies and triggers. Back up private Storage **bytes** separately and verify a test restore with the API and workers off. Record the migration version, approved pilot scope and application build.
3. Confirm all earlier repository migrations are installed. The pilot expects the current tables for companies, profiles, sites, user site grants, notification settings and preferences, WhatsApp settings, and Master Action Plan. Confirm the target has Supabase Storage, row security and working private object upload, download and removal. Never expose the `photo_pilot` schema through PostgREST.
4. Run the read-only checks below with database administration rights. The first two columns must be null for a first install. The rest should be true. A prior installation, partial deployment, or a bucket with the same ID needs review before proceeding. Never drop the existing bucket or remove a policy to force installation.

```sql
select to_regnamespace('photo_pilot') as prior_schema,
       to_regprocedure('public.photo_inspection_command(uuid,uuid,text,jsonb)') as prior_rpc,
       not exists (select from storage.buckets where id='photo-inspections') as bucket_available,
       (select relrowsecurity from pg_class where oid='storage.objects'::regclass) as storage_rls,
       (select relrowsecurity from pg_class where oid='storage.buckets'::regclass) as bucket_rls,
       (select relrowsecurity from pg_class where oid='public.action_tracker'::regclass) as map_rls,
       current_setting('server_version_num')::int >= 150000 as pg15_or_newer;
```

Apply [the single migration](../supabase/migrations/20261216060000_photo_inspections.sql) once via the normal migration process. It commits atomically, requests an API schema refresh and uses a five-second lock timeout. The migration can run without Storage only for disposable SQL replay. Run [the rollback fixture](../tests/sql/photo_inspections.sql) **only in local disposable CI**. It substitutes a test authentication function and grants temporary access in the test transaction.

## Installation receipt

All flags must be true. `no_enabled_project` applies to a fresh installation only.

```sql
select not exists (select from photo_pilot.projects where enabled) as no_enabled_project,
       exists (select from storage.buckets where id='photo-inspections' and public=false) as private_bucket,
       exists (select from pg_policies where schemaname='storage' and tablename='objects'
         and policyname='photo_inspection_service_only' and permissive='RESTRICTIVE') as protected_objects,
       not has_schema_privilege('authenticated','photo_pilot','USAGE') as private_schema,
       not exists (select from pg_class where relnamespace='photo_pilot'::regnamespace and relkind='r'
         and not relrowsecurity) as pilot_rls,
       has_function_privilege('service_role',f,'EXECUTE') as service_enabled,
       not has_function_privilege('anon',f,'EXECUTE') as anonymous_blocked,
       not has_function_privilege('authenticated',f,'EXECUTE') as user_rpc_blocked
from (select 'public.photo_inspection_command(uuid,uuid,text,jsonb)'::regprocedure f) rpc;
```

Only the trusted server calls this function. The server must verify the user, module access and MFA as applicable, bind the actor and company, and construct trusted parameters for uploads, publication and workers. Keep service credentials server-side. Restrictive Storage policies apply to the pilot bucket even if other policies grant broader access. Users get short-lived file links only after authorization. Existing signed links can remain valid until expiry.

## Disabled example for one site

Replace the three UUIDs with approved identifiers. This dry run requires an existing active site, matching active user and exact read/write site grant. It never creates a site grant or edits an existing pilot configuration. Inspect the returned row and leave `rollback` in place until the scope has been verified. To provision the disabled configuration, repeat with `commit` instead of `rollback`.

```sql
begin;
with chosen as (
  select '00000000-0000-0000-0000-000000000001'::uuid as company_id,
         '00000000-0000-0000-0000-000000000002'::uuid as site_id,
         '00000000-0000-0000-0000-000000000003'::uuid as user_id
), eligible as (
  select x.*,a.id as access_id from chosen x
  join public.companies c on c.id=x.company_id and c.active
  join public.sites s on s.id=x.site_id and s.company_id=c.id and s.active and s.status='active'
  join public.profiles p on p.id=x.user_id and p.company_id=c.id and p.status='active'
  join public.user_site_access a on a.company_id=c.id and a.site_id=s.id and a.user_id=p.id
    and a.access_level='read_write'
), project as (
  insert into photo_pilot.projects(company_id,site_id,enabled,ai_enabled,max_files,max_mb)
  select company_id,site_id,false,false,12,10 from eligible returning site_id
)
insert into photo_pilot.members(site_id,user_id,access_id,can_edit,can_issue,can_receive,can_own)
select site_id,user_id,access_id,true,false,false,false from eligible join project using(site_id)
returning site_id,user_id,access_id,can_edit,can_issue,can_receive,can_own;
rollback;
```

Review the exact membership for the site before activation. Each member needs the matching current `user_site_access.id`. Recreating a revoked grant requires a new explicit membership binding. The project, role, module rights and site access constrain the flags.

- `can_edit` allows drafting. Creating also requires create permission.
- `can_issue` with editing and approval permission allows review and issue. Grant only to designated issuers. Issuers can see other drafts in that project.
- `can_receive` permits selection for full reports. Only the issuer and explicitly selected, still-authorized recipients can open that revision.
- `can_own` requires an eligible actions role, read/write site access and action permissions. The owner gets the linked task and supporting finding evidence. Ownership alone grants no full report access.

The project template overrides the company template. Without either the AURIS default applies. Set reviewed specifications in `photo_pilot.templates` with `approved_by`, version, paper size, form reference, matrix version and ordered thresholds. Only configure `score_rule = mean_applicable` after approval. Absent approval, leave the rule null. Always inspect the rendered preview.

## Activation, acceptance and rollback

1. Deploy the matching API, app and worker build against the intended project. Confirm the authenticated API has server-side configuration. Enable `AURIS_PHOTO_INSPECTIONS=true` only in the chosen environment. Use the scoped statement below first with a disabled project and synthetic test users. Check that exactly one expected row returns. Change `true` to `false` to stop new work on the project.
2. Verify eligible author access, rejection of another site and company, version conflict behavior, private evidence upload, manual findings and preview. Check a duplicate issue request produces one immutable revision and one stable MAP task. Verify the assigned owner can progress the task, the report reflects live task state and the original PDF stays unchanged. Verify recipient revocation. Repeat with the external worker disabled before enabling any channel.
3. Keep `ai_enabled=false` unless the project has approved sending selected evidence for analysis. Existing queued work is rechecked when claimed. Analysis is advisory and never issues an action.
4. The default action notice is in-app. Enable external channels only after sender, templates, opt-ins, verified destination and provider callbacks are approved. Use `members.verified_email` or `verified_whatsapp` only after confirmation. The values must still match the profile. External action notices also require `members.owner_channel` to match the current preference and server-enabled channel. No duplicate action notice is queued for a selected report recipient. Test with approved test destinations only.
5. Repeat installation and verification on production only after staging sign-off. Configuration and user identifiers are specific to each database.

```sql
update photo_pilot.projects set enabled=true
where company_id='00000000-0000-0000-0000-000000000001'::uuid
  and site_id='00000000-0000-0000-0000-000000000002'::uuid
returning company_id,site_id,enabled,ai_enabled;
```

For a controlled pause, disable the project. Existing authorized recipients retain issued history and existing assignments remain in MAP. Remove individual membership or the underlying site grant to revoke future pilot access. To stop the entire API, turn off the environment flag and pause its scheduled workers. Already claimed provider sends may complete. Investigate ambiguous delivery attempts with the provider before any manual intervention. Do not blindly retry unknown sends.

Roll back the application with the feature disabled. Preserve the private bucket, restrictive policies, MAP assignment controls, task links and audit history. Apply a forward repair for schema faults. Restore database and file backups together only under the agreed recovery plan. Reconcile delivery attempts with provider records before restarting workers.

The worker may defer an unsent notice for quiet hours or rate limits. The delivery stays queued until `deliver_after`. Each deferral is recorded separately in `photo_pilot.attempts` and does not consume the four provider attempts. At the next claim, recipient and channel eligibility are checked again. Run this read-only queue summary to distinguish eligible work from policy delays.

```sql
select d.channel,d.state,count(*) as notices,
       count(*) filter (where d.state='queued' and d.deliver_after>now()) as deferred,
       min(d.deliver_after) filter (where d.state='queued') as earliest_due
from photo_pilot.deliveries d join photo_pilot.revisions r on r.id=d.revision_id
join photo_pilot.inspections i on i.id=r.inspection_id
where i.company_id='00000000-0000-0000-0000-000000000001'::uuid
  and i.site_id='00000000-0000-0000-0000-000000000002'::uuid
group by d.channel,d.state order by d.channel,d.state;
```

Unissued previews are eligible for retirement after 24 hours. The worker can remove unregistered PDF objects after 48 hours. Issued PDFs, originals, normalized photos and history are retained. Review unattached uploads, retention and deletion requests against approved site policy before enabling the pilot. Never delete file metadata directly from Storage tables.
