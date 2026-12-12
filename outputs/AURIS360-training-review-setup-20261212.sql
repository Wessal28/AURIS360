-- AURIS360 Training review: install the existing canonical Training workflow only.
-- Based on 20261018040000_training_workflow.sql and certificate column migration 20261009030000.
-- Repairs the observed staging parity gap. Safe to rerun in approved staging.
-- Production was separately verified installed; leave its existing workflow unchanged.
-- No records/identifiers are rewritten; existing tenant/module RLS policies and unrelated guards are retained.
-- RPCs are SECURITY INVOKER: the authenticated caller still needs existing table privileges and RLS access.
begin;
set local lock_timeout='10s';

do $training_preflight$
declare item record; actual text; relation regclass;
begin
  if to_regprocedure('auth.uid()') is null or to_regprocedure('public.auth_company_id()') is null or to_regprocedure('public.current_user_role()') is null or to_regprocedure('public.is_sephs_admin()') is null or to_regprocedure('public.user_access_allowed(text,text)') is null then
    raise exception 'Training setup requires existing auth.uid, auth_company_id, current_user_role, is_sephs_admin and user_access_allowed helpers';
  end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') or not exists(select 1 from pg_roles where rolname='anon') then raise exception 'Training setup requires existing Supabase authenticated and anon roles';end if;
  for item in select * from (values
    ('training_plan','id,company_id,training_topic,trainer,notes,location,duration_hours,status'),
    ('training_followup','id,company_id,plan_id,person_id,person_name,training_topic,training_date,trainer,certificate,expiry_date,passed,created_by,created_at,updated_at'),
    ('people','id,company_id,first_name,last_name'),
    ('competency_matrix','id,company_id,person_id,current_level,required_level'),
    ('induction_records','id,company_id,status,passed,topics_covered'),
    ('authorisations','id,company_id')) as prerequisite(table_name,columns) loop
    relation:=to_regclass('public.'||item.table_name);
    if relation is null then raise exception 'Training prerequisite table public.% is missing',item.table_name;end if;
    if not (select relrowsecurity from pg_class where oid=relation) then raise exception 'Training prerequisite public.% must already have reviewed RLS enabled',item.table_name;end if;
    select required into actual from unnest(string_to_array(item.columns,',')) required where not exists(select 1 from pg_attribute where attrelid=relation and attname=required and attnum>0 and not attisdropped) limit 1;
    if actual is not null then raise exception 'Training prerequisite public.%.% is missing',item.table_name,actual;end if;
  end loop;
end $training_preflight$;

