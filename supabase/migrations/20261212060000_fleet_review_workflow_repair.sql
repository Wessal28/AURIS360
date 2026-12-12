-- Additive Fleet assurance repair. No business-record DML, backfill or reminder setup.
-- Existing core RLS/policies/ACLs and independent guards are retained. Unknown versions abort the transaction.
begin;
set local lock_timeout='5s';
do $fleet_prerequisites$
declare item record; routine oid; actual text; allowed text[]; expected text; candidate text[]; approved text[]; values_sql text;
begin
  foreach actual in array array['auth.uid()','auth.role()','public.auth_company_id()','public.is_sephs_admin()','public.user_access_allowed(text,text)'] loop
    if to_regprocedure(actual) is null then raise exception 'Existing Fleet authentication/permission helper % is required',actual;end if;
  end loop;
  foreach actual in array array['profiles','tools_register','tool_inspections','equipment_defects','equipment_maintenance_events','events','action_tracker','fuel_consumption'] loop
    if to_regclass('public.'||actual) is null or not(select relrowsecurity from pg_class where oid=to_regclass('public.'||actual)) then
      raise exception 'Existing Fleet core table % and its RLS must be retained',actual;end if;
  end loop;
  routine:=to_regprocedure('public.record_fleet_monthly_check(uuid,uuid,date,text,jsonb,text,text)');
  if routine is not null and not exists(select 1 from pg_proc where oid=routine and prorettype='uuid'::regtype and prosecdef=false
    and proargnames=array['p_company_id','p_vehicle_id','p_inspection_date','p_inspector_name','p_checklist','p_defects','p_actions']::text[] and has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE')
    and proconfig=array['search_path=public, pg_temp']::text[] and md5(replace(prosrc,E'\r','')) in('5bfa4c5452f524d3268bc026638f3e92','f37f987e08e96b289ef06c3dc5de712e','ffaf5efa8cfa19137cc519229bdc3269')) then
    raise exception 'Existing Fleet function record_fleet_monthly_check differs from the reviewed versions; no function was overwritten';end if;
  routine:=to_regprocedure('public.update_fleet_monthly_check(uuid,uuid,jsonb,date,text,jsonb,text,text)');
  if routine is not null and not exists(select 1 from pg_proc where oid=routine and prorettype='uuid'::regtype and prosecdef=false
    and proargnames=array['p_company_id','p_id','p_expected','p_inspection_date','p_inspector_name','p_checklist','p_defects','p_actions']::text[] and has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE')
    and proconfig=array['search_path=public, pg_temp']::text[] and md5(replace(prosrc,E'\r','')) in('8344b2dfb6507f025529b22037cad0f9','dbfc80827980dab0a67bf09514b4dd0f')) then
    raise exception 'Existing Fleet function update_fleet_monthly_check differs from the reviewed versions; no function was overwritten';end if;
  routine:=to_regprocedure('public.audit_fleet_inspection_edit()');
  if routine is not null and not exists(select 1 from pg_proc where oid=routine and prorettype='trigger'::regtype and prosecdef=true
    
    and proconfig=array['search_path=public, pg_temp']::text[] and md5(replace(prosrc,E'\r','')) in('90b349abe3f77620a500f135076c7774')) then
    raise exception 'Existing Fleet function audit_fleet_inspection_edit differs from the reviewed versions; no function was overwritten';end if;
  routine:=to_regprocedure('public.audit_fleet_service_schedule()');
  if routine is not null and not exists(select 1 from pg_proc where oid=routine and prorettype='trigger'::regtype and prosecdef=true
    
    and proconfig=array['search_path=public, pg_temp']::text[] and md5(replace(prosrc,E'\r','')) in('d61f79bee770ac4df1e0b26e33e6f48f')) then
    raise exception 'Existing Fleet function audit_fleet_service_schedule differs from the reviewed versions; no function was overwritten';end if;
  routine:=to_regprocedure('public.guard_fleet_service_release()');
  if routine is not null and not exists(select 1 from pg_proc where oid=routine and prorettype='trigger'::regtype and prosecdef=true
    
    and proconfig=array['search_path=public, pg_temp']::text[] and md5(replace(prosrc,E'\r','')) in('6578657e5b80579c507890798de81f64','260144e77c88403df1f36b342da6454a')) then
    raise exception 'Existing Fleet function guard_fleet_service_release differs from the reviewed versions; no function was overwritten';end if;
  routine:=to_regprocedure('public.guard_fleet_vehicle_reactivation()');
  if routine is not null and not exists(select 1 from pg_proc where oid=routine and prorettype='trigger'::regtype and prosecdef=true
    
    and proconfig=array['search_path=public, pg_temp']::text[] and md5(replace(prosrc,E'\r','')) in('521997ae98146c5994c047b24744bba7','4193d49a7851b90288a2f0a702c0e52c','45eb1caf74f1eb8a60f8db21f728debc')) then
    raise exception 'Existing Fleet function guard_fleet_vehicle_reactivation differs from the reviewed versions; no function was overwritten';end if;
  routine:=to_regprocedure('public.flag_fleet_incident_review()');
  if routine is not null and not exists(select 1 from pg_proc where oid=routine and prorettype='trigger'::regtype and prosecdef=true
    
    and proconfig=array['search_path=public, pg_temp']::text[] and md5(replace(prosrc,E'\r','')) in('bd8df21d728202283d26f0db54c5fd62','787216b2f034d8e4b6bb745280b911a9','547ca5a502d729db77180d8fa1d1bae0')) then
    raise exception 'Existing Fleet function flag_fleet_incident_review differs from the reviewed versions; no function was overwritten';end if;
  routine:=to_regprocedure('public.esg_fuel_assurance_guard()');
  if routine is not null and not exists(select 1 from pg_proc where oid=routine and prorettype='trigger'::regtype and prosecdef=false
    
    and proconfig=array['search_path=public, pg_temp']::text[] and md5(replace(prosrc,E'\r','')) in('a35d5177aeb2adbfd55fa32582fb6bf6')) then
    raise exception 'Existing Fleet function esg_fuel_assurance_guard differs from the reviewed versions; no function was overwritten';end if;
  if exists(select 1 from pg_trigger where tgrelid='public.tool_inspections'::regclass and tgname='fleet_inspection_edit_audit_update' and not tgisinternal
    and (tgenabled not in('O','A') or pg_get_triggerdef(oid) not in('CREATE TRIGGER fleet_inspection_edit_audit_update AFTER UPDATE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION audit_fleet_inspection_edit()','CREATE TRIGGER fleet_inspection_edit_audit_update AFTER UPDATE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION public.audit_fleet_inspection_edit()'))) then
    raise exception 'Existing Fleet trigger fleet_inspection_edit_audit_update differs from its reviewed binding';end if;
  if exists(select 1 from pg_trigger where tgrelid='public.equipment_maintenance_events'::regclass and tgname='fleet_service_schedule_audit_update' and not tgisinternal
    and (tgenabled not in('O','A') or pg_get_triggerdef(oid) not in('CREATE TRIGGER fleet_service_schedule_audit_update BEFORE UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION audit_fleet_service_schedule()','CREATE TRIGGER fleet_service_schedule_audit_update BEFORE UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION public.audit_fleet_service_schedule()'))) then
    raise exception 'Existing Fleet trigger fleet_service_schedule_audit_update differs from its reviewed binding';end if;
  if exists(select 1 from pg_trigger where tgrelid='public.equipment_maintenance_events'::regclass and tgname='fleet_service_release_guard' and not tgisinternal
    and (tgenabled not in('O','A') or pg_get_triggerdef(oid) not in('CREATE TRIGGER fleet_service_release_guard BEFORE UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION guard_fleet_service_release()','CREATE TRIGGER fleet_service_release_guard BEFORE UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION public.guard_fleet_service_release()','CREATE TRIGGER fleet_service_release_guard BEFORE INSERT OR UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION guard_fleet_service_release()','CREATE TRIGGER fleet_service_release_guard BEFORE INSERT OR UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION public.guard_fleet_service_release()'))) then
    raise exception 'Existing Fleet trigger fleet_service_release_guard differs from its reviewed binding';end if;
  if exists(select 1 from pg_trigger where tgrelid='public.tools_register'::regclass and tgname='fleet_vehicle_reactivation_guard' and not tgisinternal
    and (tgenabled not in('O','A') or pg_get_triggerdef(oid) not in('CREATE TRIGGER fleet_vehicle_reactivation_guard BEFORE UPDATE OF status ON public.tools_register FOR EACH ROW EXECUTE FUNCTION guard_fleet_vehicle_reactivation()','CREATE TRIGGER fleet_vehicle_reactivation_guard BEFORE UPDATE OF status ON public.tools_register FOR EACH ROW EXECUTE FUNCTION public.guard_fleet_vehicle_reactivation()','CREATE TRIGGER fleet_vehicle_reactivation_guard BEFORE UPDATE ON public.tools_register FOR EACH ROW EXECUTE FUNCTION guard_fleet_vehicle_reactivation()','CREATE TRIGGER fleet_vehicle_reactivation_guard BEFORE UPDATE ON public.tools_register FOR EACH ROW EXECUTE FUNCTION public.guard_fleet_vehicle_reactivation()'))) then
    raise exception 'Existing Fleet trigger fleet_vehicle_reactivation_guard differs from its reviewed binding';end if;
  if exists(select 1 from pg_trigger where tgrelid='public.events'::regclass and tgname='fleet_incident_review_task' and not tgisinternal
    and (tgenabled not in('O','A') or pg_get_triggerdef(oid) not in('CREATE TRIGGER fleet_incident_review_task AFTER INSERT OR UPDATE OF vehicle_reg ON public.events FOR EACH ROW EXECUTE FUNCTION flag_fleet_incident_review()','CREATE TRIGGER fleet_incident_review_task AFTER INSERT OR UPDATE OF vehicle_reg ON public.events FOR EACH ROW EXECUTE FUNCTION public.flag_fleet_incident_review()','CREATE TRIGGER fleet_incident_review_task AFTER INSERT OR UPDATE OF vehicle_reg, status ON public.events FOR EACH ROW EXECUTE FUNCTION flag_fleet_incident_review()','CREATE TRIGGER fleet_incident_review_task AFTER INSERT OR UPDATE OF vehicle_reg, status ON public.events FOR EACH ROW EXECUTE FUNCTION public.flag_fleet_incident_review()'))) then
    raise exception 'Existing Fleet trigger fleet_incident_review_task differs from its reviewed binding';end if;
  if exists(select 1 from pg_trigger where tgrelid='public.fuel_consumption'::regclass and tgname='esg_fuel_assurance_guard' and not tgisinternal
    and (tgenabled not in('O','A') or pg_get_triggerdef(oid) not in('CREATE TRIGGER esg_fuel_assurance_guard BEFORE INSERT OR UPDATE ON public.fuel_consumption FOR EACH ROW EXECUTE FUNCTION esg_fuel_assurance_guard()','CREATE TRIGGER esg_fuel_assurance_guard BEFORE INSERT OR UPDATE ON public.fuel_consumption FOR EACH ROW EXECUTE FUNCTION public.esg_fuel_assurance_guard()'))) then
    raise exception 'Existing Fleet trigger esg_fuel_assurance_guard differs from its reviewed binding';end if;
