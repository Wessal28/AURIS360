-- Restore only the canonical Legal prerequisites observed missing in staging.
-- Production already has these prerequisites; use the separate scoped remediation installer there.
-- Existing rows, references, decisions, histories and Auth helpers are retained.
-- Every unknown existing helper or control aborts the entire transaction.
begin;
do $prerequisites$ declare item text;begin
 foreach item in array array['auth.uid()','public.auris_can_access_company(uuid)','public.user_access_allowed(text,text)','public.guard_module_user_access()'] loop
  if to_regprocedure(item) is null then raise exception 'Existing authenticated prerequisite % is required',item;end if;
 end loop;
 foreach item in array array['legal_requirements','compliance_assessments','compliance_gaps','legal_changes','legal_compliance_records','compliance_calendar','action_tracker'] loop
  if to_regclass('public.'||item) is null or not exists(select 1 from pg_class where oid=to_regclass('public.'||item) and relrowsecurity) then raise exception 'Existing row-secured table public.% is required',item;end if;
 end loop;
end $prerequisites$;
do $existing_module_guard$ begin
 if not exists(select 1 from pg_proc where oid='public.guard_module_user_access()'::regprocedure
  and md5(replace(prosrc,E'\r\n',E'\n'))='4d330bdde79f7c2b33206e91aa8c13da' and prosecdef
  and pg_get_function_result(oid)='trigger' and proconfig=array['search_path=pg_catalog, public']::text[]) then
  raise exception 'Existing module access helper differs from the captured canonical control; retained unchanged';end if;
