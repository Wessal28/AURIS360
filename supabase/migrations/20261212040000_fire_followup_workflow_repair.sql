-- Restore the observed missing Fire service/finding setup without changing existing table access.
-- Service audit rows remain immutable to authenticated callers. Master Action decisions stay independent.
begin;
set local lock_timeout='10s';
do $fire_workflow_prerequisites$
declare name text;item record;existing regprocedure;routine record;
begin
  foreach name in array array['companies','profiles','fire_equipment','fire_inspections','fire_inspection_findings','action_tracker'] loop
    if to_regclass('public.'||name) is null then raise exception 'Existing Fire workflow prerequisite public.% is required',name;end if;
    if name<>'companies' and not(select relrowsecurity from pg_class where oid=to_regclass('public.'||name)) then
      raise exception 'Existing reviewed RLS on public.% is required; no existing policy was changed',name;
    end if;
  end loop;
  if to_regprocedure('auth.uid()') is null or to_regprocedure('auth.role()') is null
    or to_regprocedure('public.auth_company_id()') is null or to_regprocedure('public.is_sephs_admin()') is null
    or to_regprocedure('public.user_access_allowed(text,text)') is null then raise exception 'Existing Supabase identity, tenant and per-user access helpers are required';end if;
  for item in select * from (values
    ('public.record_fire_equipment_service(uuid,uuid,date,date,text,text,text)','cd3ca470e1bbd8606bc9ed283acc40e7','0d9e622f1a993fd9bf83158a14d07b22'),
    ('public.fire_finding_action()','9ad4d6a8e961f937e364efb164908aad','2eb5d718050d4fee1ddc8a8185cd59de')) expected(signature,original_hash,reviewed_hash) loop
    existing:=to_regprocedure(item.signature);
    if existing is not null then
      select p.*,md5(regexp_replace(p.prosrc,'\s+','','g')) source_hash into routine from pg_proc p where p.oid=existing;
      if routine.source_hash not in(item.original_hash,item.reviewed_hash) or not routine.prosecdef
        or routine.prolang<>(select oid from pg_language where lanname='plpgsql')
        or regexp_replace(coalesce(array_to_string(routine.proconfig,','),''),'\s+','','g')<>'search_path=public,pg_temp' then
        raise exception 'Existing Fire workflow function % differs from the exact reviewed original/current source; no function was overwritten',item.signature;
      end if;
      if (item.signature like 'public.record_fire_equipment_service%' and
        (routine.prorettype<>'uuid'::regtype or routine.proretset or routine.pronargdefaults<>1
          or routine.proargnames is distinct from array['p_company_id','p_equipment_id','p_service_date','p_next_due_date','p_performed_by','p_result','p_notes']::text[]
          or not has_function_privilege('authenticated',existing,'EXECUTE') or has_function_privilege('anon',existing,'EXECUTE')))
        or (item.signature='public.fire_finding_action()' and (routine.prorettype<>'trigger'::regtype or routine.pronargs<>0)) then
        raise exception 'Existing Fire workflow function % has an unreviewed signature/privilege contract',item.signature;
      end if;
    end if;
  end loop;
end $fire_workflow_prerequisites$;

