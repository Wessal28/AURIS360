-- STAGING ONLY. Execute the entire reviewed batch after the Fleet setup repair.
-- Uses exactly one existing active manager in AURIS360 Staging Test.
-- No Auth/profile/access/grant changes, guard bypass, persistent fixture or delivery worker.
-- Every write and fixture-specific late-failure trigger is ROLLED BACK.
begin;
set local lock_timeout='10s';
set local statement_timeout='30s';
do $fleet_staging_rollback$
declare
 owner_role text:=current_user;tenants uuid[];actors uuid[];tenant uuid;actor uuid;requirement record;
 saved uuid;second_saved uuid;service_id uuid;second_service uuid;expected jsonb;before_vehicle jsonb;
 denied boolean;release_time timestamptz;before_count bigint;source_action uuid;
 vehicle constant uuid:='cf100000-2612-4121-8121-000000000001';
 late_vehicle constant uuid:='cf200000-2612-4121-8121-000000000002';
 ordinary_tool constant uuid:='cf300000-2612-4121-8121-000000000003';
 schedule_service constant uuid:='cf400000-2612-4121-8121-000000000004';
 fuel constant uuid:='cf500000-2612-4121-8121-000000000005';
 incident constant uuid:='cf600000-2612-4121-8121-000000000006';
 passed constant jsonb:='[{"item":"Fictional brakes","result":"ok","note":""},{"item":"Fictional attachment","result":"na","note":"Not fitted"}]';
 failed constant jsonb:='[{"item":"Fictional brakes","result":"fail","note":"Fictional rollback-only defect"}]';
