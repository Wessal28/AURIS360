-- Fictional local CI fixtures only. All identities, rows and temporary helpers roll back.
-- Live acceptance uses the separately reviewed existing-manager staging transaction.
begin;
-- The disposable vanilla CI bootstrap intentionally supplies a NULL UID stub.
create or replace function auth.uid() returns uuid language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$;
grant usage on schema public,auth to authenticated;
grant select on public.profiles to authenticated;
grant select,insert,update,delete on public.tools_register,public.tool_inspections,public.equipment_defects,public.equipment_maintenance_events,public.fuel_consumption,public.events,public.action_tracker to authenticated;
insert into auth.users(id) values('f2610000-0000-4000-8000-000000000001'),('f2610000-0000-4000-8000-000000000002');
insert into public.companies(id,name) values('f2610000-0000-4000-8000-000000000010','Fictional Fleet A'),('f2610000-0000-4000-8000-000000000020','Fictional Fleet B');
insert into public.profiles(id,company_id,full_name,role,status) values
 ('f2610000-0000-4000-8000-000000000001','f2610000-0000-4000-8000-000000000010','Fictional Fleet administrator','admin','active'),
 ('f2610000-0000-4000-8000-000000000002','f2610000-0000-4000-8000-000000000020','Foreign fictional administrator','admin','active');
select set_config('request.jwt.claim.sub','f2610000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claim.role','authenticated',true);
insert into public.tools_register(id,company_id,category,name,is_vehicle,registration_number,status) values
 ('f2610000-0000-4000-8000-000000000101','f2610000-0000-4000-8000-000000000010','vehicle','Fictional review vehicle',true,'FICTIONAL-A-101','active'),
 ('f2610000-0000-4000-8000-000000000102','f2610000-0000-4000-8000-000000000010','vehicle','Late rollback vehicle',true,'FICTIONAL-A-102','active'),
 ('f2610000-0000-4000-8000-000000000104','f2610000-0000-4000-8000-000000000010','hand_tool','Unrelated ordinary Tool',false,null,'active'),
 ('f2610000-0000-4000-8000-000000000105','f2610000-0000-4000-8000-000000000010','vehicle','Known edit failure with missing historical creation',true,'FICTIONAL-A-105','active'),
 ('f2610000-0000-4000-8000-000000000103','f2610000-0000-4000-8000-000000000020','vehicle','Foreign review vehicle',true,'FICTIONAL-B-103','active');
set local role authenticated;

do $checks$
declare
 company constant uuid:='f2610000-0000-4000-8000-000000000010';
 vehicle constant uuid:='f2610000-0000-4000-8000-000000000101';
 passed constant jsonb:='[{"item":"Brakes","result":"ok","note":""},{"item":"Attachment","result":"na","note":"Not fitted"}]';
 failed constant jsonb:='[{"item":"Brakes","result":"fail","note":"Fictional defect"}]';
 first_id uuid;next_id uuid;service_id uuid;new_release uuid;expected jsonb;before_history bigint;
 rejected boolean;code text;release_time timestamptz;metadata_time timestamptz;