end $fleet_prerequisites$;
create temporary table fleet_review_existing_function_rights on commit drop as
 select p.oid,p.proowner,p.proacl from pg_proc p where p.oid=any(array[to_regprocedure('public.record_fleet_monthly_check(uuid,uuid,date,text,jsonb,text,text)')::oid,to_regprocedure('public.update_fleet_monthly_check(uuid,uuid,jsonb,date,text,jsonb,text,text)')::oid,to_regprocedure('public.audit_fleet_inspection_edit()')::oid,to_regprocedure('public.audit_fleet_service_schedule()')::oid,to_regprocedure('public.guard_fleet_service_release()')::oid,to_regprocedure('public.guard_fleet_vehicle_reactivation()')::oid,to_regprocedure('public.flag_fleet_incident_review()')::oid,to_regprocedure('public.esg_fuel_assurance_guard()')::oid]);
alter table fleet_review_existing_function_rights enable row level security;
do $columns$ declare item record;begin
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='external_job_number' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'text') then raise exception 'Existing Fleet column equipment_maintenance_events.external_job_number has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='service_interval_days' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'integer') then raise exception 'Existing Fleet column equipment_maintenance_events.service_interval_days has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='service_interval_km' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'numeric(12,1)') then raise exception 'Existing Fleet column equipment_maintenance_events.service_interval_km has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='service_interval_hours' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'numeric(12,1)') then raise exception 'Existing Fleet column equipment_maintenance_events.service_interval_hours has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='completed_meter' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'numeric(12,1)') then raise exception 'Existing Fleet column equipment_maintenance_events.completed_meter has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='next_due_date' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'date') then raise exception 'Existing Fleet column equipment_maintenance_events.next_due_date has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='next_due_meter' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'numeric(12,1)') then raise exception 'Existing Fleet column equipment_maintenance_events.next_due_meter has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='service_schedule_override_reason' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'text') then raise exception 'Existing Fleet column equipment_maintenance_events.service_schedule_override_reason has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='fleet_released_at' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'timestamp with time zone') then raise exception 'Existing Fleet column equipment_maintenance_events.fleet_released_at has an unknown type';end if;
end $columns$;
alter table public.equipment_maintenance_events
 add column if not exists external_job_number text ,
 add column if not exists service_interval_days integer ,
 add column if not exists service_interval_km numeric(12,1) ,
 add column if not exists service_interval_hours numeric(12,1) ,
 add column if not exists completed_meter numeric(12,1) ,
 add column if not exists next_due_date date ,
 add column if not exists next_due_meter numeric(12,1) ,
 add column if not exists service_schedule_override_reason text ,
 add column if not exists fleet_released_at timestamp with time zone ;
