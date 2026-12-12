-- Scoped observed Audits & Inspections setup repair.
-- No historical record/link backfill, reviewer designation, queue DML,
-- worker/producer invocation, schedule change or existing table-policy rewrite.
begin;
set local lock_timeout='5s';
set local search_path=pg_catalog,pg_temp,public;
do $audits_prerequisites$ declare item text;routine oid;begin
 foreach item in array array['companies','profiles','inspections','audit_findings','inspection_items','inspection_actions','checklist_templates','prestart_inspections','action_tracker','notification_settings','notification_queue'] loop
  if to_regclass('public.'||item) is null or not(select relrowsecurity from pg_class where oid=to_regclass('public.'||item)) then raise exception 'Existing Audits dependency % with RLS is required',item;end if;
 end loop;
 foreach item in array array['inspection_reviewer_grants','inspection_escalation_policy'] loop
  if to_regclass('public.'||item) is not null and not(select relrowsecurity from pg_class where oid=to_regclass('public.'||item)) then raise exception 'Existing Audits setup table % must retain RLS',item;end if;
 end loop;
 foreach item in array array['auth.uid()','public.auth_company_id()','public.is_sephs_admin()','public.user_access_allowed(text,text)','public.notification_best_email(text[])','public.notification_html_escape(text)'] loop
  if to_regprocedure(item) is null then raise exception 'Existing Audits authentication/notification helper % is required',item;end if;
 end loop;
 if not exists(select 1 from pg_index where indexrelid=to_regclass('public.notification_queue_idempotency') and indrelid='public.notification_queue'::regclass and indisunique and indisvalid
  and pg_get_indexdef(indexrelid)='CREATE UNIQUE INDEX notification_queue_idempotency ON public.notification_queue USING btree (company_id, idempotency_key) WHERE (idempotency_key IS NOT NULL)') then raise exception 'The existing notification company/key idempotency index is required';end if;
 if not exists(select 1 from pg_constraint where conrelid='public.notification_queue'::regclass and conname='notification_queue_workflow_relationship_check' and contype='c' and regexp_replace(pg_get_constraintdef(oid),' NOT VALID$','')='CHECK (((type = ANY (ARRAY[''test_email''::text, ''system''::text])) OR ((NULLIF(TRIM(BOTH FROM related_module), ''''::text) IS NOT NULL) AND (NULLIF(TRIM(BOTH FROM related_table), ''''::text) IS NOT NULL) AND (related_id IS NOT NULL) AND (NULLIF(TRIM(BOTH FROM related_ref), ''''::text) IS NOT NULL))))') then raise exception 'The exact existing queue relationship guard is required';end if;
 routine:=to_regprocedure('public.assign_inspection_reference()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['b2b063d10dce2ea9d7cce01b21499865','1c540fa6b24cee4c163deafe1ba18b94'])
  and prosecdef=false and provolatile='v' and prorettype='trigger'::regtype and proconfig is not distinct from null
  and coalesce(proargnames,array[]::text[])=array[]::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function assign_inspection_reference differs from its exact reviewed body/security/signature';end if;
 routine:=to_regprocedure('public.guard_inspection_review()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['7bd35b709aa3409f2bd570015da5afae'])
  and prosecdef=false and provolatile='v' and prorettype='trigger'::regtype and proconfig is not distinct from null
  and coalesce(proargnames,array[]::text[])=array[]::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function guard_inspection_review differs from its exact reviewed body/security/signature';end if;
 routine:=to_regprocedure('public.guard_inspection_section_access()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['fc3815868e1b744265ec2fe2afdad3e1'])
  and prosecdef=true and provolatile='v' and prorettype='trigger'::regtype and proconfig is not distinct from array['search_path=pg_catalog, public']::text[]
  and coalesce(proargnames,array[]::text[])=array[]::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function guard_inspection_section_access differs from its exact reviewed body/security/signature';end if;
 routine:=to_regprocedure('public.list_inspection_reviewers(uuid)');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['60a4e9911aaafdc336b62085176ed7c9'])
  and prosecdef=true and provolatile='v' and prorettype='record'::regtype and proconfig is not distinct from array['search_path=public']::text[]
  and coalesce(proargnames,array[]::text[])=array['p_company_id','id','full_name','role','enabled']::text[] and pronargdefaults=0 and proretset=true) then raise exception 'Existing Audits function list_inspection_reviewers differs from its exact reviewed body/security/signature';end if;
 if routine is not null and(not has_function_privilege('authenticated',routine,'EXECUTE') or has_function_privilege('anon',routine,'EXECUTE')) then raise exception 'Existing reviewer RPC rights differ';end if;
 routine:=to_regprocedure('public.set_inspection_reviewer_grant(uuid,boolean)');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['991b6bbe27bdba0329c91e5633b90906'])
  and prosecdef=true and provolatile='v' and prorettype='boolean'::regtype and proconfig is not distinct from array['search_path=public']::text[]
  and coalesce(proargnames,array[]::text[])=array['p_profile_id','p_enabled']::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function set_inspection_reviewer_grant differs from its exact reviewed body/security/signature';end if;
 if routine is not null and(not has_function_privilege('authenticated',routine,'EXECUTE') or has_function_privilege('anon',routine,'EXECUTE')) then raise exception 'Existing reviewer RPC rights differ';end if;
 routine:=to_regprocedure('public.reassign_inspection_reviewer(uuid,uuid)');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['ebf76dbb360beabdec0de486e8d7b7cc'])
  and prosecdef=true and provolatile='v' and prorettype='inspections'::regtype and proconfig is not distinct from array['search_path=public']::text[]
  and coalesce(proargnames,array[]::text[])=array['p_inspection_id','p_reviewer_profile_id']::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function reassign_inspection_reviewer differs from its exact reviewed body/security/signature';end if;
 if routine is not null and(not has_function_privilege('authenticated',routine,'EXECUTE') or has_function_privilege('anon',routine,'EXECUTE')) then raise exception 'Existing reviewer RPC rights differ';end if;
 routine:=to_regprocedure('public.submit_inspection_for_review(uuid,uuid)');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['152ae624cecd7abf0754c1ce79df44ed'])
  and prosecdef=true and provolatile='v' and prorettype='inspections'::regtype and proconfig is not distinct from array['search_path=public']::text[]
  and coalesce(proargnames,array[]::text[])=array['p_inspection_id','p_reviewer_profile_id']::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function submit_inspection_for_review differs from its exact reviewed body/security/signature';end if;
 if routine is not null and(not has_function_privilege('authenticated',routine,'EXECUTE') or has_function_privilege('anon',routine,'EXECUTE')) then raise exception 'Existing reviewer RPC rights differ';end if;
 routine:=to_regprocedure('public.decide_inspection_review(uuid,text,text)');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['86a7cc63549ef31beb97d8ebde485b0a'])
  and prosecdef=true and provolatile='v' and prorettype='inspections'::regtype and proconfig is not distinct from array['search_path=public']::text[]
  and coalesce(proargnames,array[]::text[])=array['p_inspection_id','p_decision','p_notes']::text[] and pronargdefaults=1 and proretset=false) then raise exception 'Existing Audits function decide_inspection_review differs from its exact reviewed body/security/signature';end if;
 if routine is not null and(not has_function_privilege('authenticated',routine,'EXECUTE') or has_function_privilege('anon',routine,'EXECUTE')) then raise exception 'Existing reviewer RPC rights differ';end if;
 routine:=to_regprocedure('public.prepare_next_recurring_inspection()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['d5a4c1bf248c867e1cd02b5b2315d568'])
  and prosecdef=false and provolatile='v' and prorettype='trigger'::regtype and proconfig is not distinct from null
  and coalesce(proargnames,array[]::text[])=array[]::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function prepare_next_recurring_inspection differs from its exact reviewed body/security/signature';end if;
 routine:=to_regprocedure('public.inspection_action_awaiting_verification()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['d9371e2bb4ef887d4e533238f561943a'])
  and prosecdef=false and provolatile='v' and prorettype='trigger'::regtype and proconfig is not distinct from null
  and coalesce(proargnames,array[]::text[])=array[]::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function inspection_action_awaiting_verification differs from its exact reviewed body/security/signature';end if;
 routine:=to_regprocedure('public.process_inspection_due_reminders(date,integer)');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['5729497dedaa556733ac11122859eb81','d7b102b84b415fdecc62467297a3416a'])
  and prosecdef=true and provolatile='v' and prorettype='jsonb'::regtype and proconfig is not distinct from array['search_path=public']::text[]
  and coalesce(proargnames,array[]::text[])=array['p_run_date','p_limit']::text[] and pronargdefaults=2 and proretset=false) then raise exception 'Existing Audits function process_inspection_due_reminders differs from its exact reviewed body/security/signature';end if;
 if routine is not null and(has_function_privilege('authenticated',routine,'EXECUTE') or has_function_privilege('anon',routine,'EXECUTE') or not has_function_privilege('service_role',routine,'EXECUTE')) then raise exception 'The reminder producer must remain service-only';end if;
 routine:=to_regprocedure('public.guard_audit_finding_workflow()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['b2ac781a121a8406665f2ed704590b97'])
  and prosecdef=true and provolatile='v' and prorettype='trigger'::regtype and proconfig is not distinct from array['search_path=pg_catalog, public, pg_temp']::text[]
  and coalesce(proargnames,array[]::text[])=array[]::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function guard_audit_finding_workflow differs from its exact reviewed body/security/signature';end if;
 if routine is not null and(has_function_privilege('authenticated',routine,'EXECUTE') or has_function_privilege('anon',routine,'EXECUTE')) then raise exception 'Private Audits guard execution rights differ';end if;
 routine:=to_regprocedure('public.guard_audit_action_identity()');
 if routine is not null and not exists(select 1 from pg_proc where oid=routine and md5(replace(prosrc,E'\r\n',E'\n'))=any(array['a2f3761cacb992c68b527b8f23e78a4c'])
  and prosecdef=true and provolatile='v' and prorettype='trigger'::regtype and proconfig is not distinct from array['search_path=pg_catalog, public, pg_temp']::text[]
  and coalesce(proargnames,array[]::text[])=array[]::text[] and pronargdefaults=0 and proretset=false) then raise exception 'Existing Audits function guard_audit_action_identity differs from its exact reviewed body/security/signature';end if;
 if routine is not null and(has_function_privilege('authenticated',routine,'EXECUTE') or has_function_privilege('anon',routine,'EXECUTE')) then raise exception 'Private Audits guard execution rights differ';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.inspections'::regclass and tgname='trg_assign_inspection_reference' and not tgisinternal and(tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER trg_assign_inspection_reference BEFORE INSERT ON public.inspections FOR EACH ROW EXECUTE FUNCTION assign_inspection_reference()','CREATE TRIGGER trg_assign_inspection_reference BEFORE INSERT ON public.inspections FOR EACH ROW EXECUTE FUNCTION public.assign_inspection_reference()'))) then raise exception 'Existing Audits trigger trg_assign_inspection_reference differs from its reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.inspections'::regclass and tgname='trg_guard_inspection_review' and not tgisinternal and(tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER trg_guard_inspection_review BEFORE INSERT OR UPDATE ON public.inspections FOR EACH ROW EXECUTE FUNCTION guard_inspection_review()','CREATE TRIGGER trg_guard_inspection_review BEFORE INSERT OR UPDATE ON public.inspections FOR EACH ROW EXECUTE FUNCTION public.guard_inspection_review()'))) then raise exception 'Existing Audits trigger trg_guard_inspection_review differs from its reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.inspections'::regclass and tgname='inspection_section_user_access_guard' and not tgisinternal and(tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER inspection_section_user_access_guard BEFORE INSERT OR DELETE OR UPDATE ON public.inspections FOR EACH ROW EXECUTE FUNCTION guard_inspection_section_access()','CREATE TRIGGER inspection_section_user_access_guard BEFORE INSERT OR DELETE OR UPDATE ON public.inspections FOR EACH ROW EXECUTE FUNCTION public.guard_inspection_section_access()'))) then raise exception 'Existing Audits trigger inspection_section_user_access_guard differs from its reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.inspections'::regclass and tgname='trg_prepare_next_recurring_inspection' and not tgisinternal and(tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER trg_prepare_next_recurring_inspection AFTER INSERT OR UPDATE OF status, review_status ON public.inspections FOR EACH ROW EXECUTE FUNCTION prepare_next_recurring_inspection()','CREATE TRIGGER trg_prepare_next_recurring_inspection AFTER INSERT OR UPDATE OF status, review_status ON public.inspections FOR EACH ROW EXECUTE FUNCTION public.prepare_next_recurring_inspection()'))) then raise exception 'Existing Audits trigger trg_prepare_next_recurring_inspection differs from its reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.action_tracker'::regclass and tgname='trg_inspection_action_awaiting_verification' and not tgisinternal and(tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER trg_inspection_action_awaiting_verification AFTER UPDATE OF status ON public.action_tracker FOR EACH ROW EXECUTE FUNCTION inspection_action_awaiting_verification()','CREATE TRIGGER trg_inspection_action_awaiting_verification AFTER UPDATE OF status ON public.action_tracker FOR EACH ROW EXECUTE FUNCTION public.inspection_action_awaiting_verification()'))) then raise exception 'Existing Audits trigger trg_inspection_action_awaiting_verification differs from its reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.audit_findings'::regclass and tgname='audits_finding_workflow_guard' and not tgisinternal and(tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER audits_finding_workflow_guard BEFORE INSERT OR UPDATE ON public.audit_findings FOR EACH ROW EXECUTE FUNCTION guard_audit_finding_workflow()','CREATE TRIGGER audits_finding_workflow_guard BEFORE INSERT OR UPDATE ON public.audit_findings FOR EACH ROW EXECUTE FUNCTION public.guard_audit_finding_workflow()'))) then raise exception 'Existing Audits trigger audits_finding_workflow_guard differs from its reviewed binding';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.action_tracker'::regclass and tgname='audits_action_identity_guard' and not tgisinternal and(tgenabled<>'O' or pg_get_triggerdef(oid) not in('CREATE TRIGGER audits_action_identity_guard BEFORE INSERT OR UPDATE OF id, company_id, source_module, source_id, action_no ON public.action_tracker FOR EACH ROW EXECUTE FUNCTION guard_audit_action_identity()','CREATE TRIGGER audits_action_identity_guard BEFORE INSERT OR UPDATE OF id, company_id, source_module, source_id, action_no ON public.action_tracker FOR EACH ROW EXECUTE FUNCTION public.guard_audit_action_identity()'))) then raise exception 'Existing Audits trigger audits_action_identity_guard differs from its reviewed binding';end if;
end $audits_prerequisites$;
create temporary table audits_review_existing_rights on commit drop as select oid,proowner,proacl from pg_proc where oid=any(array[to_regprocedure('public.assign_inspection_reference()')::oid,to_regprocedure('public.guard_inspection_review()')::oid,to_regprocedure('public.guard_inspection_section_access()')::oid,to_regprocedure('public.list_inspection_reviewers(uuid)')::oid,to_regprocedure('public.set_inspection_reviewer_grant(uuid,boolean)')::oid,to_regprocedure('public.reassign_inspection_reviewer(uuid,uuid)')::oid,to_regprocedure('public.submit_inspection_for_review(uuid,uuid)')::oid,to_regprocedure('public.decide_inspection_review(uuid,text,text)')::oid,to_regprocedure('public.prepare_next_recurring_inspection()')::oid,to_regprocedure('public.inspection_action_awaiting_verification()')::oid,to_regprocedure('public.process_inspection_due_reminders(date,integer)')::oid,to_regprocedure('public.guard_audit_finding_workflow()')::oid,to_regprocedure('public.guard_audit_action_identity()')::oid]);
alter table audits_review_existing_rights enable row level security;
create temporary table audits_review_existing_tables on commit drop as select relname,relacl from pg_class where oid in(to_regclass('public.inspection_reviewer_grants'),to_regclass('public.inspection_escalation_policy'));
alter table audits_review_existing_tables enable row level security;
alter table public.inspections add column if not exists equipment_asset_id uuid;
alter table public.inspections add column if not exists recurrence_interval text not null default 'none'::text;
alter table public.inspections add column if not exists reminder_days integer not null default 7;
alter table public.inspections add column if not exists recurrence_origin_id uuid;
alter table public.inspections add column if not exists next_due_date date;
alter table public.inspections add column if not exists review_status text not null default 'draft'::text;
alter table public.inspections add column if not exists reviewer_profile_id uuid;
alter table public.inspections add column if not exists reviewed_by_profile_id uuid;
alter table public.inspections add column if not exists submitted_at timestamp with time zone;
alter table public.inspections add column if not exists reviewed_at timestamp with time zone;
alter table public.inspections add column if not exists review_notes text;
alter table public.audit_findings add column if not exists linked_action_id uuid;
alter table public.audit_findings add column if not exists verification_evidence text;
create table if not exists public.inspection_reviewer_grants(
 company_id uuid not null references public.companies(id) on delete cascade,
 profile_id uuid not null references public.profiles(id) on delete cascade,
 enabled boolean not null default true,granted_by uuid references public.profiles(id),updated_at timestamptz not null default now(),primary key(company_id,profile_id));
alter table public.inspection_reviewer_grants enable row level security;
create table if not exists public.inspection_escalation_policy(
 company_id uuid primary key references public.companies(id) on delete cascade,
 enabled boolean not null default true,due_soon_days integer not null default 7,
 level_1_overdue_days integer not null default 1,level_2_overdue_days integer not null default 7,level_3_overdue_days integer not null default 21,
 updated_at timestamptz not null default now(),
 constraint inspection_escalation_order_check check(due_soon_days between 0 and 90 and level_1_overdue_days>=1 and level_2_overdue_days>level_1_overdue_days and level_3_overdue_days>level_2_overdue_days));
alter table public.inspection_escalation_policy enable row level security;
do $audits_columns$ declare item record;actual record;begin
 for item in select * from(values
 ('inspections','equipment_asset_id','uuid',false,null),
 ('inspections','recurrence_interval','text',true,'''none''::text'),
 ('inspections','reminder_days','integer',true,'7'),
 ('inspections','recurrence_origin_id','uuid',false,null),
 ('inspections','next_due_date','date',false,null),
 ('inspections','review_status','text',true,'''draft''::text'),
 ('inspections','reviewer_profile_id','uuid',false,null),
 ('inspections','reviewed_by_profile_id','uuid',false,null),
 ('inspections','submitted_at','timestamp with time zone',false,null),
 ('inspections','reviewed_at','timestamp with time zone',false,null),
 ('inspections','review_notes','text',false,null),
 ('audit_findings','linked_action_id','uuid',false,null),
 ('audit_findings','verification_evidence','text',false,null),
 ('inspection_reviewer_grants','company_id','uuid',true,null),
 ('inspection_reviewer_grants','profile_id','uuid',true,null),
 ('inspection_reviewer_grants','enabled','boolean',true,'true'),
 ('inspection_reviewer_grants','granted_by','uuid',false,null),
 ('inspection_reviewer_grants','updated_at','timestamp with time zone',true,'now()'),
 ('inspection_escalation_policy','company_id','uuid',true,null),
 ('inspection_escalation_policy','enabled','boolean',true,'true'),
 ('inspection_escalation_policy','due_soon_days','integer',true,'7'),
 ('inspection_escalation_policy','level_1_overdue_days','integer',true,'1'),
 ('inspection_escalation_policy','level_2_overdue_days','integer',true,'7'),
 ('inspection_escalation_policy','level_3_overdue_days','integer',true,'21'),
 ('inspection_escalation_policy','updated_at','timestamp with time zone',true,'now()')
 ) reviewed(table_name,column_name,type_name,not_null,default_expr) loop
  select format_type(a.atttypid,a.atttypmod) type_name,a.attnotnull not_null,pg_get_expr(d.adbin,d.adrelid) default_expr into actual from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
   where a.attrelid=to_regclass('public.'||item.table_name) and a.attname=item.column_name and a.attnum>0 and not a.attisdropped;
  if not found or actual.type_name is distinct from item.type_name or actual.not_null is distinct from item.not_null or actual.default_expr is distinct from item.default_expr then raise exception 'Unknown Audits column %.%',item.table_name,item.column_name;end if;
 end loop;
end $audits_columns$;
do $audits_constraint$ declare actual text;begin
 select pg_get_constraintdef(oid) into actual from pg_constraint where conrelid='public.inspections'::regclass and conname='inspections_review_status_check';
 if actual is not null and actual<>'CHECK ((review_status = ANY (ARRAY[''draft''::text, ''pending_review''::text, ''changes_requested''::text, ''approved''::text])))' then raise exception 'Unknown Audits constraint inspections_review_status_check';end if;
 if actual is distinct from 'CHECK ((review_status = ANY (ARRAY[''draft''::text, ''pending_review''::text, ''changes_requested''::text, ''approved''::text])))' then alter table public.inspections add constraint inspections_review_status_check CHECK ((review_status = ANY (ARRAY['draft'::text, 'pending_review'::text, 'changes_requested'::text, 'approved'::text])));end if;
end $audits_constraint$;
do $audits_constraint$ declare actual text;begin
 select pg_get_constraintdef(oid) into actual from pg_constraint where conrelid='public.inspections'::regclass and conname='inspections_recurrence_interval_check';
 if actual is not null and actual<>'CHECK ((recurrence_interval = ANY (ARRAY[''none''::text, ''weekly''::text, ''monthly''::text, ''quarterly''::text, ''annual''::text])))' then raise exception 'Unknown Audits constraint inspections_recurrence_interval_check';end if;
 if actual is distinct from 'CHECK ((recurrence_interval = ANY (ARRAY[''none''::text, ''weekly''::text, ''monthly''::text, ''quarterly''::text, ''annual''::text])))' then alter table public.inspections add constraint inspections_recurrence_interval_check CHECK ((recurrence_interval = ANY (ARRAY['none'::text, 'weekly'::text, 'monthly'::text, 'quarterly'::text, 'annual'::text])));end if;
end $audits_constraint$;
do $audits_constraint$ declare actual text;begin
 select pg_get_constraintdef(oid) into actual from pg_constraint where conrelid='public.inspections'::regclass and conname='inspections_reminder_days_check';
 if actual is not null and actual<>'CHECK (((reminder_days >= 0) AND (reminder_days <= 90)))' then raise exception 'Unknown Audits constraint inspections_reminder_days_check';end if;
 if actual is distinct from 'CHECK (((reminder_days >= 0) AND (reminder_days <= 90)))' then alter table public.inspections add constraint inspections_reminder_days_check CHECK (((reminder_days >= 0) AND (reminder_days <= 90)));end if;
end $audits_constraint$;
do $audits_constraint$ declare actual text;begin
 select pg_get_constraintdef(oid) into actual from pg_constraint where conrelid='public.audit_findings'::regclass and conname='audit_findings_status_check';
 if actual is not null and actual<>'CHECK ((status = ANY (ARRAY[''open''::text, ''in_progress''::text, ''awaiting_verification''::text, ''closed''::text, ''accepted''::text])))' and actual<>'CHECK ((status = ANY (ARRAY[''open''::text, ''in_progress''::text, ''closed''::text, ''accepted''::text])))' then raise exception 'Unknown Audits constraint audit_findings_status_check';end if;
 if actual is distinct from 'CHECK ((status = ANY (ARRAY[''open''::text, ''in_progress''::text, ''awaiting_verification''::text, ''closed''::text, ''accepted''::text])))' then if actual is not null then alter table public.audit_findings drop constraint audit_findings_status_check;end if;alter table public.audit_findings add constraint audit_findings_status_check CHECK ((status = ANY (ARRAY['open'::text, 'in_progress'::text, 'awaiting_verification'::text, 'closed'::text, 'accepted'::text])));end if;
end $audits_constraint$;
do $audits_index$ begin
 if to_regclass('public.inspections_company_equipment_asset_idx') is not null and pg_get_indexdef(to_regclass('public.inspections_company_equipment_asset_idx'))<>'CREATE INDEX inspections_company_equipment_asset_idx ON public.inspections USING btree (company_id, equipment_asset_id) WHERE (equipment_asset_id IS NOT NULL)' then raise exception 'Unknown Audits index inspections_company_equipment_asset_idx';end if;
end $audits_index$;
create index if not exists inspections_company_equipment_asset_idx on public.inspections(company_id, equipment_asset_id) where equipment_asset_id IS NOT NULL;
do $audits_index$ begin
 if to_regclass('public.inspections_recurrence_origin_idx') is not null and pg_get_indexdef(to_regclass('public.inspections_recurrence_origin_idx'))<>'CREATE UNIQUE INDEX inspections_recurrence_origin_idx ON public.inspections USING btree (recurrence_origin_id) WHERE (recurrence_origin_id IS NOT NULL)' then raise exception 'Unknown Audits index inspections_recurrence_origin_idx';end if;
end $audits_index$;
create unique index if not exists inspections_recurrence_origin_idx on public.inspections(recurrence_origin_id) where recurrence_origin_id IS NOT NULL;
do $audits_index$ begin
 if to_regclass('public.audit_findings_linked_action_idx') is not null and pg_get_indexdef(to_regclass('public.audit_findings_linked_action_idx'))<>'CREATE INDEX audit_findings_linked_action_idx ON public.audit_findings USING btree (linked_action_id) WHERE (linked_action_id IS NOT NULL)' then raise exception 'Unknown Audits index audit_findings_linked_action_idx';end if;
end $audits_index$;
create index if not exists audit_findings_linked_action_idx on public.audit_findings(linked_action_id) where linked_action_id IS NOT NULL;
-- Compile policy expressions so validation preserves parser grouping.
create temporary table audits_review_policy_scope(
 company_id uuid primary key,
 enabled boolean not null default true,due_soon_days integer not null default 7,
 level_1_overdue_days integer not null default 1,level_2_overdue_days integer not null default 7,level_3_overdue_days integer not null default 21,
 updated_at timestamptz not null default now(),check(due_soon_days between 0 and 90 and level_1_overdue_days>=1 and level_2_overdue_days>level_1_overdue_days and level_3_overdue_days>level_2_overdue_days)) on commit drop;
alter table audits_review_policy_scope enable row level security;
create temporary table audits_review_grants_schema(
 company_id uuid not null,profile_id uuid not null,
 enabled boolean not null default true,granted_by uuid,updated_at timestamptz not null default now(),primary key(company_id,profile_id)) on commit drop;
alter table audits_review_grants_schema enable row level security;
do $audits_setup_constraints$ declare item record;expected jsonb;actual jsonb;begin
 for item in select * from(values('public.inspection_escalation_policy','audits_review_policy_scope'),('public.inspection_reviewer_grants','audits_review_grants_schema')) targets(actual_name,expected_name) loop
  select jsonb_agg(jsonb_build_array(contype,convalidated,condeferrable,condeferred,pg_get_constraintdef(oid)) order by contype,pg_get_constraintdef(oid)) into expected from pg_constraint where conrelid=to_regclass(item.expected_name) and contype<>'f';
  select jsonb_agg(jsonb_build_array(contype,convalidated,condeferrable,condeferred,pg_get_constraintdef(oid)) order by contype,pg_get_constraintdef(oid)) into actual from pg_constraint where conrelid=to_regclass(item.actual_name) and contype<>'f';
  if actual is distinct from expected then raise exception 'Unknown Audits setup constraint on %',item.actual_name;end if;
  select jsonb_agg(jsonb_build_array(convalidated,condeferrable,condeferred,pg_get_constraintdef(oid)) order by pg_get_constraintdef(oid)) into actual from pg_constraint where conrelid=to_regclass(item.actual_name) and contype='f';
  expected:=case when item.actual_name='public.inspection_escalation_policy' then
   '[[true,false,false,"FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE"]]'::jsonb else
   '[[true,false,false,"FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE"],[true,false,false,"FOREIGN KEY (granted_by) REFERENCES profiles(id)"],[true,false,false,"FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE"]]'::jsonb end;
  if actual is distinct from expected then raise exception 'Unknown Audits setup foreign key on %',item.actual_name;end if;
 end loop;
end $audits_setup_constraints$;
create policy inspection_escalation_read on audits_review_policy_scope for select to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and(p.role='sephs_admin' or p.company_id=audits_review_policy_scope.company_id)));
create policy inspection_escalation_manage on audits_review_policy_scope for all to authenticated
 using(exists(select 1 from public.profiles p where p.id=auth.uid() and(p.role='sephs_admin' or(p.company_id=audits_review_policy_scope.company_id and p.role in('admin','hse_manager')))))
 with check(exists(select 1 from public.profiles p where p.id=auth.uid() and(p.role='sephs_admin' or(p.company_id=audits_review_policy_scope.company_id and p.role in('admin','hse_manager')))));
create policy audits_escalation_access on audits_review_policy_scope as restrictive for all to authenticated
 using(public.user_access_allowed('inspection','view') and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active' and(p.role='sephs_admin' or p.company_id=audits_review_policy_scope.company_id)))
 with check(public.user_access_allowed('inspection','view') and public.user_access_allowed('inspection','edit') and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active' and(p.role='sephs_admin' or p.company_id=audits_review_policy_scope.company_id)));
do $audits_policies$ declare expected record;actual record;qual text;check_expr text;begin
 if exists(select 1 from pg_policy where polrelid='public.inspection_reviewer_grants'::regclass) then raise exception 'Unknown direct reviewer-grant policy';end if;
 if exists(select 1 from pg_policy where polrelid='public.inspection_escalation_policy'::regclass and polname not in('inspection_escalation_read','inspection_escalation_manage','audits_escalation_access')) then raise exception 'Unknown inspection escalation policy';end if;
 for expected in select *,pg_get_expr(polqual,polrelid) qual,pg_get_expr(polwithcheck,polrelid) check_expr from pg_policy where polrelid='audits_review_policy_scope'::regclass loop
  select *,pg_get_expr(polqual,polrelid) qual,pg_get_expr(polwithcheck,polrelid) check_expr into actual from pg_policy where polrelid='public.inspection_escalation_policy'::regclass and polname=expected.polname;
  qual:=replace(expected.qual,'audits_review_policy_scope.','inspection_escalation_policy.');check_expr:=replace(expected.check_expr,'audits_review_policy_scope.','inspection_escalation_policy.');
  if found then
   if actual.polcmd is distinct from expected.polcmd or actual.polpermissive is distinct from expected.polpermissive or actual.polroles is distinct from expected.polroles
    or regexp_replace(actual.qual,'[[:space:]]+',' ','g') is distinct from regexp_replace(qual,'[[:space:]]+',' ','g')
    or regexp_replace(actual.check_expr,'[[:space:]]+',' ','g') is distinct from regexp_replace(check_expr,'[[:space:]]+',' ','g') then raise exception 'Unknown grouped Audits escalation policy %',expected.polname;end if;
  else
   execute format('create policy %I on public.inspection_escalation_policy %s for %s to authenticated%s%s',expected.polname,case when expected.polpermissive then '' else 'as restrictive' end,case when expected.polcmd='r' then 'select' else 'all' end,case when qual is null then '' else ' using('||qual||')' end,case when check_expr is null then '' else ' with check('||check_expr||')' end);
  end if;
 end loop;
 if not exists(select 1 from audits_review_existing_tables where relname='inspection_reviewer_grants') then revoke all on public.inspection_reviewer_grants from public,anon,authenticated;end if;
 if not exists(select 1 from audits_review_existing_tables where relname='inspection_escalation_policy') then revoke all on public.inspection_escalation_policy from public,anon,authenticated;grant select,insert,update on public.inspection_escalation_policy to authenticated;end if;
 if exists(select 1 from audits_review_existing_tables old join pg_class current on current.oid=to_regclass('public.'||old.relname) where current.relacl is distinct from old.relacl) then raise exception 'Existing Audits table ACL changed';end if;
end $audits_policies$;
do $restore_audits_function$ begin
 if to_regprocedure('public.assign_inspection_reference()') is null or(select md5(replace(prosrc,E'\r\n',E'\n')) from pg_proc where oid=to_regprocedure('public.assign_inspection_reference()'))='1c540fa6b24cee4c163deafe1ba18b94' then
  execute $reviewed_audits_definition$CREATE OR REPLACE FUNCTION public.assign_inspection_reference()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare prefix text; yr text; serial_no bigint;
begin
  if nullif(new.reference_no, '') is not null then return new; end if;
  prefix := case new.inspection_type
    when 'workplace' then 'WI' when 'fire' then 'FS' when 'ppe' then 'PPE'
    when 'equipment' then 'EQ' when 'environmental' then 'ENV'
    when 'iso_audit' then 'ISO' when 'internal_audit' then 'AUD'
    when 'supplier_audit' then 'SA' when 'contractor_audit' then 'CA'
    when 'regulatory' then 'REG' when 'behavioral' then 'BBO'
    when 'prestart' then 'PS' else 'INS' end;
  yr := to_char(coalesce(new.inspection_date, current_date), 'YYYY');
  perform pg_advisory_xact_lock(hashtextextended(coalesce(new.company_id::text, '') || ':' || prefix || ':' || yr, 0));
  select coalesce(max(substring(reference_no from '[0-9]+$')::bigint), 0)+1 into serial_no
    from public.inspections
   where company_id is not distinct from new.company_id
     and reference_no like prefix || '-' || yr || '-%'
     and reference_no ~ ('^' || prefix || '-' || yr || '-[0-9]+$');
  new.reference_no := prefix || '-' || yr || '-' || lpad(serial_no::text, greatest(3, length(serial_no::text)), '0');
  return new;
end $function$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.guard_inspection_review()') is null then
  execute $reviewed_audits_definition$create or replace function public.guard_inspection_review()
returns trigger language plpgsql as $$
declare reviewer public.profiles%rowtype;
begin
  -- Pre-start GO/HOLD/STOP has its own supervisor sign-off and must remain usable.
  if tg_op='UPDATE' and (old.inspection_type='prestart') is distinct from
     (new.inspection_type='prestart') then
    raise exception 'Pre-start and reviewed inspection workflows cannot be interchanged';
  end if;
  if new.inspection_type='prestart' then return new; end if;
  if tg_op='UPDATE' then
    if old.review_status in ('pending_review','approved')
       and coalesce(current_setting('auris.inspection_review_decision',true),'') <> 'allowed' then
      raise exception 'Submitted or approved inspections cannot be edited; request changes through the review workflow';
    end if;
    if (new.review_status,new.reviewed_by_profile_id,new.reviewed_at,new.review_notes,new.submitted_at,
        new.sign_reviewer,new.sign_reviewer_date,new.reviewed_by,new.reviewed_date)
       is distinct from
       (old.review_status,old.reviewed_by_profile_id,old.reviewed_at,old.review_notes,old.submitted_at,
        old.sign_reviewer,old.sign_reviewer_date,old.reviewed_by,old.reviewed_date)
       and coalesce(current_setting('auris.inspection_review_decision',true),'') <> 'allowed' then
      raise exception 'Use the inspection review workflow to change review fields';
    end if;
    if new.status in ('completed','closed') and old.status is distinct from new.status
       and coalesce(current_setting('auris.inspection_review_decision',true),'') <> 'allowed' then
      raise exception 'Submit and approve the inspection through the review workflow';
    end if;
  elsif new.review_status <> 'draft' or new.reviewed_by_profile_id is not null or new.reviewed_at is not null
    or new.sign_reviewer is not null or new.sign_reviewer_date is not null
    or new.reviewed_by is not null or new.reviewed_date is not null then
    raise exception 'A new inspection must start as a draft';
  end if;
  if tg_op='INSERT' and new.status in ('completed','closed') then
    raise exception 'A new inspection must be submitted for review before completion';
  end if;
  if new.reviewer_profile_id is not null and new.review_status='pending_review' then
    select * into reviewer from public.profiles where id=new.reviewer_profile_id;
    if not found or reviewer.status<>'active' or reviewer.company_id is distinct from new.company_id
       or not exists(select 1 from public.inspection_reviewer_grants grant_row
          where grant_row.company_id=new.company_id and grant_row.profile_id=reviewer.id
            and grant_row.enabled) then
      raise exception 'Choose a designated reviewer in the inspection company';
    end if;
    if new.reviewer_profile_id=new.created_by then
      raise exception 'An inspector cannot review their own inspection';
    end if;
  end if;
  return new;
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.guard_inspection_section_access()') is null then
  execute $reviewed_audits_definition$create or replace function public.guard_inspection_section_access() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare record_type text;
begin
 if auth.uid() is null then if tg_op='DELETE' then return old;else return new;end if;end if;
 if tg_op in ('UPDATE','DELETE') and not public.user_access_allowed('inspection.'||coalesce(old.inspection_type,'workplace'),'view') then raise exception 'Inspection section unavailable' using errcode='42501';end if;
 if tg_op in ('INSERT','UPDATE') and not public.user_access_allowed('inspection.'||coalesce(new.inspection_type,'workplace'),'view') then raise exception 'Inspection section unavailable' using errcode='42501';end if;
 if tg_op='DELETE' then return old;else return new;end if;
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.list_inspection_reviewers(uuid)') is null then
  execute $reviewed_audits_definition$create or replace function public.list_inspection_reviewers(p_company_id uuid)
returns table(id uuid,full_name text,role text,enabled boolean)
language plpgsql security definer set search_path to 'public' as $$
declare actor public.profiles%rowtype;
begin
  select * into actor from public.profiles where profiles.id=auth.uid();
  if not found or (actor.role<>'sephs_admin' and actor.company_id is distinct from p_company_id)
     or not public.user_access_allowed('inspection','view') then
    raise exception 'Inspection access is required to list reviewers';
  end if;
  return query select p.id,p.full_name,p.role,coalesce(grant_row.enabled,false)
    from public.profiles p
    left join public.inspection_reviewer_grants grant_row
      on grant_row.company_id=p.company_id and grant_row.profile_id=p.id
    where p.company_id=p_company_id
      and p.status='active'
    order by p.full_name,p.id;
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.set_inspection_reviewer_grant(uuid,boolean)') is null then
  execute $reviewed_audits_definition$create or replace function public.set_inspection_reviewer_grant(p_profile_id uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare actor public.profiles%rowtype; reviewer public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid();
  select * into reviewer from public.profiles where id=p_profile_id;
  if actor.id is null or reviewer.id is null or reviewer.status<>'active'
     or actor.role not in ('sephs_admin','admin','hse_manager')
     or (actor.role<>'sephs_admin' and actor.company_id is distinct from reviewer.company_id)
     or not public.user_access_allowed('inspection','edit') then
    raise exception 'Only an inspection administrator may designate reviewers in their company';
  end if;
  if not p_enabled and exists(select 1 from public.inspections i
    where i.company_id=reviewer.company_id and i.reviewer_profile_id=reviewer.id
      and i.review_status='pending_review') then
    raise exception 'Resolve or reassign pending inspection reviews before removing this reviewer';
  end if;
  insert into public.inspection_reviewer_grants(company_id,profile_id,enabled,granted_by,updated_at)
    values(reviewer.company_id,reviewer.id,p_enabled,actor.id,now())
    on conflict(company_id,profile_id) do update
      set enabled=excluded.enabled,granted_by=excluded.granted_by,updated_at=excluded.updated_at;
  return true;
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.reassign_inspection_reviewer(uuid,uuid)') is null then
  execute $reviewed_audits_definition$create or replace function public.reassign_inspection_reviewer(p_inspection_id uuid,p_reviewer_profile_id uuid)
returns public.inspections language plpgsql security definer set search_path to 'public' as $$
declare item public.inspections%rowtype; actor public.profiles%rowtype; reviewer public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid();
  select * into item from public.inspections where id=p_inspection_id for update;
  select * into reviewer from public.profiles where id=p_reviewer_profile_id;
  if item.id is null or actor.id is null or reviewer.id is null
     or actor.role not in ('sephs_admin','admin','hse_manager')
     or (actor.role<>'sephs_admin' and actor.company_id is distinct from item.company_id)
     or item.review_status<>'pending_review' or reviewer.company_id is distinct from item.company_id
     or reviewer.id=item.created_by or reviewer.status<>'active'
     or not public.user_access_allowed('inspection','edit')
     or not exists(select 1 from public.inspection_reviewer_grants grant_row
       where grant_row.company_id=item.company_id and grant_row.profile_id=reviewer.id and grant_row.enabled) then
    raise exception 'Only an inspection administrator may reassign pending review to another designated reviewer';
  end if;
  perform set_config('auris.inspection_review_decision','allowed',true);
  update public.inspections set reviewer_profile_id=reviewer.id,updated_at=now()
    where id=item.id returning * into item;
  return item;
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.submit_inspection_for_review(uuid,uuid)') is null then
  execute $reviewed_audits_definition$create or replace function public.submit_inspection_for_review(p_inspection_id uuid,p_reviewer_profile_id uuid)
returns public.inspections language plpgsql security definer set search_path to 'public' as $$
declare item public.inspections%rowtype; actor public.profiles%rowtype; reviewer public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid();
  select * into item from public.inspections where id=p_inspection_id for update;
  if not found or actor.id is null or (actor.role<>'sephs_admin' and actor.company_id is distinct from item.company_id)
     or not public.user_access_allowed('inspection','edit') then raise exception 'Inspection edit access is required'; end if;
  if item.review_status not in ('draft','changes_requested') then raise exception 'This inspection is already submitted or approved'; end if;
  if item.inspection_type='prestart' then raise exception 'Pre-start decisions use supervisor sign-off, not audit review'; end if;
  select * into reviewer from public.profiles where id=p_reviewer_profile_id and company_id=item.company_id;
  if not found or reviewer.status<>'active' or not exists(select 1 from public.inspection_reviewer_grants grant_row
      where grant_row.company_id=item.company_id and grant_row.profile_id=reviewer.id and grant_row.enabled)
     or reviewer.id=actor.id then raise exception 'Choose another authorised reviewer in this company'; end if;
  if item.inspection_date is null or nullif(trim(coalesce(item.site,'')),'') is null
     or coalesce(jsonb_array_length(coalesce(item.items,'[]'::jsonb)),0)=0 then
    raise exception 'Add a site, inspection date and checklist before submission';
  end if;
  if exists(select 1 from jsonb_array_elements(coalesce(item.items,'[]'::jsonb)) as answer(value)
    where coalesce(answer.value->>'result','') not in ('good','insufficient','na')) then
    raise exception 'Answer every checklist item before submission';
  end if;
  perform set_config('auris.inspection_review_decision','allowed',true);
  update public.inspections set status='in_progress',review_status='pending_review',
    reviewer_profile_id=reviewer.id,submitted_at=now(),reviewed_by_profile_id=null,
    reviewed_at=null,review_notes=null,sign_reviewer=null,sign_reviewer_date=null,updated_at=now()
  where id=item.id returning * into item;
  return item;
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.decide_inspection_review(uuid,text,text)') is null then
  execute $reviewed_audits_definition$create or replace function public.decide_inspection_review(p_inspection_id uuid,p_decision text,p_notes text default null)
returns public.inspections language plpgsql security definer set search_path to 'public' as $$
declare item public.inspections%rowtype; actor public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid();
  select * into item from public.inspections where id=p_inspection_id for update;
  if not found or actor.id is null or actor.status<>'active' or actor.id is distinct from item.reviewer_profile_id
     or actor.company_id is distinct from item.company_id
     or not exists(select 1 from public.inspection_reviewer_grants grant_row
       where grant_row.company_id=item.company_id and grant_row.profile_id=actor.id and grant_row.enabled)
     or actor.id=item.created_by or not public.user_access_allowed('inspection','view') then
    raise exception 'Only the assigned independent reviewer may decide this inspection';
  end if;
  if item.review_status<>'pending_review' then raise exception 'This inspection is not awaiting review'; end if;
  if p_decision not in ('approved','changes_requested') then raise exception 'Invalid review decision'; end if;
  if p_decision='changes_requested' and nullif(trim(coalesce(p_notes,'')),'') is null then
    raise exception 'A reason is required when requesting changes';
  end if;
  perform set_config('auris.inspection_review_decision','allowed',true);
  update public.inspections set review_status=p_decision,reviewed_by_profile_id=actor.id,
    reviewed_at=now(),reviewed_by=actor.full_name,reviewed_date=current_date,
    sign_reviewer=case when p_decision='approved' then actor.full_name else null end,
    sign_reviewer_date=case when p_decision='approved' then current_date else null end,
    review_notes=nullif(trim(coalesce(p_notes,'')),''),
    status=case when p_decision='approved' then 'completed' else 'in_progress' end,updated_at=now()
  where id=item.id returning * into item;
  return item;
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.prepare_next_recurring_inspection()') is null then
  execute $reviewed_audits_definition$create or replace function public.prepare_next_recurring_inspection()
returns trigger language plpgsql as $$
declare due_on date;
begin
  if new.status not in ('completed','closed') or new.review_status <> 'approved'
     or new.recurrence_interval='none' then return new; end if;
  if tg_op='UPDATE' then
    if old.review_status='approved' then return new; end if;
  end if;
  due_on:=coalesce(new.inspection_date,current_date)+case new.recurrence_interval
    when 'weekly' then interval '7 days' when 'monthly' then interval '1 month'
    when 'quarterly' then interval '3 months' else interval '1 year' end;
  update public.inspections set next_due_date=due_on where id=new.id;
  insert into public.inspections
    (company_id,inspection_type,site,if_site,department,inspection_date,if_date,planned_date,
     inspector,if_by,audit_standard,audit_scope,lead_auditor,audit_team,auditee,priority,status,
     items,created_by,equipment_asset_id,recurrence_interval,reminder_days,recurrence_origin_id)
  values (new.company_id,new.inspection_type,new.site,new.if_site,new.department,due_on,due_on,due_on,
    new.inspector,new.if_by,new.audit_standard,new.audit_scope,new.lead_auditor,new.audit_team,
    new.auditee,new.priority,'open',
    (select coalesce(jsonb_agg(checklist_item.value-'result'-'observation'),'[]'::jsonb)
      from jsonb_array_elements(coalesce(new.items,'[]'::jsonb)) as checklist_item(value)),
    new.created_by,new.equipment_asset_id,new.recurrence_interval,new.reminder_days,new.id)
  on conflict (recurrence_origin_id) where recurrence_origin_id is not null do nothing;
  return new;
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.inspection_action_awaiting_verification()') is null then
  execute $reviewed_audits_definition$create or replace function public.inspection_action_awaiting_verification()
returns trigger language plpgsql as $$
begin
  if new.source_module = 'inspection' and new.status in ('pending_verification','pending_closure','closed')
     and old.status is distinct from new.status then
    update public.audit_findings
       set status='awaiting_verification',updated_at=now()
     where company_id is not distinct from new.company_id and linked_action_id=new.id
       and status in ('open','in_progress');
  end if;
  return new;
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.process_inspection_due_reminders(date,integer)') is null or(select md5(replace(prosrc,E'\r\n',E'\n')) from pg_proc where oid=to_regprocedure('public.process_inspection_due_reminders(date,integer)'))='d7b102b84b415fdecc62467297a3416a' then
  execute $reviewed_audits_definition$create or replace function public.process_inspection_due_reminders(
  p_run_date date default current_date,p_limit integer default 1000)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare queued_count integer;
begin
  with due_items as (
    select i.*,coalesce(pol.due_soon_days,7) as due_window,
      coalesce(pol.level_1_overdue_days,1) as level_1,
      coalesce(pol.level_2_overdue_days,7) as level_2,
      coalesce(pol.level_3_overdue_days,21) as level_3,
      p_run_date-i.planned_date as overdue_days
    from public.inspections i
    left join public.inspection_escalation_policy pol on pol.company_id=i.company_id
    join public.notification_settings ns on ns.company_id=i.company_id
    where i.status in ('open','in_progress') and i.planned_date is not null
      and coalesce(pol.enabled,true) and coalesce(ns.email_enabled,true)
      and coalesce(ns.notify_on_audit,true)
      and i.planned_date<=p_run_date+least(coalesce(i.reminder_days,7),coalesce(pol.due_soon_days,7))
    order by i.planned_date,i.id
    limit greatest(1,least(coalesce(p_limit,1000),5000))
  ), staged as (
    select i.*,
      case when overdue_days>=level_3 then 'escalation_3'
           when overdue_days>=level_2 then 'escalation_2'
           when overdue_days>=level_1 then 'escalation_1'
           when overdue_days>0 then 'overdue_initial' else 'due_soon' end as stage,
      case when overdue_days>=level_3 then 3 when overdue_days>=level_2 then 2
           when overdue_days>=level_1 then 1 else 0 end as level
    from due_items i
  ), recipients as (
    select i.*,p.id as recipient_id,p.full_name as recipient_name,
      public.notification_best_email(array[p.real_email,p.email]) as recipient_email
    from staged i join public.profiles p on p.company_id=i.company_id
    where (
      (nullif(trim(coalesce(i.inspector,i.performed_by,i.if_by,'')),'') is not null
       and regexp_replace(lower(coalesce(p.full_name,'')),'[^a-z0-9]+','','g')=
         regexp_replace(lower(coalesce(i.inspector,i.performed_by,i.if_by,'')),'[^a-z0-9]+','','g'))
      or (i.level>=1 and p.role in ('supervisor','site_manager'))
      or (i.level>=2 and p.role in ('manager','hse_manager'))
      or (i.level>=3 and p.role in ('executive','admin','sephs_admin'))
    ) and public.notification_best_email(array[p.real_email,p.email]) is not null
  )
  insert into public.notification_queue
    (company_id,recipient_profile_id,type,subject,body_html,to_email,to_name,status,
     channel,priority,related_id,related_table,related_module,related_ref,record_url,
     metadata,idempotency_key,next_attempt_at)
  select company_id,recipient_id,'inspection_'||stage,
    '[AURIS360] Inspection '||replace(stage,'_',' ')||': '||coalesce(nullif(btrim(reference_no),''),id::text),
    '<p>Inspection <strong>'||public.notification_html_escape(coalesce(nullif(btrim(reference_no),''),id::text))||
    '</strong> at '||public.notification_html_escape(coalesce(site,'the assigned site'))||
    ' is '||case when overdue_days>0 then overdue_days::text||' day(s) overdue' else 'due on '||planned_date::text end||
    '.</p><p><a href="https://auris360.app/?goto=inspection&amp;record='||id::text||
    '&amp;table=inspections&amp;company='||company_id::text||'">Open inspection</a></p>',
    recipient_email,recipient_name,'pending','email',
    case when level>=2 then 'urgent' when overdue_days>0 then 'high' else 'normal' end,
    id,'inspections','inspection',coalesce(nullif(btrim(reference_no),''),id::text),
    'https://auris360.app/?goto=inspection&record='||id::text||'&table=inspections&company='||company_id::text,
    jsonb_build_object('due_date',planned_date,'escalation_level',level,'overdue_days',overdue_days),
    'inspection/'||id::text||'/'||planned_date::text||'/'||stage||'/'||recipient_id::text,now()
  from recipients
  on conflict(company_id,idempotency_key) where idempotency_key is not null do nothing;
  get diagnostics queued_count=row_count;
  return jsonb_build_object('run_date',p_run_date,'reminders_queued',queued_count);
end $$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.guard_audit_finding_workflow()') is null then
  execute $reviewed_audits_definition$create or replace function public.guard_audit_finding_workflow()
returns trigger language plpgsql volatile security definer
set search_path=pg_catalog,public,pg_temp as $audits_finding$
declare actor public.profiles%rowtype;parent public.inspections%rowtype;linked public.action_tracker%rowtype;
 decision_changed boolean;derived_wait boolean:=false;
begin
 if tg_op='UPDATE' and(new.id is distinct from old.id or new.company_id is distinct from old.company_id
  or new.inspection_id is distinct from old.inspection_id) then
  raise exception 'A saved finding retains its exact identity, company and inspection' using errcode='22023';
 end if;
 -- Preserve owner maintenance and the existing null-caller rollback fixtures.
 -- Caller-facing table requests and derived Action updates use authenticated IDs.
 if auth.uid() is null then return new;end if;
 select * into actor from public.profiles where id=auth.uid();
 if not found or actor.status is distinct from 'active'
  or(actor.role is distinct from 'sephs_admin' and actor.company_id is distinct from new.company_id) then
  raise exception 'An active finding actor in this company is required' using errcode='42501';
 end if;
 decision_changed:=tg_op='INSERT';
 if tg_op='UPDATE' then
  decision_changed:=jsonb_build_array(new.finding_type,new.status,new.linked_action_id,new.verification_evidence,new.verified_by,new.closed_date)
   is distinct from jsonb_build_array(old.finding_type,old.status,old.linked_action_id,old.verification_evidence,old.verified_by,old.closed_date);
  -- An Action reaching verification may only project that waiting state. It
  -- never verifies or closes the finding and never changes the Action itself.
  derived_wait:=pg_trigger_depth()>1 and new.status='awaiting_verification' and old.status in('open','in_progress')
   and (to_jsonb(new)-array['status','updated_at']) is not distinct from(to_jsonb(old)-array['status','updated_at']);
 end if;
 if derived_wait then
  if not coalesce(public.user_access_allowed('actions','view'),false) or not coalesce(public.user_access_allowed('actions','edit'),false) then
   raise exception 'Action progress access is required' using errcode='42501';end if;
 else
  if not coalesce(public.user_access_allowed('inspection','view'),false)
   or not coalesce(public.user_access_allowed('inspection',case when tg_op='INSERT' then 'create' else 'edit' end),false) then
   raise exception 'Inspection access is required for this finding operation' using errcode='42501';end if;
 end if;
 if not decision_changed then return new;end if;
 select * into parent from public.inspections where id=new.inspection_id and company_id=new.company_id;
 if not found then raise exception 'The exact finding source inspection is unavailable in this company' using errcode='42501';end if;
 if not derived_wait and(not coalesce(public.user_access_allowed('inspection.'||coalesce(parent.inspection_type,'workplace'),'view'),false)
  or not coalesce(public.user_access_allowed('inspection.'||coalesce(parent.inspection_type,'workplace'),case when tg_op='INSERT' then 'create' else 'edit' end),false)) then
  raise exception 'The source inspection section does not permit this finding operation' using errcode='42501';end if;
 if new.finding_type is null or new.finding_type not in('major_nc','minor_nc','observation','opportunity','positive')
  or new.status is null or new.status not in('open','in_progress','awaiting_verification','closed','accepted') then
  raise exception 'Choose a supported finding type and state' using errcode='22023';end if;
 if tg_op='UPDATE' and old.linked_action_id is not null and new.linked_action_id is distinct from old.linked_action_id then
  raise exception 'The saved finding Action identity is retained' using errcode='22023';end if;
 if new.linked_action_id is not null then
  select * into linked from public.action_tracker where id=new.linked_action_id and company_id=new.company_id
   and source_module='inspection' and source_id=new.inspection_id;
  if not found then raise exception 'The linked Action must belong to this exact company and inspection' using errcode='42501';end if;
  if exists(select 1 from public.audit_findings where company_id=new.company_id and linked_action_id=new.linked_action_id and id<>new.id) then
   raise exception 'This Action is already linked to another finding' using errcode='22023';end if;
 end if;
 if derived_wait then
  if linked.id is null or linked.status is null or linked.status not in('pending_verification','pending_closure','closed') then
   raise exception 'Only an exact linked Action at verification may advance the waiting state' using errcode='22023';end if;
  return new;
 end if;
 if tg_op='UPDATE' and old.status in('closed','accepted') then
  raise exception 'Retain the completed finding decision; unrelated saved metadata remains editable' using errcode='22023';end if;
 if new.status='closed' then
  if tg_op<>'UPDATE' or new.finding_type='positive' or old.status is null or old.status not in('open','in_progress','awaiting_verification')
   or actor.role not in('manager','admin','sephs_admin') then
   raise exception 'A current manager may verify an unresolved non-positive finding' using errcode='42501';end if;
  if nullif(btrim(new.verification_evidence),'') is null or nullif(btrim(new.verified_by),'') is null or new.closed_date is null then
   raise exception 'Finding closure requires verification evidence, verifier and recorded date' using errcode='22023';end if;
  if new.linked_action_id is not null and(linked.status is null or linked.status not in('pending_verification','pending_closure','closed')) then
   raise exception 'Submit the exact linked corrective Action for verification first' using errcode='22023';end if;
 elsif new.status='accepted' and(new.finding_type<>'positive' or actor.role not in('manager','admin','sephs_admin')) then
  raise exception 'Only a current manager may accept a positive finding' using errcode='42501';
 end if;
 return new;
end $audits_finding$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $restore_audits_function$ begin
 if to_regprocedure('public.guard_audit_action_identity()') is null then
  execute $reviewed_audits_definition$create or replace function public.guard_audit_action_identity()
returns trigger language plpgsql volatile security definer
set search_path=pg_catalog,public,pg_temp as $audits_action_identity$
declare actor public.profiles%rowtype;old_scoped boolean:=false;new_scoped boolean;
begin
 if tg_op='UPDATE' then
  old_scoped:=old.source_module='inspection' and(coalesce(old.action_no,'')~'^(inspection|finding):[1-9][0-9]*$' or old.action_no='inspection:insufficient');
  if old_scoped and(new.id is distinct from old.id or new.company_id is distinct from old.company_id
   or new.source_module is distinct from old.source_module or new.source_id is distinct from old.source_id or new.action_no is distinct from old.action_no) then
   raise exception 'The generated Audits Action retains its exact source identity' using errcode='22023';end if;
 end if;
 new_scoped:=new.source_module='inspection' and(coalesce(new.action_no,'')~'^(inspection|finding):[1-9][0-9]*$' or new.action_no='inspection:insufficient');
 if new_scoped is distinct from true or tg_op='UPDATE' and old_scoped then return new;end if;
 if new.company_id is null or new.source_id is null or not exists(select 1 from public.inspections where id=new.source_id and company_id=new.company_id) then
  raise exception 'The generated Audits Action requires its exact same-company inspection' using errcode='42501';end if;
 if auth.uid() is not null then
  select * into actor from public.profiles where id=auth.uid();
  if not found or actor.status is distinct from 'active' or(actor.role is distinct from 'sephs_admin' and actor.company_id is distinct from new.company_id)
   or not coalesce(public.user_access_allowed('actions','create'),false) or not coalesce(public.user_access_allowed('inspection','view'),false) then
   raise exception 'Current Actions and source inspection access are required' using errcode='42501';end if;
 end if;
 -- Every statement after this transaction lock obtains a fresh snapshot in the
 -- supported READ COMMITTED application contract. Other isolation is rejected
 -- rather than permitting an unseen duplicate under a transaction snapshot.
 if current_setting('transaction_isolation') is distinct from 'read committed' then
  raise exception 'Retry this generated Action through the supported application transaction' using errcode='PT409';end if;
 perform pg_advisory_xact_lock(hashtextextended('audits/action/'||new.company_id::text||'/'||new.source_id::text||'/'||new.action_no,0));
 if exists(select 1 from public.action_tracker where company_id=new.company_id and source_module='inspection'
  and source_id=new.source_id and action_no=new.action_no and id<>new.id) then
  raise exception 'This exact inspection Action key already exists; reopen its confirmed record instead of repeating the write' using errcode='PT409';end if;
 return new;
end $audits_action_identity$;$reviewed_audits_definition$;
 end if;
end $restore_audits_function$;
do $audits_rights$ declare item record;routine oid;begin
 for item in select * from(values ('public.assign_inspection_reference()','assign_inspection_reference'),('public.guard_inspection_review()','guard_inspection_review'),('public.guard_inspection_section_access()','guard_inspection_section_access'),('public.list_inspection_reviewers(uuid)','list_inspection_reviewers'),('public.set_inspection_reviewer_grant(uuid,boolean)','set_inspection_reviewer_grant'),('public.reassign_inspection_reviewer(uuid,uuid)','reassign_inspection_reviewer'),('public.submit_inspection_for_review(uuid,uuid)','submit_inspection_for_review'),('public.decide_inspection_review(uuid,text,text)','decide_inspection_review'),('public.prepare_next_recurring_inspection()','prepare_next_recurring_inspection'),('public.inspection_action_awaiting_verification()','inspection_action_awaiting_verification'),('public.process_inspection_due_reminders(date,integer)','process_inspection_due_reminders'),('public.guard_audit_finding_workflow()','guard_audit_finding_workflow'),('public.guard_audit_action_identity()','guard_audit_action_identity')) reviewed(signature,name) loop
  routine:=to_regprocedure(item.signature);
  if not exists(select 1 from audits_review_existing_rights where oid=routine) then
   execute format('revoke all on function %s from public,anon,authenticated',item.signature);
   if item.name in('list_inspection_reviewers','set_inspection_reviewer_grant','reassign_inspection_reviewer','submit_inspection_for_review','decide_inspection_review') then execute format('grant execute on function %s to authenticated',item.signature);
   elsif item.name='process_inspection_due_reminders' then execute format('grant execute on function %s to service_role',item.signature);end if;
  end if;
 end loop;
 if exists(select 1 from audits_review_existing_rights old join pg_proc current on current.oid=old.oid where current.proowner is distinct from old.proowner or current.proacl is distinct from old.proacl) then raise exception 'Existing Audits function owner or ACL changed';end if;
end $audits_rights$;
do $restore_audits_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.inspections'::regclass and tgname='trg_assign_inspection_reference' and not tgisinternal) then
  execute 'create trigger trg_assign_inspection_reference before insert on public.inspections for each row execute function public.assign_inspection_reference()';
 end if;
end $restore_audits_binding$;
do $restore_audits_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.inspections'::regclass and tgname='trg_guard_inspection_review' and not tgisinternal) then
  execute 'create trigger trg_guard_inspection_review before insert or update on public.inspections for each row execute function public.guard_inspection_review()';
 end if;
end $restore_audits_binding$;
do $restore_audits_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.inspections'::regclass and tgname='inspection_section_user_access_guard' and not tgisinternal) then
  execute 'create trigger inspection_section_user_access_guard before insert or delete or update on public.inspections for each row execute function public.guard_inspection_section_access()';
 end if;
end $restore_audits_binding$;
do $restore_audits_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.inspections'::regclass and tgname='trg_prepare_next_recurring_inspection' and not tgisinternal) then
  execute 'create trigger trg_prepare_next_recurring_inspection after insert or update of status, review_status on public.inspections for each row execute function public.prepare_next_recurring_inspection()';
 end if;
end $restore_audits_binding$;
do $restore_audits_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.action_tracker'::regclass and tgname='trg_inspection_action_awaiting_verification' and not tgisinternal) then
  execute 'create trigger trg_inspection_action_awaiting_verification after update of status on public.action_tracker for each row execute function public.inspection_action_awaiting_verification()';
 end if;
end $restore_audits_binding$;
do $restore_audits_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.audit_findings'::regclass and tgname='audits_finding_workflow_guard' and not tgisinternal) then
  execute 'create trigger audits_finding_workflow_guard before insert or update on public.audit_findings for each row execute function public.guard_audit_finding_workflow()';
 end if;
end $restore_audits_binding$;
do $restore_audits_binding$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.action_tracker'::regclass and tgname='audits_action_identity_guard' and not tgisinternal) then
  execute 'create trigger audits_action_identity_guard before insert or update of id, company_id, source_module, source_id, action_no on public.action_tracker for each row execute function public.guard_audit_action_identity()';
 end if;
end $restore_audits_binding$;
notify pgrst,'reload schema';
commit;