begin
 first_id:=public.record_fleet_monthly_check(company,vehicle,'2026-12-01','Fictional inspector',passed,null,null);
 select to_jsonb(i) into expected from public.tool_inspections i where id=first_id and company_id=company and tool_id=vehicle;
 if first_id is null or expected->>'overall_result'<>'pass' or expected->>'next_inspection_date'<>'2026-12-31'
   or expected->>'notes'<>'Fleet monthly check' then raise exception 'Exact seven-argument monthly save did not persist';end if;
 perform public.update_fleet_monthly_check(company,first_id,expected,'2026-12-02',' Fictional inspector ',failed,'Fictional defect','Repair before use');
 if not exists(select 1 from public.tool_inspections where id=first_id and overall_result='fail' and fleet_edit_revision=1 and inspected_by_name='Fictional inspector')
   or (select status from public.tools_register where id=vehicle)<>'out_of_service'
   or (select count(*) from public.equipment_defects where company_id=company and equipment_id=vehicle)<>1
   or (select count(*) from public.equipment_maintenance_events where company_id=company and equipment_id=vehicle)<>1
   or not exists(select 1 from public.fleet_inspection_edit_audit where company_id=company and inspection_id=first_id and before_record->>'overall_result'='pass' and after_record->>'overall_result'='fail') then
   raise exception 'Exact edit, failure restriction, repair links or immutable history did not persist';end if;
 select count(*) into before_history from public.fleet_inspection_edit_audit where inspection_id=first_id;
 rejected:=false;begin
  perform public.update_fleet_monthly_check(company,first_id,expected,'2026-12-02','Fictional inspector',failed,'Fictional defect','Repair before use');
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='PT409';end;
 if not rejected or (select count(*) from public.fleet_inspection_edit_audit where inspection_id=first_id)<>before_history then raise exception 'Stale CAS was not an atomic PT409 conflict';end if;

 -- Every lifecycle route into active must retain independent restrictions.
 update public.tools_register set status='under_maintenance' where id=vehicle;
 rejected:=false;begin update public.tools_register set status='active' where id=vehicle;
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='22023';end;
 if not rejected then raise exception 'An intermediate lifecycle state bypassed unresolved defects';end if;
 update public.equipment_defects set status='closed' where company_id=company and equipment_id=vehicle;
 rejected:=false;begin update public.tools_register set status='active' where id=vehicle;
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='22023';end;
 if not rejected then raise exception 'Closing a defect alone released the failed inspection';end if;
 rejected:=false;begin
  insert into public.equipment_maintenance_events(company_id,equipment_id,reference,problem_description,status,release_status)
  values(company,vehicle,'FICTIONAL-INCOMPLETE-RELEASE','Incomplete evidence','requested','released');
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='22023';end;
 if not rejected then raise exception 'INSERT bypassed the release evidence guard';end if;
 select id into service_id from public.equipment_maintenance_events where company_id=company and equipment_id=vehicle;
 update public.equipment_maintenance_events set status='completed',completed_date='2026-12-03',work_performed='Fictional repair',
  post_work_test_reference='FICTIONAL-TEST',release_authority='Fictional authority',release_status='released',fleet_released_at='2100-01-01' where id=service_id;
 select fleet_released_at into release_time from public.equipment_maintenance_events where id=service_id;
 if release_time is null or release_time>clock_timestamp() then raise exception 'Release timestamp was not derived by the server';end if;
 update public.tools_register set status='active' where id=vehicle;
 next_id:=public.record_fleet_monthly_check(company,vehicle,'2026-12-04','Fictional inspector',failed,'Later fictional defect','Restrict again');
 -- PostgreSQL now() is transaction-stable; model the next HTTP transaction's later creation time.
 update public.tool_inspections set created_at=clock_timestamp() where id=next_id;
 update public.equipment_defects set status='closed' where company_id=company and equipment_id=vehicle;
 update public.equipment_maintenance_events set notes='Unrelated later note',updated_at='2100-01-01',fleet_released_at='2100-01-01' where id=service_id;
 select fleet_released_at into metadata_time from public.equipment_maintenance_events where id=service_id;
 if metadata_time is distinct from release_time then raise exception 'Metadata or client timestamp forged a later release';end if;
 rejected:=false;begin update public.tools_register set status='active' where id=vehicle;
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='22023';end;
 if not rejected then raise exception 'A metadata-only edit released a later failed inspection';end if;
 -- A later pass remains separate from the earlier failure/release history.
 perform public.record_fleet_monthly_check(company,vehicle,'2026-12-05','Fictional inspector',passed,null,null);
 if (select status from public.tools_register where id=vehicle)<>'out_of_service' then raise exception 'A pass reactivated the vehicle';end if;
 insert into public.equipment_maintenance_events(company_id,equipment_id,reference,problem_description,status,completed_date,work_performed,post_work_test_reference,release_authority,release_status)
 values(company,vehicle,'FICTIONAL-INSERT-RELEASE','Evidence-backed new release','completed','2026-12-06','Fictional new repair','FICTIONAL-NEW-TEST','Fictional authority','released') returning id into new_release;
 if not exists(select 1 from public.equipment_maintenance_events where id=new_release and fleet_released_at>release_time) then raise exception 'Fresh INSERT release was not recorded';end if;
 update public.tools_register set status='active' where id=vehicle;
end $checks$;

do $service_identity$
declare service_id uuid;target uuid;rejected boolean;code text;
begin
 select id into service_id from public.equipment_maintenance_events where company_id='f2610000-0000-4000-8000-000000000010' and equipment_id='f2610000-0000-4000-8000-000000000101' limit 1;
 foreach target in array array['f2610000-0000-4000-8000-000000000104'::uuid,'f2610000-0000-4000-8000-000000000103'::uuid] loop
  rejected:=false;begin update public.equipment_maintenance_events set equipment_id=target,release_status='pending' where id=service_id;
  exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='22023';end;
  if not rejected then raise exception 'An old Fleet service retargeted to ordinary/foreign equipment';end if;
 end loop;
end $service_identity$;