do $columns$ declare item record;begin
 if exists(select 1 from pg_attribute a where a.attrelid='public.tool_inspections'::regclass and a.attname='fleet_edit_revision' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'integer') then raise exception 'Existing Fleet column tool_inspections.fleet_edit_revision has an unknown type';end if;
end $columns$;
alter table public.tool_inspections
 add column if not exists fleet_edit_revision integer not null default 0;
do $columns$ declare item record;begin
 if exists(select 1 from pg_attribute a where a.attrelid='public.fuel_consumption'::regclass and a.attname='equipment_id' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'uuid') then raise exception 'Existing Fleet column fuel_consumption.equipment_id has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.fuel_consumption'::regclass and a.attname='document_reference' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'text') then raise exception 'Existing Fleet column fuel_consumption.document_reference has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.fuel_consumption'::regclass and a.attname='factor_value' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'numeric') then raise exception 'Existing Fleet column fuel_consumption.factor_value has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.fuel_consumption'::regclass and a.attname='factor_unit' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'text') then raise exception 'Existing Fleet column fuel_consumption.factor_unit has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.fuel_consumption'::regclass and a.attname='factor_source' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'text') then raise exception 'Existing Fleet column fuel_consumption.factor_source has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.fuel_consumption'::regclass and a.attname='factor_version' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'text') then raise exception 'Existing Fleet column fuel_consumption.factor_version has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.fuel_consumption'::regclass and a.attname='factor_source_url' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'text') then raise exception 'Existing Fleet column fuel_consumption.factor_source_url has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.fuel_consumption'::regclass and a.attname='factor_scope' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'text') then raise exception 'Existing Fleet column fuel_consumption.factor_scope has an unknown type';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.fuel_consumption'::regclass and a.attname='factor_confirmed' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)<>'boolean') then raise exception 'Existing Fleet column fuel_consumption.factor_confirmed has an unknown type';end if;
end $columns$;
alter table public.fuel_consumption
 add column if not exists equipment_id uuid ,
 add column if not exists document_reference text ,
 add column if not exists factor_value numeric ,
 add column if not exists factor_unit text ,
 add column if not exists factor_source text ,
 add column if not exists factor_version text ,
 add column if not exists factor_source_url text ,
 add column if not exists factor_scope text ,
 add column if not exists factor_confirmed boolean not null default false;
do $column_defaults$ begin
 if not exists(select 1 from pg_attribute a join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='public.tool_inspections'::regclass and a.attname='fleet_edit_revision' and a.attnotnull and pg_get_expr(d.adbin,d.adrelid) in('0','0::integer')) then raise exception 'Unknown Fleet revision default';end if;
 if not exists(select 1 from pg_attribute a join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='public.fuel_consumption'::regclass and a.attname='factor_confirmed' and a.attnotnull and pg_get_expr(d.adbin,d.adrelid)='false') then raise exception 'Unknown Fleet factor confirmation default';end if;
 if exists(select 1 from pg_attribute a where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='fleet_released_at' and (a.attnotnull or a.atthasdef)) then raise exception 'Unknown Fleet release timestamp default or nullability';end if;
end $column_defaults$;
create temporary table fleet_review_expected_service_checks (like public.equipment_maintenance_events) on commit drop;
alter table fleet_review_expected_service_checks enable row level security;
alter table fleet_review_expected_service_checks add constraint fleet_service_interval_days_positive check(service_interval_days IS NULL OR service_interval_days > 0);
alter table fleet_review_expected_service_checks add constraint fleet_service_interval_km_positive check(service_interval_km IS NULL OR service_interval_km > 0);
alter table fleet_review_expected_service_checks add constraint fleet_service_interval_hours_positive check(service_interval_hours IS NULL OR service_interval_hours > 0);
alter table fleet_review_expected_service_checks add constraint fleet_service_completed_meter_nonnegative check(completed_meter IS NULL OR completed_meter >= 0);
do $service_checks$ declare item record;actual text;expected text;begin
 for item in select conname,pg_get_constraintdef(oid) definition from pg_constraint where conrelid='fleet_review_expected_service_checks'::regclass and contype='c' loop
  select pg_get_constraintdef(oid) into actual from pg_constraint where conrelid='public.equipment_maintenance_events'::regclass and conname=item.conname and contype='c';
  if actual is null then execute format('alter table public.equipment_maintenance_events add constraint %I %s',item.conname,item.definition);
  elsif actual is distinct from item.definition then raise exception 'Unknown service interval constraint %',item.conname;end if;
 end loop;
end $service_checks$;
create index if not exists fleet_service_next_due_idx on public.equipment_maintenance_events(company_id,next_due_date) where next_due_date is not null;
do $audit_existing$ declare item record;begin
 if to_regclass('public.fleet_service_schedule_audit') is not null then
  if not(select relrowsecurity from pg_class where oid='public.fleet_service_schedule_audit'::regclass) then raise exception 'Existing fleet_service_schedule_audit must retain RLS';end if;
  for item in select polname from pg_policy where polrelid='public.fleet_service_schedule_audit'::regclass and polname not in('fleet_service_schedule_audit_read','fleet_review_scope_read') loop raise exception 'Unknown Fleet audit policy %',item.polname;end loop;
 end if;
end $audit_existing$;
create temporary table fleet_review_fleet_service_schedule_audit_existence on commit drop as select to_regclass('public.fleet_service_schedule_audit') is not null existed;
alter table fleet_review_fleet_service_schedule_audit_existence enable row level security;
create table if not exists public.fleet_service_schedule_audit(id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies(id) on delete cascade,maintenance_event_id uuid not null references public.equipment_maintenance_events(id) on delete cascade, changed_at timestamptz not null default now(), changed_by uuid, reason text not null, previous_schedule jsonb not null, new_schedule jsonb not null);
alter table public.fleet_service_schedule_audit enable row level security;
create index if not exists fleet_service_schedule_audit_event_idx on public.fleet_service_schedule_audit(maintenance_event_id,changed_at desc);
do $audit_rights$ begin
 if not(select existed from fleet_review_fleet_service_schedule_audit_existence) then
  execute 'create policy fleet_service_schedule_audit_read on public.fleet_service_schedule_audit for select to authenticated using(company_id=public.auth_company_id() or public.is_sephs_admin())';
  execute 'revoke all on table public.fleet_service_schedule_audit from public,anon,authenticated';
  execute 'grant select on table public.fleet_service_schedule_audit to authenticated';
 end if;