do $fire_service_table$
declare item record;actual record;source_column smallint;target_column smallint;created boolean:=to_regclass('public.fire_equipment_services') is null;
begin
  if created then
    create table public.fire_equipment_services (
      id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies(id),
      equipment_id uuid not null references public.fire_equipment(id),service_date date not null,next_due_date date,
      performed_by text not null,result text not null check(result in ('passed','requires_attention','failed')),
      notes text,recorded_by uuid,created_at timestamptz not null default now()
    );
    create index fire_equipment_services_item_date on public.fire_equipment_services(company_id,equipment_id,service_date desc);
    alter table public.fire_equipment_services enable row level security;
    create policy fire_equipment_services_read on public.fire_equipment_services for select to authenticated
      using(company_id=public.auth_company_id() or public.is_sephs_admin());
    revoke all on public.fire_equipment_services from public,anon,authenticated;
    grant select on public.fire_equipment_services to authenticated;
  end if;
  if not(select relrowsecurity from pg_class where oid='public.fire_equipment_services'::regclass)
    or not has_table_privilege('authenticated','public.fire_equipment_services','SELECT')
    or has_table_privilege('authenticated','public.fire_equipment_services','INSERT')
    or has_table_privilege('authenticated','public.fire_equipment_services','UPDATE')
    or has_table_privilege('authenticated','public.fire_equipment_services','DELETE')
    or has_table_privilege('anon','public.fire_equipment_services','SELECT') then
    raise exception 'Existing Fire service RLS/ACL differs from the canonical read-only audit table; no existing privilege was changed';
  end if;
  for item in select * from (values ('id','uuid',true),('company_id','uuid',true),('equipment_id','uuid',true),
    ('service_date','date',true),('next_due_date','date',false),('performed_by','text',true),('result','text',true),
    ('notes','text',false),('recorded_by','uuid',false),('created_at','timestamptz',true)) expected(column_name,type_name,required) loop
    select atttypid,attnotnull into actual from pg_attribute where attrelid='public.fire_equipment_services'::regclass
      and attname=item.column_name and attnum>0 and not attisdropped;
    if not found or actual.atttypid is distinct from to_regtype(item.type_name)::oid or actual.attnotnull is distinct from item.required then
      raise exception 'Existing Fire service column % differs from its reviewed canonical shape',item.column_name;
    end if;
  end loop;
  for item in select * from(values ('company_id','companies'),('equipment_id','fire_equipment')) expected(column_name,target_name) loop
    select attnum into source_column from pg_attribute where attrelid='public.fire_equipment_services'::regclass and attname=item.column_name and attnum>0 and not attisdropped;
    select attnum into target_column from pg_attribute where attrelid=to_regclass('public.'||item.target_name) and attname='id' and attnum>0 and not attisdropped;
    if not exists(select 1 from pg_constraint c where c.conrelid='public.fire_equipment_services'::regclass and c.contype='f'
      and c.conkey=array[source_column] and c.confrelid=to_regclass('public.'||item.target_name) and c.confkey=array[target_column]
      and c.confdeltype='a' and c.confupdtype='a' and not c.condeferrable and c.convalidated) then
      raise exception 'Existing Fire service foreign key % differs from its reviewed immutable relationship',item.column_name;
    end if;
  end loop;
end $fire_service_table$;

-- This restrictive policy supplements existing tenant policies. It cannot grant rows or writes.
do $fire_service_scope_policy$
declare policy_row record;actual text;expected text;
begin
  select * into policy_row from pg_policy where polrelid='public.fire_equipment_services'::regclass and polname='fire_equipment_services_scope_read';
  if not found then
    create policy fire_equipment_services_scope_read on public.fire_equipment_services as restrictive for select to authenticated
      using((company_id=public.auth_company_id() or public.is_sephs_admin())
        and public.user_access_allowed('fire','view') and public.user_access_allowed('fire.equipment','view'));
  else
    actual:=lower(regexp_replace(replace(replace(pg_get_expr(policy_row.polqual,policy_row.polrelid),'public.',''),'::text',''),'[[:space:]()]','','g'));
    expected:=lower(regexp_replace('(company_id=auth_company_id() or is_sephs_admin()) and user_access_allowed(''fire'',''view'') and user_access_allowed(''fire.equipment'',''view'')','[[:space:]()]','','g'));
    if policy_row.polpermissive or policy_row.polcmd<>'r' or policy_row.polwithcheck is not null
      or policy_row.polroles is distinct from array[(select oid from pg_roles where rolname='authenticated')]
      or actual is distinct from expected then raise exception 'Existing Fire service scope policy differs; no policy was overwritten';end if;
  end if;
end $fire_service_scope_policy$;

