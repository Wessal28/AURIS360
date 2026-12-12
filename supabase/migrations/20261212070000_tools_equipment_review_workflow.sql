-- Reviewed Tools & Equipment prerequisites and current-rule enforcement.
-- No historical record updates, brand backfill, reminder installation or access-policy rewrites.
begin;
set local lock_timeout='5s';
do $tools_prerequisites$
declare table_name text;signature text;routine oid;
begin
 foreach signature in array array['auth.uid()','auth.role()','public.auth_company_id()','public.is_sephs_admin()','public.user_access_allowed(text,text)'] loop
  if to_regprocedure(signature) is null then raise exception 'Existing Tools authentication/permission helper % is required',signature;end if;
 end loop;
 foreach table_name in array array['tools_register','tool_inspections','equipment_assurance_profiles','equipment_assurance_records','equipment_movements','equipment_maintenance_events','equipment_defects','people','work_schedule','work_schedule_links'] loop
  if to_regclass('public.'||table_name) is null or not(select relrowsecurity from pg_class where oid=to_regclass('public.'||table_name)) then raise exception 'Existing Tools dependency % with RLS is required',table_name;end if;
 end loop;
 routine:=to_regprocedure('public.guard_work_equipment_allocation()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='9113cd5f0b7e588132dd1faf3e509a3b') then raise exception 'Existing Tools function guard_work_equipment_allocation differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.guard_work_equipment_reopen()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='17d038f81cce0c6b05638013df6b25d5') then raise exception 'Existing Tools function guard_work_equipment_reopen differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.guard_work_equipment_person_assignment()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='0e432c197e5985bced4715dc4d332f08') then raise exception 'Existing Tools function guard_work_equipment_person_assignment differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_equipment_actor(uuid,text,text)');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='uuid'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='c893dc2f50b6ceb5018f4eb18993ef48') then raise exception 'Existing Tools function tools_equipment_actor differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_equipment_readiness_blocks(uuid,uuid,boolean,boolean)');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='text[]'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='c203c1c0197e20830dc75237ac8b5813') then raise exception 'Existing Tools function tools_equipment_readiness_blocks differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_equipment_scope_guard()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='99c829ccdbd880b331b9e3c51c95adcc') then raise exception 'Existing Tools function tools_equipment_scope_guard differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_inspection_decision_guard()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='b59d64d0775c107aab0db81b9c872351') then raise exception 'Existing Tools function tools_inspection_decision_guard differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_inspection_restrict()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='ea0a191a368c34c0d0ea9d066eb425cc') then raise exception 'Existing Tools function tools_inspection_restrict differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_movement_guard()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='c8a243d1f7d51ab275906b7ea331e127') then raise exception 'Existing Tools function tools_movement_guard differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_return_apply()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='17972ae9d3c7a099f5f4275cdedf085f') then raise exception 'Existing Tools function tools_return_apply differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_assurance_guard()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='38004903eeccb31fdd955325414f61b6') then raise exception 'Existing Tools function tools_assurance_guard differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_maintenance_guard()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='039e818e37b9beeb7cceebc8f732b2df') then raise exception 'Existing Tools function tools_maintenance_guard differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_maintenance_restrict()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='eac8bbb0db929103db92d18119cb290e') then raise exception 'Existing Tools function tools_maintenance_restrict differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_defect_guard()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='c8328e37cb3297d8502a884dedd2f545') then raise exception 'Existing Tools function tools_defect_guard differs from its exact reviewed body/security; review it before replacement';end if;
 routine:=to_regprocedure('public.tools_register_decision_guard()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and prosecdef and prorettype='trigger'::regtype and proconfig=array['search_path=pg_catalog, public, pg_temp']::text[] and not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and md5(replace(prosrc,E'\r',''))='050cfb5b0546c83cf295a6d0cba4e1d6') then raise exception 'Existing Tools function tools_register_decision_guard differs from its exact reviewed body/security; review it before replacement';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.work_schedule_links'::regclass and tgname='guard_work_equipment_allocation' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER guard_work_equipment_allocation BEFORE INSERT OR UPDATE OF company_id, work_order_id, link_type, record_id ON public.work_schedule_links FOR EACH ROW EXECUTE FUNCTION guard_work_equipment_allocation()','CREATE TRIGGER guard_work_equipment_allocation BEFORE INSERT OR UPDATE OF company_id, work_order_id, link_type, record_id ON public.work_schedule_links FOR EACH ROW EXECUTE FUNCTION public.guard_work_equipment_allocation()'))) then raise exception 'Existing Tools trigger guard_work_equipment_allocation on work_schedule_links differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.work_schedule'::regclass and tgname='guard_work_equipment_reopen' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER guard_work_equipment_reopen BEFORE UPDATE OF status ON public.work_schedule FOR EACH ROW EXECUTE FUNCTION guard_work_equipment_reopen()','CREATE TRIGGER guard_work_equipment_reopen BEFORE UPDATE OF status ON public.work_schedule FOR EACH ROW EXECUTE FUNCTION public.guard_work_equipment_reopen()'))) then raise exception 'Existing Tools trigger guard_work_equipment_reopen on work_schedule differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.tools_register'::regclass and tgname='guard_work_equipment_person_assignment' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER guard_work_equipment_person_assignment BEFORE UPDATE OF assigned_to ON public.tools_register FOR EACH ROW EXECUTE FUNCTION guard_work_equipment_person_assignment()','CREATE TRIGGER guard_work_equipment_person_assignment BEFORE UPDATE OF assigned_to ON public.tools_register FOR EACH ROW EXECUTE FUNCTION public.guard_work_equipment_person_assignment()'))) then raise exception 'Existing Tools trigger guard_work_equipment_person_assignment on tools_register differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_assurance_profiles'::regclass and tgname='tools_00_scope_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_assurance_profiles FOR EACH ROW EXECUTE FUNCTION tools_equipment_scope_guard()','CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_assurance_profiles FOR EACH ROW EXECUTE FUNCTION public.tools_equipment_scope_guard()'))) then raise exception 'Existing Tools trigger tools_00_scope_guard on equipment_assurance_profiles differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_assurance_records'::regclass and tgname='tools_00_scope_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_assurance_records FOR EACH ROW EXECUTE FUNCTION tools_equipment_scope_guard()','CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_assurance_records FOR EACH ROW EXECUTE FUNCTION public.tools_equipment_scope_guard()'))) then raise exception 'Existing Tools trigger tools_00_scope_guard on equipment_assurance_records differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_movements'::regclass and tgname='tools_00_scope_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_movements FOR EACH ROW EXECUTE FUNCTION tools_equipment_scope_guard()','CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_movements FOR EACH ROW EXECUTE FUNCTION public.tools_equipment_scope_guard()'))) then raise exception 'Existing Tools trigger tools_00_scope_guard on equipment_movements differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_maintenance_events'::regclass and tgname='tools_00_scope_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION tools_equipment_scope_guard()','CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION public.tools_equipment_scope_guard()'))) then raise exception 'Existing Tools trigger tools_00_scope_guard on equipment_maintenance_events differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_defects'::regclass and tgname='tools_00_scope_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_defects FOR EACH ROW EXECUTE FUNCTION tools_equipment_scope_guard()','CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.equipment_defects FOR EACH ROW EXECUTE FUNCTION public.tools_equipment_scope_guard()'))) then raise exception 'Existing Tools trigger tools_00_scope_guard on equipment_defects differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.tool_inspections'::regclass and tgname='tools_00_scope_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION tools_equipment_scope_guard()','CREATE TRIGGER tools_00_scope_guard BEFORE INSERT OR UPDATE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION public.tools_equipment_scope_guard()'))) then raise exception 'Existing Tools trigger tools_00_scope_guard on tool_inspections differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.tool_inspections'::regclass and tgname='tools_inspection_decision_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_inspection_decision_guard BEFORE INSERT OR UPDATE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION tools_inspection_decision_guard()','CREATE TRIGGER tools_inspection_decision_guard BEFORE INSERT OR UPDATE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION public.tools_inspection_decision_guard()'))) then raise exception 'Existing Tools trigger tools_inspection_decision_guard on tool_inspections differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.tool_inspections'::regclass and tgname='tools_inspection_restrict' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_inspection_restrict AFTER INSERT OR UPDATE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION tools_inspection_restrict()','CREATE TRIGGER tools_inspection_restrict AFTER INSERT OR UPDATE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION public.tools_inspection_restrict()'))) then raise exception 'Existing Tools trigger tools_inspection_restrict on tool_inspections differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.tool_inspections'::regclass and tgname='tools_inspection_history_delete_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_inspection_history_delete_guard BEFORE DELETE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION tools_inspection_decision_guard()','CREATE TRIGGER tools_inspection_history_delete_guard BEFORE DELETE ON public.tool_inspections FOR EACH ROW EXECUTE FUNCTION public.tools_inspection_decision_guard()'))) then raise exception 'Existing Tools trigger tools_inspection_history_delete_guard on tool_inspections differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_movements'::regclass and tgname='tools_movement_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_movement_guard BEFORE INSERT OR UPDATE ON public.equipment_movements FOR EACH ROW EXECUTE FUNCTION tools_movement_guard()','CREATE TRIGGER tools_movement_guard BEFORE INSERT OR UPDATE ON public.equipment_movements FOR EACH ROW EXECUTE FUNCTION public.tools_movement_guard()'))) then raise exception 'Existing Tools trigger tools_movement_guard on equipment_movements differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_movements'::regclass and tgname='tools_return_apply' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_return_apply AFTER INSERT ON public.equipment_movements FOR EACH ROW EXECUTE FUNCTION tools_return_apply()','CREATE TRIGGER tools_return_apply AFTER INSERT ON public.equipment_movements FOR EACH ROW EXECUTE FUNCTION public.tools_return_apply()'))) then raise exception 'Existing Tools trigger tools_return_apply on equipment_movements differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_movements'::regclass and tgname='tools_movement_history_delete_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_movement_history_delete_guard BEFORE DELETE ON public.equipment_movements FOR EACH ROW EXECUTE FUNCTION tools_movement_guard()','CREATE TRIGGER tools_movement_history_delete_guard BEFORE DELETE ON public.equipment_movements FOR EACH ROW EXECUTE FUNCTION public.tools_movement_guard()'))) then raise exception 'Existing Tools trigger tools_movement_history_delete_guard on equipment_movements differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_assurance_profiles'::regclass and tgname='tools_assurance_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_assurance_guard BEFORE INSERT OR UPDATE ON public.equipment_assurance_profiles FOR EACH ROW EXECUTE FUNCTION tools_assurance_guard()','CREATE TRIGGER tools_assurance_guard BEFORE INSERT OR UPDATE ON public.equipment_assurance_profiles FOR EACH ROW EXECUTE FUNCTION public.tools_assurance_guard()'))) then raise exception 'Existing Tools trigger tools_assurance_guard on equipment_assurance_profiles differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_assurance_records'::regclass and tgname='tools_assurance_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_assurance_guard BEFORE INSERT OR UPDATE ON public.equipment_assurance_records FOR EACH ROW EXECUTE FUNCTION tools_assurance_guard()','CREATE TRIGGER tools_assurance_guard BEFORE INSERT OR UPDATE ON public.equipment_assurance_records FOR EACH ROW EXECUTE FUNCTION public.tools_assurance_guard()'))) then raise exception 'Existing Tools trigger tools_assurance_guard on equipment_assurance_records differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_maintenance_events'::regclass and tgname='tools_maintenance_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_maintenance_guard BEFORE INSERT OR UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION tools_maintenance_guard()','CREATE TRIGGER tools_maintenance_guard BEFORE INSERT OR UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION public.tools_maintenance_guard()'))) then raise exception 'Existing Tools trigger tools_maintenance_guard on equipment_maintenance_events differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_maintenance_events'::regclass and tgname='tools_maintenance_restrict' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_maintenance_restrict AFTER INSERT OR UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION tools_maintenance_restrict()','CREATE TRIGGER tools_maintenance_restrict AFTER INSERT OR UPDATE ON public.equipment_maintenance_events FOR EACH ROW EXECUTE FUNCTION public.tools_maintenance_restrict()'))) then raise exception 'Existing Tools trigger tools_maintenance_restrict on equipment_maintenance_events differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.equipment_defects'::regclass and tgname='tools_defect_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_defect_guard BEFORE INSERT OR UPDATE ON public.equipment_defects FOR EACH ROW EXECUTE FUNCTION tools_defect_guard()','CREATE TRIGGER tools_defect_guard BEFORE INSERT OR UPDATE ON public.equipment_defects FOR EACH ROW EXECUTE FUNCTION public.tools_defect_guard()'))) then raise exception 'Existing Tools trigger tools_defect_guard on equipment_defects differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.tools_register'::regclass and tgname='tools_register_decision_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_register_decision_guard BEFORE INSERT OR UPDATE ON public.tools_register FOR EACH ROW EXECUTE FUNCTION tools_register_decision_guard()','CREATE TRIGGER tools_register_decision_guard BEFORE INSERT OR UPDATE ON public.tools_register FOR EACH ROW EXECUTE FUNCTION public.tools_register_decision_guard()'))) then raise exception 'Existing Tools trigger tools_register_decision_guard on tools_register differs from the reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.tools_register'::regclass and tgname='tools_register_history_delete_guard' and not tgisinternal and (tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER tools_register_history_delete_guard BEFORE DELETE ON public.tools_register FOR EACH ROW EXECUTE FUNCTION tools_register_decision_guard()','CREATE TRIGGER tools_register_history_delete_guard BEFORE DELETE ON public.tools_register FOR EACH ROW EXECUTE FUNCTION public.tools_register_decision_guard()'))) then raise exception 'Existing Tools trigger tools_register_history_delete_guard on tools_register differs from the reviewed binding';end if;
end $tools_prerequisites$;
create temporary table tools_review_existing_function_rights on commit drop as
 select oid,proowner,proacl from pg_proc where oid=any(array[to_regprocedure('public.guard_work_equipment_allocation()')::oid,to_regprocedure('public.guard_work_equipment_reopen()')::oid,to_regprocedure('public.guard_work_equipment_person_assignment()')::oid,to_regprocedure('public.tools_equipment_actor(uuid,text,text)')::oid,to_regprocedure('public.tools_equipment_readiness_blocks(uuid,uuid,boolean,boolean)')::oid,to_regprocedure('public.tools_equipment_scope_guard()')::oid,to_regprocedure('public.tools_inspection_decision_guard()')::oid,to_regprocedure('public.tools_inspection_restrict()')::oid,to_regprocedure('public.tools_movement_guard()')::oid,to_regprocedure('public.tools_return_apply()')::oid,to_regprocedure('public.tools_assurance_guard()')::oid,to_regprocedure('public.tools_maintenance_guard()')::oid,to_regprocedure('public.tools_maintenance_restrict()')::oid,to_regprocedure('public.tools_defect_guard()')::oid,to_regprocedure('public.tools_register_decision_guard()')::oid]);
alter table tools_review_existing_function_rights enable row level security;
alter table public.tools_register
 add column if not exists distribution_board_reference text;
do $column_shape$ begin
 if not exists(select 1 from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='public.tools_register'::regclass and a.attname='distribution_board_reference' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)='text' and a.attnotnull=false and pg_get_expr(d.adbin,d.adrelid) is not distinct from null) then raise exception 'Unknown Tools column/default tools_register.distribution_board_reference';end if;