-- Refuse to overwrite an unknown existing workflow helper or trigger. Formatting differences are accepted.
do $training_existing$
declare item record; existing regprocedure; body text; found_trigger record;
begin
  for item in select * from (values
    ('public.guard_training_workflow_links()',$training_body_0$
declare pid uuid; evidence public.training_followup;
begin
 if tg_table_name='training_plan' then
  foreach pid in array new.participant_ids loop
   if not exists(select 1 from public.people where id=pid and company_id=new.company_id) then raise exception 'Participants must belong to this company';end if;
  end loop;
  if new.source_training_id is not null and not exists(select 1 from public.training_followup where id=new.source_training_id and company_id=new.company_id) then raise exception 'Refresher source is unavailable in this company';end if;
 elsif tg_table_name='training_followup' then
  if new.plan_id is not null and not exists(select 1 from public.training_plan where id=new.plan_id and company_id=new.company_id) then raise exception 'Training session is unavailable in this company';end if;
  if new.person_id is not null and not exists(select 1 from public.people where id=new.person_id and company_id=new.company_id) then raise exception 'Learner must belong to this company';end if;
  if tg_op='INSERT' then
   if new.evidence_review_status<>'pending' then raise exception 'Create the learner record before reviewing its evidence';end if;
  else
   if (new.certificate,new.certificate_url,new.evidence_url,new.expiry_date,new.passed,new.person_id,new.training_topic,new.training_date) is distinct from
      (old.certificate,old.certificate_url,old.evidence_url,old.expiry_date,old.passed,old.person_id,old.training_topic,old.training_date) then
    new.evidence_review_status:='pending';new.evidence_reviewed_by:=null;new.evidence_reviewed_at:=null;new.evidence_review_note:=null;
   elsif (new.evidence_review_status,new.evidence_review_note,new.evidence_reviewed_by,new.evidence_reviewed_at) is distinct from
         (old.evidence_review_status,old.evidence_review_note,old.evidence_reviewed_by,old.evidence_reviewed_at) then
    if new.evidence_review_status not in ('reviewed','rejected') or new.evidence_reviewed_by is distinct from auth.uid()
       or new.evidence_reviewed_at is null or nullif(btrim(new.evidence_review_note),'') is null then raise exception 'Record an explicit evidence review decision and reviewer';end if;
    if public.current_user_role() not in ('sephs_admin','admin','company_admin','manager','hse_manager','hse_officer','site_manager') then raise exception 'Manager access is required for evidence review';end if;
    if new.evidence_review_status='reviewed' and (new.passed is null or coalesce(nullif(new.certificate,''),nullif(new.certificate_url,''),nullif(new.evidence_url,'')) is null) then raise exception 'Record the outcome and supporting evidence before review';end if;
   end if;
  end if;
 elsif tg_table_name='induction_records' then
  if new.status='completed' and (tg_op='INSERT' or old.status is distinct from 'completed' or new.topics_covered is distinct from old.topics_covered) then
   if jsonb_typeof(new.topics_covered) is distinct from 'array' or not (new.topics_covered ? 'entrant_declaration_understood') then raise exception 'Confirm the induction checklist and entrant understanding before completion';end if;
  end if;
 elsif tg_table_name='competency_matrix' and new.supporting_training_id is not null then
  if tg_op='UPDATE' and (new.supporting_training_id,new.person_id,new.current_level,new.required_level) is not distinct from (old.supporting_training_id,old.person_id,old.current_level,old.required_level) then return new;end if;
  select * into evidence from public.training_followup where id=new.supporting_training_id and company_id=new.company_id and person_id=new.person_id;
  if not found or evidence.passed is distinct from true or evidence.evidence_review_status<>'reviewed' or evidence.expiry_date<current_date then raise exception 'Select current, reviewed, passed evidence for the same learner';end if;
 end if;
 return new;
end $training_body_0$),
    ('public.create_training_attendance(uuid,uuid[],date,text)',$training_body_1$
declare plan public.training_plan; pid uuid; person public.people; saved public.training_followup;
begin
 select * into plan from public.training_plan where id=p_plan_id;
 if not found or (plan.company_id is distinct from public.auth_company_id() and not public.is_sephs_admin()) then raise exception 'Training session is unavailable in this company';end if;
 if public.current_user_role() not in ('sephs_admin','admin','company_admin','manager','hse_manager','hse_officer','site_manager') or not public.user_access_allowed('training.followup','create') then raise exception 'Access to create training records is required';end if;
 if plan.status='cancelled' then raise exception 'A cancelled session cannot create attendee records';end if;
 if p_date is null or coalesce(array_length(p_people,1),0)=0 then raise exception 'Enter the session date and select attendees';end if;
 perform pg_advisory_xact_lock(hashtextextended('training-attendance/'||p_plan_id::text,0));
 for pid in select distinct unnest(p_people) loop
  select * into person from public.people where id=pid and company_id=plan.company_id;
  if not found then raise exception 'All attendees must belong to this company';end if;
  select * into saved from public.training_followup where company_id=plan.company_id and plan_id=p_plan_id and person_id=pid order by created_at limit 1;
  if not found then
   insert into public.training_followup(company_id,plan_id,person_id,person_name,training_topic,training_date,trainer,provider_snapshot,location_snapshot,duration_hours,passed,attendance_status,created_by)
   values(plan.company_id,plan.id,pid,concat_ws(' ',person.first_name,person.last_name),plan.training_topic,p_date,coalesce(p_trainer,plan.trainer),coalesce(plan.training_provider,substring(plan.notes from '\[Training institution / provider: ([^\]]+)\]')),plan.location,plan.duration_hours,null,'pending',auth.uid()) returning * into saved;
  end if;
  return next saved;
 end loop;
end $training_body_1$),
    ('public.review_training_evidence(uuid,text,text)',$training_body_2$
declare saved public.training_followup;
begin
 if p_decision not in ('reviewed','rejected') or nullif(btrim(p_note),'') is null then raise exception 'Enter an evidence review decision and note';end if;
 update public.training_followup set evidence_review_status=p_decision,evidence_review_note=p_note,evidence_reviewed_by=auth.uid(),evidence_reviewed_at=clock_timestamp(),updated_at=clock_timestamp()
 where id=p_id and (company_id=public.auth_company_id() or public.is_sephs_admin()) returning * into saved;
 if not found then raise exception 'Training evidence is unavailable in this company';end if;
 return saved;
end $training_body_2$)
  ) as approved(signature,expected_body) loop
    existing:=to_regprocedure(item.signature);
    if existing is not null then
      select prosrc into body from pg_proc where oid=existing;
      if regexp_replace(body,'\s+','','g') is distinct from regexp_replace(item.expected_body,'\s+','','g') then raise exception 'Existing Training function % differs from the reviewed canonical workflow; review it before installation',item.signature;end if;
    end if;
  end loop;
  for item in select * from (values ('training_plan','training_plan_links'),('training_followup','training_record_links'),('competency_matrix','competency_training_evidence'),('induction_records','induction_explicit_completion')) as approved(table_name,trigger_name) loop
    select t.* into found_trigger from pg_trigger t where t.tgrelid=to_regclass('public.'||item.table_name) and t.tgname=item.trigger_name and not t.tgisinternal;
    if found then
      if found_trigger.tgfoid is distinct from to_regprocedure('public.guard_training_workflow_links()')::oid or found_trigger.tgtype<>23 or found_trigger.tgnargs<>0 or found_trigger.tgqual is not null then raise exception 'Existing Training trigger %.% differs from the reviewed canonical workflow; review it before installation',item.table_name,item.trigger_name;end if;
    end if;
  end loop;