alter table public.fire_inspection_findings add column if not exists action_id uuid references public.action_tracker(id);
do $fire_finding_setup$
declare column_number smallint;target_column smallint;actual oid;constraint_row record;
begin
  select attnum,atttypid into column_number,actual from pg_attribute where attrelid='public.fire_inspection_findings'::regclass
    and attname='action_id' and attnum>0 and not attisdropped;
  if actual is distinct from 'uuid'::regtype::oid then raise exception 'Existing Fire finding action_id must be UUID';end if;
  select attnum into target_column from pg_attribute where attrelid='public.action_tracker'::regclass and attname='id' and attnum>0 and not attisdropped;
  if not exists(select 1 from pg_constraint where conrelid='public.fire_inspection_findings'::regclass and contype='f'
    and conkey=array[column_number] and confrelid='public.action_tracker'::regclass and confkey=array[target_column]
    and convalidated and confdeltype='a' and confupdtype='a' and not condeferrable)
    or exists(select 1 from pg_constraint where conrelid='public.fire_inspection_findings'::regclass and contype='f'
      and column_number=any(conkey) and (conkey is distinct from array[column_number] or confrelid<>'public.action_tracker'::regclass
        or confkey is distinct from array[target_column] or confdeltype<>'a' or confupdtype<>'a' or condeferrable or not convalidated)) then
    raise exception 'Existing Fire finding Action foreign key differs from the reviewed relationship';
  end if;
  select * into constraint_row from pg_constraint where conrelid='public.fire_inspections'::regclass and conname='fire_inspection_closed_result_check';
  if not found then
    alter table public.fire_inspections add constraint fire_inspection_closed_result_check check(status<>'closed' or overall_result is distinct from 'pending') not valid;
  elsif lower(regexp_replace(replace(pg_get_constraintdef(constraint_row.oid),'::text',''),'[[:space:]()]','','g')) not in
    ('checkstatus<>''closed''oroverall_resultisdistinctfrom''pending''','checkstatus<>''closed''oroverall_resultisdistinctfrom''pending''notvalid') then
    raise exception 'Existing Fire inspection result constraint differs; no constraint was overwritten';
  end if;
end $fire_finding_setup$;
alter table public.fire_inspections alter column overall_result set default 'pending';