end $column_shape$;
alter table public.tool_inspections
 add column if not exists tools_failure_requires_release boolean not null default false,
 add column if not exists tools_failure_recorded_at timestamp with time zone;
do $column_shape$ begin
 if not exists(select 1 from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='public.tool_inspections'::regclass and a.attname='tools_failure_requires_release' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)='boolean' and a.attnotnull=true and pg_get_expr(d.adbin,d.adrelid) is not distinct from 'false') then raise exception 'Unknown Tools column/default tool_inspections.tools_failure_requires_release';end if;
end $column_shape$;
do $column_shape$ begin
 if not exists(select 1 from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='public.tool_inspections'::regclass and a.attname='tools_failure_recorded_at' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)='timestamp with time zone' and a.attnotnull=false and pg_get_expr(d.adbin,d.adrelid) is not distinct from null) then raise exception 'Unknown Tools column/default tool_inspections.tools_failure_recorded_at';end if;
end $column_shape$;
alter table public.equipment_maintenance_events
 add column if not exists tools_released_at timestamp with time zone;
do $column_shape$ begin
 if not exists(select 1 from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='public.equipment_maintenance_events'::regclass and a.attname='tools_released_at' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)='timestamp with time zone' and a.attnotnull=false and pg_get_expr(d.adbin,d.adrelid) is not distinct from null) then raise exception 'Unknown Tools column/default equipment_maintenance_events.tools_released_at';end if;
