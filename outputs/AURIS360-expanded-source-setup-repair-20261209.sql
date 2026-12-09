-- Prepared 2026-12-09 from existing migrations only. REVIEW BEFORE APPLYING.
-- Authorised read-only metadata checks confirmed the same missing prerequisites in staging and production on 2026-12-09.
-- This file was prepared only; neither environment was changed during diagnosis.
-- No customer records are inserted, updated or deleted. Existing policies/grants are preserved.
-- Sources: 20260822010000_noise_management_schema_completion.sql;
-- 20261012010000_verified_hse_hours_and_safetyos_release.sql;
-- 20261014040000_fire_certificate_followup.sql.
-- Apply only after approval, staging verification and the normal database release safeguards.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
select pg_advisory_xact_lock(hashtext('auris-expanded-source-setup-20261209'));
create temporary table auris_source_created(name text primary key) on commit drop;
create temporary table auris_source_policies_before on commit drop as
 select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check from pg_policies
 where schemaname='public' and tablename in ('hse_exposure_periods','hse_rate_targets','noise_mgmt_map_versions','noise_mgmt_map_points','noise_mgmt_map_layers','noise_mgmt_map_surfaces','noise_mgmt_map_reviews','noise_mgmt_config_records','fire_certificates','fire_equipment','noise_mgmt_maps','noise_mgmt_assessment_profiles');
create temporary table auris_source_triggers_before on commit drop as
 select tgrelid,tgname,tgenabled,pg_get_triggerdef(oid) as definition from pg_trigger where not tgisinternal and tgrelid in ('public.fire_certificates'::regclass,'public.fire_equipment'::regclass);
create temporary table auris_source_access_before on commit drop as
 select oid,relrowsecurity,relforcerowsecurity,relacl from pg_class where oid in (select to_regclass('public.'||tablename) from auris_source_policies_before);
do $preflight$
begin
 if to_regclass('public.companies') is null or to_regclass('public.profiles') is null or to_regclass('public.sites') is null or to_regclass('public.fire_certificates') is null or to_regclass('public.fire_equipment') is null then raise exception 'Existing companies, profiles, sites and Fire registers are required. No setup changes were committed.';end if;
 if to_regprocedure('auth.uid()') is null or to_regprocedure('public.auth_company_id()') is null or to_regprocedure('public.is_sephs_admin()') is null or to_regprocedure('public.current_user_role()') is null then raise exception 'Existing authenticated workflow helpers are required. No setup changes were committed.';end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then raise exception 'Authenticated database role is required';end if;