-- A finite authoritative pass-to-fail audit can establish an otherwise unknown failure time.
do $known_audit_time$
declare company constant uuid:='f2610000-0000-4000-8000-000000000010';vehicle constant uuid:='f2610000-0000-4000-8000-000000000105';saved_inspection uuid;expected jsonb;
begin
 saved_inspection:=public.record_fleet_monthly_check(company,vehicle,'2026-12-01','Fictional inspector','[{"item":"Brakes","result":"ok"}]',null,null);
 update public.tool_inspections set created_at=null where id=saved_inspection;
 select to_jsonb(i) into expected from public.tool_inspections i where id=saved_inspection;
 perform public.update_fleet_monthly_check(company,saved_inspection,expected,'2026-12-02','Fictional inspector','[{"item":"Brakes","result":"fail","note":"Fictional defect"}]','Fictional defect','Repair');
 if not exists(select 1 from public.fleet_inspection_edit_audit where inspection_id=saved_inspection and company_id=company and before_record->>'overall_result'='pass' and after_record->>'overall_result'='fail' and isfinite(changed_at)) then raise exception 'Finite failure edit evidence was not recorded';end if;
 update public.equipment_defects set status='closed' where company_id=company and equipment_id=vehicle;
 update public.equipment_maintenance_events set status='completed',completed_date='2026-12-03',work_performed='Fictional repair',post_work_test_reference='FICTIONAL-NULL-CREATED-TEST',release_authority='Fictional authority',release_status='released' where company_id=company and equipment_id=vehicle;
 update public.tools_register set status='under_maintenance' where id=vehicle;
 update public.tools_register set status='active' where id=vehicle;
 if (select status from public.tools_register where id=vehicle)<>'active' then raise exception 'A finite edit audit and later release did not establish clearance';end if;
end $known_audit_time$;

-- Fuel estimates require their own provenance; ordinary fuel records need none.
do $fuel$
declare fuel_id uuid;rejected boolean:=false;code text;
begin
 insert into public.fuel_consumption(company_id,record_date,fuel_type,quantity,unit,equipment_id,vehicle_equipment)
 values('f2610000-0000-4000-8000-000000000010','2026-12-01','diesel',10,'litres','f2610000-0000-4000-8000-000000000101','Fictional vehicle') returning id into fuel_id;
 begin update public.fuel_consumption set carbon_kg=25 where id=fuel_id;
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='P0001';end;
 if not rejected or (select carbon_kg from public.fuel_consumption where id=fuel_id) is not null then raise exception 'Unsourced estimate was accepted or partially saved';end if;
 update public.fuel_consumption set carbon_kg=25,factor_value=2.5,factor_unit='kg CO2e/litres',factor_source='Fictional local test source',factor_version='Test only',factor_source_url='https://example.test/factor',factor_scope='Fictional fixture',factor_confirmed=true where id=fuel_id;
 rejected:=false;begin update public.fuel_consumption set equipment_id='f2610000-0000-4000-8000-000000000103' where id=fuel_id;
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='P0001';end;
 if not rejected then raise exception 'Foreign equipment fuel link was accepted';end if;
end $fuel$;

do $incident$
declare event_id uuid;action_id uuid;before_checks bigint;rejected boolean;code text;
begin
 select count(*) into before_checks from public.tool_inspections where company_id='f2610000-0000-4000-8000-000000000010';
 insert into public.events(company_id,event_type,event_date,event_ref,vehicle_reg,description,created_by)
 values('f2610000-0000-4000-8000-000000000010','near_miss','2026-12-01','FICTIONAL-FLEET-INCIDENT','FICTIONAL-A-101','Fictional linked road incident',auth.uid()) returning id into event_id;
 select id into action_id from public.action_tracker where company_id='f2610000-0000-4000-8000-000000000010' and source_module='event' and source_type='incident' and source_id=event_id and id=md5('f2610000-0000-4000-8000-000000000010'||event_id::text||':fleet_incident_review')::uuid and status='open';
 if action_id is null then raise exception 'Exact incident source action was not created';end if;
 update public.events set vehicle_reg=vehicle_reg where id=event_id;
 if (select count(*) from public.action_tracker where company_id='f2610000-0000-4000-8000-000000000010' and source_module='event' and source_type='incident' and source_id=event_id)<>1
  or (select count(*) from public.tool_inspections where company_id='f2610000-0000-4000-8000-000000000010')<>before_checks then raise exception 'Incident retry duplicated an action or fabricated an inspection';end if;
 rejected:=false;begin update public.action_tracker set status='closed' where id=action_id;
 exception when others then rejected:=true;end;
 if not rejected or (select status from public.action_tracker where id=action_id)<>'open' then raise exception 'Independent Action closure governance was bypassed';end if;
end $incident$;
reset role;