end $training_existing$;

alter table public.training_plan
  add column if not exists participant_ids uuid[] not null default '{}',
  add column if not exists training_provider text,
  add column if not exists source_training_id uuid references public.training_followup(id);
alter table public.training_followup
  add column if not exists attendance_status text not null default 'pending',
  add column if not exists provider_snapshot text,
  add column if not exists location_snapshot text,
  add column if not exists duration_hours numeric,
  add column if not exists certificate_url text,
  add column if not exists evidence_url text,
  add column if not exists evidence_review_status text not null default 'pending',
  add column if not exists evidence_review_note text,
  add column if not exists evidence_reviewed_by uuid,
  add column if not exists evidence_reviewed_at timestamptz;
alter table public.authorisations
  add column if not exists record_kind text,
  add column if not exists certificate_url text,
  add column if not exists evidence_url text,
  add column if not exists scope text,
  add column if not exists restrictions text;
alter table public.competency_matrix add column if not exists supporting_training_id uuid references public.training_followup(id);

-- Existing partial columns must have the canonical types. No automatic casts or data repairs.
do $training_columns$
declare item record; actual oid;
begin
  for item in select * from (values
    ('training_plan','participant_ids','uuid[]'),('training_plan','training_provider','text'),('training_plan','source_training_id','uuid'),
    ('training_followup','attendance_status','text'),('training_followup','provider_snapshot','text'),('training_followup','location_snapshot','text'),('training_followup','duration_hours','numeric'),('training_followup','certificate_url','text'),('training_followup','evidence_url','text'),('training_followup','evidence_review_status','text'),('training_followup','evidence_review_note','text'),('training_followup','evidence_reviewed_by','uuid'),('training_followup','evidence_reviewed_at','timestamptz'),
    ('authorisations','record_kind','text'),('authorisations','certificate_url','text'),('authorisations','evidence_url','text'),('authorisations','scope','text'),('authorisations','restrictions','text'),('competency_matrix','supporting_training_id','uuid')
  ) as approved(table_name,column_name,type_name) loop
    select atttypid into actual from pg_attribute where attrelid=to_regclass('public.'||item.table_name) and attname=item.column_name and attnum>0 and not attisdropped;
    if actual is distinct from to_regtype(item.type_name)::oid then raise exception 'Existing Training column %.% has an incompatible type; no cast or record rewrite was attempted',item.table_name,item.column_name;end if;
  end loop;
end $training_columns$;

alter table public.training_plan alter column participant_ids set default '{}',alter column participant_ids set not null;
alter table public.training_followup alter column attendance_status set default 'pending',alter column attendance_status set not null,alter column evidence_review_status set default 'pending',alter column evidence_review_status set not null,alter column passed drop default;
alter table public.induction_records alter column status set default 'in_progress',alter column passed drop default;