end
$preflight$;
-- Missing relations use the exact checked-in table definitions. Existing relations are not rewritten.
do $relations$
declare item record;
begin
 for item in select * from (values
 ('hse_exposure_periods',$ddl$create table public.hse_exposure_periods (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  reporting_year integer not null check (reporting_year between 2020 and 2100),
  reporting_month integer not null check (reporting_month between 1 and 12),
  exposure_hours numeric(14,2) not null check (exposure_hours >= 0),
  source_reference text not null check (length(btrim(source_reference)) between 3 and 500),
  verified_by uuid not null references public.profiles(id),
  verified_at timestamptz not null default now(),
  unique (company_id, reporting_year, reporting_month)
);$ddl$),
 ('hse_rate_targets',$ddl$create table public.hse_rate_targets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  reporting_year integer not null check (reporting_year between 2020 and 2100),
  ltifr_target numeric(12,3) check (ltifr_target >= 0),
  trir_target numeric(12,3) check (trir_target >= 0),
  approval_reference text not null check (length(btrim(approval_reference)) between 3 and 500),
  approved_by uuid not null references public.profiles(id),
  approved_at timestamptz not null default now(),
  unique (company_id, reporting_year),
  check (ltifr_target is not null or trir_target is not null)
);$ddl$),
 ('noise_mgmt_map_versions',$ddl$create table public.noise_mgmt_map_versions (
 id text primary key default gen_random_uuid()::text, company_id uuid not null references public.companies(id) on delete cascade,
 map_id text not null, version_no int not null, plan_snapshot jsonb not null default '{}', profile_snapshot jsonb not null default '{}',
 source_snapshot jsonb not null default '[]', settings_snapshot jsonb not null default '{}', limitation_statement text,
 quality_result jsonb not null default '{}', change_reason text, checksum text, status text not null default 'draft',
 reviewer_id uuid, reviewer_name text, reviewed_at timestamptz, published_by uuid, published_at timestamptz,
 created_by uuid, created_at timestamptz not null default now(), unique(company_id,map_id,version_no)
);$ddl$),
 ('noise_mgmt_map_points',$ddl$create table public.noise_mgmt_map_points (
 id text primary key default gen_random_uuid()::text, company_id uuid not null references public.companies(id) on delete cascade,
 map_id text not null, map_version_id text, measurement_id text not null, measurement_version int, plan_x numeric, plan_y numeric,
 coordinate_x numeric, coordinate_y numeric, coordinate_mode text default 'plan_xy', placement_status text default 'unplaced',
 label text, symbol text, display_note text, exclusion_reason text, status text not null default 'included',
 created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(company_id,map_version_id,measurement_id)
);$ddl$),
 ('noise_mgmt_map_layers',$ddl$create table public.noise_mgmt_map_layers (
 id text primary key default gen_random_uuid()::text, company_id uuid not null references public.companies(id) on delete cascade,
 map_id text not null, map_version_id text, layer_type text not null, name text not null, geometry_json jsonb not null default '{}',
 style_json jsonb not null default '{}', source_entity_type text, source_entity_id text, source_version text, effective_from date,
 effective_to date, display_order int default 0, visible boolean not null default true, status text not null default 'draft',
 created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);$ddl$),
 ('noise_mgmt_map_surfaces',$ddl$create table public.noise_mgmt_map_surfaces (
 id text primary key default gen_random_uuid()::text, company_id uuid not null references public.companies(id) on delete cascade,
 map_id text not null, map_version_id text, method_code text not null, method_version text not null, parameters_json jsonb not null default '{}',
 boundary_json jsonb not null default '{}', grid_resolution numeric, eligible_measurements jsonb not null default '[]',
 quality_result jsonb not null default '{}', surface_ref text, checksum text, status text not null default 'draft',
 generated_by uuid, generated_at timestamptz not null default now()
);$ddl$),
 ('noise_mgmt_map_reviews',$ddl$create table public.noise_mgmt_map_reviews (
 id text primary key default gen_random_uuid()::text, company_id uuid not null references public.companies(id) on delete cascade,
 map_id text not null, map_version_id text, reviewer_id uuid, reviewer_name text, checklist_json jsonb not null default '{}',
 comments text, decision text not null, returned_cycle int not null default 0, created_at timestamptz not null default now()
);$ddl$),
 ('noise_mgmt_config_records',$ddl$create table public.noise_mgmt_config_records (
 id text primary key default gen_random_uuid()::text, company_id uuid not null references public.companies(id) on delete cascade,
 workspace text not null, code text not null, name text not null, description text, scope_type text not null default 'company', scope_id text,
 inherited_from_id text, override_fields jsonb not null default '[]', payload jsonb not null default '{}', test_cases jsonb not null default '[]',
 dependency_snapshot jsonb not null default '{}', owner_id uuid, owner_name text, effective_from date, effective_to date,
 status text not null default 'draft', version_no int not null default 1, copied_from_id text, change_reason text,
 tested_by uuid, tested_at timestamptz, published_by uuid, published_at timestamptz, archived_at timestamptz,
 created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(company_id,workspace,code,version_no)
);$ddl$)
 ) as definitions(name,sql) loop
  if to_regclass('public.'||item.name) is null then
   execute item.sql;
   insert into auris_source_created values(item.name);
  end if;
 end loop;