-- One suppressed late mutation must roll the entire save back.
create function public.fixture_fleet_review_skip_service() returns trigger language plpgsql as $$begin return null;end$$;
create trigger zz_fixture_fleet_review_skip_service before insert on public.equipment_maintenance_events for each row execute function public.fixture_fleet_review_skip_service();
set local role authenticated;
do $late$
declare before_count bigint;before_vehicle jsonb;rejected boolean:=false;
begin
 select count(*) into before_count from public.tool_inspections where tool_id='f2610000-0000-4000-8000-000000000102';
 select to_jsonb(t) into before_vehicle from public.tools_register t where id='f2610000-0000-4000-8000-000000000102';
 begin perform public.record_fleet_monthly_check('f2610000-0000-4000-8000-000000000010','f2610000-0000-4000-8000-000000000102','2026-12-01','Fictional inspector','[{"item":"Brakes","result":"fail","note":"Fictional"}]','Fictional','Repair');
 exception when others then rejected:=true;end;
 if not rejected or (select count(*) from public.tool_inspections where tool_id='f2610000-0000-4000-8000-000000000102')<>before_count
  or (select to_jsonb(t) from public.tools_register t where id='f2610000-0000-4000-8000-000000000102') is distinct from before_vehicle
  or exists(select 1 from public.equipment_defects where equipment_id='f2610000-0000-4000-8000-000000000102') then raise exception 'A suppressed late service left partial records';end if;
end $late$;
reset role;
drop trigger zz_fixture_fleet_review_skip_service on public.equipment_maintenance_events;
drop function public.fixture_fleet_review_skip_service();

select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true);
update public.profiles set permissions='{"access_v1":{"fleet":{"edit":false},"tools":{"create":false},"actions":{"create":false}}}' where id='f2610000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub','f2610000-0000-4000-8000-000000000001',true),set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;
do $denial$
declare rejected boolean:=false;code text;
begin
 begin perform public.record_fleet_monthly_check('f2610000-0000-4000-8000-000000000010','f2610000-0000-4000-8000-000000000102','2026-12-01','Fictional inspector','[{"item":"Brakes","result":"ok"}]',null,null);
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='42501';end;
 if not rejected then raise exception 'Underlying Tools create denial was bypassed';end if;
 rejected:=false;begin insert into public.events(company_id,event_type,event_ref,vehicle_reg) values('f2610000-0000-4000-8000-000000000010','near_miss','FICTIONAL-DENIED-INCIDENT','FICTIONAL-A-101');
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='42501';end;
 if not rejected or exists(select 1 from public.events where event_ref='FICTIONAL-DENIED-INCIDENT') then raise exception 'Denied Action creation left an incident without its required review';end if;
 rejected:=false;begin perform public.record_fleet_monthly_check('f2610000-0000-4000-8000-000000000020','f2610000-0000-4000-8000-000000000103','2026-12-01','Fictional inspector','[{"item":"Brakes","result":"ok"}]',null,null);
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='42501';end;
 if not rejected then raise exception 'Foreign tenant save was accepted';end if;
end $denial$;
reset role;

-- Reporting an incident is independent of a reporter's Fleet creation/view rights.
select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true);
update public.profiles set role='employee',permissions='{"access_v1":{"fleet":{"view":false,"create":false,"edit":false},"tools":{"view":false,"create":false,"edit":false},"events":{"view":true,"create":true,"edit":true},"actions":{"view":true,"create":true}}}' where id='f2610000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub','f2610000-0000-4000-8000-000000000001',true),set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;
do $frontline$
declare event_id uuid;before_count bigint;
begin
 insert into public.events(company_id,event_type,event_ref,vehicle_reg,status) values('f2610000-0000-4000-8000-000000000010','near_miss','FICTIONAL-FRONTLINE','FICTIONAL-A-101','draft') returning id into event_id;
 if exists(select 1 from public.action_tracker where source_id=event_id) then raise exception 'Draft incident created a Fleet review action';end if;
 update public.events set status='open' where id=event_id;
 if not exists(select 1 from public.action_tracker where id=md5('f2610000-0000-4000-8000-000000000010'||event_id::text||':fleet_incident_review')::uuid and company_id='f2610000-0000-4000-8000-000000000010' and source_module='event' and source_type='incident' and source_id=event_id and status='open') then raise exception 'Authorised frontline incident reporting required unrelated Fleet access';end if;
end $frontline$;
reset role;
set local role anon;
do $anon$ declare rejected boolean:=false;code text;begin
 begin perform public.record_fleet_monthly_check(null,null,null,null,null,null,null);
 exception when others then get stacked diagnostics code=returned_sqlstate;rejected:=code='42501';end;
 if not rejected then raise exception 'Anonymous monthly save execution was allowed';end if;
end $anon$;
reset role;
rollback;
