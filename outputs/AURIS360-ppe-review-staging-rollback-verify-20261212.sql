-- STAGING ONLY: execute the entire batch after the reviewed PPE repair.
-- One existing active manager in the dedicated tenant; no identity/access changes.
-- Every fictional row and fixture-specific late-failure trigger is rolled back.
begin;
set local lock_timeout='10s';
set local statement_timeout='30s';
do $ppe_staging_rollback$
declare
  owner_role text:=current_user;tenants uuid[];actors uuid[];tenant uuid;actor uuid;decision_role text;
  receipt jsonb;item_before jsonb;item_after jsonb;events_before bigint;denied boolean;requirement record;
  fixture_item constant uuid:='ce100000-2612-4121-8121-000000000001';
  fixture_return constant uuid:='ce200000-2612-4121-8121-000000000002';
  fixture_failed constant uuid:='ce300000-2612-4121-8121-000000000003';
  fixture_inspection constant uuid:='ce400000-2612-4121-8121-000000000004';
  fixture_replacement constant uuid:='ce500000-2612-4121-8121-000000000005';
  fixture_new_issue constant uuid:='ce600000-2612-4121-8121-000000000006';
begin
  select array_agg(id order by id) into tenants from public.companies where name='AURIS360 Staging Test';
  if cardinality(tenants) is distinct from 1 then raise exception 'Exactly one dedicated AURIS360 Staging Test tenant is required';end if;
  tenant:=tenants[1];
  select array_agg(id order by id) into actors from public.profiles where company_id=tenant and status='active' and role in('sephs_admin','admin','manager','hse_manager','site_manager');
  if cardinality(actors) is distinct from 1 then raise exception 'Exactly one pre-existing active eligible PPE staging manager is required; no identity was changed';end if;
  actor:=actors[1];select role into decision_role from public.profiles where id=actor;
  if decision_role not in('sephs_admin','admin','hse_manager') then raise exception 'The existing staging manager must already hold canonical replacement approval authority';end if;
  if exists(select 1 from public.ppe_catalogue where id=fixture_item)
    or exists(select 1 from public.ppe_issuance where id in(fixture_return,fixture_failed,fixture_new_issue))
    or exists(select 1 from public.ppe_inspections where id=fixture_inspection)
    or exists(select 1 from public.ppe_replacements where id=fixture_replacement)
    or exists(select 1 from public.ppe_stock_movements where ppe_id=fixture_item)
    or to_regprocedure('public.ppe_qa_ledger_late_261212()') is not null
    or exists(select 1 from pg_trigger where tgrelid='public.ppe_stock_movements'::regclass and tgname='zz_ppe_qa_ledger_late_261212') then
    raise exception 'A PPE verification fixture identity already exists; no existing record or trigger was touched';end if;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  if current_user<>'authenticated' or auth.uid() is distinct from actor or auth.role() is distinct from 'authenticated' then raise exception 'Existing Supabase caller identity could not be established';end if;
  for requirement in select * from(values('ppe','view'),('ppe','create'),('ppe','edit'),
    ('ppe.issuance','view'),('ppe.issuance','create'),('ppe.issuance','edit'),
    ('ppe.inspections','view'),('ppe.inspections','create'),('ppe.inspections','edit'),
    ('ppe.replacements','view'),('ppe.replacements','create'),('ppe.replacements','edit')) required(module_key,operation) loop
    if not coalesce(public.user_access_allowed(requirement.module_key,requirement.operation),false) then raise exception 'Existing staging profile lacks required PPE access; no permission was changed';end if;
  end loop;
  insert into public.ppe_catalogue(id,company_id,ppe_code,name,category,quantity_total,quantity_available,quantity_issued,quantity_condemned,created_by,notes)
    values(fixture_item,tenant,'QA-PPE-ROLLBACK-261212','Fictional rollback-only PPE','head',12,12,0,0,actor,'No physical PPE or real stock decision');
  if(select count(*) from public.ppe_stock_movements where ppe_id=fixture_item and company_id=tenant and movement_type='opening' and recorded_by=actor)<>1 then raise exception 'New catalogue did not create one exact opening event';end if;
  receipt:=public.record_ppe_stock_movement(tenant,fixture_item,'receipt',3,'Fictional rollback-only receipt','QA-ROLLBACK-ONLY');
  if receipt->>'movement_id' is null or receipt->>'available'<>'15' or receipt->>'total'<>'15'
    or not exists(select 1 from public.ppe_stock_movements where id=(receipt->>'movement_id')::uuid and company_id=tenant and ppe_id=fixture_item
      and movement_type='receipt' and quantity_delta=3 and available_before=12 and available_after=15 and total_before=12 and total_after=15 and recorded_by=actor)
    or not exists(select 1 from public.ppe_catalogue where id=fixture_item and company_id=tenant and quantity_available=15 and quantity_total=15) then raise exception 'Exact stock receipt/event/catalogue readback failed through authenticated RLS';end if;
  receipt:=public.record_ppe_stock_movement(tenant,fixture_item,'adjustment',-1,'Fictional rollback-only signed adjustment',null);
  if receipt->>'available'<>'14' or receipt->>'total'<>'14' then raise exception 'Signed adjustment did not return exact balances';end if;
  select to_jsonb(c) into item_before from public.ppe_catalogue c where id=fixture_item and company_id=tenant;
  select count(*) into events_before from public.ppe_stock_movements where ppe_id=fixture_item and company_id=tenant;
  denied:=false;begin perform public.record_ppe_stock_movement(tenant,fixture_item,'adjustment',-100000,'Fictional insufficient stock',null);exception when sqlstate '22023' then denied:=true;end;
  if not denied then raise exception 'Negative stock was not denied with exact22023';end if;
  denied:=false;begin update public.ppe_catalogue set quantity_available=999 where id=fixture_item and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
  if not denied then raise exception 'Direct balance editing was not denied';end if;
  denied:=false;begin delete from public.ppe_stock_movements where ppe_id=fixture_item and company_id=tenant;exception when insufficient_privilege then denied:=true;end;
  if not denied then raise exception 'Authenticated immutable ledger deletion was not denied';end if;
  execute format('set local role %I',owner_role);
  execute $late_function$create function public.ppe_qa_ledger_late_261212() returns trigger language plpgsql
    as $$begin if new.ppe_id='ce100000-2612-4121-8121-000000000001'::uuid then return null;end if;return new;end$$;$late_function$;
  execute $late_trigger$create trigger zz_ppe_qa_ledger_late_261212 before insert on public.ppe_stock_movements
    for each row when(new.ppe_id='ce100000-2612-4121-8121-000000000001'::uuid) execute function public.ppe_qa_ledger_late_261212()$late_trigger$;
  execute 'set local role authenticated';
  denied:=false;begin perform public.record_ppe_stock_movement(tenant,fixture_item,'receipt',2,'Fictional late ledger failure',null);exception when sqlstate 'PT409' then denied:=true;end;
  if not denied then raise exception 'Late missing ledger confirmation was not denied with exactPT409';end if;
  select to_jsonb(c) into item_after from public.ppe_catalogue c where id=fixture_item and company_id=tenant;
  if item_after is distinct from item_before or(select count(*) from public.ppe_stock_movements where ppe_id=fixture_item and company_id=tenant) is distinct from events_before then raise exception 'Late failure did not roll back balance, timestamp and ledger atomically';end if;
  execute format('set local role %I',owner_role);drop trigger zz_ppe_qa_ledger_late_261212 on public.ppe_stock_movements;drop function public.ppe_qa_ledger_late_261212();execute 'set local role authenticated';
  insert into public.ppe_issuance(id,company_id,ppe_id,ppe_name,employee_name,issued_date,quantity,created_by)
    values(fixture_return,tenant,fixture_item,'Fictional rollback-only PPE','Fictional rollback employee',current_date,2,actor);
  if not exists(select 1 from public.ppe_catalogue where id=fixture_item and company_id=tenant and quantity_available=12 and quantity_issued=2) then raise exception 'Exact issuance stock decrement was not confirmed';end if;
  update public.ppe_issuance set returned=true,status='returned',return_condition='good',return_date=current_date where id=fixture_return and company_id=tenant;
  update public.ppe_issuance set notes='Fictional repeated return metadata' where id=fixture_return and company_id=tenant;
  if not exists(select 1 from public.ppe_catalogue where id=fixture_item and company_id=tenant and quantity_available=14 and quantity_issued=0) then raise exception 'Good return was not credited exactly once';end if;
  insert into public.ppe_issuance(id,company_id,ppe_id,ppe_name,employee_name,issued_date,quantity,created_by)
    values(fixture_failed,tenant,fixture_item,'Fictional rollback-only PPE','Fictional rollback employee',current_date,1,actor);
  insert into public.ppe_inspections(id,company_id,ppe_id,ppe_name,issuance_id,employee_name,inspector,inspection_date,created_by)
    values(fixture_inspection,tenant,fixture_item,'Fictional rollback-only PPE',fixture_failed,'Fictional rollback employee','Fictional rollback inspector',current_date,actor);
  if(select overall_result from public.ppe_inspections where id=fixture_inspection and company_id=tenant) is distinct from 'pending' then raise exception 'New PPE inspection inferred a pass instead of pending';end if;
  denied:=false;begin update public.ppe_inspections set overall_result='pass',checklist='[{"result":"fail"}]' where id=fixture_inspection and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
  if not denied then raise exception 'A failed checklist incorrectly allowed pass';end if;
  update public.ppe_inspections set overall_result='fail',checklist='[{"result":"fail"}]',action_taken='returned_for_maintenance' where id=fixture_inspection and company_id=tenant;
  if(select status from public.ppe_issuance where id=fixture_failed and company_id=tenant) is distinct from 'quarantined' then raise exception 'Failed inspection did not quarantine exact issuance';end if;
  denied:=false;begin update public.ppe_issuance set status='returned',returned=true,return_condition='good',return_date=current_date where id=fixture_failed and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
  if not denied then raise exception 'Failed PPE incorrectly returned to usable stock';end if;
  insert into public.ppe_replacements(id,company_id,ppe_id,ppe_name,issuance_id,inspection_id,employee_name,reason,requested_date,created_by)
    values(fixture_replacement,tenant,fixture_item,'Fictional rollback-only PPE',fixture_failed,fixture_inspection,'Fictional rollback employee','inspection_fail',current_date,actor);
  update public.ppe_replacements set status='approved' where id=fixture_replacement and company_id=tenant;
  insert into public.ppe_issuance(id,company_id,ppe_id,ppe_name,employee_name,issued_date,quantity,created_by)
    values(fixture_new_issue,tenant,fixture_item,'Fictional rollback-only PPE','Fictional rollback employee',current_date,1,actor);
  update public.ppe_replacements set status='fulfilled',new_issuance_id=fixture_new_issue where id=fixture_replacement and company_id=tenant;
  if not exists(select 1 from public.ppe_replacements where id=fixture_replacement and company_id=tenant and status='fulfilled'
    and issuance_id=fixture_failed and inspection_id=fixture_inspection and new_issuance_id=fixture_new_issue and approved_date=current_date and fulfilled_date=current_date) then raise exception 'Replacement did not retain exact source/fulfilment links and explicit decisions';end if;
  execute 'set local role anon';denied:=false;
  begin perform public.record_ppe_stock_movement(tenant,fixture_item,'receipt',0,'Fictional anonymous invalid probe',null);exception when insufficient_privilege then denied:=true;end;
  if not denied then raise exception 'Anonymous stock RPC execution was not denied';end if;
