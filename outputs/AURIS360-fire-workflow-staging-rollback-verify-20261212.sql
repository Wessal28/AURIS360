-- STAGING ONLY. Execute this entire batch after the reviewed Fire setup.
-- Uses exactly one existing active eligible profile in AURIS360 Staging Test.
-- No auth helper, profile, role membership, grant, policy or existing record is changed.
-- Every fictional Fire/Action row and fixture-only late-failure trigger is rolled back.
begin;
set local lock_timeout='10s';
set local statement_timeout='30s';
do $fire_staging_rollback$
declare
  owner_role text:=current_user;companies uuid[];actors uuid[];tenant uuid;actor uuid;event_id uuid;linked_action uuid;
  equipment_before jsonb;equipment_after jsonb;events_before bigint;events_after bigint;denied boolean;failure_message text;
  fixture_certificate constant uuid:='f1000000-2612-4121-8121-000000000001';
  fixture_equipment constant uuid:='f2000000-2612-4121-8121-000000000002';
  fixture_inspection constant uuid:='f3000000-2612-4121-8121-000000000003';
  fixture_finding constant uuid:='f4000000-2612-4121-8121-000000000004';
  fixture_adoption constant uuid:='f5000000-2612-4121-8121-000000000005';
  fixture_nonaction constant uuid:='f6000000-2612-4121-8121-000000000006';
  requirement record;