end $audit_rights$;
do $audit_existing$ declare item record;begin
 if to_regclass('public.fleet_inspection_edit_audit') is not null then
  if not(select relrowsecurity from pg_class where oid='public.fleet_inspection_edit_audit'::regclass) then raise exception 'Existing fleet_inspection_edit_audit must retain RLS';end if;
  for item in select polname from pg_policy where polrelid='public.fleet_inspection_edit_audit'::regclass and polname not in('fleet_inspection_edit_audit_read','fleet_review_scope_read') loop raise exception 'Unknown Fleet audit policy %',item.polname;end loop;
 end if;
end $audit_existing$;
create temporary table fleet_review_fleet_inspection_edit_audit_existence on commit drop as select to_regclass('public.fleet_inspection_edit_audit') is not null existed;
alter table fleet_review_fleet_inspection_edit_audit_existence enable row level security;
create table if not exists public.fleet_inspection_edit_audit(id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies(id) on delete cascade,inspection_id uuid not null,changed_at timestamptz not null default clock_timestamp(),changed_by uuid,before_record jsonb not null,after_record jsonb not null);
alter table public.fleet_inspection_edit_audit enable row level security;
create index if not exists fleet_inspection_edit_audit_record_idx on public.fleet_inspection_edit_audit(company_id,inspection_id,changed_at desc);
do $audit_rights$ begin
 if not(select existed from fleet_review_fleet_inspection_edit_audit_existence) then
  execute 'create policy fleet_inspection_edit_audit_read on public.fleet_inspection_edit_audit for select to authenticated using(company_id=public.auth_company_id() or public.is_sephs_admin())';
  execute 'revoke all on table public.fleet_inspection_edit_audit from public,anon,authenticated';
  execute 'grant select on table public.fleet_inspection_edit_audit to authenticated';
 end if;
end $audit_rights$;
create temporary table fleet_review_expected_audit_policy(company_id uuid) on commit drop;
alter table fleet_review_expected_audit_policy enable row level security;
create policy audit_tenant_expected on fleet_review_expected_audit_policy for select to authenticated using(company_id=public.auth_company_id() or public.is_sephs_admin());
create policy audit_scope_expected on fleet_review_expected_audit_policy as restrictive for select to authenticated using(public.user_access_allowed('fleet','view') and public.user_access_allowed('tools','view'));
do $audit_scope$ declare table_name text;item record;actual record;expected record;begin
 foreach table_name in array array['fleet_service_schedule_audit','fleet_inspection_edit_audit'] loop
  for item in select * from(values(table_name||'_read','audit_tenant_expected'),('fleet_review_scope_read','audit_scope_expected')) p(name,expected_name) loop
   select p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid) qual,pg_get_expr(p.polwithcheck,p.polrelid) checks into expected from pg_policy p where p.polrelid='fleet_review_expected_audit_policy'::regclass and p.polname=item.expected_name;
   select p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid) qual,pg_get_expr(p.polwithcheck,p.polrelid) checks into actual from pg_policy p where p.polrelid=to_regclass('public.'||table_name) and p.polname=item.name;
   if not found then
    if item.name<>'fleet_review_scope_read' then raise exception 'Missing original audit read policy';end if;
    execute format('create policy fleet_review_scope_read on public.%I as restrictive for select to authenticated using(public.user_access_allowed(''fleet'',''view'') and public.user_access_allowed(''tools'',''view''))',table_name);
   elsif actual is distinct from expected then raise exception 'Unknown Fleet audit policy % on %',item.name,table_name;end if;
  end loop;
 end loop;
end $audit_scope$;
do $fuel_equipment_link$ declare actual text;begin
 select pg_get_constraintdef(oid) into actual from pg_constraint where conrelid='public.fuel_consumption'::regclass and conname='fuel_consumption_equipment_id_fkey';
 if actual is null then alter table public.fuel_consumption add constraint fuel_consumption_equipment_id_fkey foreign key(equipment_id) references public.tools_register(id);
 elsif actual not in('FOREIGN KEY (equipment_id) REFERENCES tools_register(id)','FOREIGN KEY (equipment_id) REFERENCES public.tools_register(id)') then raise exception 'Unknown fuel equipment link constraint';end if;
end $fuel_equipment_link$;
create or replace function public.record_fleet_monthly_check(
  p_company_id uuid,
  p_vehicle_id uuid,
  p_inspection_date date,
  p_inspector_name text,
  p_checklist jsonb,
  p_defects text,
  p_actions text
) returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_vehicle public.tools_register%rowtype;
  v_inspection_id uuid;
  v_failed boolean;
  v_suffix text;
  v_defect_ref text;
  v_service_ref text;
  v_defect_id uuid;
  v_service_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;
  if not exists (select 1 from public.profiles actor where actor.id=auth.uid()
    and actor.status='active' and actor.role in ('manager','admin','sephs_admin','hse_manager','hse_officer','site_manager','auditor','hr')
    and (actor.company_id=p_company_id or actor.role='sephs_admin'))
    or not coalesce(public.user_access_allowed('fleet','view'),false)
    or not coalesce(public.user_access_allowed('fleet','create'),false)
    or not coalesce(public.user_access_allowed('tools','view'),false)
    or not coalesce(public.user_access_allowed('tools','create'),false) then
    raise exception 'Manager access to this company and Fleet inspection creation is required' using errcode='42501';
  end if;
  if nullif(btrim(p_inspector_name),'') is null or p_inspection_date is null or jsonb_typeof(p_checklist) is distinct from 'array' then
    raise exception 'A date and answered checklist are required';
  end if;
  if jsonb_array_length(p_checklist) = 0 then
    raise exception 'A date and answered checklist are required';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_checklist) as item
    where coalesce(item->>'result','') not in ('ok','fail','na')
       or nullif(btrim(item->>'item'),'') is null
       or (item->>'result' in ('fail','na') and nullif(btrim(item->>'note'),'') is null)
  ) then
    raise exception 'Every checklist item needs a valid answer and failed or N/A items need a reason';
  end if;
  select * into v_vehicle from public.tools_register
    where id = p_vehicle_id and company_id = p_company_id and is_vehicle = true
    for update;
  if not found then
    raise exception 'Vehicle is unavailable in the selected company';
  end if;
  select exists(select 1 from jsonb_array_elements(p_checklist) as item where item->>'result' = 'fail') into v_failed;
  if v_failed and (nullif(btrim(p_defects),'') is null or nullif(btrim(p_actions),'') is null) then
    raise exception 'Failed checks require defect details and corrective actions';
  end if;
  insert into public.tool_inspections (
    company_id, tool_id, inspection_date, inspection_type, inspected_by_name,
    overall_result, checklist_results, defects_found, actions_taken,
    next_inspection_date, notes, created_by
  ) values (
    p_company_id, p_vehicle_id, p_inspection_date, 'periodic', p_inspector_name,
    case when v_failed then 'fail' else 'pass' end, p_checklist,
    nullif(btrim(p_defects),''), nullif(btrim(p_actions),''),
    p_inspection_date + 30, 'Fleet monthly check', auth.uid()
  ) returning id into v_inspection_id;
  if not found or v_inspection_id is null then
    raise exception 'The vehicle inspection could not be created. No check was saved' using errcode='42501';
  end if;
  if v_failed then
    if not coalesce(public.user_access_allowed('tools','edit'),false) then
      raise exception 'Tools edit access is required to restrict a failed vehicle' using errcode='42501';
    end if;
    v_suffix := upper(left(replace(v_inspection_id::text,'-',''),12));
    v_defect_ref := 'DEF-' || extract(year from p_inspection_date)::text || '-' || v_suffix;
    v_service_ref := 'SVC-' || extract(year from p_inspection_date)::text || '-' || v_suffix;
    update public.tools_register set status = 'out_of_service', updated_at = now()
      where id = p_vehicle_id and company_id = p_company_id;
    if not found then
      raise exception 'The failed vehicle could not be restricted. No check was saved' using errcode='42501';
    end if;
    insert into public.equipment_defects (
      company_id,equipment_id,reference,source,severity,description,reported_by,
      reported_date,status,quarantine_location,release_required,
      corrective_action_reference,created_by
    ) values (
      p_company_id,p_vehicle_id,v_defect_ref,'inspection','critical',p_defects,
      p_inspector_name,p_inspection_date,'quarantined',v_vehicle.location,true,
      v_service_ref,auth.uid()
    ) returning id into v_defect_id;
    if not found or v_defect_id is null then
      raise exception 'The vehicle defect could not be created. No check was saved' using errcode='42501';
    end if;
    insert into public.equipment_maintenance_events (
      company_id,equipment_id,reference,maintenance_type,status,
      problem_description,release_required,release_status,notes,created_by
    ) values (
      p_company_id,p_vehicle_id,v_service_ref,'corrective','requested',
      p_defects,true,'pending','Raised from ' || v_defect_ref,auth.uid()
    ) returning id into v_service_id;
    if not found or v_service_id is null then
      raise exception 'The vehicle repair task could not be created. No check was saved' using errcode='42501';
    end if;
  end if;
  return v_inspection_id;