begin
 select array_agg(id order by id) into tenants from public.companies where name='AURIS360 Staging Test';
 if cardinality(tenants) is distinct from 1 then raise exception 'Exactly one dedicated AURIS360 Staging Test tenant is required';end if;tenant:=tenants[1];
 select array_agg(id order by id) into actors from public.profiles where company_id=tenant and status='active' and role in('sephs_admin','admin','manager','hse_manager','hse_officer','site_manager');
 if cardinality(actors) is distinct from 1 then raise exception 'Exactly one pre-existing active eligible Fleet staging manager is required; no identity was changed';end if;actor:=actors[1];
 if exists(select 1 from public.tools_register where id in(vehicle,late_vehicle,ordinary_tool))
  or exists(select 1 from public.equipment_maintenance_events where id=schedule_service)
  or exists(select 1 from public.fuel_consumption where id=fuel)
  or exists(select 1 from public.events where id=incident)
  or exists(select 1 from public.action_tracker where id=md5(tenant::text||incident::text||':fleet_incident_review')::uuid or source_id=incident)
  or to_regprocedure('public.fleet_qa_late_service_261212()') is not null
  or exists(select 1 from pg_trigger where tgrelid='public.equipment_maintenance_events'::regclass and tgname='zz_fleet_qa_late_service_261212') then
  raise exception 'A Fleet verification fixture identity already exists; no existing record or trigger was touched';end if;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claim.role','authenticated',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if current_user<>'authenticated' or auth.uid() is distinct from actor or auth.role() is distinct from 'authenticated' then raise exception 'Existing Supabase caller identity could not be established';end if;
 for requirement in select * from(values('fleet','view'),('fleet','create'),('fleet','edit'),('tools','view'),('tools','create'),('tools','edit'),('events','view'),('events','create'),('events','edit'),('actions','view'),('actions','create')) required(module_key,operation) loop
  if not coalesce(public.user_access_allowed(requirement.module_key,requirement.operation),false) then raise exception 'Existing staging profile lacks required Fleet/shared access; no permission was changed';end if;
 end loop;
 insert into public.tools_register(id,company_id,category,name,is_vehicle,registration_number,status,created_by) values
 (vehicle,tenant,'vehicle','Fictional rollback-only Fleet vehicle',true,'QA-FLEET-ROLLBACK-261212','active',actor),
 (late_vehicle,tenant,'vehicle','Fictional late-failure Fleet vehicle',true,'QA-FLEET-LATE-261212','active',actor),
 (ordinary_tool,tenant,'hand_tool','Fictional ordinary Tool identity target',false,null,'active',actor);
 saved:=public.record_fleet_monthly_check(tenant,vehicle,current_date,'Fictional rollback inspector',passed,null,null);
 select to_jsonb(i) into expected from public.tool_inspections i where id=saved and company_id=tenant and tool_id=vehicle;
 if saved is null or expected->>'overall_result'<>'pass' or expected->>'notes'<>'Fleet monthly check'
  or (expected->>'next_inspection_date')::date<>current_date+30 then raise exception 'Exact seven-argument save/readback failed through authenticated RLS';end if;
 perform public.update_fleet_monthly_check(tenant,saved,expected,current_date,'Fictional rollback inspector',failed,'Fictional rollback-only defect','Fictional repair required');
 if not exists(select 1 from public.tool_inspections where id=saved and company_id=tenant and tool_id=vehicle and overall_result='fail' and fleet_edit_revision=1)
  or not exists(select 1 from public.fleet_inspection_edit_audit where company_id=tenant and inspection_id=saved and before_record=expected and after_record->>'overall_result'='fail' and changed_by=actor)
  or (select status from public.tools_register where id=vehicle and company_id=tenant)<>'out_of_service' then raise exception 'Edit/failure/immutable audit readback was not exact';end if;
 denied:=false;begin perform public.update_fleet_monthly_check(tenant,saved,expected,current_date,'Stale fictional form',passed,null,null);exception when sqlstate 'PT409' then denied:=true;end;
 if not denied or(select count(*) from public.fleet_inspection_edit_audit where inspection_id=saved and company_id=tenant)<>1 then raise exception 'Stale CAS did not reject atomically with exact PT409';end if;
 update public.tools_register set status='under_maintenance' where id=vehicle and company_id=tenant;
 denied:=false;begin update public.tools_register set status='active' where id=vehicle and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Intermediate lifecycle state bypassed unresolved restrictions';end if;
 select m.id into service_id from public.equipment_maintenance_events m join public.equipment_defects d on d.company_id=m.company_id and d.equipment_id=m.equipment_id and d.corrective_action_reference=m.reference
  where d.company_id=tenant and d.equipment_id=vehicle and d.source='inspection' and right(d.reference,13)='-'||upper(left(replace(saved::text,'-',''),12));
 if service_id is null then raise exception 'Exact saved inspection defect/service chain was not found';end if;
 denied:=false;begin update public.equipment_maintenance_events set equipment_id=ordinary_tool,release_status='pending' where id=service_id and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Fleet service identity retargeted to ordinary equipment';end if;
 denied:=false;begin insert into public.equipment_maintenance_events(company_id,equipment_id,reference,problem_description,status,release_status)
  values(tenant,vehicle,'QA-FLEET-INCOMPLETE-261212','Fictional incomplete release','requested','released');exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'INSERT bypassed release evidence';end if;
 update public.equipment_defects set status='closed',verification_result='Fictional independent repair verification',verified_by='Fictional rollback verifier',verified_at=clock_timestamp()
  where company_id=tenant and equipment_id=vehicle;
 update public.equipment_maintenance_events set status='completed',completed_date=current_date,work_performed='Fictional repair',post_work_test_reference='QA-FLEET-TEST-261212',release_authority='Fictional rollback authority',release_status='released',fleet_released_at='2100-01-01'
  where id=service_id and company_id=tenant and equipment_id=vehicle;
 select fleet_released_at into release_time from public.equipment_maintenance_events where id=service_id and company_id=tenant;
 if release_time is null or release_time>clock_timestamp() then raise exception 'Actual release decision time was not server-derived';end if;
 update public.tools_register set status='active' where id=vehicle and company_id=tenant;
 second_saved:=public.record_fleet_monthly_check(tenant,vehicle,current_date,'Fictional later inspector',passed,null,null);
 select to_jsonb(i) into expected from public.tool_inspections i where id=second_saved and company_id=tenant;
 perform public.update_fleet_monthly_check(tenant,second_saved,expected,current_date,'Fictional later inspector',failed,'Fictional later defect','Fictional new repair');
 update public.equipment_defects set status='closed',verification_result='Fictional later repair verification',verified_by='Fictional rollback verifier',verified_at=clock_timestamp() where company_id=tenant and equipment_id=vehicle;
 update public.equipment_maintenance_events set notes='Fictional unrelated metadata',updated_at='2100-01-01',fleet_released_at='2100-01-01' where id=service_id and company_id=tenant;
 if(select fleet_released_at from public.equipment_maintenance_events where id=service_id and company_id=tenant) is distinct from release_time then raise exception 'Metadata or client timestamp advanced the release';end if;
 denied:=false;begin update public.tools_register set status='active' where id=vehicle and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'A descriptive service edit released a later failed check';end if;
 select id into second_service from public.equipment_maintenance_events where company_id=tenant and equipment_id=vehicle and right(reference,13)='-'||upper(left(replace(second_saved::text,'-',''),12));
 update public.equipment_maintenance_events set status='completed',completed_date=current_date,work_performed='Fictional later repair',post_work_test_reference='QA-FLEET-LATER-TEST-261212',release_authority='Fictional rollback authority',release_status='released' where id=second_service and company_id=tenant;
 update public.tools_register set status='active' where id=vehicle and company_id=tenant;
 insert into public.equipment_maintenance_events(id,company_id,equipment_id,reference,problem_description,status,completed_date,work_performed,post_work_test_reference,release_authority,release_status,service_interval_days)
  values(schedule_service,tenant,vehicle,'QA-FLEET-SCHEDULE-261212','Fictional completed service','completed',current_date,'Fictional scheduled work','QA-FLEET-SCHEDULE-TEST','Fictional rollback authority','released',30);
 update public.equipment_maintenance_events set service_interval_days=60,service_schedule_override_reason='Fictional reviewed scheduling change' where id=schedule_service and company_id=tenant;
 if not exists(select 1 from public.fleet_service_schedule_audit where company_id=tenant and maintenance_event_id=schedule_service and changed_by=actor and previous_schedule->>'service_interval_days'='30' and new_schedule->>'service_interval_days'='60') then raise exception 'Completed service schedule evidence was not retained';end if;
 insert into public.fuel_consumption(id,company_id,record_date,fuel_type,quantity,unit,equipment_id,vehicle_equipment,created_by,notes)
  values(fuel,tenant,current_date,'diesel',10,'litres',vehicle,'Fictional rollback vehicle',actor,'No real fuel or emissions claim');
 denied:=false;begin update public.fuel_consumption set carbon_kg=25 where id=fuel and company_id=tenant;exception when raise_exception then denied:=true;end;
 if not denied or(select carbon_kg from public.fuel_consumption where id=fuel and company_id=tenant) is not null then raise exception 'Unsourced emissions estimate saved or partially changed fuel';end if;
 insert into public.events(id,company_id,event_type,event_date,event_ref,vehicle_reg,status,description,created_by)
  values(incident,tenant,'near_miss',clock_timestamp(),'QA-FLEET-INCIDENT-261212','QA-FLEET-ROLLBACK-261212','draft','Fictional rollback-only vehicle report',actor);
 if exists(select 1 from public.action_tracker where company_id=tenant and source_id=incident) then raise exception 'Draft incident created a review action';end if;
 update public.events set status='open' where id=incident and company_id=tenant;
 source_action:=md5(tenant::text||incident::text||':fleet_incident_review')::uuid;
 if not exists(select 1 from public.action_tracker where id=source_action and company_id=tenant and source_module='event' and source_type='incident' and source_id=incident and status='open') then raise exception 'Exact independent incident review action was not confirmed';end if;
 update public.events set vehicle_reg=vehicle_reg where id=incident and company_id=tenant;
 if(select count(*) from public.action_tracker where company_id=tenant and source_id=incident and source_module='event' and source_type='incident')<>1 then raise exception 'Incident retry duplicated its Action';end if;
 denied:=false;begin update public.action_tracker set status='closed' where id=source_action and company_id=tenant;exception when raise_exception then denied:=true;end;
 if not denied or(select status from public.action_tracker where id=source_action and company_id=tenant)<>'open' then raise exception 'Independent Master Action Plan closure governance was bypassed';end if;
 select to_jsonb(t) into before_vehicle from public.tools_register t where id=late_vehicle and company_id=tenant;
 select count(*) into before_count from public.tool_inspections where tool_id=late_vehicle and company_id=tenant;
 execute format('set local role %I',owner_role);
 execute $late_function$create function public.fleet_qa_late_service_261212() returns trigger language plpgsql as $$begin if new.equipment_id='cf200000-2612-4121-8121-000000000002'::uuid then return null;end if;return new;end$$;$late_function$;
 execute $late_trigger$create trigger zz_fleet_qa_late_service_261212 before insert on public.equipment_maintenance_events for each row when(new.equipment_id='cf200000-2612-4121-8121-000000000002'::uuid) execute function public.fleet_qa_late_service_261212()$late_trigger$;
 execute 'set local role authenticated';denied:=false;
 begin perform public.record_fleet_monthly_check(tenant,late_vehicle,current_date,'Fictional late failure',failed,'Fictional late defect','Repair');exception when insufficient_privilege then denied:=true;end;
 if not denied or(select to_jsonb(t) from public.tools_register t where id=late_vehicle and company_id=tenant) is distinct from before_vehicle
  or(select count(*) from public.tool_inspections where tool_id=late_vehicle and company_id=tenant)<>before_count
  or exists(select 1 from public.equipment_defects where equipment_id=late_vehicle and company_id=tenant) then raise exception 'Late failure left partial check, restriction or defect';end if;
 execute format('set local role %I',owner_role);drop trigger zz_fleet_qa_late_service_261212 on public.equipment_maintenance_events;drop function public.fleet_qa_late_service_261212();
 execute 'set local role anon';denied:=false;begin perform public.record_fleet_monthly_check(tenant,null,null,null,null,null,null);exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Anonymous named RPC execution was not denied';end if;
