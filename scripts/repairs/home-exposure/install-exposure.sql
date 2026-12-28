-- AURIS360 Home / Executive Dashboard. Install only when BOTH sources are absent.
-- Table definitions and six RLS policies from 20261012010000_verified_hse_hours_and_safetyos_release.sql.
-- This script does not seed hours, targets, or touch existing table grants or data.
-- Stop on any existing relation. Run check-exposure.sql for repeat verification.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '20s';
set local search_path = pg_catalog, public;

do $preflight$
begin
 if to_regclass('public.hse_exposure_periods') is not null or to_regclass('public.hse_rate_targets') is not null then
   raise exception 'An exposure source already exists. No changes made. Run check-exposure.sql first.';
 end if;
 if not has_schema_privilege('authenticated','auth','USAGE') or not has_schema_privilege('authenticated','public','USAGE')
    or exists (
      select 1 from (values ('auth.uid()','uuid'),('public.auth_company_id()','uuid'),('public.current_user_role()','text'),('public.is_sephs_admin()','boolean')) r(signature,expected)
      left join pg_proc p on p.oid=to_regprocedure(signature)
      where p.oid is null or p.prorettype<>expected::regtype or not has_function_privilege('authenticated',p.oid,'EXECUTE')
    )
    or (select count(*) from pg_attribute where attrelid in (to_regclass('public.companies'),to_regclass('public.profiles')) and attname='id' and atttypid='uuid'::regtype and not attisdropped)<>2 then
    raise exception 'Authenticated helpers or company/profile prerequisites are unavailable. No changes made.';
 end if;
end
$preflight$;

-- Actual exposure hours are entered by period and backed by a source reference.
-- No headcount-derived hours are stored or treated as verified.
create table public.hse_exposure_periods (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  reporting_year integer not null check (reporting_year between 2020 and 2100),
  reporting_month integer not null check (reporting_month between 1 and 12),
  exposure_hours numeric(14,2) not null check (exposure_hours >= 0),
  source_reference text not null check (length(btrim(source_reference)) between 3 and 500),
  verified_by uuid not null references public.profiles(id),
  verified_at timestamptz not null default now(),
  unique (company_id, reporting_year, reporting_month)
);

create table public.hse_rate_targets (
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
);

alter table public.hse_exposure_periods enable row level security;
alter table public.hse_rate_targets enable row level security;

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

-- Restrict any broad default privileges on just the two NEW tables before committing.
revoke all on public.hse_exposure_periods, public.hse_rate_targets from public, anon, authenticated;
grant select, insert, update on public.hse_exposure_periods, public.hse_rate_targets to authenticated;

do $verify$
declare t regclass;
begin
 foreach t in array array['public.hse_exposure_periods'::regclass,'public.hse_rate_targets'::regclass] loop
   if not (select relrowsecurity from pg_class where oid=t)
      or (select count(*) from pg_policy where polrelid=t)<>3
      or (select count(distinct polcmd) from pg_policy where polrelid=t and polroles=array['authenticated'::regrole::oid] and polcmd in ('r','a','w'))<>3
      or has_table_privilege('anon',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_table_privilege('authenticated',t,'DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or not (has_table_privilege('authenticated',t,'SELECT') and has_table_privilege('authenticated',t,'INSERT') and has_table_privilege('authenticated',t,'UPDATE'))
      or (select count(*) from pg_constraint where conrelid=t and contype='f' and convalidated)<>2
      or (select count(*) from pg_constraint where conrelid=t and contype='u' and convalidated)<>1 then
     raise exception 'Unexpected source setup on %. Rolling back.',t;
   end if;
 end loop;
end
$verify$;
notify pgrst, 'reload schema';
commit;

select 'Home and Executive sources installed. API schema reload requested.' as result,
 c.relname as source, c.relrowsecurity as row_security,
 (select count(*) from pg_policy where polrelid=c.oid) as authenticated_policies,
 has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_read,
 has_table_privilege('authenticated',c.oid,'INSERT') and has_table_privilege('authenticated',c.oid,'UPDATE') as authenticated_save,
 not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as anonymous_blocked
from pg_class c where c.oid in ('public.hse_exposure_periods'::regclass,'public.hse_rate_targets'::regclass) order by c.relname;