end;
$$;

create or replace function public.update_fleet_monthly_check(
  p_company_id uuid,p_id uuid,p_expected jsonb,p_inspection_date date,
  p_inspector_name text,p_checklist jsonb,p_defects text,p_actions text
) returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  previous public.tool_inspections%rowtype;
  saved public.tool_inspections%rowtype;
  vehicle public.tools_register%rowtype;
  defect public.equipment_defects%rowtype;
  service public.equipment_maintenance_events%rowtype;
  expected jsonb;
  failed boolean;
  suffix text;
  defect_count integer;
  service_count integer;
  defect_ref text;
  service_ref text;
  saved_defect uuid;
  saved_service uuid;
begin
  if auth.uid() is null or not exists(select 1 from public.profiles actor where actor.id=auth.uid()
    and actor.status='active' and actor.role in ('manager','admin','sephs_admin','hse_manager','hse_officer','site_manager','auditor','hr')
    and (actor.company_id=p_company_id or actor.role='sephs_admin'))
    or not coalesce(public.user_access_allowed('fleet','view'),false)
    or not coalesce(public.user_access_allowed('fleet','edit'),false)
    or not coalesce(public.user_access_allowed('tools','view'),false)
    or not coalesce(public.user_access_allowed('tools','edit'),false) then
    raise exception 'Manager access to this company and Fleet inspection editing is required' using errcode='42501';
  end if;
  select * into previous from public.tool_inspections where id=p_id and company_id=p_company_id for update;
  if not found then raise exception 'This inspection is unavailable in the selected company' using errcode='42501';end if;
  if previous.inspection_type is distinct from 'periodic' or previous.notes is distinct from 'Fleet monthly check' then
    raise exception 'Only monthly Fleet inspections can be edited here';
  end if;
  if coalesce(previous.signed_off,false) then raise exception 'Signed-off inspections cannot be edited. Record a new inspection instead';end if;
  select * into vehicle from public.tools_register where id=previous.tool_id and company_id=p_company_id and is_vehicle=true for update;
  if not found then raise exception 'The inspection vehicle is unavailable in the selected company' using errcode='42501';end if;
  -- Accept an entire fresh API row, while avoiding timestamp text-format
  -- differences. A revision change rejects concurrent and repeated submissions.
  expected:=jsonb_build_object('id',previous.id,'company_id',previous.company_id,'tool_id',previous.tool_id,
    'inspection_type',previous.inspection_type,'inspection_date',previous.inspection_date,'inspected_by_name',previous.inspected_by_name,
    'overall_result',previous.overall_result,'checklist_results',previous.checklist_results,'defects_found',previous.defects_found,
    'actions_taken',previous.actions_taken,'next_inspection_date',previous.next_inspection_date,'signed_off',previous.signed_off,
    'notes',previous.notes,'fleet_edit_revision',previous.fleet_edit_revision);
  if jsonb_typeof(p_expected) is distinct from 'object' or exists(select 1 from jsonb_each(expected) item
    where not coalesce(p_expected ? item.key,false) or p_expected->item.key is distinct from item.value) then
    raise exception 'This inspection changed after it was opened. Reload it before saving' using errcode='PT409';
  end if;
  if p_inspection_date is null or nullif(btrim(p_inspector_name),'') is null or jsonb_typeof(p_checklist) is distinct from 'array' then
    raise exception 'An inspection date, inspector and answered checklist are required';
  end if;
  if jsonb_array_length(p_checklist)=0 then raise exception 'An answered checklist is required';end if;
  if exists(select 1 from jsonb_array_elements(p_checklist) item where coalesce(item->>'result','') not in ('ok','fail','na')
    or nullif(btrim(item->>'item'),'') is null or (item->>'result' in ('fail','na') and nullif(btrim(item->>'note'),'') is null)) then
    raise exception 'Every checklist item needs a valid answer and failed or N/A items need a reason';
  end if;
  select exists(select 1 from jsonb_array_elements(p_checklist) item where item->>'result'='fail') into failed;
  if failed and (nullif(btrim(p_defects),'') is null or nullif(btrim(p_actions),'') is null) then
    raise exception 'Failed checks require defect details and corrective actions';
  end if;

  if failed or previous.overall_result='fail' then
    -- References created by the original save RPC include the inspection UUID.
    -- Match their suffix, not their date year: correcting a date keeps the same
    -- independent defect and service records, including closed/released history.
    suffix:=upper(left(replace(previous.id::text,'-',''),12));
    select count(*) into defect_count from public.equipment_defects where company_id=p_company_id and equipment_id=vehicle.id
      and source='inspection' and reference~'^DEF-[0-9]+-[0-9A-F]{12}$' and right(reference,13)='-'||suffix;
    select count(*) into service_count from public.equipment_maintenance_events where company_id=p_company_id and equipment_id=vehicle.id
      and reference~'^SVC-[0-9]+-[0-9A-F]{12}$' and right(reference,13)='-'||suffix;
    if defect_count>1 or service_count>1 or (defect_count=1)<>(service_count=1) then
      raise exception 'The linked defect and repair records require administrator review before editing this inspection';
    end if;
    if defect_count=1 then
      select * into defect from public.equipment_defects where company_id=p_company_id and equipment_id=vehicle.id
        and source='inspection' and reference~'^DEF-[0-9]+-[0-9A-F]{12}$' and right(reference,13)='-'||suffix for update;
      if not found then raise exception 'The linked defect is unavailable. No changes were saved';end if;
      select * into service from public.equipment_maintenance_events where company_id=p_company_id and equipment_id=vehicle.id
        and reference~'^SVC-[0-9]+-[0-9A-F]{12}$' and right(reference,13)='-'||suffix for update;
      if not found or defect.corrective_action_reference is distinct from service.reference then
        raise exception 'The linked repair is unavailable or inconsistent. No changes were saved';
      end if;
    elsif previous.overall_result='fail' then
      raise exception 'The failed inspection has no linked defect and repair records. Ask an administrator to reconcile it before editing';
    end if;
    if failed and previous.overall_result is distinct from 'fail' then
      if defect_count=1 and (defect.status in ('closed','disposed') or service.release_status='released' or service.status='cancelled') then
        raise exception 'This inspection has completed repair history. Create a new inspection to record a new failure';
      end if;
      update public.tools_register set status='out_of_service',updated_at=now() where id=vehicle.id and company_id=p_company_id;
      if not found then raise exception 'The failed vehicle could not be restricted. No changes were saved';end if;
      if defect_count=0 then
        if not coalesce(public.user_access_allowed('tools','create'),false) then
          raise exception 'Tools create access is required for the linked defect and service' using errcode='42501';
        end if;
        defect_ref:='DEF-'||extract(year from p_inspection_date)::text||'-'||suffix;
        service_ref:='SVC-'||extract(year from p_inspection_date)::text||'-'||suffix;
        insert into public.equipment_defects(company_id,equipment_id,reference,source,severity,description,reported_by,reported_date,
          status,quarantine_location,release_required,corrective_action_reference,created_by)
        values(p_company_id,vehicle.id,defect_ref,'inspection','critical',btrim(p_defects),btrim(p_inspector_name),p_inspection_date,
          'quarantined',vehicle.location,true,service_ref,auth.uid()) returning id into saved_defect;
        if not found or saved_defect is null then raise exception 'The linked defect could not be created. No changes were saved';end if;
        insert into public.equipment_maintenance_events(company_id,equipment_id,reference,maintenance_type,status,problem_description,
          release_required,release_status,notes,created_by)
        values(p_company_id,vehicle.id,service_ref,'corrective','requested',btrim(p_defects),true,'pending','Raised from '||defect_ref,auth.uid())
          returning id into saved_service;
        if not found or saved_service is null then raise exception 'The linked repair task could not be created. No changes were saved';end if;
      end if;
    end if;
  end if;

  update public.tool_inspections set inspection_date=p_inspection_date,inspected_by_name=btrim(p_inspector_name),
    overall_result=case when failed then 'fail' else 'pass' end,checklist_results=p_checklist,
    defects_found=nullif(btrim(p_defects),''),actions_taken=nullif(btrim(p_actions),''),next_inspection_date=p_inspection_date+30,
    fleet_edit_revision=previous.fleet_edit_revision+1
  where id=previous.id and company_id=p_company_id and tool_id=previous.tool_id and fleet_edit_revision=previous.fleet_edit_revision
  returning * into saved;
  if not found then raise exception 'The inspection could not be updated. No changes were saved';end if;
  if saved.id is distinct from previous.id or saved.company_id is distinct from previous.company_id or saved.tool_id is distinct from previous.tool_id
    or saved.created_by is distinct from previous.created_by or saved.created_at is distinct from previous.created_at
    or saved.inspection_type is distinct from previous.inspection_type or saved.notes is distinct from previous.notes
    or saved.signed_off is distinct from previous.signed_off or saved.inspected_by is distinct from previous.inspected_by
    or saved.inspection_date is distinct from p_inspection_date or saved.inspected_by_name is distinct from btrim(p_inspector_name)
    or saved.overall_result is distinct from (case when failed then 'fail' else 'pass' end) or saved.checklist_results is distinct from p_checklist
    or saved.defects_found is distinct from nullif(btrim(p_defects),'') or saved.actions_taken is distinct from nullif(btrim(p_actions),'')
    or saved.next_inspection_date is distinct from p_inspection_date+30 or saved.fleet_edit_revision is distinct from previous.fleet_edit_revision+1 then
    raise exception 'The saved inspection did not match the requested edit. No changes were saved';
  end if;
  return saved.id;