end $column_shape$;
alter table public.equipment_assurance_records
 add column if not exists tools_released_at timestamp with time zone;
do $column_shape$ begin
 if not exists(select 1 from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='public.equipment_assurance_records'::regclass and a.attname='tools_released_at' and a.attnum>0 and not a.attisdropped and format_type(a.atttypid,a.atttypmod)='timestamp with time zone' and a.attnotnull=false and pg_get_expr(d.adbin,d.adrelid) is not distinct from null) then raise exception 'Unknown Tools column/default equipment_assurance_records.tools_released_at';end if;
end $column_shape$;
do $restore_missing_work$ begin
 if to_regprocedure('public.guard_work_equipment_allocation()') is null then
  execute $reviewed_work_definition$create or replace function public.guard_work_equipment_allocation()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  work_row public.work_schedule%rowtype;
  equipment_row public.tools_register%rowtype;
begin
  if new.link_type <> 'equipment' then return new; end if;
  if new.record_id is null then
    raise exception 'Select equipment from the register' using errcode = '23514';
  end if;

  select * into work_row from public.work_schedule
    where id = new.work_order_id for key share;
  if not found or work_row.company_id is distinct from new.company_id then
    raise exception 'Work order is unavailable for this company' using errcode = '23514';
  end if;
  select * into equipment_row from public.tools_register
    where id = new.record_id for update;
  if not found or equipment_row.company_id is distinct from new.company_id then
    raise exception 'Equipment is unavailable in this company register' using errcode = '23514';
  end if;
  -- Historical equipment can be recorded on a closed job without checking it
  -- out of store or blocking a later active job.
  if work_row.status in ('completed', 'cancelled') then return new; end if;
  if equipment_row.status is distinct from 'active' or equipment_row.assigned_to is not null then
    raise exception 'Equipment is not available in store' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.work_schedule_links link
    join public.work_schedule other_work on other_work.id = link.work_order_id
    where link.link_type = 'equipment' and link.record_id = new.record_id
      and link.work_order_id <> new.work_order_id
      and other_work.status not in ('completed', 'cancelled')
  ) then
    raise exception 'Equipment is already allocated to another active work order' using errcode = '23505';
  end if;
  return new;
end $$;$reviewed_work_definition$;
 end if;
end $restore_missing_work$;
do $restore_missing_work$ begin
 if to_regprocedure('public.guard_work_equipment_reopen()') is null then
  execute $reviewed_work_definition$create or replace function public.guard_work_equipment_reopen()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
declare equipment_id uuid;
begin
  if old.status in ('completed', 'cancelled')
     and new.status not in ('completed', 'cancelled') then
    for equipment_id in
      select record_id from public.work_schedule_links
      where work_order_id = new.id and link_type = 'equipment'
        and record_id is not null order by record_id
    loop
      perform 1 from public.tools_register
        where id = equipment_id and status = 'active' and assigned_to is null
        for update;
      if not found then
        raise exception 'Return or replace equipment no longer available in store before reopening this job' using errcode = '23514';
      end if;
      if exists (
        select 1 from public.work_schedule_links link
        join public.work_schedule other_work on other_work.id = link.work_order_id
        where link.link_type = 'equipment' and link.record_id = equipment_id
          and link.work_order_id <> new.id
          and other_work.status not in ('completed', 'cancelled')
      ) then
        raise exception 'Return or remove equipment already allocated to another work order before reopening this job' using errcode = '23505';
      end if;
    end loop;
  end if;
  return new;
end $$;$reviewed_work_definition$;
 end if;
end $restore_missing_work$;
do $restore_missing_work$ begin
 if to_regprocedure('public.guard_work_equipment_person_assignment()') is null then
  execute $reviewed_work_definition$create or replace function public.guard_work_equipment_person_assignment()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to
     and exists (
       select 1 from public.work_schedule_links link
       join public.work_schedule work on work.id = link.work_order_id
       where link.link_type = 'equipment' and link.record_id = new.id
         and work.status not in ('completed', 'cancelled')
     ) then
    raise exception 'Return equipment from its active work order before assigning it to a person' using errcode = '23505';
  end if;
  return new;