end
$relations$;
-- Required existing columns must have the reviewed types; drift aborts this transaction.
do $columns$
declare item record;actual text;
begin
 for item in select * from (values
 ('hse_exposure_periods','id','uuid'),
 ('hse_exposure_periods','company_id','uuid'),
 ('hse_exposure_periods','reporting_year','integer'),
 ('hse_exposure_periods','reporting_month','integer'),
 ('hse_exposure_periods','exposure_hours','numeric(14,2)'),
 ('hse_exposure_periods','source_reference','text'),
 ('hse_exposure_periods','verified_by','uuid'),
 ('hse_exposure_periods','verified_at','timestamp with time zone'),
 ('hse_rate_targets','id','uuid'),
 ('hse_rate_targets','company_id','uuid'),
 ('hse_rate_targets','reporting_year','integer'),
 ('hse_rate_targets','ltifr_target','numeric(12,3)'),
 ('hse_rate_targets','trir_target','numeric(12,3)'),
 ('hse_rate_targets','approval_reference','text'),
 ('hse_rate_targets','approved_by','uuid'),
 ('hse_rate_targets','approved_at','timestamp with time zone'),
 ('noise_mgmt_map_versions','id','text'),
 ('noise_mgmt_map_versions','company_id','uuid'),
 ('noise_mgmt_map_versions','map_id','text'),
 ('noise_mgmt_map_versions','version_no','integer'),
 ('noise_mgmt_map_versions','plan_snapshot','jsonb'),
 ('noise_mgmt_map_versions','profile_snapshot','jsonb'),
 ('noise_mgmt_map_versions','source_snapshot','jsonb'),
 ('noise_mgmt_map_versions','settings_snapshot','jsonb'),
 ('noise_mgmt_map_versions','limitation_statement','text'),
 ('noise_mgmt_map_versions','quality_result','jsonb'),
 ('noise_mgmt_map_versions','change_reason','text'),
 ('noise_mgmt_map_versions','status','text'),
 ('noise_mgmt_map_versions','reviewer_id','uuid'),
 ('noise_mgmt_map_versions','reviewer_name','text'),
 ('noise_mgmt_map_versions','reviewed_at','timestamp with time zone'),
 ('noise_mgmt_map_versions','published_by','uuid'),
 ('noise_mgmt_map_versions','published_at','timestamp with time zone'),
 ('noise_mgmt_map_versions','created_by','uuid'),
 ('noise_mgmt_map_versions','created_at','timestamp with time zone'),
 ('noise_mgmt_map_points','id','text'),
 ('noise_mgmt_map_points','company_id','uuid'),
 ('noise_mgmt_map_points','map_id','text'),
 ('noise_mgmt_map_points','map_version_id','text'),
 ('noise_mgmt_map_points','measurement_id','text'),
 ('noise_mgmt_map_points','measurement_version','integer'),
 ('noise_mgmt_map_points','plan_x','numeric'),
 ('noise_mgmt_map_points','plan_y','numeric'),
 ('noise_mgmt_map_points','coordinate_x','numeric'),
 ('noise_mgmt_map_points','coordinate_y','numeric'),
 ('noise_mgmt_map_points','coordinate_mode','text'),
 ('noise_mgmt_map_points','placement_status','text'),
 ('noise_mgmt_map_points','label','text'),
 ('noise_mgmt_map_points','symbol','text'),
 ('noise_mgmt_map_points','display_note','text'),
 ('noise_mgmt_map_points','exclusion_reason','text'),
 ('noise_mgmt_map_points','status','text'),
 ('noise_mgmt_map_points','created_by','uuid'),
 ('noise_mgmt_map_points','created_at','timestamp with time zone'),
 ('noise_mgmt_map_points','updated_at','timestamp with time zone'),
 ('noise_mgmt_map_layers','id','text'),
 ('noise_mgmt_map_layers','company_id','uuid'),
 ('noise_mgmt_map_layers','map_id','text'),
 ('noise_mgmt_map_layers','map_version_id','text'),
 ('noise_mgmt_map_layers','layer_type','text'),
 ('noise_mgmt_map_layers','name','text'),
 ('noise_mgmt_map_layers','geometry_json','jsonb'),
 ('noise_mgmt_map_layers','style_json','jsonb'),
 ('noise_mgmt_map_layers','source_entity_type','text'),
 ('noise_mgmt_map_layers','source_entity_id','text'),
 ('noise_mgmt_map_layers','source_version','text'),
 ('noise_mgmt_map_layers','effective_from','date'),
 ('noise_mgmt_map_layers','effective_to','date'),
 ('noise_mgmt_map_layers','display_order','integer'),
 ('noise_mgmt_map_layers','visible','boolean'),
 ('noise_mgmt_map_layers','status','text'),
 ('noise_mgmt_map_layers','created_by','uuid'),
 ('noise_mgmt_map_layers','created_at','timestamp with time zone'),
 ('noise_mgmt_map_layers','updated_at','timestamp with time zone'),
 ('noise_mgmt_map_surfaces','id','text'),
 ('noise_mgmt_map_surfaces','company_id','uuid'),
 ('noise_mgmt_map_surfaces','map_id','text'),
 ('noise_mgmt_map_surfaces','map_version_id','text'),
 ('noise_mgmt_map_surfaces','method_code','text'),
 ('noise_mgmt_map_surfaces','method_version','text'),
 ('noise_mgmt_map_surfaces','parameters_json','jsonb'),
 ('noise_mgmt_map_surfaces','boundary_json','jsonb'),
 ('noise_mgmt_map_surfaces','grid_resolution','numeric'),
 ('noise_mgmt_map_surfaces','eligible_measurements','jsonb'),
 ('noise_mgmt_map_surfaces','quality_result','jsonb'),
 ('noise_mgmt_map_surfaces','surface_ref','text'),
 ('noise_mgmt_map_surfaces','status','text'),
 ('noise_mgmt_map_surfaces','generated_by','uuid'),
 ('noise_mgmt_map_surfaces','generated_at','timestamp with time zone'),
 ('noise_mgmt_map_reviews','id','text'),
 ('noise_mgmt_map_reviews','company_id','uuid'),
 ('noise_mgmt_map_reviews','map_id','text'),
 ('noise_mgmt_map_reviews','map_version_id','text'),
 ('noise_mgmt_map_reviews','reviewer_id','uuid'),
 ('noise_mgmt_map_reviews','reviewer_name','text'),
 ('noise_mgmt_map_reviews','comments','text'),
 ('noise_mgmt_map_reviews','decision','text'),
 ('noise_mgmt_map_reviews','returned_cycle','integer'),
 ('noise_mgmt_map_reviews','created_at','timestamp with time zone'),
 ('noise_mgmt_config_records','id','text'),
 ('noise_mgmt_config_records','company_id','uuid'),
 ('noise_mgmt_config_records','workspace','text'),
 ('noise_mgmt_config_records','code','text'),
 ('noise_mgmt_config_records','name','text'),
 ('noise_mgmt_config_records','description','text'),
 ('noise_mgmt_config_records','scope_type','text'),
 ('noise_mgmt_config_records','scope_id','text'),
 ('noise_mgmt_config_records','inherited_from_id','text'),
 ('noise_mgmt_config_records','override_fields','jsonb'),
 ('noise_mgmt_config_records','payload','jsonb'),
 ('noise_mgmt_config_records','test_cases','jsonb'),
 ('noise_mgmt_config_records','dependency_snapshot','jsonb'),
 ('noise_mgmt_config_records','owner_id','uuid'),
 ('noise_mgmt_config_records','owner_name','text'),
 ('noise_mgmt_config_records','effective_from','date'),
 ('noise_mgmt_config_records','effective_to','date'),
 ('noise_mgmt_config_records','status','text'),
 ('noise_mgmt_config_records','version_no','integer'),
 ('noise_mgmt_config_records','copied_from_id','text'),
 ('noise_mgmt_config_records','change_reason','text'),
 ('noise_mgmt_config_records','tested_by','uuid'),
 ('noise_mgmt_config_records','tested_at','timestamp with time zone'),
 ('noise_mgmt_config_records','published_by','uuid'),
 ('noise_mgmt_config_records','published_at','timestamp with time zone'),
 ('noise_mgmt_config_records','archived_at','timestamp with time zone'),
 ('noise_mgmt_config_records','created_by','uuid'),
 ('noise_mgmt_config_records','created_at','timestamp with time zone'),
 ('noise_mgmt_config_records','updated_at','timestamp with time zone')
 ) as expected(relation,column_name,type_name) loop
  select format_type(a.atttypid,a.atttypmod) into actual from pg_attribute a where a.attrelid=to_regclass('public.'||item.relation) and a.attname=item.column_name and a.attnum>0 and not a.attisdropped;
  if actual is distinct from item.type_name then raise exception 'Source setup stopped: %.% has type %, expected %. Existing schema was not replaced.',item.relation,item.column_name,coalesce(actual,'missing'),item.type_name;end if;
 end loop;