end;
$$;

create or replace function public.audit_fleet_inspection_edit()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare audit_id uuid;
begin
  if old.inspection_type='periodic' and old.notes='Fleet monthly check'
    and exists(select 1 from public.tools_register where id=old.tool_id and company_id=old.company_id and is_vehicle=true) then
    insert into public.fleet_inspection_edit_audit(company_id,inspection_id,changed_by,before_record,after_record)
    values(old.company_id,old.id,auth.uid(),to_jsonb(old),to_jsonb(new)) returning id into audit_id;
    if not found or audit_id is null then raise exception 'The inspection edit history could not be recorded. No changes were saved';end if;
  end if;
  return new;
end;
$$;

create or replace function public.audit_fleet_service_schedule()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  v_old := jsonb_build_object('service_interval_days',old.service_interval_days,
    'service_interval_km',old.service_interval_km,'service_interval_hours',old.service_interval_hours,
    'completed_meter',old.completed_meter,'next_due_date',old.next_due_date,
    'next_due_meter',old.next_due_meter);
  v_new := jsonb_build_object('service_interval_days',new.service_interval_days,
    'service_interval_km',new.service_interval_km,'service_interval_hours',new.service_interval_hours,
    'completed_meter',new.completed_meter,'next_due_date',new.next_due_date,
    'next_due_meter',new.next_due_meter);
  if old.status = 'completed' and v_old is distinct from v_new then
    if nullif(btrim(new.service_schedule_override_reason),'') is null
       or new.service_schedule_override_reason is not distinct from old.service_schedule_override_reason then
      raise exception 'Explain the completed-service schedule change before saving';
    end if;
    insert into public.fleet_service_schedule_audit
      (company_id,maintenance_event_id,changed_by,reason,previous_schedule,new_schedule)
    values (new.company_id,new.id,auth.uid(),new.service_schedule_override_reason,v_old,v_new);
  end if;
  return new;
end;
$$;