end $existing_module_guard$;
do $missing_columns$ declare item record;actual record;begin
 for item in select * from(values
 ('legal_requirements','source_verification_status','text',true,'''unverified''::text'),
 ('legal_requirements','source_verified_by','uuid',false,null),
 ('legal_requirements','source_verified_at','timestamp with time zone',false,null),
 ('legal_requirements','applicability_decision','text',false,null),
 ('legal_requirements','applicability_rationale','text',false,null),
 ('legal_requirements','approved_assessment_id','uuid',false,null),
 ('compliance_assessments','worksheet','jsonb',true,'''[]''::jsonb'),
 ('compliance_assessments','revision','integer',true,'1'),
 ('compliance_assessments','approved_by_id','uuid',false,null),
 ('compliance_assessments','approved_at','timestamp with time zone',false,null),
 ('compliance_assessments','decision_note','text',false,null),
 ('compliance_assessments','supersedes_id','uuid',false,null),
 ('compliance_assessments','archived_at','timestamp with time zone',false,null),
 ('compliance_gaps','assessment_id','uuid',false,null),
 ('compliance_gaps','action_id','uuid',false,null),
 ('legal_changes','requirement_id','uuid',false,null),
 ('legal_changes','previous_wording','text',false,null),
 ('legal_changes','new_wording','text',false,null),
 ('legal_changes','review_status','text',false,null),
 ('legal_changes','revision','integer',true,'1'),
 ('legal_changes','reviewed_by','uuid',false,null),
 ('legal_changes','reviewed_at','timestamp with time zone',false,null),
 ('legal_changes','decision_note','text',false,null),
 ('legal_changes','archived_at','timestamp with time zone',false,null)
 ) s(tab,col,typ,required,default_expr) loop
  select format_type(a.atttypid,a.atttypmod) typ,a.attnotnull required,pg_get_expr(d.adbin,d.adrelid) default_expr into actual
   from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=to_regclass('public.'||item.tab) and a.attname=item.col and a.attnum>0 and not a.attisdropped;
  if not found then execute format('alter table public.%I add column %I %s%s%s',item.tab,item.col,item.typ,case when item.default_expr is null then '' else ' default '||item.default_expr end,case when item.required then ' not null' else '' end);
  elsif(actual.typ,actual.required,actual.default_expr) is distinct from(item.typ,item.required,item.default_expr) then raise exception 'Existing field public.%.% differs from the canonical Legal prerequisite',item.tab,item.col;end if;
 end loop;
end $missing_columns$;
-- These are future-record defaults only; existing values are not rewritten.
do $future_defaults$ declare item record;actual text;begin
 for item in select * from(values
  ('applicable','true',null::text),('status','''non_compliant''::text','''not_assessed''::text'),
  ('compliance_status','''non_compliant''::text','''not_assessed''::text'),('compliance_score','0',null::text)
 ) s(col,legacy,canonical) loop
  select pg_get_expr(d.adbin,d.adrelid) into actual from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='public.legal_requirements'::regclass and a.attname=item.col and not a.attisdropped;
  if actual is not distinct from item.canonical then continue;end if;
  if actual is distinct from item.legacy then raise exception 'Unknown Legal requirement default for %; existing configuration retained',item.col;end if;
  execute format('alter table public.legal_requirements alter column %I %s',item.col,case when item.canonical is null then 'drop default' else 'set default '||item.canonical end);
 end loop;
end $future_defaults$;
do $history$ begin
 if to_regclass('public.legal_assurance_history') is null then
  create table public.legal_assurance_history(
   id uuid primary key default gen_random_uuid(),company_id uuid not null,entity_table text not null,record_id text not null,
   command text not null,actor_id uuid not null,recorded_at timestamptz not null default clock_timestamp(),snapshot jsonb not null,note text);
  alter table public.legal_assurance_history enable row level security;
  revoke all on public.legal_assurance_history from public,anon,authenticated;
  grant select on public.legal_assurance_history to authenticated;
 elsif not exists(select 1 from pg_class where oid='public.legal_assurance_history'::regclass and relrowsecurity)
  or has_table_privilege('authenticated','public.legal_assurance_history','INSERT,UPDATE,DELETE') or has_table_privilege('anon','public.legal_assurance_history','INSERT,UPDATE,DELETE') then
  raise exception 'Existing Legal assurance history security requires review';
 end if;
 if not exists(select 1 from pg_policy where polrelid='public.legal_assurance_history'::regclass and polname='legal_history_read') then
  create policy legal_history_read on public.legal_assurance_history for select to authenticated using(public.auris_can_access_company(company_id) and public.user_access_allowed('legal','view'));
 end if;
end $history$;
-- Preserve every previously allowed source type, including Chemical extensions.
do $legal_source$ declare item text;check_name text;expr text;allowed boolean;shape text;begin
 foreach item in array array['source_module','source_type'] loop
  check_name:='action_tracker_'||item||'_check';
  select pg_get_expr(conbin,conrelid) into expr from pg_constraint where conrelid='public.action_tracker'::regclass and conname=check_name and contype='c' and convalidated;
  if not found then raise exception 'Existing validated Action source constraint % is required',check_name;end if;
  execute format('select (%s) from(select ''legal''::text as %I) s',expr,item) into allowed;
  if allowed then continue;end if;
  shape:=regexp_replace(regexp_replace(expr,'''[^'']*''::text','v','g'),'\s','','g');
  if shape !~ ('^\('||item||'=ANY\(ARRAY\[v(,v)*\]\)\)$') then raise exception 'Unknown Action source constraint %; no values removed or broadened',check_name;end if;
  execute format('alter table public.action_tracker drop constraint %I',check_name);
  execute format('alter table public.action_tracker add constraint %I check((%s) or %I=''legal'')',check_name,expr,item);
 end loop;
end $legal_source$;

do $restore_legal_0$ declare p pg_proc%rowtype;begin
 select * into p from pg_proc where oid=to_regprocedure('public.legal_assurance_actor(uuid,boolean)');
 if found then
  if md5(replace(p.prosrc,E'\r\n',E'\n'))<>'082e2c2217af7945dc1369cdcc176963' or p.prosecdef is distinct from true
   or pg_get_function_result(p.oid)<>'uuid' or p.proowner<>current_user::regrole or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
   or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from false then
   raise exception 'Existing canonical Legal helper public.legal_assurance_actor(uuid,boolean) differs from the reviewed prerequisite; retained unchanged';end if;
 else
  execute $reviewed_legal_0$create function public.legal_assurance_actor(p_company uuid,p_approval boolean default false) returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare r text;
begin
 select role into r from public.profiles where id=auth.uid();
 if p_company is null or auth.uid() is null or not coalesce(public.auris_can_access_company(p_company),false) or not coalesce(public.user_access_allowed('legal','edit'),false)
  or r is null or r not in ('admin','sephs_admin','hse_manager','hse_officer','manager','site_manager','supervisor','compliance_manager','legal_reviewer','document_controller')
  or (p_approval and r not in ('admin','sephs_admin','hse_manager','manager','compliance_manager','legal_reviewer'))
 then raise exception 'Legal Compliance access or reviewer authority is required' using errcode='42501';end if;
 return auth.uid();
end $$;$reviewed_legal_0$;
  execute 'revoke all on function public.legal_assurance_actor(uuid,boolean) from public,anon,authenticated,service_role';

 end if;
end $restore_legal_0$;

do $restore_legal_1$ declare p pg_proc%rowtype;begin
 select * into p from pg_proc where oid=to_regprocedure('public.guard_legal_requirement_assurance()');
 if found then
  if md5(replace(p.prosrc,E'\r\n',E'\n'))<>'6d7080b159c7db8f4cb6dd3a49af7ad2' or p.prosecdef is distinct from true
   or pg_get_function_result(p.oid)<>'trigger' or p.proowner<>current_user::regrole or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
   or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from false then
   raise exception 'Existing canonical Legal helper public.guard_legal_requirement_assurance() differs from the reviewed prerequisite; retained unchanged';end if;
 else
  execute $reviewed_legal_1$create function public.guard_legal_requirement_assurance() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if tg_op='UPDATE' and (new.requirement,new.source_url,new.legislation,new.legislation_type) is distinct from (old.requirement,old.source_url,old.legislation,old.legislation_type) then
  new.source_verification_status:='unverified';new.source_verified_by:=null;new.source_verified_at:=null;
  new.approved_assessment_id:=null;new.status:='not_assessed';new.compliance_score:=null;
 end if;
 if new.source_verification_status='verified' and (tg_op='INSERT' or (new.source_verification_status,new.source_verified_by,new.source_verified_at) is distinct from (old.source_verification_status,old.source_verified_by,old.source_verified_at)) then
  if current_setting('auris.legal_command',true) is distinct from 'verify_source' or nullif(btrim(new.source_url),'') is null or new.source_verified_by is distinct from auth.uid() or new.source_verified_at is null then raise exception 'Use the explicit source verification decision with a source reference';end if;
 end if;
 if tg_op='UPDATE' and old.approved_assessment_id is not null and current_setting('auris.legal_command',true) is distinct from 'approve_assessment' and (new.controls,new.evidence_required,new.evidence_location,new.further_controls) is distinct from (old.controls,old.evidence_required,old.evidence_location,old.further_controls) then new.approved_assessment_id:=null;new.status:='not_assessed';new.compliance_score:=null;end if;
 if new.applicability_decision is not null then
  if new.applicability_decision not in ('applicable','not_applicable','monitoring','legal_review') then raise exception 'Invalid applicability decision';end if;
  if new.applicability_decision='not_applicable' and nullif(btrim(new.applicability_rationale),'') is null then raise exception 'Explain why the requirement is not applicable';end if;
  new.applicable:=case new.applicability_decision when 'applicable' then true when 'not_applicable' then false else null end;
  if tg_op='UPDATE' and new.applicability_decision is distinct from old.applicability_decision then new.approved_assessment_id:=null;new.status:='not_assessed';new.compliance_score:=null;end if;
  if new.applicability_decision='not_applicable' then new.status:='not_applicable';new.compliance_score:=null;
  elsif tg_op='UPDATE' and old.applicability_decision='not_applicable' then new.status:='not_assessed';new.compliance_score:=null;new.approved_assessment_id:=null;end if;
 end if;
 if tg_op='INSERT' then
  if new.status in ('compliant','partial','non_compliant') then raise exception 'New requirements remain Not assessed until an assessment is approved';end if;
 elsif (new.status,new.compliance_score,new.approved_assessment_id) is distinct from (old.status,old.compliance_score,old.approved_assessment_id) and new.status in ('compliant','partial','non_compliant') then
  if current_setting('auris.legal_command',true) is distinct from 'approve_assessment' then raise exception 'Publish compliance results through an approved assessment';end if;
 end if;
 if tg_op='UPDATE' and old.source_verification_status='verified' and new.source_verification_status<>'verified' then new.approved_assessment_id:=null;new.status:='not_assessed';new.compliance_score:=null;if new.applicability_decision='not_applicable' then new.status:='not_applicable';end if;end if;
 new.compliance_status:=new.status;new.updated_at:=clock_timestamp();return new;
end $$;$reviewed_legal_1$;
  execute 'revoke all on function public.guard_legal_requirement_assurance() from public,anon,authenticated,service_role';

 end if;
end $restore_legal_1$;

do $restore_legal_2$ declare p pg_proc%rowtype;begin
 select * into p from pg_proc where oid=to_regprocedure('public.save_legal_requirement(uuid,timestamptz,jsonb,jsonb)');
 if found then
  if md5(replace(p.prosrc,E'\r\n',E'\n'))<>'ee666eb25650019a8edbfaa14c6ac38f' or p.prosecdef is distinct from true
   or pg_get_function_result(p.oid)<>'jsonb' or p.proowner<>current_user::regrole or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
   or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from true then
   raise exception 'Existing canonical Legal helper public.save_legal_requirement(uuid,timestamptz,jsonb,jsonb) differs from the reviewed prerequisite; retained unchanged';end if;
 else
  execute $reviewed_legal_2$create function public.save_legal_requirement(p_id uuid,p_expected timestamptz,p_body jsonb,p_profile jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.legal_requirements; prior public.legal_requirements; actor uuid; company uuid:=(p_body->>'company_id')::uuid; profile jsonb:=coalesce(p_profile,'{}');is_new boolean:=false;reference_only boolean:=false;old_profile jsonb;
begin
 actor:=public.legal_assurance_actor(company);perform set_config('auris.legal_command','save_requirement',true);
 if p_id is not null then select * into prior from public.legal_requirements where id=p_id and company_id=company for update;end if;
 if prior.id is not null then
  if p_expected is null or prior.updated_at is distinct from p_expected then raise exception 'Requirement changed or a previous save completed. Reopen it before saving.';end if;
 else if p_expected is not null then raise exception 'Requirement unavailable';end if;is_new:=true;prior.id:=coalesce(p_id,gen_random_uuid());prior.company_id:=company;prior.req_ref:='LEG-'||upper(substr(replace(prior.id::text,'-',''),1,12));prior.status:='not_assessed';prior.source_verification_status:='unverified';prior.created_at:=clock_timestamp();prior.created_by:=actor;end if;
 reference_only:=not is_new and p_profile is null and p_body ? 'req_ref'
  and (p_body-'company_id'-'req_ref')='{}'::jsonb;
 if p_profile is null and not reference_only then
  raise exception 'Supply the governance profile for a general requirement edit';
 end if;
 r:=jsonb_populate_record(prior,p_body-'id'-'created_by'-'created_at'-'updated_at'-'status'-'compliance_status'-'compliance_score'-'approved_assessment_id'-'source_verification_status'-'source_verified_by'-'source_verified_at');
 if p_body ? 'req_ref' then
  if p_body->'req_ref'<>'null'::jsonb and jsonb_typeof(p_body->'req_ref')<>'string' then
   raise exception 'Requirement reference must be text';
  end if;
  r.req_ref:=nullif(btrim(p_body->>'req_ref'),'');
  if r.req_ref is null then
   if not is_new then raise exception 'Enter a requirement reference';end if;
   r.req_ref:=prior.req_ref;
  end if;
 end if;
 if reference_only then
  update public.legal_requirements set req_ref=r.req_ref where id=prior.id returning * into r;
  if (to_jsonb(r)-'req_ref'-'updated_at') is distinct from (to_jsonb(prior)-'req_ref'-'updated_at') then
   raise exception 'Reference-only update would change other requirement data. Review the requirement before editing its reference.';
  end if;
 else
 r.applicability_decision:=coalesce(nullif(profile->>'applicability_decision',''),'legal_review');r.applicability_rationale:=profile->>'applicability_rationale';r.source_url:=profile->>'official_source_url';
 select payload into old_profile from public.legal_compliance_records where company_id=company and requirement_id=prior.id::text and record_type='requirement_profile';
 if (old_profile->>'source_classification',old_profile->>'official_text') is distinct from (profile->>'source_classification',profile->>'official_text') then r.source_verification_status:='unverified';r.source_verified_by:=null;r.source_verified_at:=null;r.approved_assessment_id:=null;r.status:='not_assessed';r.compliance_score:=null;end if;
 if prior.approved_assessment_id is not null and (old_profile->>'duty_statement',old_profile->>'internal_summary',old_profile->>'applicability_scope') is distinct from (profile->>'duty_statement',profile->>'internal_summary',profile->>'applicability_scope') then r.approved_assessment_id:=null;r.status:='not_assessed';r.compliance_score:=null;end if;
 if nullif(btrim(r.legislation),'') is null then raise exception 'Enter a requirement source or policy name';end if;
 if is_new then insert into public.legal_requirements select (r).* returning * into r;
 else update public.legal_requirements set req_ref=r.req_ref,legislation=r.legislation,title=r.title,section=r.section,subsection=r.subsection,requirement=r.requirement,legislation_type=r.legislation_type,category=r.category,jurisdiction=r.jurisdiction,authority=r.authority,obligation_type=r.obligation_type,frequency=r.frequency,controls=r.controls,evidence_required=r.evidence_required,evidence_location=r.evidence_location,further_controls=r.further_controls,penalty_risk=r.penalty_risk,notes=r.notes,responsibility=r.responsibility,responsible_person=r.responsible_person,target_date=r.target_date,effective_date=r.effective_date,review_date=r.review_date,source_url=r.source_url,source_verification_status=r.source_verification_status,source_verified_by=r.source_verified_by,source_verified_at=r.source_verified_at,status=r.status,compliance_score=r.compliance_score,approved_assessment_id=r.approved_assessment_id,applicability_decision=r.applicability_decision,applicability_rationale=r.applicability_rationale where id=r.id returning * into r;end if;
 profile:=profile||jsonb_build_object('applicability_decision',r.applicability_decision,'applicability_rationale',r.applicability_rationale);
 insert into public.legal_compliance_records(company_id,requirement_id,record_type,title,status,payload,idempotency_key,created_by)
 values(company,r.id::text,'requirement_profile','Requirement governance profile','current',profile,'profile:'||r.id,actor)
 on conflict(company_id,requirement_id) where record_type='requirement_profile' do update set payload=excluded.payload,version_no=legal_compliance_records.version_no+1,updated_at=clock_timestamp();
 end if;
 if not is_new and prior.req_ref is distinct from r.req_ref then
  insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot)
   values(company,'legal_requirements',r.id::text,'before_reference_update',actor,to_jsonb(prior));
 end if;
 insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot) values(company,'legal_requirements',r.id::text,'save_requirement',actor,to_jsonb(r));
 return to_jsonb(r);
end $$;$reviewed_legal_2$;
  execute 'revoke all on function public.save_legal_requirement(uuid,timestamptz,jsonb,jsonb) from public,anon,authenticated,service_role';
  execute 'grant execute on function public.save_legal_requirement(uuid,timestamptz,jsonb,jsonb) to authenticated';
 end if;
end $restore_legal_2$;

do $restore_legal_3$ declare p pg_proc%rowtype;begin
 select * into p from pg_proc where oid=to_regprocedure('public.verify_legal_source(uuid,timestamptz,text)');
 if found then
  if md5(replace(p.prosrc,E'\r\n',E'\n'))<>'2376d7aebebf64b12f6f3373f66173c9' or p.prosecdef is distinct from true
   or pg_get_function_result(p.oid)<>'jsonb' or p.proowner<>current_user::regrole or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
   or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from true then
   raise exception 'Existing canonical Legal helper public.verify_legal_source(uuid,timestamptz,text) differs from the reviewed prerequisite; retained unchanged';end if;
 else
  execute $reviewed_legal_3$create function public.verify_legal_source(p_id uuid,p_expected timestamptz,p_note text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.legal_requirements;actor uuid;
begin
 select * into r from public.legal_requirements where id=p_id for update;if not found then raise exception 'Requirement unavailable';end if;
 actor:=public.legal_assurance_actor(r.company_id,true);
 if p_expected is null or r.updated_at is distinct from p_expected then raise exception 'Requirement changed. Reopen before verifying.';end if;
 if nullif(btrim(r.source_url),'') is null or nullif(btrim(p_note),'') is null then raise exception 'A source reference and verification note are required';end if;
 perform set_config('auris.legal_command','verify_source',true);
 update public.legal_requirements set source_verification_status='verified',source_verified_by=actor,source_verified_at=clock_timestamp(),last_verified_at=clock_timestamp() where id=p_id returning * into r;
 insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot,note) values(r.company_id,'legal_requirements',p_id::text,'verify_source',actor,to_jsonb(r),p_note);
 return to_jsonb(r);
end $$;$reviewed_legal_3$;
  execute 'revoke all on function public.verify_legal_source(uuid,timestamptz,text) from public,anon,authenticated,service_role';
  execute 'grant execute on function public.verify_legal_source(uuid,timestamptz,text) to authenticated';
 end if;
end $restore_legal_3$;

do $restore_legal_4$ declare p pg_proc%rowtype;begin
 select * into p from pg_proc where oid=to_regprocedure('public.save_legal_assessment(uuid,integer,jsonb,jsonb,text,text)');
 if found then
  if md5(replace(p.prosrc,E'\r\n',E'\n'))<>'323f296b9be05dd05f15155084ed4601' or p.prosecdef is distinct from true
   or pg_get_function_result(p.oid)<>'jsonb' or p.proowner<>current_user::regrole or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
   or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from true then
   raise exception 'Existing canonical Legal helper public.save_legal_assessment(uuid,integer,jsonb,jsonb,text,text) differs from the reviewed prerequisite; retained unchanged';end if;
 else
  execute $reviewed_legal_4$create function public.save_legal_assessment(p_id uuid,p_revision integer,p_body jsonb,p_rows jsonb,p_command text default 'save',p_note text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.compliance_assessments;prior public.compliance_assessments;req public.legal_requirements;item jsonb;gap public.compliance_gaps;act public.action_tracker;actor uuid;company uuid;st text;c integer:=0;pa integer:=0;n integer:=0;na integer:=0;un integer:=0;outcomes jsonb:='[]';is_new boolean:=false;
begin
 company:=(p_body->>'company_id')::uuid;actor:=public.legal_assurance_actor(company,p_command='approve');
 if p_command is null or p_command not in ('save','approve','archive') then raise exception 'Unsupported assessment command';end if;
 if p_id is not null then select * into prior from public.compliance_assessments where id=p_id and company_id=company for update;
  if not found and p_revision is not null then raise exception 'Assessment unavailable in this company';end if;
  if found and p_revision is distinct from prior.revision then raise exception 'Assessment changed. Reopen before saving.';end if;
  if prior.status='approved' and p_command<>'archive' then raise exception 'Approved assessments are retained. Create a revision to make corrections.';end if;
 end if;
 if prior.id is null then is_new:=true;prior.id:=coalesce(p_id,gen_random_uuid());prior.company_id:=company;prior.revision:=0;prior.assessment_ref:='CA-'||upper(substr(replace(prior.id::text,'-',''),1,12));prior.created_by:=actor;prior.created_at:=clock_timestamp();end if;
 if p_command='archive' then update public.compliance_assessments set archived_at=clock_timestamp(),revision=revision+1 where id=prior.id returning * into a;
 else
  a:=jsonb_populate_record(prior,p_body-'id'-'revision'-'assessment_ref'-'approved_by'-'approved_by_id'-'approved_date'-'approved_at'-'worksheet'-'created_by');
  if prior.status='approved' then raise exception 'Approved assessment is read only';end if;
  if a.supersedes_id is not null and not exists(select 1 from public.compliance_assessments where id=a.supersedes_id and company_id=company and status='approved') then raise exception 'Select an approved assessment in this company to revise';end if;
  a.status:=case when p_command='approve' then 'approved' else coalesce(p_body->>'status','draft') end;
  if a.status not in ('draft','submitted','approved') or (a.status='approved' and p_command<>'approve') then raise exception 'Use the explicit approval decision to approve an assessment';end if;
  if p_command='approve' and (prior.status<>'submitted' or nullif(btrim(p_note),'') is null) then raise exception 'Submit the saved worksheet and enter an approval note first';end if;
  if p_command='approve' then p_rows:=prior.worksheet;a:=prior;a.status:='approved';end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)=0 or jsonb_array_length(p_rows)>1000 then raise exception 'Select between one and 1000 requirements';end if;
  if (select count(*) from jsonb_array_elements(p_rows))<>(select count(distinct x->>'requirement_id') from jsonb_array_elements(p_rows) x) then raise exception 'Each requirement must appear once';end if;
  perform 1 from public.legal_requirements where company_id=company and id in(select (x->>'requirement_id')::uuid from jsonb_array_elements(p_rows) x) order by id for update;
  for item in select * from jsonb_array_elements(p_rows) loop
   select * into req from public.legal_requirements where id=(item->>'requirement_id')::uuid and company_id=company;
   if not found then raise exception 'Worksheet contains an unavailable requirement';end if;
   st:=coalesce(item->>'status','not_assessed');
   if st not in ('not_assessed','compliant','partial','non_compliant','not_applicable') then raise exception 'Unsupported compliance result';end if;
   case st when 'compliant' then c:=c+1;when 'partial' then pa:=pa+1;when 'non_compliant' then n:=n+1;when 'not_applicable' then na:=na+1;else un:=un+1;end case;
   if a.status<>'draft' and st='not_assessed' then raise exception 'Deliberately assess every selected requirement before submission';end if;
   if p_command='approve' then
    if req.source_verification_status<>'verified' then raise exception 'Verify the source for requirement % before approval',req.req_ref;end if;
    if (item->>'baseline_updated_at')::timestamptz is distinct from req.updated_at then raise exception 'Requirement % changed. Refresh and review the worksheet before approval.',req.req_ref;end if;
    if req.applicability_decision not in ('applicable','not_applicable') or req.applicability_decision is null then raise exception 'Record a definitive applicability decision for %',req.req_ref;end if;
    if (st='not_applicable') is distinct from (req.applicability_decision='not_applicable') then raise exception 'Assessment and authoritative applicability disagree for %',req.req_ref;end if;
    if st in ('partial','non_compliant') and nullif(btrim(item->>'recommendation'),'') is null then raise exception 'Describe the remediation for %',req.req_ref;end if;
   end if;
  end loop;
  a.worksheet:=p_rows;a.revision:=prior.revision+1;a.total_requirements:=c+pa+n+na+un;a.compliant_count:=c;a.partial_count:=pa;a.non_compliant_count:=n;a.na_count:=na;a.overall_score:=case when un>0 or c+pa+n=0 then null else round((c*100+pa*50)::numeric/(c+pa+n)) end;a.updated_at:=clock_timestamp();
  if p_command='approve' then a.approved_by_id:=actor;select coalesce(full_name,id::text) into a.approved_by from public.profiles where id=actor;a.approved_at:=clock_timestamp();a.approved_date:=current_date;a.decision_note:=p_note;end if;
  if is_new then insert into public.compliance_assessments select (a).* returning * into a;
  else update public.compliance_assessments set title=a.title,assessment_date=a.assessment_date,assessment_type=a.assessment_type,next_assessment_date=a.next_assessment_date,assessor=a.assessor,scope=a.scope,methodology=a.methodology,findings=a.findings,recommendations=a.recommendations,linked_audit_ref=a.linked_audit_ref,status=a.status,worksheet=a.worksheet,revision=a.revision,total_requirements=a.total_requirements,compliant_count=a.compliant_count,partial_count=a.partial_count,non_compliant_count=a.non_compliant_count,na_count=a.na_count,overall_score=a.overall_score,approved_by=a.approved_by,approved_by_id=a.approved_by_id,approved_at=a.approved_at,approved_date=a.approved_date,decision_note=a.decision_note,updated_at=a.updated_at where id=a.id returning * into a;end if;
  if p_command='approve' then
   perform set_config('auris.legal_command','approve_assessment',true);
   for item in select * from jsonb_array_elements(a.worksheet) loop
    select * into req from public.legal_requirements where id=(item->>'requirement_id')::uuid and company_id=company;st:=item->>'status';
    update public.legal_requirements set status=st,compliance_score=case st when 'compliant' then 100 when 'partial' then 50 when 'non_compliant' then 0 else null end,controls=item->>'controls',gap=st in ('partial','non_compliant'),gap_identified=st in ('partial','non_compliant'),further_controls=item->>'recommendation',last_assessed_date=a.assessment_date,assessed_by=a.assessor,approved_assessment_id=a.id where id=req.id;
    if st in ('partial','non_compliant') then
     select * into gap from public.compliance_gaps where company_id=company and requirement_id=req.id and assessment_id is not null and status in ('open','in_progress') for update;
     if not found then
      act.id:=gen_random_uuid();
      insert into public.action_tracker(id,company_id,title,description,priority,status,action_type,source_module,source_type,source_id,source_ref,action_ref,responsible,assigned_to_name,target_date,created_by,requires_verification,verification_status)
       values(act.id,company,'Close compliance gap: '||coalesce(req.title,req.legislation),item->>'recommendation','high','open','corrective','legal','legal',req.id,req.req_ref,'MAP-CA-'||extract(year from current_date)||'-'||upper(substr(replace(act.id::text,'-',''),1,12)),item->>'responsible',item->>'responsible',nullif(item->>'target_date','')::date,actor,true,'pending') returning * into act;
      insert into public.compliance_gaps(company_id,requirement_id,assessment_id,action_id,action_ref,gap_ref,legislation,section,gap_description,action_required,responsible_person,target_date,status,created_by)
       values(company,req.id,a.id,act.id,act.action_ref,'GAP-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),req.legislation,req.section,item->>'recommendation',item->>'recommendation',item->>'responsible',nullif(item->>'target_date','')::date,'open',actor) returning * into gap;
     end if;
     outcomes:=outcomes||jsonb_build_array(jsonb_build_object('requirement_id',req.id,'gap_id',gap.id,'action_id',gap.action_id,'action_ref',gap.action_ref));
    end if;
   end loop;
  end if;
 end if;
 insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot,note) values(company,'compliance_assessments',a.id::text,p_command,actor,to_jsonb(a),p_note);
 return jsonb_build_object('assessment',to_jsonb(a),'remediation',outcomes);
end $$;$reviewed_legal_4$;
  execute 'revoke all on function public.save_legal_assessment(uuid,integer,jsonb,jsonb,text,text) from public,anon,authenticated,service_role';
  execute 'grant execute on function public.save_legal_assessment(uuid,integer,jsonb,jsonb,text,text) to authenticated';
 end if;
end $restore_legal_4$;

do $restore_legal_5$ declare p pg_proc%rowtype;begin
 select * into p from pg_proc where oid=to_regprocedure('public.save_legal_evidence(text,integer,jsonb,text,text)');
 if found then
  if md5(replace(p.prosrc,E'\r\n',E'\n'))<>'46566dfa9707473ad6d3cd949afa8605' or p.prosecdef is distinct from true
   or pg_get_function_result(p.oid)<>'jsonb' or p.proowner<>current_user::regrole or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
   or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from true then
   raise exception 'Existing canonical Legal helper public.save_legal_evidence(text,integer,jsonb,text,text) differs from the reviewed prerequisite; retained unchanged';end if;
 else
  execute $reviewed_legal_5$create function public.save_legal_evidence(p_id text,p_version integer,p_body jsonb,p_command text default 'save',p_note text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.legal_compliance_records;prior public.legal_compliance_records;actor uuid;company uuid:=(p_body->>'company_id')::uuid;item jsonb;
begin
 actor:=public.legal_assurance_actor(company,p_command in ('verify','reject'));
 if p_command is null or p_command not in ('save','verify','reject') then raise exception 'Unsupported evidence decision';end if;
 if p_id is null or p_id !~ '^[a-fA-F0-9-]{36}$' then raise exception 'An exact evidence ID is required';end if;
 select * into prior from public.legal_compliance_records where id=p_id and company_id=company for update;
 if found then
  if p_version is distinct from prior.version_no then raise exception 'Evidence changed or a previous save completed. Reopen it before retrying.';end if;
  if prior.record_type not in ('evidence','permit_licence') then raise exception 'Use the requirement editor for source profiles';end if;
 else
  if p_version is not null or p_command<>'save' then raise exception 'Evidence unavailable';end if;
  prior.id:=p_id;prior.reference:=case p_body->>'record_type' when 'permit_licence' then 'PER-' else 'EVD-' end||upper(substr(replace(p_id,'-',''),1,12));prior.company_id:=company;prior.version_no:=0;prior.created_by:=actor;prior.created_at:=clock_timestamp();
 end if;
 r:=jsonb_populate_record(prior,p_body-'id'-'version_no'-'created_by'-'created_at'-'updated_at');
 if r.record_type not in ('evidence','permit_licence') or nullif(btrim(r.title),'') is null or not exists(select 1 from public.legal_requirements where id::text=r.requirement_id and company_id=company) then raise exception 'Select a requirement in this company and enter an evidence title';end if;
 if jsonb_typeof(r.payload) is distinct from 'object' or jsonb_typeof(coalesce(r.payload->'attachments','[]'))<>'array' or jsonb_array_length(coalesce(r.payload->'attachments','[]'))>20 then raise exception 'At most 20 document attachments are supported';end if;
 for item in select * from jsonb_array_elements(coalesce(r.payload->'attachments','[]')) loop
  if not coalesce(((item->>'bucket'='evidence' and starts_with(item->>'path',company::text||'/legal/'||p_id||'/')) or (item->>'url' ~ '^https://[^/@[:space:]]+([/:?#]|$)' and item->>'url' !~ '^https://[^/]*@')),false) then raise exception 'Invalid evidence document location';end if;
 end loop;
 r.version_no:=prior.version_no+1;r.updated_at:=clock_timestamp();
 if p_command='save' then
  if r.status not in ('draft','submitted','applied') then raise exception 'Use Verify or Reject to record an evidence decision';end if;
  r.payload:=r.payload-'reviewed_by'-'reviewed_by_name'-'reviewed_at'-'decision_note';
 else
  if prior.status not in ('submitted','applied') or nullif(btrim(p_note),'') is null then raise exception 'Submit the evidence and enter a review note before deciding';end if;
  r:=prior;r.version_no:=prior.version_no+1;r.updated_at:=clock_timestamp();
  if p_command='verify' and nullif(btrim(r.source_id),'') is null and jsonb_array_length(coalesce(r.payload->'attachments','[]'))=0 then raise exception 'Attach a document or enter a controlled document reference before verification';end if;
  r.status:=case when p_command='reject' then 'rejected' when r.record_type='permit_licence' then 'valid' else 'verified' end;
  r.payload:=r.payload||jsonb_build_object('reviewed_by',actor,'reviewed_by_name',(select coalesce(full_name,id::text) from public.profiles where id=actor),'reviewed_at',clock_timestamp(),'decision_note',p_note);
 end if;
 if prior.version_no>0 then insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot,note) values(company,'legal_compliance_records',p_id,'before_update',actor,to_jsonb(prior),p_note);end if;
 if prior.version_no=0 then insert into public.legal_compliance_records select (r).* returning * into r;
 else update public.legal_compliance_records set title=r.title,requirement_id=r.requirement_id,status=r.status,owner_name=r.owner_name,expiry_date=r.expiry_date,source_module=r.source_module,source_id=r.source_id,payload=r.payload,version_no=r.version_no,updated_at=r.updated_at where id=p_id returning * into r;end if;
 insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot,note) values(company,'legal_compliance_records',p_id,p_command,actor,to_jsonb(r),p_note);
 return to_jsonb(r);
end $$;$reviewed_legal_5$;
  execute 'revoke all on function public.save_legal_evidence(text,integer,jsonb,text,text) from public,anon,authenticated,service_role';
  execute 'grant execute on function public.save_legal_evidence(text,integer,jsonb,text,text) to authenticated';
 end if;
end $restore_legal_5$;

do $restore_legal_6$ declare p pg_proc%rowtype;begin
 select * into p from pg_proc where oid=to_regprocedure('public.save_legal_change(uuid,integer,jsonb,text,text)');
 if found then
  if md5(replace(p.prosrc,E'\r\n',E'\n'))<>'061bac2c3cf18b33169e801b621951cb' or p.prosecdef is distinct from true
   or pg_get_function_result(p.oid)<>'jsonb' or p.proowner<>current_user::regrole or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
   or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from true then
   raise exception 'Existing canonical Legal helper public.save_legal_change(uuid,integer,jsonb,text,text) differs from the reviewed prerequisite; retained unchanged';end if;
 else
  execute $reviewed_legal_6$create function public.save_legal_change(p_id uuid,p_revision integer,p_body jsonb,p_command text default 'save',p_note text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.legal_changes;prior public.legal_changes;req public.legal_requirements;company uuid:=(p_body->>'company_id')::uuid;actor uuid;
begin
 actor:=public.legal_assurance_actor(company,p_command='apply');
 if p_command is null or p_command not in ('save','apply','archive') then raise exception 'Unsupported regulatory-change command';end if;
 if p_id is not null then
  select * into prior from public.legal_changes where id=p_id and company_id=company for update;
  if not found or prior.revision is distinct from p_revision then raise exception 'Change is unavailable or was updated. Reopen it.';end if;
  if (prior.review_status='applied' or prior.implemented=true) and p_command<>'archive' then raise exception 'Applied changes are retained. Create a new change for further wording.';end if;
 else prior.id:=gen_random_uuid();prior.company_id:=company;prior.created_by:=actor;prior.created_at:=clock_timestamp();prior.revision:=0;end if;
 if p_command='save' then
  r:=jsonb_populate_record(prior,p_body-'id'-'revision'-'implemented'-'review_status'-'reviewed_by'-'reviewed_at'-'decision_note'-'created_by'-'created_at');
  r.implemented:=false;r.review_status:='draft';
  if r.requirement_id is not null and not exists(select 1 from public.legal_requirements where id=r.requirement_id and company_id=company) then raise exception 'Requirement must belong to this company';end if;
 elsif p_command='apply' then
  if p_id is null or nullif(btrim(p_note),'') is null or nullif(btrim(prior.source),'') is null then raise exception 'Save the proposal, record its source, and enter a review note before applying it';end if;
  r:=prior;
  select * into req from public.legal_requirements where id=r.requirement_id and company_id=company for update;
  if not found or r.previous_wording is distinct from req.requirement then raise exception 'The selected requirement changed. Refresh and review its wording before applying.';end if;
  if nullif(btrim(r.new_wording),'') is null then raise exception 'Enter the proposed replacement wording';end if;
  update public.legal_requirements set requirement=r.new_wording where id=req.id;
  r.implemented:=true;r.review_status:='applied';r.reviewed_by:=actor;r.reviewed_at:=clock_timestamp();r.decision_note:=p_note;
 else r:=prior;r.archived_at:=clock_timestamp();end if;
 r.revision:=prior.revision+1;r.updated_at:=clock_timestamp();
 if p_id is not null then insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot,note) values(company,'legal_changes',prior.id::text,'before_update',actor,to_jsonb(prior),p_note);end if;
 if p_id is null then insert into public.legal_changes select (r).* returning * into r;
 else update public.legal_changes set date_received=r.date_received,source=r.source,jurisdiction=r.jurisdiction,legislation=r.legislation,category=r.category,changes_identified=r.changes_identified,changes=r.changes,action_required=r.action_required,action=r.action,responsible_person=r.responsible_person,effective_date=r.effective_date,applicable=r.applicable,comments=r.comments,requirement_id=r.requirement_id,previous_wording=r.previous_wording,new_wording=r.new_wording,implemented=r.implemented,review_status=r.review_status,reviewed_by=r.reviewed_by,reviewed_at=r.reviewed_at,decision_note=r.decision_note,revision=r.revision,updated_at=r.updated_at,archived_at=r.archived_at where id=r.id returning * into r;end if;
 insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot,note) values(company,'legal_changes',r.id::text,p_command,actor,to_jsonb(r),p_note);
 return to_jsonb(r);
end $$;$reviewed_legal_6$;
  execute 'revoke all on function public.save_legal_change(uuid,integer,jsonb,text,text) from public,anon,authenticated,service_role';
  execute 'grant execute on function public.save_legal_change(uuid,integer,jsonb,text,text) to authenticated';
 end if;
end $restore_legal_6$;

do $restore_legal_7$ declare p pg_proc%rowtype;begin
 select * into p from pg_proc where oid=to_regprocedure('public.save_legal_requirement(uuid,timestamptz,jsonb,jsonb,boolean)');
 if found then
  if md5(replace(p.prosrc,E'\r\n',E'\n'))<>'2cfa40c85f15d86bbf1c1690885ad07f' or p.prosecdef is distinct from false
   or pg_get_function_result(p.oid)<>'jsonb' or p.proowner<>current_user::regrole or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
   or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from true then
   raise exception 'Existing canonical Legal helper public.save_legal_requirement(uuid,timestamptz,jsonb,jsonb,boolean) differs from the reviewed prerequisite; retained unchanged';end if;
 else
  execute $reviewed_legal_7$create function public.save_legal_requirement(
 p_id uuid,p_expected timestamptz,p_body jsonb,p_profile jsonb,p_reference_only boolean
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if p_reference_only is not true or p_id is null or p_expected is null
  or p_profile is not null or jsonb_typeof(p_body) is distinct from 'object' then
  raise exception 'Reference-only saving needs an existing record, its saved version and no governance profile';
 end if;
 if not (p_body ?& array['company_id','req_ref'])
  or (p_body-'company_id'-'req_ref')<>'{}'::jsonb then
  raise exception 'Reference-only saving accepts exactly company_id and req_ref';
 end if;
 return public.save_legal_requirement(p_id,p_expected,p_body,p_profile);
end $$;$reviewed_legal_7$;
  execute 'revoke all on function public.save_legal_requirement(uuid,timestamptz,jsonb,jsonb,boolean) from public,anon,authenticated,service_role';
  execute 'grant execute on function public.save_legal_requirement(uuid,timestamptz,jsonb,jsonb,boolean) to authenticated';
 end if;
end $restore_legal_7$;

do $index_legal_assurance_history_record$ begin
 if to_regclass('public.legal_assurance_history_record') is null then execute 'CREATE INDEX legal_assurance_history_record ON public.legal_assurance_history USING btree (company_id, entity_table, record_id, recorded_at DESC)';
 elsif pg_get_indexdef(to_regclass('public.legal_assurance_history_record'))<>'CREATE INDEX legal_assurance_history_record ON public.legal_assurance_history USING btree (company_id, entity_table, record_id, recorded_at DESC)' then raise exception 'Existing Legal index legal_assurance_history_record requires review';end if;
end $index_legal_assurance_history_record$;

do $index_legal_assessed_open_gap$ begin
 if to_regclass('public.legal_assessed_open_gap') is null then execute 'CREATE UNIQUE INDEX legal_assessed_open_gap ON public.compliance_gaps USING btree (company_id, requirement_id) WHERE ((assessment_id IS NOT NULL) AND (status = ANY (ARRAY[''open''::text, ''in_progress''::text])))';
 elsif pg_get_indexdef(to_regclass('public.legal_assessed_open_gap'))<>'CREATE UNIQUE INDEX legal_assessed_open_gap ON public.compliance_gaps USING btree (company_id, requirement_id) WHERE ((assessment_id IS NOT NULL) AND (status = ANY (ARRAY[''open''::text, ''in_progress''::text])))' then raise exception 'Existing Legal index legal_assessed_open_gap requires review';end if;
end $index_legal_assessed_open_gap$;

do $index_legal_compliance_one_requirement_profile$ begin
 if to_regclass('public.legal_compliance_one_requirement_profile') is null then execute 'CREATE UNIQUE INDEX legal_compliance_one_requirement_profile ON public.legal_compliance_records USING btree (company_id, requirement_id) WHERE (record_type = ''requirement_profile''::text)';
 elsif pg_get_indexdef(to_regclass('public.legal_compliance_one_requirement_profile'))<>'CREATE UNIQUE INDEX legal_compliance_one_requirement_profile ON public.legal_compliance_records USING btree (company_id, requirement_id) WHERE (record_type = ''requirement_profile''::text)' then raise exception 'Existing Legal index legal_compliance_one_requirement_profile requires review';end if;
end $index_legal_compliance_one_requirement_profile$;

do $legal_requirement_guard$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.legal_requirements'::regclass and tgname='legal_requirement_assurance') then
  create trigger legal_requirement_assurance before insert or update on public.legal_requirements for each row execute function public.guard_legal_requirement_assurance();
 elsif not exists(select 1 from pg_trigger where tgrelid='public.legal_requirements'::regclass and tgname='legal_requirement_assurance' and tgfoid='public.guard_legal_requirement_assurance()'::regprocedure and tgtype=23 and tgnargs=0 and tgenabled='O' and not tgisinternal) then
  raise exception 'Existing Legal requirement assurance guard requires review';end if;
end $legal_requirement_guard$;
do $module_gates$
declare cfg record;decision record;p record;name text;predicate text;expected_qual text;expected_check text;module_name text;args bytea;
begin
 for cfg in select * from(values('legal_requirements',null::text),('compliance_assessments','legal.assessments'),('compliance_gaps','legal.gaps'),('legal_changes','legal.changes'),('legal_compliance_records',null::text),('compliance_calendar','legal.calendar')) s(tab,section_key) loop
  for decision in select * from(values('view','SELECT'),('create','INSERT'),('edit','UPDATE'),('delete','DELETE')) d(action,command) loop
   name:='user_module_'||decision.action;predicate:=format('user_access_allowed(%L::text, %L::text)','legal',decision.action);
   expected_qual:=case when decision.command='INSERT' then null else predicate end;expected_check:=case when decision.command in('INSERT','UPDATE') then predicate else null end;
   if not exists(select 1 from pg_policies where schemaname='public' and tablename=cfg.tab and policyname=name) then
    execute format('create policy %I on public.%I as restrictive for %s to authenticated%s%s',name,cfg.tab,decision.command,case when expected_qual is null then '' else ' using(public.'||predicate||')' end,case when expected_check is null then '' else ' with check(public.'||predicate||')' end);
   end if;
   select * into p from pg_policies where schemaname='public' and tablename=cfg.tab and policyname=name;
   if p.permissive<>'RESTRICTIVE' or p.cmd<>decision.command or p.roles<>array['authenticated']::name[] or p.qual is distinct from expected_qual or p.with_check is distinct from expected_check then raise exception 'Existing Legal module policy %.% requires review',cfg.tab,name;end if;
  end loop;
  for decision in select 'module_user_access_guard' name,'legal' module_name union all select 'section_user_access_guard',cfg.section_key where cfg.section_key is not null loop
   args:=convert_to(decision.module_name,'UTF8')||decode('00','hex');
   if not exists(select 1 from pg_trigger where tgrelid=to_regclass('public.'||cfg.tab) and tgname=decision.name) then
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function public.guard_module_user_access(%L)',decision.name,cfg.tab,decision.module_name);
   elsif not exists(select 1 from pg_trigger where tgrelid=to_regclass('public.'||cfg.tab) and tgname=decision.name and tgfoid='public.guard_module_user_access()'::regprocedure and tgtype=31 and tgnargs=1 and tgargs=args and tgenabled='O' and not tgisinternal) then raise exception 'Existing Legal access trigger %.% requires review',cfg.tab,decision.name;end if;
  end loop;
  if cfg.section_key is not null then
   predicate:=format('user_access_allowed(%L::text, %L::text)',cfg.section_key,'view');
   if not exists(select 1 from pg_policies where schemaname='public' and tablename=cfg.tab and policyname='user_section_access') then
    execute format('create policy user_section_access on public.%I as restrictive for all to authenticated using(public.%s) with check(public.%s)',cfg.tab,predicate,predicate);
   end if;
   select * into p from pg_policies where schemaname='public' and tablename=cfg.tab and policyname='user_section_access';
   if p.permissive<>'RESTRICTIVE' or p.cmd<>'ALL' or p.roles<>array['authenticated']::name[] or p.qual is distinct from predicate or p.with_check is distinct from predicate then raise exception 'Existing Legal section policy % requires review',cfg.tab;end if;
  end if;
 end loop;
end $module_gates$;
-- Restore the canonical command-only write boundary for governed decisions.
revoke insert,update,delete on public.compliance_assessments,public.legal_compliance_records,public.legal_changes from authenticated,anon;
notify pgrst,'reload schema';
commit;
select 'Missing Legal assurance prerequisites installed. Existing records retained. API schema reload requested.' as result;