end
$columns$;
-- Exact existing Exposure policies and grants, installed only for newly-created relations.
do $exposure_security$
begin
 if exists(select 1 from auris_source_created where name='hse_exposure_periods') then
  alter table public.hse_exposure_periods enable row level security;
  create policy hse_exposure_read on public.hse_exposure_periods for select to authenticated
    using (company_id = public.auth_company_id() or public.is_sephs_admin());
  create policy hse_exposure_write on public.hse_exposure_periods for insert to authenticated
    with check ((company_id = public.auth_company_id() or public.is_sephs_admin())
      and verified_by = auth.uid()
      and (public.is_sephs_admin() or public.current_user_role() in ('admin','company_admin','hse_manager')));
  create policy hse_exposure_update on public.hse_exposure_periods for update to authenticated
    using ((company_id = public.auth_company_id() or public.is_sephs_admin())
      and (public.is_sephs_admin() or public.current_user_role() in ('admin','company_admin','hse_manager')))
    with check ((company_id = public.auth_company_id() or public.is_sephs_admin())
      and verified_by = auth.uid()
      and (public.is_sephs_admin() or public.current_user_role() in ('admin','company_admin','hse_manager')));
  grant select,insert,update on public.hse_exposure_periods to authenticated;
 end if;
 if exists(select 1 from auris_source_created where name='hse_rate_targets') then
  alter table public.hse_rate_targets enable row level security;
  create policy hse_targets_read on public.hse_rate_targets for select to authenticated
    using (company_id = public.auth_company_id() or public.is_sephs_admin());
  create policy hse_targets_write on public.hse_rate_targets for insert to authenticated
    with check ((company_id = public.auth_company_id() or public.is_sephs_admin())
      and approved_by = auth.uid()
      and (public.is_sephs_admin() or public.current_user_role() in ('admin','company_admin','hse_manager')));
  create policy hse_targets_update on public.hse_rate_targets for update to authenticated
    using ((company_id = public.auth_company_id() or public.is_sephs_admin())
      and (public.is_sephs_admin() or public.current_user_role() in ('admin','company_admin','hse_manager')))
    with check ((company_id = public.auth_company_id() or public.is_sephs_admin())
      and approved_by = auth.uid()
      and (public.is_sephs_admin() or public.current_user_role() in ('admin','company_admin','hse_manager')));
  grant select,insert,update on public.hse_rate_targets to authenticated;
 end if;