create or replace function public.guard_fleet_service_release()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $fleet_release$
declare vehicle public.tools_register; actor public.profiles; fresh boolean;
begin
  if tg_op='UPDATE' and exists(select 1 from public.tools_register t where t.id=old.equipment_id and t.company_id=old.company_id and t.is_vehicle=true)
    and (new.id is distinct from old.id or new.company_id is distinct from old.company_id or new.equipment_id is distinct from old.equipment_id) then
    raise exception 'A Fleet service retains its equipment and company identity' using errcode='22023';
  end if;
  select * into vehicle from public.tools_register where id=new.equipment_id and company_id=new.company_id;
  if not found then
    if new.release_status='released' then raise exception 'Release requires the exact equipment in the selected company' using errcode='22023';end if;
    return new;
  end if;
  if not coalesce(vehicle.is_vehicle,false) then return new;end if;
  if tg_op='UPDATE' and (new.id is distinct from old.id or new.company_id is distinct from old.company_id or new.equipment_id is distinct from old.equipment_id) then
    raise exception 'A Fleet service retains its equipment and company identity' using errcode='22023';
  end if;
  select * into actor from public.profiles where id=auth.uid() and status='active';
  if not found or (actor.company_id is distinct from new.company_id and actor.role is distinct from 'sephs_admin')
    or actor.role not in('sephs_admin','company_admin','admin','hse_manager','hse_officer','manager','site_manager','supervisor')
    or not coalesce(public.user_access_allowed('fleet','view'),false) or not coalesce(public.user_access_allowed('fleet','edit'),false)
    or not coalesce(public.user_access_allowed('tools','view'),false)
    or not coalesce(public.user_access_allowed('tools',case when tg_op='INSERT' then 'create' else 'edit' end),false) then
    raise exception 'Active Fleet and Tools access in the selected company is required for vehicle servicing' using errcode='42501';
  end if;
  fresh:=new.release_status='released' and (tg_op='INSERT' or old.release_status is distinct from 'released');
  if new.release_status='released' and (fresh or tg_op='UPDATE' and
    jsonb_build_array(new.status,new.completed_date,new.work_performed,new.post_work_test_reference,new.release_authority,new.release_date)
      is distinct from jsonb_build_array(old.status,old.completed_date,old.work_performed,old.post_work_test_reference,old.release_authority,old.release_date)) then
    if new.status is distinct from 'completed' or new.completed_date is null
      or nullif(btrim(new.work_performed),'') is null or nullif(btrim(new.post_work_test_reference),'') is null
      or nullif(btrim(new.release_authority),'') is null then
      raise exception 'Vehicle release requires completed work, test evidence and an authority' using errcode='22023';
    end if;
    if exists(select 1 from public.equipment_defects d where d.equipment_id=new.equipment_id and d.company_id=new.company_id
      and (d.status is null or d.status not in('closed','disposed'))) then
      raise exception 'Unresolved vehicle defects block release' using errcode='22023';
    end if;
  end if;
  if fresh then new.fleet_released_at:=clock_timestamp();
  elsif tg_op='UPDATE' and old.release_status='released' then
    -- Pin historical evidence before an unrelated updated_at can become a false later release.
    new.fleet_released_at:=coalesce(old.fleet_released_at,old.updated_at);
  elsif tg_op='UPDATE' then new.fleet_released_at:=old.fleet_released_at;
  else new.fleet_released_at:=null;end if;
  return new;
end $fleet_release$;

create or replace function public.guard_fleet_vehicle_reactivation()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $fleet_activate$
begin
  if coalesce(new.is_vehicle,false) and new.status='active' and
    (old.status is distinct from 'active' or old.is_vehicle is distinct from true or old.company_id is distinct from new.company_id) then
    if not exists(select 1 from public.profiles actor where actor.id=auth.uid() and actor.status='active'
      and (actor.company_id=new.company_id or actor.role='sephs_admin'))
      or not coalesce(public.user_access_allowed('fleet','view'),false)
      or not coalesce(public.user_access_allowed('fleet','edit'),false)
      or not coalesce(public.user_access_allowed('tools','view'),false)
      or not coalesce(public.user_access_allowed('tools','edit'),false) then
      raise exception 'Active Fleet and Tools access is required for vehicle activation' using errcode='42501';
    end if;
    if exists(select 1 from public.equipment_defects d where d.equipment_id=new.id and d.company_id=new.company_id
      and (d.status is null or d.status not in('closed','disposed'))) then
      raise exception 'Unresolved vehicle defects block reactivation' using errcode='22023';
    end if;
    if exists(select 1 from public.tool_inspections i where i.tool_id=new.id and i.company_id=new.company_id and i.overall_result='fail'
      and (not isfinite(greatest(i.created_at,coalesce((select max(a.changed_at) from public.fleet_inspection_edit_audit a
        where a.inspection_id=i.id and a.company_id=i.company_id
          and a.before_record->>'overall_result' is distinct from 'fail' and a.after_record->>'overall_result'='fail'),'-infinity'::timestamptz))) or
       greatest(i.created_at,coalesce((select max(a.changed_at) from public.fleet_inspection_edit_audit a
        where a.inspection_id=i.id and a.company_id=i.company_id
          and a.before_record->>'overall_result' is distinct from 'fail' and a.after_record->>'overall_result'='fail'),'-infinity'::timestamptz))
      >coalesce((select max(coalesce(m.fleet_released_at,m.updated_at)) from public.equipment_maintenance_events m
        where m.equipment_id=new.id and m.company_id=new.company_id and m.release_status='released'
          and isfinite(coalesce(m.fleet_released_at,m.updated_at))),'-infinity'::timestamptz))) then
      raise exception 'A failed vehicle check requires authorised service release' using errcode='22023';
    end if;
  end if;
  return new;
end $fleet_activate$;

create or replace function public.flag_fleet_incident_review()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_vehicle public.tools_register%rowtype;
  v_review public.action_tracker%rowtype;
  v_review_id uuid;
  vehicle_matches integer;
