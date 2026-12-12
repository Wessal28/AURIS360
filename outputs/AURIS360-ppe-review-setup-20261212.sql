-- Scoped PPE prerequisite repair. No historical opening ledger, record rewrite or reminders.
begin;
set local lock_timeout='10s';

do $ppe_review_prerequisites$
declare item record;routine record;name text;
begin
  foreach name in array array['companies','profiles','people','ppe_catalogue','ppe_issuance','ppe_inspections','ppe_replacements'] loop
    if to_regclass('public.'||name) is null then raise exception 'Existing PPE prerequisite public.% is required',name;end if;
    if name like 'ppe_%' and not(select relrowsecurity from pg_class where oid=to_regclass('public.'||name)) then
      raise exception 'Existing PPE RLS must remain enabled on public.%',name;end if;
  end loop;
  if to_regprocedure('auth.uid()') is null or to_regprocedure('auth.role()') is null
    or to_regprocedure('public.auth_company_id()') is null or to_regprocedure('public.is_sephs_admin()') is null
    or to_regprocedure('public.user_access_allowed(text,text)') is null then
    raise exception 'Existing identity, tenant and per-user access helpers are required';end if;
  for item in select * from(values
    ('public.ppe_guard_issuance()','38cb5bd9028c18087f6ac78982b9bf21','e0112a8631f829d009c8a1f77455fc8f',false),
    ('public.ppe_update_stock_for_issuance()','ffd983611ec29219f1e0900cbf6d1dbd','be16ffd8c3b4ffa185155843a9b27859',false),
    ('public.ppe_guard_inspection()','130947b1a6488a2fa4c1c6e7ddd8ed51','300ab1a93b8cca5319115a6d8bfa329a',false),
    ('public.ppe_quarantine_failed_inspection()','cf4465bd02d285b1755886c6b5fcea97','ae740ef0b9dd1effb37c2f54ca29e854',false),
    ('public.ppe_guard_replacement()','29c142b37168615c6e00b985a3c112db','dd40741047e0000df8849260e0046bf9',false),
    ('public.ppe_stock_opening()','2f14e827f4becc031dec4ba7a04800cd','3ee39874f654ad264c6cee0e5d2fc9e8',true),
    ('public.ppe_stock_catalogue_guard()','2771724a3b607c291b8ad6c30f9c25ea','c4f82a9ea62a519acc96bc428b90764c',false),
    ('public.ppe_stock_immutable()','64039ff2cef8df6c53d1e3100f2d8656','64039ff2cef8df6c53d1e3100f2d8656',false),
    ('public.record_ppe_stock_movement(uuid,uuid,text,integer,text,text)','f56676ab3792cbcd87469afce3a8ea38','6914271ed32e100ac1621ff9100e9e84',true)
  ) expected(signature,original_hash,reviewed_hash,security_definer) loop
    if to_regprocedure(item.signature) is not null then
      select p.*,md5(regexp_replace(p.prosrc,'\s+','','g')) source_hash into routine from pg_proc p where p.oid=to_regprocedure(item.signature);
      if routine.source_hash not in(item.original_hash,item.reviewed_hash) or routine.prosecdef is distinct from item.security_definer
        or routine.prolang<>(select oid from pg_language where lanname='plpgsql')
        or regexp_replace(coalesce(array_to_string(routine.proconfig,','),''),'\s+','','g')<>'search_path=public,pg_temp'
        or (item.signature like 'public.record_ppe_stock_movement%' and
          (routine.prorettype<>'jsonb'::regtype or routine.proretset or routine.pronargdefaults<>1
           or routine.proargnames is distinct from array['p_company_id','p_ppe_id','p_movement_type','p_quantity_delta','p_reason','p_source_reference']::text[]
           or not has_function_privilege('authenticated',routine.oid,'EXECUTE') or has_function_privilege('anon',routine.oid,'EXECUTE')))
        or (item.signature not like 'public.record_ppe_stock_movement%' and (routine.prorettype<>'trigger'::regtype or routine.pronargs<>0)) then
        raise exception 'Existing PPE function % differs from its exact reviewed source/signature/security contract',item.signature;
      end if;
    end if;
  end loop;
end $ppe_review_prerequisites$;