-- The reviewed enum checks add no inferred attendance, evidence decision or historical work authority.
do $training_checks$
declare existing_definition text;
begin
  if not exists(select 1 from pg_constraint where conrelid='public.training_followup'::regclass and conname='training_followup_attendance_status_check') then alter table public.training_followup add constraint training_followup_attendance_status_check check(attendance_status in ('pending','attended','absent'));end if;
  if not exists(select 1 from pg_constraint where conrelid='public.training_followup'::regclass and conname='training_followup_evidence_review_status_check') then alter table public.training_followup add constraint training_followup_evidence_review_status_check check(evidence_review_status in ('pending','reviewed','rejected'));end if;
  if not exists(select 1 from pg_constraint where conrelid='public.authorisations'::regclass and conname='authorisations_record_kind_check') then alter table public.authorisations add constraint authorisations_record_kind_check check(record_kind in ('certificate','work_authorisation'));end if;
  select regexp_replace(pg_get_constraintdef(oid),'\s+','','g') into existing_definition from pg_constraint where conrelid='public.induction_records'::regclass and conname='induction_records_status_check';
  if existing_definition is not null and existing_definition not in (
    'CHECK((status=ANY(ARRAY[''pending''::text,''in_progress''::text,''completed''::text,''failed''::text])))',
    'CHECK((status=ANY(ARRAY[''pending''::text,''in_progress''::text,''completed''::text,''failed''::text,''cancelled''::text,''archived''::text])))'
  ) then raise exception 'Existing induction status check differs from the reviewed canonical workflow; review it before installation';end if;
  alter table public.induction_records drop constraint if exists induction_records_status_check;
  alter table public.induction_records add constraint induction_records_status_check check(status in ('pending','in_progress','completed','failed','cancelled','archived'));
end $training_checks$;
create index if not exists training_attendance_plan_person on public.training_followup(company_id,plan_id,person_id);

create or replace function public.guard_training_workflow_links() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid; evidence public.training_followup;
begin
 if tg_table_name='training_plan' then
  foreach pid in array new.participant_ids loop
   if not exists(select 1 from public.people where id=pid and company_id=new.company_id) then raise exception 'Participants must belong to this company';end if;
  end loop;
  if new.source_training_id is not null and not exists(select 1 from public.training_followup where id=new.source_training_id and company_id=new.company_id) then raise exception 'Refresher source is unavailable in this company';end if;
 elsif tg_table_name='training_followup' then
  if new.plan_id is not null and not exists(select 1 from public.training_plan where id=new.plan_id and company_id=new.company_id) then raise exception 'Training session is unavailable in this company';end if;
  if new.person_id is not null and not exists(select 1 from public.people where id=new.person_id and company_id=new.company_id) then raise exception 'Learner must belong to this company';end if;
  if tg_op='INSERT' then
   if new.evidence_review_status<>'pending' then raise exception 'Create the learner record before reviewing its evidence';end if;
  else
   if (new.certificate,new.certificate_url,new.evidence_url,new.expiry_date,new.passed,new.person_id,new.training_topic,new.training_date) is distinct from
      (old.certificate,old.certificate_url,old.evidence_url,old.expiry_date,old.passed,old.person_id,old.training_topic,old.training_date) then
    new.evidence_review_status:='pending';new.evidence_reviewed_by:=null;new.evidence_reviewed_at:=null;new.evidence_review_note:=null;
   elsif (new.evidence_review_status,new.evidence_review_note,new.evidence_reviewed_by,new.evidence_reviewed_at) is distinct from
         (old.evidence_review_status,old.evidence_review_note,old.evidence_reviewed_by,old.evidence_reviewed_at) then
    if new.evidence_review_status not in ('reviewed','rejected') or new.evidence_reviewed_by is distinct from auth.uid()
       or new.evidence_reviewed_at is null or nullif(btrim(new.evidence_review_note),'') is null then raise exception 'Record an explicit evidence review decision and reviewer';end if;
    if public.current_user_role() not in ('sephs_admin','admin','company_admin','manager','hse_manager','hse_officer','site_manager') then raise exception 'Manager access is required for evidence review';end if;
    if new.evidence_review_status='reviewed' and (new.passed is null or coalesce(nullif(new.certificate,''),nullif(new.certificate_url,''),nullif(new.evidence_url,'')) is null) then raise exception 'Record the outcome and supporting evidence before review';end if;
   end if;
  end if;
 elsif tg_table_name='induction_records' then
  if new.status='completed' and (tg_op='INSERT' or old.status is distinct from 'completed' or new.topics_covered is distinct from old.topics_covered) then
   if jsonb_typeof(new.topics_covered) is distinct from 'array' or not (new.topics_covered ? 'entrant_declaration_understood') then raise exception 'Confirm the induction checklist and entrant understanding before completion';end if;
  end if;
 elsif tg_table_name='competency_matrix' and new.supporting_training_id is not null then
  if tg_op='UPDATE' and (new.supporting_training_id,new.person_id,new.current_level,new.required_level) is not distinct from (old.supporting_training_id,old.person_id,old.current_level,old.required_level) then return new;end if;
  select * into evidence from public.training_followup where id=new.supporting_training_id and company_id=new.company_id and person_id=new.person_id;
  if not found or evidence.passed is distinct from true or evidence.evidence_review_status<>'reviewed' or evidence.expiry_date<current_date then raise exception 'Select current, reviewed, passed evidence for the same learner';end if;
 end if;
 return new;