begin
  if new.status is null or new.status in ('draft','cancelled','archived') then return new;end if;
  if new.company_id is null or nullif(btrim(new.vehicle_reg),'') is null then return new; end if;
  select count(*) into vehicle_matches from public.tools_register
    where company_id=new.company_id and is_vehicle=true
      and lower(regexp_replace(coalesce(registration_number,''),'[^a-zA-Z0-9]','','g'))=lower(regexp_replace(new.vehicle_reg,'[^a-zA-Z0-9]','','g'));
  if vehicle_matches>1 then raise exception 'The incident vehicle registration is ambiguous; review the exact Fleet record' using errcode='22023';end if;
  select * into v_vehicle from public.tools_register
    where company_id = new.company_id and is_vehicle = true
      and lower(regexp_replace(coalesce(registration_number,''),'[^a-zA-Z0-9]','','g')) =
          lower(regexp_replace(new.vehicle_reg,'[^a-zA-Z0-9]','','g'))
    limit 1;
  if not found then return new; end if;
  -- A stable ID survives later title, assignment and closure edits. Keep any
  -- older Fleet review row too; do not manufacture another action beside it.
  v_review_id:=md5(new.company_id::text||new.id::text||':fleet_incident_review')::uuid;
  select * into v_review from public.action_tracker where id=v_review_id;
  if found then
    if v_review.company_id is distinct from new.company_id or v_review.source_module is distinct from 'event'
      or v_review.source_type is distinct from 'incident' or v_review.source_id is distinct from new.id then
      raise exception 'The Fleet incident review identity is already in use by a different record. No incident changes were saved';
    end if;
    return new;
  end if;
  if exists(select 1 from public.action_tracker where company_id=new.company_id
    and source_module='fleet_incident_review' and source_id=new.id) then return new;end if;
    insert into public.action_tracker
      (id,company_id,source_module,source_type,source_id,source_ref,title,description,responsible,
       target_date,priority,status,created_by)
    values (v_review_id,new.company_id,'event','incident',new.id,
      coalesce(nullif(btrim(new.event_ref),''),nullif(btrim(new.incident_number),''),new.id::text),
      'Review vehicle after incident: ' || coalesce(v_vehicle.registration_number,v_vehicle.name),
      'Review the linked vehicle incident and determine whether a new inspection or risk assessment is required. Vehicle: '
        || coalesce(v_vehicle.registration_number,v_vehicle.name),
      v_vehicle.assigned_to_name,current_date + 7,'high','open',new.created_by) returning * into v_review;
  if not found or v_review.id is distinct from v_review_id or v_review.company_id is distinct from new.company_id
    or v_review.source_module is distinct from 'event' or v_review.source_type is distinct from 'incident'
    or v_review.source_id is distinct from new.id then
    raise exception 'The Fleet incident review could not be confirmed. No incident changes were saved';
  end if;
  return new;
end;
$$;

create or replace function public.esg_fuel_assurance_guard() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare estimate_changed boolean; reference_value numeric;
begin
  if new.equipment_id is not null and not exists (select 1 from public.tools_register t
    where t.id=new.equipment_id and t.company_id=new.company_id) then
    raise exception 'Linked vehicle/equipment must belong to the selected company'; end if;
  estimate_changed:=tg_op='INSERT';
  if tg_op='UPDATE' then
    estimate_changed:=new.carbon_kg is distinct from old.carbon_kg
      or new.factor_value is distinct from old.factor_value or new.factor_unit is distinct from old.factor_unit
      or new.factor_source is distinct from old.factor_source or new.factor_version is distinct from old.factor_version
      or new.factor_source_url is distinct from old.factor_source_url or new.factor_scope is distinct from old.factor_scope
      or new.factor_confirmed is distinct from old.factor_confirmed
      or (new.carbon_kg is not null and (new.quantity is distinct from old.quantity
        or new.unit is distinct from old.unit or new.fuel_type is distinct from old.fuel_type));
  end if;
  if estimate_changed and new.carbon_kg is not null then
    if not new.factor_confirmed or new.factor_value is null or new.factor_value<0
      or new.factor_value::text in ('NaN','Infinity','-Infinity')
      or new.quantity is null or new.quantity<=0 or new.quantity::text in ('NaN','Infinity','-Infinity')
      or new.factor_unit is distinct from ('kg CO2e/'||new.unit)
      or nullif(btrim(new.factor_source),'') is null or nullif(btrim(new.factor_version),'') is null
      or coalesce(new.factor_source_url,'') !~ '^https://[^/@[:space:]]+\.[^/@[:space:]]+'
      or new.factor_source_url ~ '^https://[^/?#]*@'
      or nullif(btrim(new.factor_scope),'') is null then
      raise exception 'An emissions estimate requires a sourced factor, version, evidence URL, scope and explicit applicability confirmation';
    end if;
    if new.factor_source like 'UK DESNZ 2026;%' then
      reference_value:=case new.fuel_type when 'diesel' then 2.66155 when 'petrol' then 2.35372
        when 'lpg' then 1.55713 when 'natural_gas' then 2.04987 when 'heavy_fuel_oil' then 3.17492 end;
      if reference_value is null or new.factor_value<>reference_value then
        raise exception 'The selected DESNZ 2026 reference does not match this fuel'; end if;
    end if;
    if new.carbon_kg<>round(new.quantity*new.factor_value,2) then
      raise exception 'Emissions estimate must equal quantity multiplied by the recorded factor'; end if;
  end if;
  return new;
end $$;
do $new_function_rights$ declare item record;routine oid;begin
 for item in select * from(values ('public.record_fleet_monthly_check(uuid,uuid,date,text,jsonb,text,text)',true),('public.update_fleet_monthly_check(uuid,uuid,jsonb,date,text,jsonb,text,text)',true),('public.audit_fleet_inspection_edit()',false),('public.audit_fleet_service_schedule()',false),('public.guard_fleet_service_release()',false),('public.guard_fleet_vehicle_reactivation()',false),('public.flag_fleet_incident_review()',false),('public.esg_fuel_assurance_guard()',false)) p(signature,rpc) loop
  routine:=to_regprocedure(item.signature);
  if not exists(select 1 from fleet_review_existing_function_rights where oid=routine) then
   execute format('revoke all on function %s from public,anon,authenticated',item.signature);
   if item.rpc then execute format('grant execute on function %s to authenticated',item.signature);end if;
  end if;
 end loop;
 if exists(select 1 from fleet_review_existing_function_rights x join pg_proc p on p.oid=x.oid where p.proowner is distinct from x.proowner or p.proacl is distinct from x.proacl) then raise exception 'Existing Fleet routine permissions changed unexpectedly';end if;
end $new_function_rights$;
drop trigger if exists fleet_inspection_edit_audit_update on public.tool_inspections;
create trigger fleet_inspection_edit_audit_update after update on public.tool_inspections for each row execute function public.audit_fleet_inspection_edit();
drop trigger if exists fleet_service_schedule_audit_update on public.equipment_maintenance_events;
create trigger fleet_service_schedule_audit_update before update on public.equipment_maintenance_events for each row execute function public.audit_fleet_service_schedule();
drop trigger if exists fleet_service_release_guard on public.equipment_maintenance_events;
create trigger fleet_service_release_guard before insert or update on public.equipment_maintenance_events for each row execute function public.guard_fleet_service_release();
drop trigger if exists fleet_vehicle_reactivation_guard on public.tools_register;
create trigger fleet_vehicle_reactivation_guard before update on public.tools_register for each row execute function public.guard_fleet_vehicle_reactivation();
drop trigger if exists fleet_incident_review_task on public.events;
create trigger fleet_incident_review_task after insert or update of vehicle_reg, status on public.events for each row execute function public.flag_fleet_incident_review();
drop trigger if exists esg_fuel_assurance_guard on public.fuel_consumption;
create trigger esg_fuel_assurance_guard before insert or update on public.fuel_consumption for each row execute function public.esg_fuel_assurance_guard();
notify pgrst,'reload schema';
commit;
