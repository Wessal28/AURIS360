begin;
-- Preparation only. Applying this migration NEVER changes bucket visibility,
-- object names, stored URLs or business records. See PRIVATE_STORAGE_CUTOVER.md.
create table if not exists public.private_storage_cutover_state (
 bucket_id text primary key check (bucket_id in ('documents','layouts')),
 previous_public boolean not null,
 prepared_at timestamptz not null default clock_timestamp(),
 activated_at timestamptz,
 evidence jsonb not null default '{}'::jsonb
);
alter table public.private_storage_cutover_state enable row level security;
revoke all on public.private_storage_cutover_state from public,anon,authenticated;

create or replace function public.private_storage_object_allowed(p_bucket text,p_name text) returns boolean
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare allowed boolean; mfa_ok boolean;
begin
 select coalesce(
   p_bucket in ('documents','layouts') and p_name !~ '[[:cntrl:]]' and position(chr(92) in p_name)=0
   and p_name !~ '(^|/)\.\.?(/|$)' and p_name !~ '//'
   and p_name !~* '%(2e|2f|5c|00)' and p_name ~ '^[0-9a-fA-F-]{36}/[^/].*'
   and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active'
     and (p.company_id::text=split_part(p_name,'/',1)
       or (p.role='sephs_admin' and exists(select 1 from public.companies c where c.id::text=split_part(p_name,'/',1))))),false) into allowed;
 if not allowed then return false;end if;
 if to_regprocedure('public.auris_mfa_satisfied()') is not null then
   execute 'select public.auris_mfa_satisfied()' into mfa_ok;
   if not coalesce(mfa_ok,false) then return false;end if;
 end if;
 return true;
end
$$;
revoke all on function public.private_storage_object_allowed(text,text) from public;
grant execute on function public.private_storage_object_allowed(text,text) to anon,authenticated;

do $prepare$
begin
 if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
   raise notice 'Storage API schema unavailable in replay; no Storage policies or bucket snapshots installed.';
   return;
 end if;
 insert into public.private_storage_cutover_state(bucket_id,previous_public)
 select id,public from storage.buckets where id in ('documents','layouts') on conflict(bucket_id) do nothing;
 -- Restrictive policy intersects EVERY existing permissive policy, including
 -- broad historical policies whose names or definitions differ by deployment.
 execute 'drop policy if exists auris_private_storage_company_guard on storage.objects';
 execute $policy$create policy auris_private_storage_company_guard on storage.objects as restrictive for all to anon,authenticated
 using (bucket_id not in ('documents','layouts') or public.private_storage_object_allowed(bucket_id,name))
 with check (bucket_id not in ('documents','layouts') or public.private_storage_object_allowed(bucket_id,name))$policy$;
 -- Company scope is an additional boundary, never a new permission grant.
 -- Preserve existing action, role, module and folder restrictions. Deployments
 -- without a suitable permissive policy remain denied until a separate reviewed
 -- grant is qualified. Remove the broader policy from earlier draft candidates.
 execute 'drop policy if exists auris_private_storage_company_access on storage.objects';
end $prepare$;

-- Deliberate owner-only activation, never invoked by migrations or the app.
-- Evidence is an operator attestation, not a substitute for the staging probes.
create or replace function public.set_private_storage_cutover(p_private boolean,p_evidence jsonb) returns void
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare gate text; missing_count integer;
begin
 if current_user not in ('postgres','supabase_admin') then raise exception 'Database owner must approve Storage cutover' using errcode='42501';end if;
 if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then raise exception 'Storage API schema is unavailable';end if;
 if nullif(btrim(p_evidence->>'reason'),'') is null then raise exception 'Record the activation or rollback reason';end if;
 if p_private then
   if nullif(btrim(p_evidence->>'client_build'),'') is null then raise exception 'Record the qualified deployed client build';end if;
   foreach gate in array array['current_company_read','cross_company_denied','anonymous_denied','legacy_references','preview_download_print','all_consumers_qualified','old_clients_refreshed'] loop
     if p_evidence->>gate is distinct from 'true' then raise exception 'Storage cutover gate missing: %',gate;end if;
   end loop;
   if (select count(*) from public.private_storage_cutover_state)<>2 then raise exception 'Both existing bucket snapshots are required';end if;
   if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='auris_private_storage_company_guard' and permissive='RESTRICTIVE') then raise exception 'Restrictive company guard is absent';end if;
   if not exists(select 1 from pg_class where oid='storage.objects'::regclass and relrowsecurity) then raise exception 'Storage object RLS is disabled';end if;
   select count(*) into missing_count from storage.objects o where o.bucket_id in ('documents','layouts')
     and (not exists(select 1 from public.companies c where c.id::text=split_part(o.name,'/',1))
       or o.name ~ '[[:cntrl:]]' or position(chr(92) in o.name)>0 or o.name ~ '(^|/)\.\.?(/|$)' or o.name ~ '//' or o.name ~* '%(2e|2f|5c|00)');
   if missing_count<>0 then raise exception '% objects lack a recognised company prefix; investigate without moving or deleting them',missing_count;end if;
   execute 'update storage.buckets set public=false where id in (''documents'',''layouts'')';
   update public.private_storage_cutover_state set activated_at=clock_timestamp(),evidence=p_evidence;
 else
   -- Emergency compatibility rollback re-exposes previously public buckets.
   -- Company RLS remains in place; no paths, records or objects are removed.
   execute 'update storage.buckets b set public=s.previous_public from public.private_storage_cutover_state s where b.id=s.bucket_id';
   update public.private_storage_cutover_state set activated_at=null,evidence=p_evidence;
 end if;
end $$;
revoke all on function public.set_private_storage_cutover(boolean,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