begin
  select array_agg(id order by id) into companies from public.companies where name='AURIS360 Staging Test';
  if cardinality(companies) is distinct from 1 then raise exception 'Exactly one dedicated AURIS360 Staging Test tenant is required';end if;
  tenant:=companies[1];
  select array_agg(id order by id) into actors from public.profiles where company_id=tenant and status='active'
    and role in('sephs_admin','admin','manager','hse_manager','site_manager');
  if cardinality(actors) is distinct from 1 then raise exception 'Exactly one pre-existing active eligible Fire staging manager is required; no identity was changed';end if;
  actor:=actors[1];
  if exists(select 1 from public.fire_certificates where id=fixture_certificate)
    or exists(select 1 from public.fire_equipment where id=fixture_equipment)
    or exists(select 1 from public.fire_inspections where id=fixture_inspection)
    or exists(select 1 from public.fire_inspection_findings where id in(fixture_finding,fixture_adoption,fixture_nonaction))
    or exists(select 1 from public.fire_equipment_services where equipment_id=fixture_equipment)
    or exists(select 1 from public.action_tracker where source_id=fixture_inspection)
    or to_regprocedure('public.fire_qa_service_late_261212()') is not null
    or exists(select 1 from pg_trigger where tgrelid='public.fire_equipment'::regclass and tgname='zz_fire_qa_service_late_261212') then
    raise exception 'A Fire verification fixture identity already exists; no existing row or trigger was touched';
  end if;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  if current_user<>'authenticated' or auth.uid() is distinct from actor or auth.role() is distinct from 'authenticated' then
    raise exception 'The existing Supabase caller identity could not be established';
  end if;
  for requirement in select * from(values ('fire','view'),('fire','create'),('fire','edit'),
    ('fire.certs','view'),('fire.certs','create'),('fire.equipment','view'),('fire.equipment','create'),('fire.equipment','edit'),
    ('fire.inspections','view'),('fire.inspections','create'),('fire.inspections','edit'),('actions','view'),('actions','create')) required(module_key,operation) loop
    if not coalesce(public.user_access_allowed(requirement.module_key,requirement.operation),false) then
      raise exception 'The pre-existing staging identity lacks required Fire verification access; no permission was changed';
    end if;
  end loop;
  insert into public.fire_certificates(id,company_id,cert_number,premises_name,expiry_date,status,created_by)
    values(fixture_certificate,tenant,'QA-FIRE-ROLLBACK-261212','Fictional rollback-only Fire premises',current_date+30,'valid',actor);
  insert into public.fire_equipment(id,company_id,certificate_id,equipment_type,location,status)
    values(fixture_equipment,tenant,fixture_certificate,'extinguisher','Fictional rollback-only room','requires_service');
  insert into public.fire_inspections(id,company_id,certificate_id,inspection_date,status,created_by)
    values(fixture_inspection,tenant,fixture_certificate,current_date,'open',actor);
  if (select overall_result from public.fire_inspections where id=fixture_inspection and company_id=tenant) is distinct from 'pending' then
    raise exception 'A new inspection did not retain its explicit pending decision';
  end if;
  event_id:=public.record_fire_equipment_service(tenant,fixture_equipment,current_date,current_date+30,'Fictional rollback-only provider','passed','No real service or physical equipment decision');
  if event_id is null or not exists(select 1 from public.fire_equipment_services where id=event_id and company_id=tenant
    and equipment_id=fixture_equipment and service_date=current_date and next_due_date=current_date+30
    and result='passed' and recorded_by=actor)
    or not exists(select 1 from public.fire_equipment where id=fixture_equipment and company_id=tenant
      and last_service_date=current_date and next_service_date=current_date+30 and status='operational') then
    raise exception 'The exact service event and equipment transaction were not confirmed through authenticated RLS';
  end if;
  select to_jsonb(e) into equipment_before from public.fire_equipment e where id=fixture_equipment and company_id=tenant;
  select count(*) into events_before from public.fire_equipment_services where equipment_id=fixture_equipment and company_id=tenant;
  denied:=false;
  begin
    perform public.record_fire_equipment_service(tenant,fixture_equipment,current_date,current_date,'Fictional invalid provider','passed',null);
  exception when sqlstate '22023' then denied:=true;
  end;
  if not denied then raise exception 'An invalid Fire service request was not rejected with exact22023';end if;
  denied:=false;
  begin
    delete from public.fire_equipment_services where id=event_id and company_id=tenant;
  exception when insufficient_privilege then denied:=true;
  end;
  if not denied then raise exception 'Authenticated callers unexpectedly rewrote immutable Fire service history';end if;
  -- The trigger is fixture-specific, transaction-local and never survives ROLLBACK.
  execute format('set local role %I',owner_role);
  execute $late_function$create function public.fire_qa_service_late_261212() returns trigger
    language plpgsql as $$begin if new.id='f2000000-2612-4121-8121-000000000002'::uuid then return null;end if;return new;end$$;$late_function$;
  execute $late_trigger$create trigger zz_fire_qa_service_late_261212 before update on public.fire_equipment
    for each row when(old.id='f2000000-2612-4121-8121-000000000002'::uuid) execute function public.fire_qa_service_late_261212()$late_trigger$;
  execute 'set local role authenticated';
  denied:=false;
  begin
    perform public.record_fire_equipment_service(tenant,fixture_equipment,current_date,current_date+60,'Fictional late failure','failed',null);
  exception when sqlstate 'PT409' then denied:=true;
  end;
  if not denied then raise exception 'Late service failure was not rejected with exactPT409';end if;
  select to_jsonb(e) into equipment_after from public.fire_equipment e where id=fixture_equipment and company_id=tenant;
  select count(*) into events_after from public.fire_equipment_services where equipment_id=fixture_equipment and company_id=tenant;
  if equipment_after is distinct from equipment_before or events_after is distinct from events_before then
    raise exception 'Late Fire service failure did not roll back its audit event and equipment update together';
  end if;
  execute format('set local role %I',owner_role);
  drop trigger zz_fire_qa_service_late_261212 on public.fire_equipment;
  drop function public.fire_qa_service_late_261212();
  execute 'set local role authenticated';
  insert into public.fire_inspection_findings(id,company_id,inspection_id,finding,severity,action_required,due_date,status)
    values(fixture_finding,tenant,fixture_inspection,'Fictional rollback-only Fire finding','major','Fictional follow-up only',current_date+7,'open')
    returning action_id into linked_action;
  if linked_action is null or not exists(select 1 from public.action_tracker where id=linked_action and company_id=tenant
    and source_module='inspection' and source_type='inspection' and source_id=fixture_inspection and status='open' and created_by=actor)
    or (select count(*) from public.action_tracker where company_id=tenant and source_module='inspection'
      and source_type='inspection' and source_id=fixture_inspection)<>1 then
    raise exception 'A new finding did not return one exact independently open Action';
  end if;
  denied:=false;
  begin
    insert into public.fire_inspection_findings(id,company_id,inspection_id,finding,action_required,action_id)
      values(fixture_adoption,tenant,fixture_inspection,'Fictional forbidden adoption','Fictional follow-up',linked_action);
  exception when sqlstate '22023' then denied:=true;
  end;
  if not denied then raise exception 'Supplied Action adoption was not rejected with exact22023';end if;
  update public.fire_inspection_findings set status='closed' where id=fixture_finding and company_id=tenant;
  if (select status from public.action_tracker where id=linked_action and company_id=tenant) is distinct from 'open' then
    raise exception 'Finding closure incorrectly changed its independent Master Action decision';
  end if;
  denied:=false;
  begin
    update public.action_tracker set status='closed' where id=linked_action and company_id=tenant;
  exception when raise_exception then
    get stacked diagnostics failure_message=message_text;
    if position('Submit the action for closure' in failure_message)<>1 then raise;end if;
    denied:=true;
  end;
  if not denied then raise exception 'Existing Master Action closure approval guard was not enforced';end if;
  insert into public.fire_inspection_findings(id,company_id,inspection_id,finding,action_required,status)
    values(fixture_nonaction,tenant,fixture_inspection,'Fictional finding without Action','', 'open');
  if (select action_id from public.fire_inspection_findings where id=fixture_nonaction and company_id=tenant) is not null then
    raise exception 'A blank follow-up inferred a new Action';
  end if;
  execute 'set local role anon';
  denied:=false;
  begin
    perform public.record_fire_equipment_service(tenant,fixture_equipment,current_date,current_date+30,'Fictional anonymous request','passed',null);
  exception when insufficient_privilege then denied:=true;
  end;
  if not denied then raise exception 'Anonymous Fire service RPC execution was not denied';end if;