do $ppe_review_constraints$
declare item record;actual record;definition text;source_number smallint;target_number smallint;
begin
  select * into actual from pg_constraint where conrelid='public.ppe_issuance'::regclass and conname='ppe_issuance_status_check';
  definition:=lower(regexp_replace(replace(pg_get_constraintdef(actual.oid),'::text',''),'[[:space:]()]','','g'));
  if definition is distinct from 'checkstatus=anyarray[''active'',''returned'',''expired'',''lost'',''condemned'']'
    and definition is distinct from 'checkstatus=anyarray[''active'',''quarantined'',''returned'',''expired'',''lost'',''condemned'']' then
    raise exception 'Existing PPE issuance status constraint differs; no constraint was overwritten';end if;
  if definition='checkstatus=anyarray[''active'',''returned'',''expired'',''lost'',''condemned'']' then
    alter table public.ppe_issuance drop constraint ppe_issuance_status_check;
    alter table public.ppe_issuance add constraint ppe_issuance_status_check check(status in('active','quarantined','returned','expired','lost','condemned'));
  end if;
  select * into actual from pg_constraint where conrelid='public.ppe_inspections'::regclass and conname='ppe_inspections_overall_result_check';
  definition:=lower(regexp_replace(replace(pg_get_constraintdef(actual.oid),'::text',''),'[[:space:]()]','','g'));
  if definition is distinct from 'checkoverall_result=anyarray[''pass'',''fail'',''condemn'',''monitor'']'
    and definition is distinct from 'checkoverall_result=anyarray[''pending'',''pass'',''fail'',''condemn'',''monitor'']' then
    raise exception 'Existing PPE inspection result constraint differs; no constraint was overwritten';end if;
  if definition='checkoverall_result=anyarray[''pass'',''fail'',''condemn'',''monitor'']' then
    alter table public.ppe_inspections drop constraint ppe_inspections_overall_result_check;
    alter table public.ppe_inspections add constraint ppe_inspections_overall_result_check check(overall_result in('pending','pass','fail','condemn','monitor'));
  end if;
  select pg_get_expr(d.adbin,d.adrelid) into definition from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
    where a.attrelid='public.ppe_inspections'::regclass and a.attname='overall_result';
  if definition is not null and definition not in('''pass''::text','''pending''::text') then raise exception 'Existing PPE result default differs';end if;
  alter table public.ppe_inspections alter column overall_result set default 'pending';
  for item in select * from(values('inspection_id','ppe_inspections'),('new_issuance_id','ppe_issuance')) links(column_name,target_table) loop
    if not exists(select 1 from pg_attribute where attrelid='public.ppe_replacements'::regclass and attname=item.column_name and attnum>0 and not attisdropped) then
      execute format('alter table public.ppe_replacements add column %I uuid references public.%I(id) on delete set null',item.column_name,item.target_table);
    end if;
    select attnum,atttypid,attnotnull into actual from pg_attribute where attrelid='public.ppe_replacements'::regclass and attname=item.column_name and attnum>0 and not attisdropped;
    if actual.atttypid is distinct from 'uuid'::regtype::oid or actual.attnotnull then raise exception 'Existing PPE replacement column % differs',item.column_name;end if;
    source_number:=actual.attnum;
    select attnum into target_number from pg_attribute where attrelid=to_regclass('public.'||item.target_table) and attname='id' and attnum>0 and not attisdropped;
    if not exists(select 1 from pg_constraint where conrelid='public.ppe_replacements'::regclass and contype='f' and conkey=array[source_number]
      and confrelid=to_regclass('public.'||item.target_table) and confkey=array[target_number] and confdeltype='n' and confupdtype='a' and convalidated and not condeferrable)
      or exists(select 1 from pg_constraint where conrelid='public.ppe_replacements'::regclass and contype='f' and source_number=any(conkey)
        and (conkey is distinct from array[source_number] or confrelid<>to_regclass('public.'||item.target_table) or confkey is distinct from array[target_number]
          or confdeltype<>'n' or confupdtype<>'a' or not convalidated or condeferrable)) then raise exception 'Existing PPE replacement foreign key % differs',item.column_name;end if;
  end loop;
  if to_regclass('public.ppe_replacement_per_inspection') is not null then
    select lower(regexp_replace(replace(pg_get_indexdef('public.ppe_replacement_per_inspection'::regclass),'public.',''),'\s+','','g')) into definition;
    if definition is distinct from 'createuniqueindexppe_replacement_per_inspectiononppe_replacementsusingbtree(inspection_id)where(inspection_idisnotnull)' then
      raise exception 'Existing PPE replacement inspection index differs';end if;
  else create unique index ppe_replacement_per_inspection on public.ppe_replacements(inspection_id) where inspection_id is not null;end if;
end $ppe_review_constraints$;

do $ppe_review_ledger$
declare created boolean:=to_regclass('public.ppe_stock_movements') is null;item record;actual record;source_number smallint;target_number smallint;
begin
  if created then
    create table public.ppe_stock_movements(
      id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies(id),
      ppe_id uuid not null references public.ppe_catalogue(id),movement_type text not null check(movement_type in('opening','receipt','adjustment')),
      quantity_delta integer not null,reason text not null check(length(btrim(reason))>=4),source_reference text,
      available_before integer not null,available_after integer not null,total_before integer not null,total_after integer not null,
      recorded_by uuid,created_at timestamptz not null default now(),
      constraint ppe_stock_movement_delta_check check(movement_type='opening' or quantity_delta<>0),
      constraint ppe_stock_movement_balance_check check(movement_type='opening' or(available_after>=0 and total_after>=0))
    );
    alter table public.ppe_stock_movements enable row level security;
    revoke all on public.ppe_stock_movements from public,anon,authenticated;
    grant select on public.ppe_stock_movements to authenticated;
    create policy ppe_stock_movements_read on public.ppe_stock_movements for select to authenticated
      using(company_id=public.auth_company_id() or public.is_sephs_admin());
  end if;
  if not(select relrowsecurity from pg_class where oid='public.ppe_stock_movements'::regclass)
    or not has_table_privilege('authenticated','public.ppe_stock_movements','SELECT')
    or has_table_privilege('authenticated','public.ppe_stock_movements','INSERT') or has_table_privilege('authenticated','public.ppe_stock_movements','UPDATE')
    or has_table_privilege('authenticated','public.ppe_stock_movements','DELETE') or has_table_privilege('anon','public.ppe_stock_movements','SELECT')
    or has_table_privilege('anon','public.ppe_stock_movements','INSERT') or has_table_privilege('anon','public.ppe_stock_movements','UPDATE')
    or has_table_privilege('anon','public.ppe_stock_movements','DELETE') then raise exception 'Existing PPE ledger RLS/ACL differs; no privilege was overwritten';end if;
  if exists(select 1 from pg_trigger where tgrelid='public.ppe_stock_movements'::regclass and not tgisinternal and tgname<>'ppe_stock_immutable') then
    raise exception 'Unknown existing PPE ledger trigger; no trigger was overwritten';end if;
  create temporary table ppe_review_expected_stock(
    id uuid primary key default gen_random_uuid(),company_id uuid not null,
    ppe_id uuid not null,movement_type text not null check(movement_type in('opening','receipt','adjustment')),
    quantity_delta integer not null,reason text not null check(length(btrim(reason))>=4),source_reference text,
    available_before integer not null,available_after integer not null,total_before integer not null,total_after integer not null,
    recorded_by uuid,created_at timestamptz not null default now(),
    check(movement_type='opening' or quantity_delta<>0),check(movement_type='opening' or(available_after>=0 and total_after>=0))
  ) on commit drop;
  if exists((select attname,atttypid,attnotnull from pg_attribute where attrelid='public.ppe_stock_movements'::regclass and attnum>0 and not attisdropped
    except select attname,atttypid,attnotnull from pg_attribute where attrelid='pg_temp.ppe_review_expected_stock'::regclass and attnum>0 and not attisdropped)
    union all(select attname,atttypid,attnotnull from pg_attribute where attrelid='pg_temp.ppe_review_expected_stock'::regclass and attnum>0 and not attisdropped
    except select attname,atttypid,attnotnull from pg_attribute where attrelid='public.ppe_stock_movements'::regclass and attnum>0 and not attisdropped)) then
    raise exception 'Existing PPE ledger column shape differs';end if;
  if exists((select a.attname,pg_get_expr(d.adbin,d.adrelid) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid='public.ppe_stock_movements'::regclass and a.attnum>0 and not a.attisdropped
    except select a.attname,pg_get_expr(d.adbin,d.adrelid) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid='pg_temp.ppe_review_expected_stock'::regclass and a.attnum>0 and not a.attisdropped)
    union all(select a.attname,pg_get_expr(d.adbin,d.adrelid) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid='pg_temp.ppe_review_expected_stock'::regclass and a.attnum>0 and not a.attisdropped
    except select a.attname,pg_get_expr(d.adbin,d.adrelid) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid='public.ppe_stock_movements'::regclass and a.attnum>0 and not a.attisdropped)) then raise exception 'Existing PPE ledger defaults differ';end if;
  if exists((select pg_get_constraintdef(oid),convalidated,condeferrable from pg_constraint where conrelid='public.ppe_stock_movements'::regclass and contype<>'f'
    except select pg_get_constraintdef(oid),convalidated,condeferrable from pg_constraint where conrelid='pg_temp.ppe_review_expected_stock'::regclass)
    union all(select pg_get_constraintdef(oid),convalidated,condeferrable from pg_constraint where conrelid='pg_temp.ppe_review_expected_stock'::regclass
    except select pg_get_constraintdef(oid),convalidated,condeferrable from pg_constraint where conrelid='public.ppe_stock_movements'::regclass and contype<>'f')) then
    raise exception 'Existing PPE ledger constraints differ';end if;
  if(select count(*) from pg_constraint where conrelid='public.ppe_stock_movements'::regclass and contype='f')<>2 then raise exception 'Existing PPE ledger foreign keys differ';end if;
  for item in select * from(values('company_id','companies'),('ppe_id','ppe_catalogue')) links(column_name,target_table) loop
    select attnum into source_number from pg_attribute where attrelid='public.ppe_stock_movements'::regclass and attname=item.column_name and attnum>0 and not attisdropped;
    select attnum into target_number from pg_attribute where attrelid=to_regclass('public.'||item.target_table) and attname='id' and attnum>0 and not attisdropped;
    if not exists(select 1 from pg_constraint where conrelid='public.ppe_stock_movements'::regclass and contype='f' and conkey=array[source_number]
      and confrelid=to_regclass('public.'||item.target_table) and confkey=array[target_number] and confdeltype='a' and confupdtype='a' and convalidated and not condeferrable) then
      raise exception 'Existing PPE ledger relationship % differs',item.column_name;end if;
  end loop;
  if to_regclass('public.ppe_stock_movements_item_date') is null then
    create index ppe_stock_movements_item_date on public.ppe_stock_movements(company_id,ppe_id,created_at desc);
  elsif lower(regexp_replace(replace(pg_get_indexdef('public.ppe_stock_movements_item_date'::regclass),'public.',''),'\s+','','g')) is distinct from
    'createindexppe_stock_movements_item_dateonppe_stock_movementsusingbtree(company_id,ppe_id,created_atdesc)' then raise exception 'Existing PPE ledger date index differs';end if;
end $ppe_review_ledger$;

do $ppe_review_ledger_policies$
declare item record;actual record;expression text;expected text;
begin
  for item in select * from(values
    ('ppe_stock_movements_read',true,'(company_id=public.auth_company_id() or public.is_sephs_admin())'),
    ('ppe_stock_movements_scope_read',false,'(company_id=public.auth_company_id() or public.is_sephs_admin()) and public.user_access_allowed(''ppe'',''view'')')
  ) policies(name,permissive,expression) loop
    -- Parse both policies in this session; preserve Boolean grouping and literals.
    -- The comparison policies belong only to the already temporary shape table.
    execute format('create policy %I on pg_temp.ppe_review_expected_stock %s for select to authenticated using(%s)',
      item.name,case when item.permissive then '' else 'as restrictive' end,item.expression);
    select pg_get_expr(polqual,polrelid) into expected from pg_policy
      where polrelid='pg_temp.ppe_review_expected_stock'::regclass and polname=item.name;
    select * into actual from pg_policy where polrelid='public.ppe_stock_movements'::regclass and polname=item.name;
    if not found then
      if item.permissive then raise exception 'Existing PPE ledger tenant policy is missing';end if;
      create policy ppe_stock_movements_scope_read on public.ppe_stock_movements as restrictive for select to authenticated
        using((company_id=public.auth_company_id() or public.is_sephs_admin()) and public.user_access_allowed('ppe','view'));
    else
      expression:=pg_get_expr(actual.polqual,actual.polrelid);
      if actual.polpermissive is distinct from item.permissive or actual.polcmd<>'r' or actual.polwithcheck is not null
        or actual.polroles is distinct from array[(select oid from pg_roles where rolname='authenticated')] or expression is distinct from expected then
        raise exception 'Existing PPE ledger policy % differs',item.name;end if;
    end if;
  end loop;
  if exists(select 1 from pg_policy where polrelid='public.ppe_stock_movements'::regclass and polname not in('ppe_stock_movements_read','ppe_stock_movements_scope_read')) then
    raise exception 'Unknown existing PPE ledger policy; no policy was overwritten';end if;
end $ppe_review_ledger_policies$;

create or replace function public.ppe_guard_issuance() returns trigger
language plpgsql set search_path=public,pg_temp as $ppe_issue_reviewed$
declare actor public.profiles;access_action text;
begin
  if tg_op='DELETE' then raise exception 'PPE issuance history cannot be deleted; retain its stock and inspection trail' using errcode='22023';end if;
  access_action:=case when tg_op='INSERT' then 'create' else 'edit' end;
  select * into actor from public.profiles where id=auth.uid();
  if auth.role() is distinct from 'authenticated' or not found or actor.status is distinct from 'active' or nullif(actor.role,'') is null
    or(actor.role<>'sephs_admin' and actor.company_id is distinct from new.company_id)
    or not coalesce(public.user_access_allowed('ppe','view'),false) or not coalesce(public.user_access_allowed('ppe',access_action),false)
    or not coalesce(public.user_access_allowed('ppe.issuance','view'),false) or not coalesce(public.user_access_allowed('ppe.issuance',access_action),false) then
    raise exception 'PPE issuance access in the selected company is required' using errcode='42501';end if;
  if new.company_id is null or new.ppe_id is null or not exists(select 1 from public.ppe_catalogue where id=new.ppe_id and company_id=new.company_id) then
    raise exception 'Select an exact PPE catalogue item in this company' using errcode='42501';end if;
  if new.person_id is not null and not exists(select 1 from public.people where id=new.person_id and company_id=new.company_id) then
    raise exception 'Issued employee must belong to this company' using errcode='42501';end if;
  if new.quantity is null or new.quantity<1 then raise exception 'PPE quantity must be positive' using errcode='22023';end if;
  if new.status is null and(tg_op='INSERT' or old.status is not null) then raise exception 'An explicit PPE issuance status is required' using errcode='22023';end if;
  if tg_op='UPDATE' and(new.id,new.company_id,new.ppe_id,new.quantity,new.person_id,new.employee_name) is distinct from(old.id,old.company_id,old.ppe_id,old.quantity,old.person_id,old.employee_name) then
    raise exception 'Issued identity, item, employee and quantity cannot be changed; record a return and create a new issuance' using errcode='22023';end if;
  if tg_op='INSERT' and new.status is distinct from 'active' then raise exception 'New PPE issuance must start active' using errcode='22023';end if;
  if tg_op='UPDATE' and old.status in('quarantined','condemned') and(new.status='active' or(new.status='returned' and new.return_condition='good')) then
    raise exception 'Failed PPE cannot be returned to usable stock by editing its issuance' using errcode='22023';end if;
  if new.returned=true and new.status='active' then raise exception 'Returned PPE cannot remain active' using errcode='22023';end if;
  if new.status='returned' and(new.returned is distinct from true or new.return_condition is null or new.return_date is null) then
    raise exception 'Returned status requires a recorded condition and return date' using errcode='22023';end if;
  return new;
end $ppe_issue_reviewed$;

create or replace function public.ppe_update_stock_for_issuance() returns trigger
language plpgsql set search_path=public,pg_temp as $ppe_issue_stock_reviewed$
declare available_delta integer;issued_delta integer;old_credit integer;new_credit integer;affected integer;prior_setting text;
begin
  if tg_op='INSERT' then available_delta:=-new.quantity;issued_delta:=new.quantity;
  else
    old_credit:=case when old.status='returned' and old.return_condition='good' then old.quantity else 0 end;
    new_credit:=case when new.status='returned' and new.return_condition='good' then new.quantity else 0 end;
    available_delta:=new_credit-old_credit;
    issued_delta:=(case when new.status='active' then new.quantity else 0 end)-(case when old.status='active' then old.quantity else 0 end);
  end if;
  if available_delta=0 and issued_delta=0 then return new;end if;
  prior_setting:=current_setting('auris.ppe_stock_change',true);perform set_config('auris.ppe_stock_change','on',true);
  update public.ppe_catalogue set quantity_available=coalesce(quantity_available,0)+available_delta,
    quantity_issued=greatest(0,coalesce(quantity_issued,0)+issued_delta),updated_at=now()
    where id=new.ppe_id and company_id=new.company_id and coalesce(quantity_available,0)+available_delta>=0;
  get diagnostics affected=row_count;
  perform set_config('auris.ppe_stock_change',coalesce(prior_setting,''),true);
  if affected<>1 then raise exception 'Exact PPE stock update unavailable or insufficient balance' using errcode='PT409';end if;
  return new;
end $ppe_issue_stock_reviewed$;

create or replace function public.ppe_guard_inspection() returns trigger
language plpgsql set search_path=public,pg_temp as $ppe_inspection_reviewed$
declare actor public.profiles;issued public.ppe_issuance;item jsonb;has_failure boolean:=false;access_action text;
begin
  access_action:=case when tg_op='INSERT' then 'create' else 'edit' end;
  select * into actor from public.profiles where id=auth.uid();
  if auth.role() is distinct from 'authenticated' or not found or actor.status is distinct from 'active' or nullif(actor.role,'') is null
    or(actor.role<>'sephs_admin' and actor.company_id is distinct from new.company_id)
    or not coalesce(public.user_access_allowed('ppe','view'),false) or not coalesce(public.user_access_allowed('ppe',access_action),false)
    or not coalesce(public.user_access_allowed('ppe.inspections','view'),false) or not coalesce(public.user_access_allowed('ppe.inspections',access_action),false) then
    raise exception 'PPE inspection access in the selected company is required' using errcode='42501';end if;
  if tg_op='UPDATE' and(new.id,new.company_id,new.issuance_id,new.ppe_id,new.employee_name) is distinct from(old.id,old.company_id,old.issuance_id,old.ppe_id,old.employee_name) then
    raise exception 'Saved PPE inspection identity and issuance cannot be reassigned' using errcode='22023';end if;
  if tg_op='UPDATE' and(to_jsonb(new)-array['notes','inspection_ref','updated_at']) is not distinct from(to_jsonb(old)-array['notes','inspection_ref','updated_at']) then return new;end if;
  select * into issued from public.ppe_issuance where id=new.issuance_id and company_id=new.company_id;
  if not found or issued.ppe_id is distinct from new.ppe_id or issued.employee_name is distinct from new.employee_name then
    raise exception 'Inspection must match the exact issued item and employee in this company' using errcode='42501';end if;
  if tg_op='UPDATE' and(new.checklist,new.overall_result,new.action_taken) is not distinct from(old.checklist,old.overall_result,old.action_taken) then return new;end if;
  if jsonb_typeof(new.checklist) is distinct from 'array' then raise exception 'Complete every inspection check' using errcode='22023';end if;
  for item in select value from jsonb_array_elements(new.checklist) loop
    if item->>'result' is null or item->>'result' not in('pass','fail','na') then raise exception 'Every inspection check needs an explicit result' using errcode='22023';end if;
    has_failure:=has_failure or item->>'result'='fail';
  end loop;
  if new.overall_result='pending' then
    if has_failure or new.action_taken in('cleared_for_use','repaired','condemned_replaced') then raise exception 'An unassessed inspection cannot clear or conceal failed PPE' using errcode='22023';end if;
    return new;
  end if;
  if new.overall_result is null or jsonb_array_length(new.checklist)=0 then raise exception 'Select an explicit inspection result and complete every check' using errcode='22023';end if;
  if(has_failure and(new.overall_result not in('fail','condemn') or new.action_taken in('cleared_for_use','repaired')))
    or(new.overall_result in('fail','condemn') and new.action_taken='cleared_for_use') then raise exception 'Failed PPE cannot be cleared for use' using errcode='22023';end if;
  return new;
end $ppe_inspection_reviewed$;

create or replace function public.ppe_quarantine_failed_inspection() returns trigger
language plpgsql set search_path=public,pg_temp as $ppe_quarantine_reviewed$
begin
  if tg_op='UPDATE' and(to_jsonb(new)-array['notes','inspection_ref','updated_at']) is not distinct from(to_jsonb(old)-array['notes','inspection_ref','updated_at']) then return new;end if;
  if new.overall_result in('fail','condemn') then
    update public.ppe_issuance set status=case when new.overall_result='condemn' then 'condemned' else 'quarantined' end,updated_at=now()
      where id=new.issuance_id and company_id=new.company_id and status in('active','returned','quarantined');
    if not found and not exists(select 1 from public.ppe_issuance where id=new.issuance_id and company_id=new.company_id and status='condemned') then
      raise exception 'The exact failed PPE issuance could not be quarantined' using errcode='PT409';end if;
  end if;
  return new;
end $ppe_quarantine_reviewed$;

create or replace function public.ppe_guard_replacement() returns trigger
language plpgsql set search_path=public,pg_temp as $ppe_replacement_reviewed$
declare actor public.profiles;issued public.ppe_issuance;old_item public.ppe_issuance;inspected public.ppe_inspections;access_action text;
begin
  access_action:=case when tg_op='INSERT' then 'create' else 'edit' end;
  select * into actor from public.profiles where id=auth.uid();
  if auth.role() is distinct from 'authenticated' or not found or actor.status is distinct from 'active' or nullif(actor.role,'') is null
    or(actor.role<>'sephs_admin' and actor.company_id is distinct from new.company_id)
    or not coalesce(public.user_access_allowed('ppe','view'),false) or not coalesce(public.user_access_allowed('ppe',access_action),false)
    or not coalesce(public.user_access_allowed('ppe.replacements','view'),false) or not coalesce(public.user_access_allowed('ppe.replacements',access_action),false) then
    raise exception 'PPE replacement access in the selected company is required' using errcode='42501';end if;
  if tg_op='UPDATE' and(new.id,new.company_id,new.issuance_id,new.ppe_id,new.employee_name,new.inspection_id) is distinct from(old.id,old.company_id,old.issuance_id,old.ppe_id,old.employee_name,old.inspection_id) then
    raise exception 'Saved PPE replacement identity and source links cannot be reassigned' using errcode='22023';end if;
  if tg_op='UPDATE' and(to_jsonb(new)-array['notes','reason_notes','replacement_ref','updated_at']) is not distinct from(to_jsonb(old)-array['notes','reason_notes','replacement_ref','updated_at']) then return new;end if;
  if new.ppe_id is null or not exists(select 1 from public.ppe_catalogue where id=new.ppe_id and company_id=new.company_id) then raise exception 'Replacement item is unavailable in this company' using errcode='42501';end if;
  if new.issuance_id is not null then
    select * into old_item from public.ppe_issuance where id=new.issuance_id and company_id=new.company_id;
    if not found or old_item.ppe_id is distinct from new.ppe_id or old_item.employee_name is distinct from new.employee_name then raise exception 'Replacement must match the original issued item' using errcode='42501';end if;
  end if;
  if new.inspection_id is not null then
    select * into inspected from public.ppe_inspections where id=new.inspection_id and company_id=new.company_id;
    if not found or inspected.issuance_id is distinct from new.issuance_id or inspected.ppe_id is distinct from new.ppe_id or inspected.employee_name is distinct from new.employee_name then raise exception 'Replacement inspection must match the original issuance' using errcode='42501';end if;
  end if;
  if new.status is null and(tg_op='INSERT' or old.status is not null) then raise exception 'An explicit PPE replacement status is required' using errcode='22023';end if;
  if tg_op='INSERT' and(new.status is distinct from 'pending' or new.approved_by is not null or new.approved_date is not null or new.new_issuance_id is not null or new.fulfilled_date is not null) then
    raise exception 'New replacement requests start pending; decisions require explicit actions' using errcode='22023';end if;
  if tg_op='UPDATE' and new.status is distinct from old.status and(((old.status='pending' and new.status in('approved','rejected','cancelled')) or(old.status='approved' and new.status in('fulfilled','cancelled'))) is distinct from true) then raise exception 'Unsupported replacement status transition' using errcode='22023';end if;
  if tg_op='UPDATE' and new.status is distinct from old.status and new.status in('approved','fulfilled') then
    if actor.role not in('sephs_admin','admin','hse_manager') then raise exception 'An authorised manager must record this replacement decision' using errcode='42501';end if;
    if new.status='approved' then
      if(new.new_issuance_id,new.fulfilled_date) is distinct from(old.new_issuance_id,old.fulfilled_date) then raise exception 'Approval cannot also record fulfilment' using errcode='22023';end if;
      new.approved_by:=coalesce(nullif(actor.full_name,''),actor.email);new.approved_date:=current_date;
    end if;
    if new.status='fulfilled' then
      if(new.approved_by,new.approved_date) is distinct from(old.approved_by,old.approved_date) then raise exception 'Fulfilment must retain the saved approval' using errcode='22023';end if;
      new.fulfilled_date:=current_date;
    end if;
  elsif tg_op='UPDATE' and(new.approved_by,new.approved_date,new.new_issuance_id,new.fulfilled_date) is distinct from(old.approved_by,old.approved_date,old.new_issuance_id,old.fulfilled_date) then
    raise exception 'Use the approval or fulfilment action to change a decision' using errcode='22023';end if;
  if new.status in('approved','fulfilled') and(nullif(new.approved_by,'') is null or new.approved_date is null) then raise exception 'Approval requires an approver and date' using errcode='22023';end if;
  if new.status='fulfilled' then
    select * into issued from public.ppe_issuance where id=new.new_issuance_id and company_id=new.company_id;
    if not found or issued.ppe_id is distinct from new.ppe_id or issued.employee_name is distinct from new.employee_name
      or issued.id is not distinct from new.issuance_id or new.fulfilled_date is null
      or(old_item.person_id is not null and issued.person_id is distinct from old_item.person_id) then raise exception 'Fulfilment requires a different exact matching issuance and date' using errcode='42501';end if;
    new.new_issuance_ref:=issued.issuance_ref;
  end if;
  return new;
end $ppe_replacement_reviewed$;

create or replace function public.ppe_stock_opening() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $ppe_opening_reviewed$
declare actor public.profiles;movement_id uuid;
begin
  select * into actor from public.profiles where id=auth.uid();
  if auth.role() is distinct from 'authenticated' or not found or actor.status is distinct from 'active' or nullif(actor.role,'') is null
    or(actor.role<>'sephs_admin' and actor.company_id is distinct from new.company_id)
    or not coalesce(public.user_access_allowed('ppe','view'),false) or not coalesce(public.user_access_allowed('ppe','create'),false) then
    raise exception 'PPE catalogue create access in the selected company is required' using errcode='42501';end if;
  if new.company_id is null or coalesce(new.quantity_total,0)<0 or coalesce(new.quantity_available,0)<0 or coalesce(new.quantity_issued,0)<0 or coalesce(new.quantity_condemned,0)<0 then raise exception 'New PPE stock balances cannot be negative' using errcode='22023';end if;
  insert into public.ppe_stock_movements(company_id,ppe_id,movement_type,quantity_delta,reason,available_before,available_after,total_before,total_after,recorded_by)
    values(new.company_id,new.id,'opening',coalesce(new.quantity_available,0),'Opening balance on PPE catalogue creation',0,coalesce(new.quantity_available,0),0,coalesce(new.quantity_total,0),actor.id) returning id into movement_id;
  if movement_id is null then raise exception 'The exact opening PPE stock event was not confirmed' using errcode='PT409';end if;
  return new;
end $ppe_opening_reviewed$;

create or replace function public.ppe_stock_catalogue_guard() returns trigger
language plpgsql set search_path=public,pg_temp as $ppe_catalogue_reviewed$
declare actor public.profiles;
begin
  select * into actor from public.profiles where id=auth.uid();
  if auth.role() is distinct from 'authenticated' or not found or actor.status is distinct from 'active' or nullif(actor.role,'') is null
    or(actor.role<>'sephs_admin' and actor.company_id is distinct from new.company_id)
    or not coalesce(public.user_access_allowed('ppe','view'),false) or not coalesce(public.user_access_allowed('ppe','edit'),false) then
    raise exception 'PPE catalogue edit access in the selected company is required' using errcode='42501';end if;
  if(new.id,new.company_id) is distinct from(old.id,old.company_id) then raise exception 'Saved PPE catalogue identity cannot be reassigned' using errcode='22023';end if;
  if(new.quantity_total,new.quantity_available,new.quantity_issued,new.quantity_condemned) is distinct from(old.quantity_total,old.quantity_available,old.quantity_issued,old.quantity_condemned)
    and current_setting('auris.ppe_stock_change',true) is distinct from 'on' then raise exception 'Use a PPE stock receipt or adjustment to change stock balances' using errcode='22023';end if;
  return new;
end $ppe_catalogue_reviewed$;

create or replace function public.ppe_stock_immutable() returns trigger
language plpgsql set search_path=public,pg_temp as $ppe_immutable_reviewed$
begin
  raise exception 'PPE stock movements are immutable';
end $ppe_immutable_reviewed$;

do $ppe_review_stock_rpc$
begin
  if to_regprocedure('public.record_ppe_stock_movement(uuid,uuid,text,integer,text,text)') is null then
    create function public.record_ppe_stock_movement(p_company_id uuid,p_ppe_id uuid,p_movement_type text,p_quantity_delta integer,p_reason text,p_source_reference text default null)
      returns jsonb language plpgsql security definer set search_path=public,pg_temp as 'begin raise exception ''PPE setup transaction incomplete'';end';
    revoke all on function public.record_ppe_stock_movement(uuid,uuid,text,integer,text,text) from public,anon,authenticated;
    grant execute on function public.record_ppe_stock_movement(uuid,uuid,text,integer,text,text) to authenticated;
  end if;
end $ppe_review_stock_rpc$;
create or replace function public.record_ppe_stock_movement(p_company_id uuid,p_ppe_id uuid,p_movement_type text,p_quantity_delta integer,p_reason text,p_source_reference text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $ppe_stock_rpc_reviewed$
declare actor public.profiles;item public.ppe_catalogue;movement_id uuid;affected integer;prior_setting text;available integer;total integer;
begin
  select * into actor from public.profiles where id=auth.uid();
  if auth.role() is distinct from 'authenticated' or not found or actor.status is distinct from 'active'
    or coalesce(actor.role,'') not in('sephs_admin','admin','manager','hse_manager','site_manager')
    or(actor.role<>'sephs_admin' and actor.company_id is distinct from p_company_id)
    or not coalesce(public.user_access_allowed('ppe','view'),false) or not coalesce(public.user_access_allowed('ppe','edit'),false) then
    raise exception 'Manager PPE edit access in the selected company is required' using errcode='42501';end if;
  if p_company_id is null or p_ppe_id is null or p_movement_type is null or p_movement_type not in('receipt','adjustment')
    or p_quantity_delta is null or p_quantity_delta=0 or p_quantity_delta not between -100000 and 100000 or(p_movement_type='receipt' and p_quantity_delta<0)
    or length(btrim(coalesce(p_reason,'')))<4 then raise exception 'Enter a valid receipt or signed adjustment and a reason of at least four characters' using errcode='22023';end if;
  select * into item from public.ppe_catalogue where id=p_ppe_id and company_id=p_company_id for update;
  if not found then raise exception 'PPE item is unavailable in this company' using errcode='42501';end if;
  available:=coalesce(item.quantity_available,0)+p_quantity_delta;total:=coalesce(item.quantity_total,0)+p_quantity_delta;
  if available<0 or total<0 then raise exception 'Stock adjustment would make the balance negative' using errcode='22023';end if;
  prior_setting:=current_setting('auris.ppe_stock_change',true);perform set_config('auris.ppe_stock_change','on',true);
  update public.ppe_catalogue set quantity_available=available,quantity_total=total,updated_at=now() where id=item.id and company_id=p_company_id;
  get diagnostics affected=row_count;
  perform set_config('auris.ppe_stock_change',coalesce(prior_setting,''),true);
  if affected<>1 or not exists(select 1 from public.ppe_catalogue where id=item.id and company_id=p_company_id and quantity_available=available and quantity_total=total) then
    raise exception 'The exact PPE stock balance update was not confirmed' using errcode='PT409';end if;
  insert into public.ppe_stock_movements(company_id,ppe_id,movement_type,quantity_delta,reason,source_reference,available_before,available_after,total_before,total_after,recorded_by)
    values(p_company_id,p_ppe_id,p_movement_type,p_quantity_delta,btrim(p_reason),nullif(btrim(p_source_reference),''),coalesce(item.quantity_available,0),available,coalesce(item.quantity_total,0),total,actor.id)
    returning id into movement_id;
  if movement_id is null or not exists(select 1 from public.ppe_stock_movements where id=movement_id and company_id=p_company_id and ppe_id=p_ppe_id
    and movement_type=p_movement_type and quantity_delta=p_quantity_delta and reason=btrim(p_reason)
    and source_reference is not distinct from nullif(btrim(p_source_reference),'')
    and available_before=coalesce(item.quantity_available,0) and available_after=available
    and total_before=coalesce(item.quantity_total,0) and total_after=total and recorded_by=actor.id) then
    raise exception 'The exact PPE stock movement was not confirmed' using errcode='PT409';end if;
  return jsonb_build_object('movement_id',movement_id,'available',available,'total',total);
end $ppe_stock_rpc_reviewed$;

do $ppe_review_bindings$
declare item record;actual record;original text;reviewed text;
begin
  for item in select * from(values
    ('ppe_catalogue','ppe_stock_opening','after insert','after insert','ppe_stock_opening'),
    ('ppe_catalogue','ppe_stock_catalogue_guard','before update','before update','ppe_stock_catalogue_guard'),
    ('ppe_stock_movements','ppe_stock_immutable','before delete or update','before delete or update','ppe_stock_immutable'),
    ('ppe_issuance','ppe_issuance_guard','before insert or delete or update','before insert or delete or update','ppe_guard_issuance'),
    ('ppe_issuance','ppe_issuance_stock','after insert or update of status,returned,return_condition','after insert or update of status,returned,return_condition','ppe_update_stock_for_issuance'),
    ('ppe_inspections','ppe_inspection_guard','before insert or update of issuance_id,ppe_id,employee_name,checklist,overall_result,action_taken','before insert or update','ppe_guard_inspection'),
    ('ppe_inspections','ppe_inspection_quarantine','after insert or update of overall_result','after insert or update','ppe_quarantine_failed_inspection'),
    ('ppe_replacements','ppe_replacement_guard','before insert or update','before insert or update','ppe_guard_replacement')
  ) bindings(table_name,trigger_name,original_events,reviewed_events,function_name) loop
    original:=format('create trigger %I %s on public.%I for each row execute function public.%I()',item.trigger_name,item.original_events,item.table_name,item.function_name);
    reviewed:=format('create trigger %I %s on public.%I for each row execute function public.%I()',item.trigger_name,item.reviewed_events,item.table_name,item.function_name);
    select t.*,pg_get_triggerdef(t.oid) definition into actual from pg_trigger t where t.tgrelid=to_regclass('public.'||item.table_name) and t.tgname=item.trigger_name and not t.tgisinternal;
    if found then
      if actual.tgenabled<>'O' then raise exception 'Existing PPE trigger % differs or is disabled',item.trigger_name;end if;
      if lower(regexp_replace(replace(actual.definition,'public.',''),'\s+','','g'))=lower(regexp_replace(replace(reviewed,'public.',''),'\s+','','g')) then continue;
      elsif lower(regexp_replace(replace(actual.definition,'public.',''),'\s+','','g'))=lower(regexp_replace(replace(original,'public.',''),'\s+','','g')) then
        execute format('drop trigger %I on public.%I',item.trigger_name,item.table_name);
      else raise exception 'Existing PPE trigger % differs from exact reviewed binding',item.trigger_name;end if;
    end if;
    execute reviewed;
  end loop;
end $ppe_review_bindings$;
notify pgrst,'reload schema';
commit;