end $fleet_staging_rollback$;
rollback;
select jsonb_build_object('status','rollback_verified','existing_profile_or_access_changes',false,
 'remaining',jsonb_build_object(
  'vehicles',(select count(*) from public.tools_register where id in('cf100000-2612-4121-8121-000000000001','cf200000-2612-4121-8121-000000000002','cf300000-2612-4121-8121-000000000003')),
  'inspections',(select count(*) from public.tool_inspections where tool_id in('cf100000-2612-4121-8121-000000000001','cf200000-2612-4121-8121-000000000002')),
  'defects',(select count(*) from public.equipment_defects where equipment_id in('cf100000-2612-4121-8121-000000000001','cf200000-2612-4121-8121-000000000002')),
  'services',(select count(*) from public.equipment_maintenance_events where equipment_id in('cf100000-2612-4121-8121-000000000001','cf200000-2612-4121-8121-000000000002')),
  'inspection_audit',(select count(*) from public.fleet_inspection_edit_audit where before_record->>'tool_id' in('cf100000-2612-4121-8121-000000000001','cf200000-2612-4121-8121-000000000002')),
  'schedule_audit',(select count(*) from public.fleet_service_schedule_audit where maintenance_event_id='cf400000-2612-4121-8121-000000000004'),
  'fuel',(select count(*) from public.fuel_consumption where id='cf500000-2612-4121-8121-000000000005'),
  'incidents',(select count(*) from public.events where id='cf600000-2612-4121-8121-000000000006'),
  'actions',(select count(*) from public.action_tracker where source_id='cf600000-2612-4121-8121-000000000006')),
 'fixture_function_absent',to_regprocedure('public.fleet_qa_late_service_261212()') is null,
 'fixture_trigger_absent',not exists(select 1 from pg_trigger where tgrelid='public.equipment_maintenance_events'::regclass and tgname='zz_fleet_qa_late_service_261212'),
 'assertions',jsonb_build_array('authenticated exact7/8RPC and audit readback','PT409 stale rollback and all-state restrictions','release INSERT evidence, stable identity, authoritative time and later failure','completed-service schedule audit','fuel provenance and exact incident Action/draft/deduplication','independent MAP closure and late atomic failure','anonymous execution denied; all fixtures rolled back')) as fleet_review_staging_rollback_verification;