end $$;$reviewed_work_definition$;
 end if;
end $restore_missing_work$;
create or replace function public.tools_equipment_actor(p_company_id uuid,p_action text,p_kind text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_actor$
declare actor public.profiles;
begin
 select * into actor from public.profiles where id=auth.uid() and status='active';
 if not found or nullif(btrim(actor.role),'') is null or (actor.company_id is distinct from p_company_id and actor.role is distinct from 'sephs_admin')
  or not coalesce(public.user_access_allowed('tools','view'),false)
  or not coalesce(public.user_access_allowed('tools',p_action),false) then
  raise exception 'Active Tools access in the selected company is required' using errcode='42501';end if;
 if p_kind='inspection' and actor.role not in('sephs_admin','admin','company_admin','hse_manager','hse_officer','manager','site_manager','supervisor','inspector','auditor')
  or p_kind='lifecycle' and actor.role not in('sephs_admin','company_admin','admin','hse_manager','hse_officer','manager','site_manager','supervisor') then
  raise exception 'The existing Tools write role is required' using errcode='42501';end if;
 return actor.id;
end $tools_actor$;

create or replace function public.tools_equipment_readiness_blocks(p_company_id uuid,p_equipment_id uuid,p_lifecycle boolean,p_availability boolean)
returns text[] language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_readiness$
declare equipment public.tools_register;profile public.equipment_assurance_profiles;reasons text[]:='{}';released timestamptz;failure record;effective timestamptz;
begin
 select * into equipment from public.tools_register where id=p_equipment_id and company_id=p_company_id;
 if not found then return array['Equipment is unavailable in this company'];end if;
 if p_lifecycle and equipment.status is distinct from 'active' then reasons:=array_append(reasons,'Register lifecycle is not active');end if;
 select * into profile from public.equipment_assurance_profiles where company_id=p_company_id and equipment_id=p_equipment_id;
 if not found then reasons:=array_append(reasons,'Assurance profile is missing');
 else
  if profile.acceptance_status is null or profile.acceptance_status not in('accepted','conditional') then reasons:=array_append(reasons,'Assurance acceptance is not established');end if;
  if profile.acceptance_status in('accepted','conditional') and (nullif(btrim(profile.acceptance_authority),'') is null or profile.acceptance_date is null or not isfinite(profile.acceptance_date)) then reasons:=array_append(reasons,'Assurance acceptance evidence is not established');end if;
  if profile.critical_block then reasons:=array_append(reasons,coalesce(nullif(btrim(profile.block_reason),''),'Critical assurance block'));end if;
  if profile.review_due<current_date then reasons:=array_append(reasons,'Assurance profile review is overdue');end if;
 end if;
 if exists(select 1 from public.equipment_defects where company_id=p_company_id and equipment_id=p_equipment_id and (status is null or status not in('closed','disposed'))) then reasons:=array_append(reasons,'Unresolved equipment defects');end if;
 if exists(select 1 from public.equipment_assurance_records where company_id=p_company_id and equipment_id=p_equipment_id and validation_status='validated' and next_due_date<current_date) then reasons:=array_append(reasons,'Validated assurance is overdue');end if;
 if exists(select 1 from public.equipment_maintenance_events where company_id=p_company_id and equipment_id=p_equipment_id
  and (status is null or status<>'cancelled') and (release_status is null or release_status<>'released')) then reasons:=array_append(reasons,'Maintenance awaiting release');end if;
 -- Only actual Tools release clocks establish ordering. Legacy dates/updated_at do not.
 select max(decision_at) into released from(
  select tools_released_at decision_at from public.equipment_maintenance_events where company_id=p_company_id and equipment_id=p_equipment_id
   and release_status='released' and status='completed' and completed_date is not null and isfinite(completed_date)
   and nullif(btrim(work_performed),'') is not null and nullif(btrim(post_work_test_reference),'') is not null
   and nullif(btrim(evidence_reference),'') is not null and nullif(btrim(release_authority),'') is not null
   and release_date is not null and isfinite(release_date) and tools_released_at is not null and isfinite(tools_released_at)
  union all
  select tools_released_at from public.equipment_assurance_records where company_id=p_company_id and equipment_id=p_equipment_id
   and record_type='return_to_service' and release_status='released' and validation_status='validated' and result in('pass','conditional')
   and nullif(btrim(evidence_reference),'') is not null and nullif(btrim(validated_by),'') is not null
   and nullif(btrim(release_authority),'') is not null and validated_at is not null and isfinite(validated_at)
   and release_date is not null and isfinite(release_date) and (not out_of_tolerance or nullif(btrim(impact_review),'') is not null)
   and tools_released_at is not null and isfinite(tools_released_at) and tools_released_at>=validated_at
 ) decisions;
 for failure in select tools_failure_recorded_at,created_at from public.tool_inspections where company_id=p_company_id and tool_id=p_equipment_id
  and (overall_result='fail' or tools_failure_requires_release) loop
  effective:=coalesce(failure.tools_failure_recorded_at,failure.created_at);
  if effective is null or not isfinite(effective) then reasons:=array_append(reasons,'Inspection failure timing is not established');exit;end if;
  if released is null or effective>=released then reasons:=array_append(reasons,'Inspection failure requires a later authorised release');exit;end if;
 end loop;
 for failure in select returned_at from public.equipment_movements where company_id=p_company_id and equipment_id=p_equipment_id
  and movement_type='return' and status='returned' and (defect_noted or condition_in is distinct from 'good') loop
  if failure.returned_at is null or not isfinite(failure.returned_at) then reasons:=array_append(reasons,'Damaged return timing is not established');exit;end if;
  if released is null or failure.returned_at>=released then reasons:=array_append(reasons,'Damaged return requires a later authorised release');exit;end if;
 end loop;
 if p_availability then
  if exists(select 1 from public.equipment_movements where company_id=p_company_id and equipment_id=p_equipment_id and movement_type='issue' and status in('open','overdue')) then reasons:=array_append(reasons,'Equipment already has an open issue');end if;
  if exists(select 1 from public.work_schedule_links link join public.work_schedule work on work.id=link.work_order_id and work.company_id=link.company_id
   where link.company_id=p_company_id and link.link_type='equipment' and link.record_id=p_equipment_id and work.status not in('completed','cancelled')) then reasons:=array_append(reasons,'Equipment is allocated to an active work order');end if;
 end if;
 return reasons;
end $tools_readiness$;

create or replace function public.tools_equipment_scope_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_scope$
declare old_record jsonb;new_record jsonb;parent_key text;old_parent uuid;new_parent uuid;old_vehicle boolean;new_vehicle boolean;actor uuid;
begin
 parent_key:=case when tg_table_name='tool_inspections' then 'tool_id' else 'equipment_id' end;
 new_record:=to_jsonb(new);new_parent:=(new_record->>parent_key)::uuid;
 if tg_op='UPDATE' then
  old_record:=to_jsonb(old);old_parent:=(old_record->>parent_key)::uuid;
  select is_vehicle into old_vehicle from public.tools_register where id=old_parent and company_id=old.company_id;
  -- Identity is checked against OLD before any NEW target lookup or vehicle fall-through.
  if new.id is distinct from old.id or new.company_id is distinct from old.company_id or new_parent is distinct from old_parent then
   raise exception 'Tools records retain their exact company, equipment and record identity' using errcode='22023';end if;
 end if;
 select is_vehicle into new_vehicle from public.tools_register where id=new_parent and company_id=new.company_id for update;
 if not found then raise exception 'Select the exact equipment in this company' using errcode='42501';end if;
 if coalesce(new_vehicle,false) and (tg_op='INSERT' or coalesce(old_vehicle,false)) then return new;end if;
 if tg_op='UPDATE' and (new_record->'created_at' is distinct from old_record->'created_at' or new_record->'created_by' is distinct from old_record->'created_by') then raise exception 'Tools creation identity is retained' using errcode='22023';end if;
 actor:=public.tools_equipment_actor(new.company_id,case when tg_op='INSERT' then 'create' else 'edit' end,case when tg_table_name='tool_inspections' then 'inspection' else 'lifecycle' end);
 if tg_op='INSERT' then
  if new.created_by is not null and new.created_by is distinct from actor then raise exception 'Record this Tools entry as the current authenticated actor' using errcode='42501';end if;
  new.created_by:=actor;
 end if;
 return new;
end $tools_scope$;

create or replace function public.tools_inspection_decision_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_inspection$
declare vehicle boolean;item jsonb;answer text;has_failure boolean:=false;decision_changed boolean;
begin
 if tg_op='DELETE' then
  select is_vehicle into vehicle from public.tools_register where id=old.tool_id and company_id=old.company_id;
  if auth.uid() is not null and auth.role()='authenticated' and exists(select 1 from public.companies where id=old.company_id)
   and (vehicle is distinct from true or old.tools_failure_requires_release) then
   perform public.tools_equipment_actor(old.company_id,'delete','inspection');
   if old.overall_result='fail' or old.tools_failure_requires_release or coalesce(old.signed_off,false) then raise exception 'Retain required failed or signed inspection history; archive it instead' using errcode='22023';end if;
  end if;
  return old;
 end if;
 select is_vehicle into vehicle from public.tools_register where id=new.tool_id and company_id=new.company_id;
 if tg_op='UPDATE' then
  new.tools_failure_requires_release:=old.tools_failure_requires_release;
  new.tools_failure_recorded_at:=old.tools_failure_recorded_at;
 else new.tools_failure_requires_release:=false;new.tools_failure_recorded_at:=null;end if;
 if coalesce(vehicle,false) then return new;end if;
 if tg_op='UPDATE' then
  if (to_jsonb(new)-array['notes','updated_at'])=(to_jsonb(old)-array['notes','updated_at']) then return new;end if;
  if coalesce(old.signed_off,false) and new.signed_off is distinct from true then raise exception 'Signed-off inspection history is retained' using errcode='22023';end if;
  decision_changed:=jsonb_build_array(new.inspection_type,new.inspection_date,new.inspected_by,new.inspected_by_name,new.overall_result,new.checklist_results,new.defects_found,new.actions_taken,new.next_inspection_date,new.signed_off)
   is distinct from jsonb_build_array(old.inspection_type,old.inspection_date,old.inspected_by,old.inspected_by_name,old.overall_result,old.checklist_results,old.defects_found,old.actions_taken,old.next_inspection_date,old.signed_off);
  if not decision_changed then return new;end if;
  if coalesce(old.signed_off,false) then raise exception 'Signed-off inspection decisions are retained; record a new inspection' using errcode='22023';end if;
 end if;
 if new.inspection_date is null or not isfinite(new.inspection_date) or new.overall_result is null or jsonb_typeof(new.checklist_results) is distinct from 'array' then raise exception 'Date, overall inspection result and an answered checklist are required' using errcode='22023';end if;
 if jsonb_array_length(new.checklist_results)=0 then raise exception 'An answered checklist is required' using errcode='22023';end if;
 for item in select value from jsonb_array_elements(new.checklist_results) loop
  answer:=lower(btrim(coalesce(item->>'result','')));
  if jsonb_typeof(item) is distinct from 'object' or nullif(btrim(item->>'item'),'') is null or answer not in('ok','pass','fail','na') then raise exception 'Every checklist item needs an explicit recognised answer; blanks are not N/A' using errcode='22023';end if;
  if answer='fail' then has_failure:=true;end if;
 end loop;
 if has_failure and new.overall_result<>'fail' then raise exception 'A failed checklist item requires an overall fail result' using errcode='22023';end if;
 if new.overall_result='fail' and nullif(btrim(new.defects_found),'') is null then raise exception 'Describe the failed inspection items' using errcode='22023';end if;
 if new.overall_result='fail' and (tg_op='INSERT' or old.overall_result is distinct from 'fail') then
  new.tools_failure_requires_release:=true;new.tools_failure_recorded_at:=clock_timestamp();
 elsif tg_op='UPDATE' and old.overall_result='fail' then
  new.tools_failure_requires_release:=true;new.tools_failure_recorded_at:=coalesce(old.tools_failure_recorded_at,old.created_at);
 end if;
 return new;
end $tools_inspection$;

create or replace function public.tools_inspection_restrict()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_restrict$
declare saved uuid;
begin
 if new.overall_result='fail' and (tg_op='INSERT' or old.overall_result is distinct from 'fail')
  and exists(select 1 from public.tools_register where id=new.tool_id and company_id=new.company_id and is_vehicle is distinct from true) then
  perform public.tools_equipment_actor(new.company_id,'edit','register');
  update public.tools_register set status='out_of_service',updated_at=clock_timestamp() where id=new.tool_id and company_id=new.company_id returning id into saved;
  if saved is null then raise exception 'The failed inspection restriction was not confirmed; nothing was saved' using errcode='PT409';end if;
 end if;
 return new;
end $tools_restrict$;

create or replace function public.tools_movement_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_movement$
declare parent public.equipment_movements;returned public.equipment_movements;reasons text[];vehicle boolean;
begin
 if tg_op='DELETE' then
  if auth.uid() is not null and auth.role()='authenticated' and exists(select 1 from public.companies where id=old.company_id) then
   perform public.tools_equipment_actor(old.company_id,'delete','lifecycle');
   if old.movement_type='return' and (old.defect_noted or old.condition_in is distinct from 'good')
    or exists(select 1 from public.equipment_movements where company_id=old.company_id and equipment_id=old.equipment_id and linked_movement_id=old.id) then raise exception 'Retain damaged-return and linked issue history' using errcode='22023';end if;
  end if;
  return old;
 end if;
 select is_vehicle into vehicle from public.tools_register where id=new.equipment_id and company_id=new.company_id;
 if coalesce(vehicle,false) then return new;end if;
 if tg_op='UPDATE' then
  if new.movement_type is distinct from old.movement_type or new.linked_movement_id is distinct from old.linked_movement_id then raise exception 'Movement kind and exact parent are retained' using errcode='22023';end if;
  if old.movement_type='return' and jsonb_build_array(new.condition_in,new.defect_noted,new.status,new.returned_at) is distinct from jsonb_build_array(old.condition_in,old.defect_noted,old.status,old.returned_at) then raise exception 'Recorded return decisions and time are retained' using errcode='22023';end if;
  if old.movement_type='issue' and old.status='returned' and new.status='returned' then new.returned_at:=old.returned_at;return new;end if;
  if new.movement_type='issue' and new.status='returned' and old.status is distinct from 'returned' then
   select * into returned from public.equipment_movements where company_id=new.company_id and equipment_id=new.equipment_id and movement_type='return' and linked_movement_id=new.id and status='returned';
   if not found then raise exception 'Record the exact linked return before closing an issue' using errcode='22023';end if;
   new.returned_at:=returned.returned_at;return new;
  end if;
 end if;
 if new.movement_type='issue' and new.status in('open','overdue') and (tg_op='INSERT' or old.status not in('open','overdue')) then
  reasons:=public.tools_equipment_readiness_blocks(new.company_id,new.equipment_id,true,true);
  if cardinality(reasons)>0 then raise exception 'Equipment cannot be issued: %',array_to_string(reasons,'; ') using errcode='22023';end if;
  if nullif(btrim(new.holder_name),'') is null or nullif(btrim(new.task_reference),'') is null or nullif(btrim(new.condition_out),'') is null
   or new.expected_return_at is null or not isfinite(new.expected_return_at) or new.eligibility_verified is distinct from true
   or nullif(btrim(new.eligibility_evidence_reference),'') is null then raise exception 'Issue requires holder, task, condition, expected return and explicit eligibility evidence' using errcode='22023';end if;
  new.issued_at:=clock_timestamp();
 elsif tg_op='INSERT' and new.movement_type='return' then
  perform public.tools_equipment_actor(new.company_id,'edit','lifecycle');
  select * into parent from public.equipment_movements where id=new.linked_movement_id and company_id=new.company_id and equipment_id=new.equipment_id and movement_type='issue' for update;
  if not found or parent.status not in('open','overdue') then raise exception 'Select the exact unreturned issue in this company' using errcode='22023';end if;
  if exists(select 1 from public.equipment_movements where company_id=new.company_id and equipment_id=new.equipment_id and linked_movement_id=parent.id and movement_type='return' and status='returned') then raise exception 'This issue already has a recorded return' using errcode='PT409';end if;
  if new.status is distinct from 'returned' or coalesce(new.condition_in,'') not in('good','damaged','incomplete','failed_check') or nullif(btrim(new.location_to),'') is null then raise exception 'Return condition, returned status and location are required' using errcode='22023';end if;
  new.returned_at:=clock_timestamp();new.defect_noted:=new.defect_noted or new.condition_in<>'good';
  new.holder_name:=parent.holder_name;new.holder_reference:=parent.holder_reference;new.custody_type:=parent.custody_type;
  new.task_reference:=parent.task_reference;new.work_package_reference:=parent.work_package_reference;
 end if;
 return new;
end $tools_movement$;

create or replace function public.tools_return_apply()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_return$
declare saved uuid;
begin
 if new.movement_type<>'return' or not exists(select 1 from public.tools_register where id=new.equipment_id and company_id=new.company_id and is_vehicle is distinct from true) then return new;end if;
 update public.equipment_movements set status='returned',returned_at=new.returned_at
  where id=new.linked_movement_id and company_id=new.company_id and equipment_id=new.equipment_id and movement_type='issue' and status in('open','overdue') returning id into saved;
 if saved is null then raise exception 'The exact return parent closure was not confirmed; nothing was saved' using errcode='PT409';end if;
 if new.defect_noted or new.condition_in is distinct from 'good' then
  saved:=null;update public.tools_register set status='out_of_service',updated_at=clock_timestamp() where id=new.equipment_id and company_id=new.company_id returning id into saved;
  if saved is null then raise exception 'The damaged-return restriction was not confirmed; nothing was saved' using errcode='PT409';end if;
 end if;
 return new;
end $tools_return$;

create or replace function public.tools_assurance_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_assurance$
declare vehicle boolean;review_changed boolean;released boolean;
begin
 select is_vehicle into vehicle from public.tools_register where id=new.equipment_id and company_id=new.company_id;
 if coalesce(vehicle,false) then
  if tg_table_name='equipment_assurance_records' then
   if tg_op='INSERT' then new.tools_released_at:=null;else new.tools_released_at:=old.tools_released_at;end if;
  end if;
  return new;
 end if;
 if tg_table_name='equipment_assurance_profiles' then
  if tg_op='UPDATE' and jsonb_build_array(new.acceptance_status,new.acceptance_authority,new.acceptance_date,new.critical_block,new.block_reason)
   is not distinct from jsonb_build_array(old.acceptance_status,old.acceptance_authority,old.acceptance_date,old.critical_block,old.block_reason) then return new;end if;
  if new.acceptance_status in('accepted','conditional','rejected','suspended') and (nullif(btrim(new.acceptance_authority),'') is null or new.acceptance_date is null or not isfinite(new.acceptance_date)) then raise exception 'Acceptance decision requires its declared authority and date' using errcode='22023';end if;
  return new;
 end if;
 if tg_op='UPDATE' then
  new.tools_released_at:=old.tools_released_at;
  review_changed:=jsonb_build_array(new.record_type,new.result,new.evidence_reference,new.scope_range,new.method_standard,new.tolerance,new.as_found,new.as_left,new.out_of_tolerance,new.impact_review,new.restrictions,new.validation_status,new.validated_by)
   is distinct from jsonb_build_array(old.record_type,old.result,old.evidence_reference,old.scope_range,old.method_standard,old.tolerance,old.as_found,old.as_left,old.out_of_tolerance,old.impact_review,old.restrictions,old.validation_status,old.validated_by);
  if not review_changed then new.validated_at:=old.validated_at;end if;
  if not review_changed and new.release_status is not distinct from old.release_status and new.release_authority is not distinct from old.release_authority then return new;end if;
 else new.tools_released_at:=null;review_changed:=true;end if;
 if nullif(btrim(new.reference),'') is null or nullif(btrim(new.evidence_reference),'') is null then raise exception 'Assurance reference and evidence are required' using errcode='22023';end if;
 if new.out_of_tolerance and nullif(btrim(new.impact_review),'') is null then raise exception 'Out-of-tolerance evidence requires an impact review' using errcode='22023';end if;
 if new.validation_status in('validated','rejected') then
  if nullif(btrim(new.validated_by),'') is null then raise exception 'Validation or rejection requires the declared reviewer' using errcode='22023';end if;
  if review_changed then new.validated_at:=clock_timestamp();end if;
 end if;
 released:=new.release_status='released' and (tg_op='INSERT' or old.release_status is distinct from 'released');
 if new.release_status='released' then
  if new.validation_status is distinct from 'validated' or new.result is null or new.result not in('pass','conditional') or nullif(btrim(new.release_authority),'') is null
   or new.validated_at is null or not isfinite(new.validated_at) or new.release_date is null or not isfinite(new.release_date) then raise exception 'Release requires validated pass/conditional evidence, reviewer, authority and date' using errcode='22023';end if;
  if exists(select 1 from public.equipment_defects where company_id=new.company_id and equipment_id=new.equipment_id and (status is null or status not in('closed','disposed'))) then raise exception 'Unresolved defects block release' using errcode='22023';end if;
 end if;
 if released then new.tools_released_at:=clock_timestamp();end if;
 return new;
end $tools_assurance$;

create or replace function public.tools_maintenance_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_maintenance$
declare vehicle boolean;fresh boolean;
begin
 select is_vehicle into vehicle from public.tools_register where id=new.equipment_id and company_id=new.company_id;
 if coalesce(vehicle,false) then
  if tg_op='INSERT' then new.tools_released_at:=null;else new.tools_released_at:=old.tools_released_at;end if;
  return new;
 end if;
 if tg_op='UPDATE' then
  new.tools_released_at:=old.tools_released_at;
  if jsonb_build_array(new.status,new.work_performed,new.completed_date,new.post_work_test_reference,new.evidence_reference,new.release_required,new.release_status,new.release_authority,new.release_date)
   is not distinct from jsonb_build_array(old.status,old.work_performed,old.completed_date,old.post_work_test_reference,old.evidence_reference,old.release_required,old.release_status,old.release_authority,old.release_date) then return new;end if;
 else new.tools_released_at:=null;end if;
 if new.status in('testing','awaiting_release','completed') and nullif(btrim(new.work_performed),'') is null then raise exception 'Maintenance progress requires the work performed' using errcode='22023';end if;
 if new.status='completed' and (new.completed_date is null or not isfinite(new.completed_date)) then raise exception 'Completed maintenance requires its completion date' using errcode='22023';end if;
 fresh:=new.release_status='released' and (tg_op='INSERT' or old.release_status is distinct from 'released');
 if new.release_status='released' then
  if new.status is distinct from 'completed' or new.completed_date is null or nullif(btrim(new.work_performed),'') is null
   or nullif(btrim(new.post_work_test_reference),'') is null or nullif(btrim(new.evidence_reference),'') is null
   or nullif(btrim(new.release_authority),'') is null or new.release_date is null or not isfinite(new.release_date) then raise exception 'Maintenance release requires completed work, post-work test, evidence, authority and date' using errcode='22023';end if;
  if exists(select 1 from public.equipment_defects where company_id=new.company_id and equipment_id=new.equipment_id and (status is null or status not in('closed','disposed'))) then raise exception 'Unresolved defects block release' using errcode='22023';end if;
 end if;
 if fresh then new.tools_released_at:=clock_timestamp();end if;
 return new;
end $tools_maintenance$;

create or replace function public.tools_maintenance_restrict()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_maintenance_restrict$
declare saved uuid;
begin
 if new.status<>'cancelled' and new.release_status<>'released'
  and (tg_op='INSERT' or new.status is distinct from old.status or new.release_status is distinct from old.release_status)
  and exists(select 1 from public.tools_register where id=new.equipment_id and company_id=new.company_id and is_vehicle is distinct from true) then
  perform public.tools_equipment_actor(new.company_id,'edit','register');
  update public.tools_register set status='under_maintenance',updated_at=clock_timestamp() where id=new.equipment_id and company_id=new.company_id returning id into saved;
  if saved is null then raise exception 'The maintenance restriction was not confirmed; nothing was saved' using errcode='PT409';end if;
 end if;
 return new;
end $tools_maintenance_restrict$;

create or replace function public.tools_defect_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_defect$
declare vehicle boolean;
begin
 select is_vehicle into vehicle from public.tools_register where id=new.equipment_id and company_id=new.company_id;
 if coalesce(vehicle,false) then return new;end if;
 if new.status is null and (tg_op='INSERT' or old.status is not null) then raise exception 'A new defect state cannot be NULL' using errcode='22023';end if;
 if tg_op='UPDATE' and jsonb_build_array(new.status,new.verification_result,new.verified_by,new.release_required,new.release_authority)
  is not distinct from jsonb_build_array(old.status,old.verification_result,old.verified_by,old.release_required,old.release_authority) then return new;end if;
 if new.status in('quarantined','under_repair') and nullif(btrim(new.quarantine_location),'') is null then raise exception 'Quarantine or repair requires its controlled location' using errcode='22023';end if;
 if new.status='closed' and (nullif(btrim(new.verification_result),'') is null or nullif(btrim(new.verified_by),'') is null or new.release_required and nullif(btrim(new.release_authority),'') is null) then raise exception 'Defect closure requires verification, verifier and required release authority' using errcode='22023';end if;
 return new;
end $tools_defect$;

create or replace function public.tools_register_decision_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $tools_register$
declare reasons text[];
begin
 if tg_op='DELETE' then
  if auth.uid() is not null and auth.role()='authenticated' and exists(select 1 from public.companies where id=old.company_id)
   and (exists(select 1 from public.tool_inspections where company_id=old.company_id and tool_id=old.id and (tools_failure_requires_release or old.is_vehicle is distinct from true and (overall_result='fail' or coalesce(signed_off,false))))
    or exists(select 1 from public.equipment_movements where company_id=old.company_id and equipment_id=old.id and movement_type='return' and (defect_noted or condition_in is distinct from 'good'))) then
   raise exception 'Retain equipment with required inspection or damaged-return history' using errcode='22023';
  end if;
  return old;
 end if;
 if tg_op='UPDATE' and (new.id is distinct from old.id or new.company_id is distinct from old.company_id) then raise exception 'Equipment retains its exact record and company identity' using errcode='22023';end if;
 if tg_op='UPDATE' and new.is_vehicle is true and old.is_vehicle is distinct from true
  and (exists(select 1 from public.tool_inspections where company_id=old.company_id and tool_id=old.id and (overall_result='fail' or tools_failure_requires_release or coalesce(signed_off,false)))
   or exists(select 1 from public.equipment_movements where company_id=old.company_id and equipment_id=old.id and movement_type='return' and (defect_noted or condition_in is distinct from 'good'))) then
  raise exception 'Tools required history cannot be bypassed by vehicle reclassification' using errcode='22023';
 end if;
 if new.assigned_to is not null and (tg_op='INSERT' or new.assigned_to is distinct from old.assigned_to) then
  perform public.tools_equipment_actor(new.company_id,case when tg_op='INSERT' then 'create' else 'edit' end,'register');
  if not exists(select 1 from public.people where id=new.assigned_to and company_id=new.company_id) then raise exception 'The assigned person must belong to this company' using errcode='42501';end if;
 end if;
 if tg_op='UPDATE' and coalesce(old.is_vehicle,false) and coalesce(new.is_vehicle,false) then return new;end if;
 if tg_op='UPDATE' and (new.created_at is distinct from old.created_at or new.created_by is distinct from old.created_by) then raise exception 'Tools creation identity is retained' using errcode='22023';end if;
 if tg_op='UPDATE' and (new.status='active' and (old.status is distinct from 'active' or new.is_vehicle is distinct from old.is_vehicle)
  or new.is_vehicle is true and old.is_vehicle is distinct from true) then
  perform public.tools_equipment_actor(new.company_id,'edit','register');
  reasons:=public.tools_equipment_readiness_blocks(old.company_id,old.id,false,false);
  if cardinality(reasons)>0 then raise exception 'Equipment cannot be activated: %',array_to_string(reasons,'; ') using errcode='22023';end if;
  if old.status in('out_of_service','under_maintenance') and not exists(
    select 1 from public.equipment_maintenance_events where company_id=old.company_id and equipment_id=old.id and release_status='released' and tools_released_at is not null and isfinite(tools_released_at)
    union all select 1 from public.equipment_assurance_records where company_id=old.company_id and equipment_id=old.id and record_type='return_to_service' and release_status='released' and tools_released_at is not null and isfinite(tools_released_at)
   ) then raise exception 'A separate authorised Tools release decision is required' using errcode='22023';end if;
 end if;
 return new;
end $tools_register$;
do $tools_function_rights$ declare item record;routine oid;begin
 for item in select * from(values ('public.guard_work_equipment_allocation()'),('public.guard_work_equipment_reopen()'),('public.guard_work_equipment_person_assignment()'),('public.tools_equipment_actor(uuid,text,text)'),('public.tools_equipment_readiness_blocks(uuid,uuid,boolean,boolean)'),('public.tools_equipment_scope_guard()'),('public.tools_inspection_decision_guard()'),('public.tools_inspection_restrict()'),('public.tools_movement_guard()'),('public.tools_return_apply()'),('public.tools_assurance_guard()'),('public.tools_maintenance_guard()'),('public.tools_maintenance_restrict()'),('public.tools_defect_guard()'),('public.tools_register_decision_guard()')) reviewed(signature) loop
  routine:=to_regprocedure(item.signature);
  if not exists(select 1 from tools_review_existing_function_rights where oid=routine) then execute format('revoke all on function %s from public,anon,authenticated',item.signature);end if;
 end loop;
 if exists(select 1 from tools_review_existing_function_rights old join pg_proc current on current.oid=old.oid where current.proowner is distinct from old.proowner or current.proacl is distinct from old.proacl) then raise exception 'Existing Tools function owner or ACL changed';end if;
end $tools_function_rights$;
do $restore_missing_work_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.work_schedule_links'::regclass and tgname='guard_work_equipment_allocation' and not tgisinternal) then
  execute 'create trigger guard_work_equipment_allocation before insert or update of company_id, work_order_id, link_type, record_id on public.work_schedule_links for each row execute function public.guard_work_equipment_allocation()';
 end if;
end $restore_missing_work_binding$;
do $restore_missing_work_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.work_schedule'::regclass and tgname='guard_work_equipment_reopen' and not tgisinternal) then
  execute 'create trigger guard_work_equipment_reopen before update of status on public.work_schedule for each row execute function public.guard_work_equipment_reopen()';
 end if;
end $restore_missing_work_binding$;
do $restore_missing_work_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.tools_register'::regclass and tgname='guard_work_equipment_person_assignment' and not tgisinternal) then
  execute 'create trigger guard_work_equipment_person_assignment before update of assigned_to on public.tools_register for each row execute function public.guard_work_equipment_person_assignment()';
 end if;
end $restore_missing_work_binding$;
drop trigger if exists tools_00_scope_guard on public.equipment_assurance_profiles;
create trigger tools_00_scope_guard before insert or update on public.equipment_assurance_profiles for each row execute function public.tools_equipment_scope_guard();
drop trigger if exists tools_00_scope_guard on public.equipment_assurance_records;
create trigger tools_00_scope_guard before insert or update on public.equipment_assurance_records for each row execute function public.tools_equipment_scope_guard();
drop trigger if exists tools_00_scope_guard on public.equipment_movements;
create trigger tools_00_scope_guard before insert or update on public.equipment_movements for each row execute function public.tools_equipment_scope_guard();
drop trigger if exists tools_00_scope_guard on public.equipment_maintenance_events;
create trigger tools_00_scope_guard before insert or update on public.equipment_maintenance_events for each row execute function public.tools_equipment_scope_guard();
drop trigger if exists tools_00_scope_guard on public.equipment_defects;
create trigger tools_00_scope_guard before insert or update on public.equipment_defects for each row execute function public.tools_equipment_scope_guard();
drop trigger if exists tools_00_scope_guard on public.tool_inspections;
create trigger tools_00_scope_guard before insert or update on public.tool_inspections for each row execute function public.tools_equipment_scope_guard();
drop trigger if exists tools_inspection_decision_guard on public.tool_inspections;
create trigger tools_inspection_decision_guard before insert or update on public.tool_inspections for each row execute function public.tools_inspection_decision_guard();
drop trigger if exists tools_inspection_restrict on public.tool_inspections;
create trigger tools_inspection_restrict after insert or update on public.tool_inspections for each row execute function public.tools_inspection_restrict();
drop trigger if exists tools_inspection_history_delete_guard on public.tool_inspections;
create trigger tools_inspection_history_delete_guard before delete on public.tool_inspections for each row execute function public.tools_inspection_decision_guard();
drop trigger if exists tools_movement_guard on public.equipment_movements;
create trigger tools_movement_guard before insert or update on public.equipment_movements for each row execute function public.tools_movement_guard();
drop trigger if exists tools_return_apply on public.equipment_movements;
create trigger tools_return_apply after insert on public.equipment_movements for each row execute function public.tools_return_apply();
drop trigger if exists tools_movement_history_delete_guard on public.equipment_movements;
create trigger tools_movement_history_delete_guard before delete on public.equipment_movements for each row execute function public.tools_movement_guard();
drop trigger if exists tools_assurance_guard on public.equipment_assurance_profiles;
create trigger tools_assurance_guard before insert or update on public.equipment_assurance_profiles for each row execute function public.tools_assurance_guard();
drop trigger if exists tools_assurance_guard on public.equipment_assurance_records;
create trigger tools_assurance_guard before insert or update on public.equipment_assurance_records for each row execute function public.tools_assurance_guard();
drop trigger if exists tools_maintenance_guard on public.equipment_maintenance_events;
create trigger tools_maintenance_guard before insert or update on public.equipment_maintenance_events for each row execute function public.tools_maintenance_guard();
drop trigger if exists tools_maintenance_restrict on public.equipment_maintenance_events;
create trigger tools_maintenance_restrict after insert or update on public.equipment_maintenance_events for each row execute function public.tools_maintenance_restrict();
drop trigger if exists tools_defect_guard on public.equipment_defects;
create trigger tools_defect_guard before insert or update on public.equipment_defects for each row execute function public.tools_defect_guard();
drop trigger if exists tools_register_decision_guard on public.tools_register;
create trigger tools_register_decision_guard before insert or update on public.tools_register for each row execute function public.tools_register_decision_guard();
drop trigger if exists tools_register_history_delete_guard on public.tools_register;
create trigger tools_register_history_delete_guard before delete on public.tools_register for each row execute function public.tools_register_decision_guard();
notify pgrst,'reload schema';
commit;