end
$exposure_security$;
-- Exact existing Noise tenant policy expressions, only on new tables.
-- No GRANT is invented: retain the deployed schema's default privileges as the original migration does.
do $noise_security$
declare t text;
begin
 for t in select name from auris_source_created where name like 'noise_mgmt_%' loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy %I on public.%I for select using (exists(select 1 from public.profiles p where p.id=auth.uid() and (p.role=''sephs_admin'' or p.company_id=%I.company_id)))',t||'_tenant_read',t,t);
  execute format('create policy %I on public.%I for all using (exists(select 1 from public.profiles p where p.id=auth.uid() and (p.role=''sephs_admin'' or (p.company_id=%I.company_id and p.role in (''admin'',''hse_manager'',''hse_officer'',''manager'',''site_manager'',''supervisor'',''auditor''))))) with check (exists(select 1 from public.profiles p where p.id=auth.uid() and (p.role=''sephs_admin'' or (p.company_id=%I.company_id and p.role in (''admin'',''hse_manager'',''hse_officer'',''manager'',''site_manager'',''supervisor'',''auditor'')))))',t||'_tenant_write',t,t,t);

 end loop;
end
$noise_security$;
-- Add only the reviewed Fire relationship prerequisites. All existing values remain untouched.
-- The prior SQL alias "old" is qualified as "previous_certificate" to avoid the trigger OLD pseudorecord ambiguity; predicates are unchanged.
alter table public.fire_certificates add column if not exists supersedes_certificate_id uuid references public.fire_certificates(id);
alter table public.fire_certificates add column if not exists site_id uuid references public.sites(id);
alter table public.fire_equipment add column if not exists site_id uuid references public.sites(id);
do $fire_guard$
declare expected text:=$body$begin
  if tg_table_name='fire_certificates' then
    if new.supersedes_certificate_id=new.id then raise exception 'A certificate cannot replace itself'; end if;
    if new.supersedes_certificate_id is not null and not exists
      (select 1 from public.fire_certificates previous_certificate where previous_certificate.id=new.supersedes_certificate_id and previous_certificate.company_id=new.company_id) then
      raise exception 'Previous certificate must belong to the same company';
    end if;
  end if;
  if new.site_id is not null and not exists
    (select 1 from public.sites s where s.id=new.site_id and s.company_id=new.company_id) then
    raise exception 'Site or area must belong to the same company';
  end if;
  return new;