end $fire_staging_rollback$;
rollback;
-- Reached only after the assertion batch completed; all data/DDL/role/JWT changes are rolled back.
select jsonb_build_object(
 'status','rollback_verified','existing_profile_or_access_changes',false,
 'fixture_equipment_id','f2000000-2612-4121-8121-000000000002',
 'remaining',jsonb_build_object(
   'certificates',(select count(*) from public.fire_certificates where id='f1000000-2612-4121-8121-000000000001'),
   'equipment',(select count(*) from public.fire_equipment where id='f2000000-2612-4121-8121-000000000002'),
   'inspections',(select count(*) from public.fire_inspections where id='f3000000-2612-4121-8121-000000000003'),
   'findings',(select count(*) from public.fire_inspection_findings where id in('f4000000-2612-4121-8121-000000000004','f5000000-2612-4121-8121-000000000005','f6000000-2612-4121-8121-000000000006')),
   'service_events',(select count(*) from public.fire_equipment_services where equipment_id='f2000000-2612-4121-8121-000000000002'),
   'actions',(select count(*) from public.action_tracker where source_id='f3000000-2612-4121-8121-000000000003')),
 'fixture_function_absent',to_regprocedure('public.fire_qa_service_late_261212()') is null,
 'fixture_trigger_absent',not exists(select 1 from pg_trigger where tgrelid='public.fire_equipment'::regclass and tgname='zz_fire_qa_service_late_261212'),
 'assertions',jsonb_build_array('Exact authenticated service event/equipment readback','Invalid22023 and latePT409 rollback',
   'Immutable audit history','Exact finding Action identity and forbidden adoption','Independent Master Action closure approval',
   'Blank follow-up creates no Action','Anonymous service denial')
) as fire_workflow_staging_rollback;