end $ppe_staging_rollback$;
rollback;
select jsonb_build_object('status','rollback_verified','existing_profile_or_access_changes',false,
 'remaining',jsonb_build_object(
  'catalogue',(select count(*) from public.ppe_catalogue where id='ce100000-2612-4121-8121-000000000001'),
  'issuance',(select count(*) from public.ppe_issuance where id in('ce200000-2612-4121-8121-000000000002','ce300000-2612-4121-8121-000000000003','ce600000-2612-4121-8121-000000000006')),
  'inspections',(select count(*) from public.ppe_inspections where id='ce400000-2612-4121-8121-000000000004'),
  'replacements',(select count(*) from public.ppe_replacements where id='ce500000-2612-4121-8121-000000000005'),
  'stock_events',(select count(*) from public.ppe_stock_movements where ppe_id='ce100000-2612-4121-8121-000000000001')),
 'fixture_function_absent',to_regprocedure('public.ppe_qa_ledger_late_261212()') is null,
 'fixture_trigger_absent',not exists(select 1 from pg_trigger where tgrelid='public.ppe_stock_movements'::regclass and tgname='zz_ppe_qa_ledger_late_261212'),
 'assertions',jsonb_build_array('Authenticated exact stock receipt/adjustment and ledger readback','Invalid22023 and latePT409 atomic rollback',
   'Immutable ledger and direct balance protection','Exact issuance and one-time good return','Pending and failed inspection quarantine without usable-stock credit',
   'Explicit replacement approval/fulfilment and exact source IDs','Anonymous RPC denial')
) as ppe_review_staging_rollback;