end$body$;actual text;
begin
 if to_regprocedure('public.fire_reference_scope()') is null then
  execute $definition$create function public.fire_reference_scope() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if tg_table_name='fire_certificates' then
    if new.supersedes_certificate_id=new.id then raise exception 'A certificate cannot replace itself'; end if;
    if new.supersedes_certificate_id is not null and not exists
      (select 1 from public.fire_certificates previous_certificate where previous_certificate.id=new.supersedes_certificate_id and previous_certificate.company_id=new.company_id) then
      raise exception 'Previous certificate must belong to the same company';
    end if;
  end if;
  if new.site_id is not null and not exists
    (select 1 from public.sites s where s.id=new.site_id and s.company_id=new.company_id) then
    raise exception 'Site or area must belong to the same company';
  end if;
  return new;
end $$;$definition$;
 else
  select prosrc into actual from pg_proc where oid=to_regprocedure('public.fire_reference_scope()');
  if btrim(regexp_replace(actual,'\s+',' ','g')) is distinct from btrim(regexp_replace(expected,'\s+',' ','g')) then raise exception 'Existing Fire reference helper differs from the reviewed workflow. No setup changes were committed; review the existing definition first.';end if;
 end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.fire_certificates'::regclass and tgname='fire_certificate_reference_scope' and not tgisinternal) then
  create trigger fire_certificate_reference_scope before insert or update of supersedes_certificate_id,site_id,company_id on public.fire_certificates for each row execute function public.fire_reference_scope();
 end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.fire_equipment'::regclass and tgname='fire_equipment_reference_scope' and not tgisinternal) then
  create trigger fire_equipment_reference_scope before insert or update of site_id,company_id on public.fire_equipment for each row execute function public.fire_reference_scope();
 end if;