create or replace function public.record_fire_equipment_service(
  p_company_id uuid,p_equipment_id uuid,p_service_date date,p_next_due_date date,
  p_performed_by text,p_result text,p_notes text default null
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $fire_service_reviewed$
declare actor public.profiles;item public.fire_equipment;event_id uuid;affected integer;
begin
  select * into actor from public.profiles where id=auth.uid();
  if auth.role() is distinct from 'authenticated' or not found or actor.status is distinct from 'active'
    or coalesce(actor.role,'') not in('sephs_admin','admin','manager','hse_manager','site_manager')
    or (actor.role<>'sephs_admin' and actor.company_id is distinct from p_company_id)
    or not coalesce(public.user_access_allowed('fire','view'),false) or not coalesce(public.user_access_allowed('fire','edit'),false)
    or not coalesce(public.user_access_allowed('fire.equipment','view'),false) or not coalesce(public.user_access_allowed('fire.equipment','edit'),false) then
    raise exception 'Manager Fire equipment edit access in the selected company is required' using errcode='42501';
  end if;
  if p_company_id is null or p_equipment_id is null or p_service_date is null or p_service_date>current_date
    or p_next_due_date is null or p_next_due_date<=p_service_date or length(btrim(coalesce(p_performed_by,'')))<2
    or p_result is null or p_result not in('passed','requires_attention','failed') then
    raise exception 'Complete the service date, next due date, technician and result' using errcode='22023';
  end if;
  select * into item from public.fire_equipment where id=p_equipment_id and company_id=p_company_id for update;
  if not found then raise exception 'Fire equipment is unavailable in this company' using errcode='42501';end if;
  insert into public.fire_equipment_services(company_id,equipment_id,service_date,next_due_date,performed_by,result,notes,recorded_by)
    values(p_company_id,p_equipment_id,p_service_date,p_next_due_date,btrim(p_performed_by),p_result,nullif(btrim(p_notes),''),actor.id)
    returning id into event_id;
  if event_id is null then raise exception 'The exact Fire service event was not confirmed' using errcode='PT409';end if;
  update public.fire_equipment set last_service_date=p_service_date,next_service_date=p_next_due_date,
    status=case when p_result='passed' then 'operational' when p_result='failed' then 'defective' else 'requires_service' end,updated_at=now()
    where id=p_equipment_id and company_id=p_company_id;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'The exact Fire equipment service update was not confirmed' using errcode='PT409';end if;
  return event_id;
end $fire_service_reviewed$;
revoke all on function public.record_fire_equipment_service(uuid,uuid,date,date,text,text,text) from public,anon,authenticated;
grant execute on function public.record_fire_equipment_service(uuid,uuid,date,date,text,text,text) to authenticated;

create or replace function public.fire_finding_action() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $fire_finding_reviewed$
declare actor public.profiles;inspection public.fire_inspections;action_uuid uuid;access_action text;
begin
  access_action:=case when tg_op='INSERT' then 'create' else 'edit' end;
  select * into actor from public.profiles where id=auth.uid();
  if auth.role() is distinct from 'authenticated' or not found or actor.status is distinct from 'active'
    or nullif(actor.role,'') is null or (actor.role is distinct from 'sephs_admin' and actor.company_id is distinct from new.company_id)
    or not coalesce(public.user_access_allowed('fire','view'),false)
    or not coalesce(public.user_access_allowed('fire.inspections','view'),false)
    or not coalesce(public.user_access_allowed('fire',access_action),false)
    or not coalesce(public.user_access_allowed('fire.inspections',access_action),false) then
    raise exception 'Fire inspection access in the selected company is required' using errcode='42501';
  end if;
  select * into inspection from public.fire_inspections where id=new.inspection_id and company_id=new.company_id;
  if not found then raise exception 'Finding must belong to the same company as its inspection' using errcode='42501';end if;
  if tg_op='INSERT' then
    if new.action_id is not null then raise exception 'A new Fire finding cannot adopt a supplied Action ID' using errcode='22023';end if;
    if nullif(btrim(new.action_required),'') is null then return new;end if;
    if not coalesce(public.user_access_allowed('actions','create'),false) then
      raise exception 'Action create access is required for Fire finding follow-up' using errcode='42501';
    end if;
    insert into public.action_tracker(company_id,source_module,source_type,source_id,source_ref,title,description,responsible,target_date,priority,status,created_by)
      values(new.company_id,'inspection','inspection',new.inspection_id,'Fire inspection '||inspection.inspection_date::text,
        left(new.finding,80),new.action_required,nullif(btrim(new.responsible_person),''),new.due_date,
        case when new.severity='critical' then 'critical' when new.severity='major' then 'high' else 'medium' end,'open',actor.id)
      returning id into action_uuid;
    if action_uuid is null then raise exception 'The exact Fire finding Action was not confirmed' using errcode='PT409';end if;
    new.action_id:=action_uuid;
  else
    if (new.id,new.company_id,new.inspection_id) is distinct from (old.id,old.company_id,old.inspection_id) then
      raise exception 'The saved Fire finding identity and parent inspection cannot be changed by this workflow' using errcode='22023';
    end if;
    if new.action_id is distinct from old.action_id then raise exception 'The saved Fire finding Action ID cannot be changed by this workflow' using errcode='22023';end if;
    if new.action_id is not null and not exists(select 1 from public.action_tracker a where a.id=new.action_id
      and a.company_id=new.company_id and a.source_module='inspection' and a.source_type='inspection' and a.source_id=new.inspection_id) then
      raise exception 'The saved Fire finding Action relationship is unavailable or outside this inspection' using errcode='42501';
    end if;
  end if;
  return new;
end $fire_finding_reviewed$;

do $fire_finding_trigger$
declare actual record;original text:='create trigger fire_finding_action after insert on public.fire_inspection_findings for each row execute function public.fire_finding_action()';
  reviewed text:='create trigger fire_finding_action before insert or update on public.fire_inspection_findings for each row execute function public.fire_finding_action()';
begin
  select t.*,pg_get_triggerdef(t.oid) definition into actual from pg_trigger t
    where t.tgrelid='public.fire_inspection_findings'::regclass and t.tgname='fire_finding_action' and not t.tgisinternal;
  if found then
    if actual.tgenabled not in('O','A') then raise exception 'Existing Fire finding trigger is disabled; no trigger was overwritten';end if;
    if lower(regexp_replace(replace(actual.definition,'public.',''),'\s+','','g'))=
      lower(regexp_replace(replace(original,'public.',''),'\s+','','g')) then
      drop trigger fire_finding_action on public.fire_inspection_findings;
    elsif lower(regexp_replace(replace(actual.definition,'public.',''),'\s+','','g')) is distinct from
      lower(regexp_replace(replace(reviewed,'public.',''),'\s+','','g')) then
      raise exception 'Existing Fire finding trigger differs from the exact reviewed original/current binding; no trigger was overwritten';
    else return;end if;
  end if;
  execute reviewed;
end $fire_finding_trigger$;
notify pgrst,'reload schema';
commit;