end $$;

create or replace function public.create_training_attendance(p_plan_id uuid,p_people uuid[],p_date date,p_trainer text default null)
returns setof public.training_followup language plpgsql security invoker set search_path=public,pg_temp as $$
declare plan public.training_plan; pid uuid; person public.people; saved public.training_followup;
begin
 select * into plan from public.training_plan where id=p_plan_id;
 if not found or (plan.company_id is distinct from public.auth_company_id() and not public.is_sephs_admin()) then raise exception 'Training session is unavailable in this company';end if;
 if public.current_user_role() not in ('sephs_admin','admin','company_admin','manager','hse_manager','hse_officer','site_manager') or not public.user_access_allowed('training.followup','create') then raise exception 'Access to create training records is required';end if;
 if plan.status='cancelled' then raise exception 'A cancelled session cannot create attendee records';end if;
 if p_date is null or coalesce(array_length(p_people,1),0)=0 then raise exception 'Enter the session date and select attendees';end if;
 perform pg_advisory_xact_lock(hashtextextended('training-attendance/'||p_plan_id::text,0));
 for pid in select distinct unnest(p_people) loop
  select * into person from public.people where id=pid and company_id=plan.company_id;
  if not found then raise exception 'All attendees must belong to this company';end if;
  select * into saved from public.training_followup where company_id=plan.company_id and plan_id=p_plan_id and person_id=pid order by created_at limit 1;
  if not found then
   insert into public.training_followup(company_id,plan_id,person_id,person_name,training_topic,training_date,trainer,provider_snapshot,location_snapshot,duration_hours,passed,attendance_status,created_by)
   values(plan.company_id,plan.id,pid,concat_ws(' ',person.first_name,person.last_name),plan.training_topic,p_date,coalesce(p_trainer,plan.trainer),coalesce(plan.training_provider,substring(plan.notes from '\[Training institution / provider: ([^\]]+)\]')),plan.location,plan.duration_hours,null,'pending',auth.uid()) returning * into saved;
  end if;
  return next saved;
 end loop;
end $$;

create or replace function public.review_training_evidence(p_id uuid,p_decision text,p_note text) returns public.training_followup
language plpgsql security invoker set search_path=public,pg_temp as $$
declare saved public.training_followup;
begin
 if p_decision not in ('reviewed','rejected') or nullif(btrim(p_note),'') is null then raise exception 'Enter an evidence review decision and note';end if;
 update public.training_followup set evidence_review_status=p_decision,evidence_review_note=p_note,evidence_reviewed_by=auth.uid(),evidence_reviewed_at=clock_timestamp(),updated_at=clock_timestamp()
 where id=p_id and (company_id=public.auth_company_id() or public.is_sephs_admin()) returning * into saved;
 if not found then raise exception 'Training evidence is unavailable in this company';end if;
 return saved;
end $$;

-- Replace only the four canonical workflow trigger names; all module/section/custom guards remain.
drop trigger if exists training_plan_links on public.training_plan;
create trigger training_plan_links before insert or update on public.training_plan for each row execute function public.guard_training_workflow_links();
drop trigger if exists training_record_links on public.training_followup;
create trigger training_record_links before insert or update on public.training_followup for each row execute function public.guard_training_workflow_links();
drop trigger if exists competency_training_evidence on public.competency_matrix;
create trigger competency_training_evidence before insert or update on public.competency_matrix for each row execute function public.guard_training_workflow_links();
drop trigger if exists induction_explicit_completion on public.induction_records;
create trigger induction_explicit_completion before insert or update on public.induction_records for each row execute function public.guard_training_workflow_links();

-- Exact canonical RPC entry points only: no anonymous/PUBLIC execution and no table/policy grants.
revoke all on function public.create_training_attendance(uuid,uuid[],date,text),public.review_training_evidence(uuid,text,text) from public,anon;
grant execute on function public.create_training_attendance(uuid,uuid[],date,text),public.review_training_evidence(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