end
$fire_guard$;
-- Validate security and effective read access. Missing default Noise grants cause a safe rollback.
do $verify$
declare t text;
begin
 foreach t in array array['hse_exposure_periods','hse_rate_targets','noise_mgmt_map_versions','noise_mgmt_map_points','noise_mgmt_map_layers','noise_mgmt_map_surfaces','noise_mgmt_map_reviews','noise_mgmt_config_records'] loop
  if not exists(select 1 from pg_class where oid=to_regclass('public.'||t) and relrowsecurity) or not exists(select 1 from pg_policies where schemaname='public' and tablename=t) then raise exception 'Source % has no enabled row-security policy; no changes committed',t;end if;
  if not has_table_privilege('authenticated',to_regclass('public.'||t),'SELECT') then raise exception 'Authenticated SELECT is not granted for %. Existing default privileges require review; no grants were broadened and no changes committed.',t;end if;
 end loop;
 if exists(select 1 from (values ('fire_certificates','supersedes_certificate_id','fire_certificates'),('fire_certificates','site_id','sites'),('fire_equipment','site_id','sites')) x(relation,column_name,target)
  where not exists(select 1 from pg_attribute a where a.attrelid=to_regclass('public.'||x.relation) and a.attname=x.column_name and a.atttypid='uuid'::regtype and not a.attisdropped)
   or not exists(select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey) where c.contype='f' and c.conrelid=to_regclass('public.'||x.relation) and a.attname=x.column_name and c.confrelid=to_regclass('public.'||x.target))) then raise exception 'Existing Fire relationship columns differ from the reviewed UUID foreign-key contract; no changes committed';end if;
 if exists(select 1 from auris_source_policies_before b where not exists(select 1 from pg_policies p where (p.schemaname,p.tablename,p.policyname,p.permissive,p.roles,p.cmd,p.qual,p.with_check) is not distinct from (b.schemaname,b.tablename,b.policyname,b.permissive,b.roles,b.cmd,b.qual,b.with_check))) then raise exception 'An existing policy changed; no setup changes committed';end if;
 if exists(select 1 from auris_source_triggers_before b where not exists(select 1 from pg_trigger t where t.tgrelid=b.tgrelid and t.tgname=b.tgname and t.tgenabled=b.tgenabled and pg_get_triggerdef(t.oid)=b.definition)) then raise exception 'An existing Fire module/section guard changed; no setup changes committed';end if;
 if exists(select 1 from auris_source_access_before b join pg_class c on c.oid=b.oid where (b.relrowsecurity,b.relforcerowsecurity,b.relacl) is distinct from (c.relrowsecurity,c.relforcerowsecurity,c.relacl)) then raise exception 'Existing relation privileges or row-security flags changed; no setup changes committed';end if;
 if (select count(*) from pg_trigger where (tgrelid,tgname) in (('public.fire_certificates'::regclass,'fire_certificate_reference_scope'),('public.fire_equipment'::regclass,'fire_equipment_reference_scope')) and not tgisinternal and tgenabled in ('O','A') and tgfoid='public.fire_reference_scope()'::regprocedure and tgtype=23)<>2 then raise exception 'Both reviewed Fire reference guards must be enabled; no changes committed';end if;
end
$verify$;
notify pgrst,'reload schema';
commit;
-- Receipt follows the committed transaction. Existing data was not populated or repaired.
select 'Expanded source setup installed from existing migrations. API schema reload requested.' as result,
 (select count(*)=8 from pg_class where oid=any(array['public.hse_exposure_periods'::regclass,'public.hse_rate_targets'::regclass,'public.noise_mgmt_map_versions'::regclass,'public.noise_mgmt_map_points'::regclass,'public.noise_mgmt_map_layers'::regclass,'public.noise_mgmt_map_surfaces'::regclass,'public.noise_mgmt_map_reviews'::regclass,'public.noise_mgmt_config_records'::regclass]) and relrowsecurity) as source_row_security_enabled,
 (select bool_and(has_table_privilege('authenticated',x,'SELECT')) from unnest(array['public.hse_exposure_periods'::regclass,'public.hse_rate_targets'::regclass,'public.noise_mgmt_map_versions'::regclass,'public.noise_mgmt_map_points'::regclass,'public.noise_mgmt_map_layers'::regclass,'public.noise_mgmt_map_surfaces'::regclass,'public.noise_mgmt_map_reviews'::regclass,'public.noise_mgmt_config_records'::regclass]) x) as authenticated_reads_available,
 (select count(*)=2 from pg_trigger where (tgrelid,tgname) in (('public.fire_certificates'::regclass,'fire_certificate_reference_scope'),('public.fire_equipment'::regclass,'fire_equipment_reference_scope')) and tgenabled in ('O','A') and not tgisinternal) as fire_reference_guards_enabled,
 true as existing_policies_retained,
 true as existing_fire_module_section_guards_retained,
 true as existing_relation_privileges_retained,
 true as no_customer_records_inserted_updated_or_deleted;
