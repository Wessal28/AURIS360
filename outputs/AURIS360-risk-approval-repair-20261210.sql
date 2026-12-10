-- Complete AURIS360 Risk Assessment approval repair. Run in staging first, then verify with the separate rollback acceptance file.
-- Atomic RA decisions; caller RLS remains authoritative. Installation changes no existing records.
begin;
do $$begin
 if to_regprocedure('public.user_access_allowed(text,text)') is null or to_regprocedure('public.auris_can_access_company(uuid)') is null then raise exception 'Install the existing company/user access helpers first';end if;
 if to_regclass('public.risk_assessment_operational_records') is null or to_regclass('public.workflow_policy_versions') is null or to_regclass('public.ra_revisions') is null then raise exception 'Install the existing Risk Assessment/governance schema first';end if;
end$$;
alter table public.risk_assessments add column if not exists risk_matrix_snapshot jsonb;
alter table public.risk_assessments drop constraint if exists risk_assessments_status_check;
alter table public.risk_assessments add constraint risk_assessments_status_check check(status in('draft','pending_review','pending_approval','submitted','review','approved','active','rejected','closed','archived'));
alter table public.approval_requests add column if not exists approval_stages jsonb not null default '[]',add column if not exists policy_version text;
-- Restore the checked-in per-user module contract on installations missing its earlier migration.
-- These restrictive policies supplement every tenant/custom policy; they grant no table privileges.
do $$declare t text;begin
 foreach t in array array['risk_assessments','jsa_records','ra_revisions','risk_assessment_operational_records'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('drop policy if exists risk_current_user_view on public.%I',t);
  execute format('create policy risk_current_user_view on public.%I as restrictive for select to authenticated using(public.user_access_allowed(''risk'',''view''))',t);
  execute format('drop policy if exists risk_current_user_create on public.%I',t);
  execute format('create policy risk_current_user_create on public.%I as restrictive for insert to authenticated with check(public.user_access_allowed(''risk'',''create''))',t);
  execute format('drop policy if exists risk_current_user_edit on public.%I',t);
  execute format('create policy risk_current_user_edit on public.%I as restrictive for update to authenticated using(public.user_access_allowed(''risk'',''edit'')) with check(public.user_access_allowed(''risk'',''edit''))',t);
  execute format('drop policy if exists risk_current_user_delete on public.%I',t);
  execute format('create policy risk_current_user_delete on public.%I as restrictive for delete to authenticated using(public.user_access_allowed(''risk'',''delete''))',t);
 end loop;
end$$;
create table if not exists public.risk_workflow_leases(
 id uuid primary key default gen_random_uuid(),backend integer not null,transaction_id bigint not null,actor uuid not null,company_id uuid not null,source_table text not null,source_id uuid not null,command text not null,operation text not null,old_json jsonb,new_json jsonb,effects jsonb not null,unique(backend,transaction_id,actor,source_table,source_id));
create table if not exists public.risk_workflow_authorisations(
 id uuid primary key default gen_random_uuid(),company_id uuid not null,source_id uuid not null,source_digest text not null,context_digest text not null,context_json jsonb not null,current_step_no integer not null default 1,status text not null default 'pending',approval_request_id uuid,created_by uuid not null,created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp());
create unique index if not exists risk_workflow_one_pending on public.risk_workflow_authorisations(company_id,source_id) where status='pending';
create table if not exists public.risk_workflow_audit(
 id uuid primary key default gen_random_uuid(),company_id uuid not null,source_table text not null,source_id uuid not null,command text not null,actor uuid,reason text,before_json jsonb,after_json jsonb,context_json jsonb,created_at timestamptz not null default clock_timestamp());
alter table public.risk_workflow_leases enable row level security;
alter table public.risk_workflow_authorisations enable row level security;
alter table public.risk_workflow_audit enable row level security;
revoke all on public.risk_workflow_leases,public.risk_workflow_authorisations,public.risk_workflow_audit from public,anon,authenticated;
grant select on public.risk_workflow_authorisations,public.risk_workflow_audit to authenticated;
drop policy if exists risk_bound_read on public.risk_workflow_authorisations;
create policy risk_bound_read on public.risk_workflow_authorisations for select to authenticated using(public.auris_can_access_company(company_id) and public.user_access_allowed('risk','view') and exists(select 1 from public.risk_assessments r where r.id=source_id and r.company_id=risk_workflow_authorisations.company_id));
drop policy if exists risk_audit_read on public.risk_workflow_audit;
create policy risk_audit_read on public.risk_workflow_audit for select to authenticated using(public.auris_can_access_company(company_id) and public.user_access_allowed('risk','view') and ((source_table='risk_assessments' and exists(select 1 from public.risk_assessments r where r.id=source_id and r.company_id=risk_workflow_audit.company_id)) or (source_table='jsa_records' and exists(select 1 from public.jsa_records j where j.id=source_id and j.company_id=risk_workflow_audit.company_id))));

create or replace function public.risk_workflow_digest(p_value jsonb) returns text language sql immutable set search_path=pg_catalog as $$select encode(sha256(convert_to(coalesce(p_value,'null'::jsonb)::text,'UTF8')),'hex')$$;

-- Derive bands from the recorded matrix/factors, never a writable label or a new threshold.
create or replace function public.risk_workflow_band(p_record jsonb) returns text language plpgsql set search_path=pg_catalog,public as $$
declare m jsonb:=p_record->'risk_matrix_snapshot';r jsonb;rows_value jsonb;rs integer;rp integer;s integer;p integer;band text;maximum integer:=-1;rank_value integer;levels text[]:=array['Very Low','Low','Medium','High','Very High'];i integer;j integer;dynamic_value boolean:=coalesce(p_record->>'ra_type_v2',p_record->>'ra_type')='dynamic';
begin
 if m is null or m='null' then m:='{"version":1,"kind":"matrix","name":"AURIS360 default matrix","cells":[["Very Low","Very Low","Low","Low","Medium"],["Very Low","Low","Low","Medium","High"],["Low","Low","Medium","High","High"],["Low","Medium","High","High","Very High"],["Medium","High","High","Very High","Very High"]]}'::jsonb;end if;
 if m->>'version' is distinct from '1' or jsonb_typeof(m->'cells') is distinct from 'array' or jsonb_array_length(m->'cells')<>5 then raise exception 'AURIS_RISK_MATRIX_INVALID' using errcode='22023';end if;
 for i in 0..4 loop
  if jsonb_typeof(m->'cells'->i) is distinct from 'array' or jsonb_array_length(m->'cells'->i)<>5 then raise exception 'AURIS_RISK_MATRIX_INVALID' using errcode='22023';end if;
  for j in 0..4 loop if not coalesce(m->'cells'->i->>j=any(levels),false) or (i>0 and array_position(levels,m->'cells'->i->>j)<array_position(levels,m->'cells'->(i-1)->>j)) or (j>0 and array_position(levels,m->'cells'->i->>j)<array_position(levels,m->'cells'->i->>(j-1))) then raise exception 'AURIS_RISK_MATRIX_INVALID' using errcode='22023';end if;end loop;
 end loop;
 rows_value:=coalesce(nullif(p_record->'rows','null'),nullif(p_record->'baseline_rows','null'),'[]');
 if jsonb_typeof(rows_value)<>'array' or jsonb_array_length(rows_value)=0 then raise exception 'AURIS_RISK_HAZARDS_REQUIRED' using errcode='22023';end if;
 for r in select value from jsonb_array_elements(rows_value) loop
  begin s:=(r->>'rs')::integer;p:=(r->>'rop')::integer;rs:=(r->>'res_s')::integer;rp:=(r->>'res_p')::integer;exception when others then raise exception 'AURIS_RISK_FACTORS_REQUIRED' using errcode='22023';end;
  if s is null or p is null or s not between 1 and 5 or p not between 1 and 5 then raise exception 'AURIS_RISK_FACTORS_REQUIRED' using errcode='22023';end if;
  if dynamic_value then
   if nullif(r->>'rr','') is not null and (r->>'rr')::numeric<>s*p then raise exception 'AURIS_RISK_RECORDED_SCORE_MISMATCH' using errcode='22023';end if;
   continue;
  end if;
  if rs is null or rp is null or rs not between 1 and 5 or rp not between 1 and 5 then raise exception 'AURIS_RISK_FACTORS_REQUIRED' using errcode='22023';end if;
  band:=m->'cells'->(rp-1)->>(rs-1);rank_value:=array_position(levels,band);
  if rank_value is null then raise exception 'AURIS_RISK_MATRIX_INVALID' using errcode='22023';end if;
  if (nullif(r->>'rr','') is not null and (r->>'rr')::numeric<>s*p) or (nullif(r->>'res_rr','') is not null and (r->>'res_rr')::numeric<>rs*rp) or (nullif(r->>'res_rl','') is not null and lower(r->>'res_rl')<>lower(band)) then raise exception 'AURIS_RISK_RECORDED_SCORE_MISMATCH' using errcode='22023';end if;
  if coalesce(p_record->>'ra_type_v2',p_record->>'ra_type')='hira' and nullif(btrim(r->>'category'),'') is null then raise exception 'AURIS_RISK_CATEGORY_REQUIRED' using errcode='22023';end if;
  if rs*rp<s*p and (nullif(btrim(r->>'further_controls'),'') is null or nullif(btrim(r->>'hoc_level'),'') is null or nullif(btrim(r->>'action_by'),'') is null or nullif(r->>'target_date','') is null) then raise exception 'AURIS_RISK_ADDITIONAL_CONTROLS_REQUIRED' using errcode='22023';end if;
  maximum:=greatest(maximum,rank_value);
 end loop;return case when dynamic_value then 'Not assessed' else levels[maximum] end;
end$$;

create or replace function public.risk_workflow_context(p_record jsonb,p_from text,p_to text,p_enforce_role boolean default true) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare company uuid:=(p_record->>'company_id')::uuid;band text;policy_row public.workflow_policy_versions;policy_json jsonb;rule jsonb;item jsonb;stages jsonb:='[]';route public.approval_workflows;routes jsonb;legacy_steps jsonb:='[]';profile_json jsonb;verification_json jsonb;matched integer;roles jsonb;actor_role text;field_name text;result jsonb;pair_value jsonb;validation_rule jsonb;stage_value jsonb;known_states text[]:=array['draft','pending_review','pending_approval','review','rejected','active','archived'];known_roles text[]:=array['employee','supervisor','site_manager','hse_officer','hse_manager','admin','sephs_admin'];
begin
 select role into actor_role from public.profiles where id=auth.uid() and status='active';
 if actor_role is null or not public.auris_can_access_company(company) or not public.user_access_allowed('risk','edit') then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;
 -- Configuration writers wait until this decision commits; no mid-command policy/route replacement.
 lock table public.workflow_policy_versions in share mode;
 select * into policy_row from public.workflow_policy_versions where company_id=company and module_key='risk' and status='published';
 if found then
  policy_json:=policy_row.policy;
  if jsonb_typeof(policy_json) is distinct from 'object' or jsonb_typeof(policy_json->'transitions') is distinct from 'array' then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;
  for pair_value in select value from jsonb_array_elements(policy_json->'transitions') loop
   if jsonb_typeof(pair_value) is distinct from 'array' or jsonb_array_length(pair_value)<>2 or not coalesce(pair_value->>0=any(known_states),false) or not coalesce(pair_value->>1=any(known_states),false) then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;
  end loop;
  if jsonb_typeof(coalesce(policy_json->'approvalTransitions','[]')) is distinct from 'array' then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;
  for pair_value in select value from jsonb_array_elements(coalesce(policy_json->'approvalTransitions','[]')) loop
   if not exists(select 1 from jsonb_array_elements(policy_json->'transitions') v where v.value=pair_value) then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;
   if pair_value=jsonb_build_array(p_from,p_to) and p_to not in('active','rejected') then raise exception 'AURIS_RISK_POLICY_APPROVAL_UNSUPPORTED: This transition needs a defined approval command before use' using errcode='22023';end if;
  end loop;
  if jsonb_typeof(policy_json->'transitions')<>'array' or not exists(select 1 from jsonb_array_elements(policy_json->'transitions') t where t.value=jsonb_build_array(p_from,p_to)) then raise exception 'AURIS_RISK_TRANSITION_DENIED' using errcode='42501';end if;
  if jsonb_typeof(coalesce(policy_json->'rules',policy_json->'transitionRules','[]'))<>'array' then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;
  for validation_rule in select value from jsonb_array_elements(coalesce(policy_json->'rules',policy_json->'transitionRules','[]')) loop
   if jsonb_typeof(validation_rule) is distinct from 'object' or not exists(select 1 from jsonb_array_elements(policy_json->'transitions') v where v.value=jsonb_build_array(validation_rule->>'from',validation_rule->>'to')) or jsonb_typeof(coalesce(validation_rule->'roles','[]')) is distinct from 'array' or jsonb_typeof(coalesce(validation_rule->'requiredFields','[]')) is distinct from 'array' or jsonb_typeof(coalesce(validation_rule->'approvalStages','[]')) is distinct from 'array' then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;
   for field_name in select jsonb_array_elements_text(coalesce(validation_rule->'roles','[]')) loop if not coalesce(field_name=any(known_roles),false) then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;end loop;
   for field_name in select jsonb_array_elements_text(coalesce(validation_rule->'requiredFields','[]')) loop if not coalesce(field_name~'^[A-Za-z_][A-Za-z0-9_.]{0,63}$',false) then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;end loop;
   if jsonb_array_length(coalesce(validation_rule->'approvalStages','[]'))>5 then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;
   for stage_value in select value from jsonb_array_elements(coalesce(validation_rule->'approvalStages','[]')) loop if jsonb_typeof(stage_value) is distinct from 'object' or not coalesce(stage_value->>'role'=any(known_roles),false) or (stage_value?'required' and jsonb_typeof(stage_value->'required') is distinct from 'boolean') then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;end loop;
  end loop;
  select value into rule from jsonb_array_elements(coalesce(policy_json->'rules',policy_json->'transitionRules','[]')) where value->>'from'=p_from and value->>'to'=p_to limit 1;
  if rule is not null then
   roles:=coalesce(rule->'roles','[]');if jsonb_typeof(roles)<>'array' or jsonb_typeof(coalesce(rule->'requiredFields','[]'))<>'array' or jsonb_typeof(coalesce(rule->'approvalStages','[]'))<>'array' then raise exception 'AURIS_RISK_POLICY_INVALID' using errcode='22023';end if;
   if p_enforce_role and jsonb_array_length(roles)>0 and not roles?actor_role then raise exception 'AURIS_RISK_ROLE_DENIED' using errcode='42501';end if;
   for field_name in select jsonb_array_elements_text(coalesce(rule->'requiredFields','[]')) loop if field_name!~'^[A-Za-z_][A-Za-z0-9_.]*$' or nullif(p_record#>>string_to_array(field_name,'.'),'') is null then raise exception 'AURIS_RISK_POLICY_REQUIRED_FIELD: %',field_name using errcode='22023';end if;end loop;
   stages:=coalesce(rule->'approvalStages','[]');
   if p_to<>'active' and jsonb_array_length(stages)>0 then raise exception 'AURIS_RISK_POLICY_APPROVAL_UNSUPPORTED: This transition needs a defined approval command before use' using errcode='22023';end if;
  end if;
 else
  if not((p_from='draft' and p_to in('pending_review','review','archived')) or (p_from in('pending_review','pending_approval') and p_to in('active','rejected','archived')) or (p_from='review' and p_to in('active','rejected','draft','archived')) or (p_from='rejected' and p_to in('draft','pending_review','review','archived')) or (p_from='active' and p_to in('review','draft','archived'))) then raise exception 'AURIS_RISK_TRANSITION_DENIED' using errcode='42501';end if;
 end if;
 -- Corrective/release/archive transitions enforce current policy and roles without requiring activation evidence.
 if p_to not in('pending_review','active') then return jsonb_build_object('policy_id',policy_row.id,'policy_version',policy_row.version,'policy_revision',policy_row.revision,'policy',policy_json);end if;
 lock table public.approval_workflows,public.approval_workflow_steps in share mode;
 perform 1 from public.risk_assessment_operational_records where company_id=company and risk_assessment_id=p_record->>'id' and record_type in('assessment_profile','control_verification') for share;
 band:=public.risk_workflow_band(p_record);
 select count(*) into matched from public.risk_assessment_operational_records where company_id=company and risk_assessment_id=p_record->>'id' and record_type='assessment_profile' and status='current';
 if matched>1 then raise exception 'AURIS_RISK_AMBIGUOUS_PROFILE' using errcode='22023';end if;
 select payload into profile_json from public.risk_assessment_operational_records where company_id=company and risk_assessment_id=p_record->>'id' and record_type='assessment_profile' and status='current';
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'status',status,'owner',owner_name,'performed',performed_at,'payload',payload) order by id),'[]') into verification_json from public.risk_assessment_operational_records where company_id=company and risk_assessment_id=p_record->>'id' and record_type='control_verification';
 if nullif(profile_json->>'tolerability','') is null then raise exception 'AURIS_RISK_TOLERABILITY_REQUIRED' using errcode='22023';end if;
 if p_to='active' and lower(band) like '%high%' and (nullif(btrim(profile_json->>'rating_rationale'),'') is null or profile_json->>'tolerability'<>'monitor' or not exists(select 1 from jsonb_array_elements(verification_json) v where v.value->>'status'='effective' and nullif(v.value->>'owner','') is not null and nullif(v.value->>'performed','') is not null and nullif(v.value->'payload'->>'evidence_ref','') is not null)) then raise exception 'AURIS_RISK_EFFECTIVE_VERIFICATION_REQUIRED' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(w) order by w.id),'[]') into routes from public.approval_workflows w where company_id=company and module_name='risk' and is_active;
 select * into route from public.approval_workflows w where company_id=company and module_name='risk' and is_active and lower(w.applies_to) like 'residual:%' and lower(band)=any(string_to_array(replace(substr(lower(w.applies_to),10),' ',''),',')) order by created_at desc limit 1;
 if not found then select * into route from public.approval_workflows w where company_id=company and module_name='risk' and is_active and (nullif(btrim(w.applies_to),'') is null or lower(w.applies_to)~'\mall\M') order by created_at desc limit 1;end if;
 if band='Not assessed' and route.id is null and jsonb_array_length(routes)>0 then raise exception 'AURIS_RISK_ROUTE_UNAVAILABLE: Dynamic assessments require an all/default route when residual-specific routes exist' using errcode='22023';end if;
 if route.id is not null then select coalesce(jsonb_agg(jsonb_build_object('step_no',step_no,'approver_role',approver_role,'approver_person_id',approver_person_id,'approver_email',approver_email,'approver_name',approver_name) order by step_no),'[]') into legacy_steps from public.approval_workflow_steps where workflow_id=route.id and required;end if;
 if jsonb_array_length(stages)>0 then
  select coalesce(jsonb_agg(jsonb_build_object('step_no',stage_no,'approver_role',value->>'role','approver_name',value->>'label') order by stage_no),'[]') into stages from (select value,row_number() over(order by ordinality) stage_no from jsonb_array_elements(stages) with ordinality where coalesce((value->>'required')::boolean,true)) s;
 else stages:=legacy_steps;end if;
 if jsonb_array_length(stages)>0 then select jsonb_agg(value||jsonb_build_object('step_no',ordinality) order by ordinality) into stages from jsonb_array_elements(stages) with ordinality;end if;
 if jsonb_array_length(stages)=0 then stages:='[{"step_no":1,"fallback_admin":true}]';end if;
 for item in select value from jsonb_array_elements(stages) loop if not coalesce((item->>'fallback_admin')::boolean,false) and nullif(item->>'approver_role','') is null and nullif(item->>'approver_person_id','') is null and nullif(item->>'approver_email','') is null then raise exception 'AURIS_RISK_APPROVAL_STAGE_INVALID' using errcode='22023';end if;end loop;
 result:=jsonb_build_object('policy_id',policy_row.id,'policy_version',policy_row.version,'policy_revision',policy_row.revision,'policy',policy_json,'stages',stages,'route_id',route.id,'routes',routes,'legacy_steps',legacy_steps,'residual_band',band,'profile',profile_json,'verifications',verification_json);
 return result;
end$$;

-- The broker accepts an exact caller-supplied old snapshot and returns no fresh source row.
-- It only plans a narrowly authorised write. RLS-protected source DML + AFTER trigger finalise it atomically.
create or replace function public.risk_assessment_prepare(p_company_id uuid,p_table text,p_id uuid,p_old jsonb,p_command text,p_body jsonb default '{}',p_reason text default '') returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor public.profiles;old_value jsonb;new_value jsonb;id_value uuid:=coalesce(p_id,gen_random_uuid());st text;target text;lease_id uuid;operation text;context_value jsonb;binding public.risk_workflow_authorisations;stage jsonb;can_approve boolean;effect jsonb;initial_state text;actor_name text;body_value jsonb:=coalesce(p_body,'{}')-'_governance'-'_review_event';now_value timestamptz:=clock_timestamp();reference text;prefix text;seq integer;
begin
 if p_table not in('risk_assessments','jsa_records') or p_command not in('save','submit','approve','reject','release','revise','archive','request_review','delete','bind_approval') or jsonb_typeof(body_value)<>'object' then raise exception 'AURIS_RISK_COMMAND_INVALID' using errcode='22023';end if;
 select * into actor from public.profiles where id=auth.uid() and status='active';
 operation:=case when p_id is null then 'INSERT' when p_command='delete' then 'DELETE' else 'UPDATE' end;
 if actor.id is null or not public.auris_can_access_company(p_company_id) or not public.user_access_allowed('risk',case operation when 'INSERT' then 'create' when 'DELETE' then 'delete' else 'edit' end) then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;
 if p_command<>'approve' and actor.role not in('admin','hse_manager','hse_officer','manager','site_manager','supervisor','risk_assessor','risk_reviewer','sephs_admin') then raise exception 'AURIS_RISK_ROLE_DENIED' using errcode='42501';end if;
 if not has_table_privilege('authenticated','public.'||p_table,case operation when 'INSERT' then 'INSERT' when 'DELETE' then 'DELETE' else 'UPDATE' end) then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;
 if p_id is not null then
  execute format('select to_jsonb(t) from public.%I t where id=$1 and company_id=$2 for update',p_table) into old_value using p_id,p_company_id;
  if old_value is null or p_old is distinct from old_value then raise exception 'AURIS_RISK_CONFLICT' using errcode='40001';end if;
  st:=coalesce(old_value->>'status','draft');
 else if p_command<>'save' then raise exception 'AURIS_RISK_DRAFT_FIRST' using errcode='22023';end if;st:='draft';old_value:='{}';end if;
 actor_name:=coalesce(actor.full_name,actor.email,actor.id::text);target:=st;
 if p_id is not null and body_value?'risk_matrix_snapshot' and body_value->'risk_matrix_snapshot' is distinct from old_value->'risk_matrix_snapshot' then raise exception 'AURIS_RISK_RECORDED_MATRIX_IMMUTABLE' using errcode='42501';end if;
 if (body_value?'id' and body_value->>'id'<>id_value::text) or (body_value?'company_id' and body_value->>'company_id'<>p_company_id::text) then raise exception 'AURIS_RISK_IDENTITY_IMMUTABLE' using errcode='42501';end if;
 body_value:=body_value-array['status','revision','previous_revision_id','submitted_by','submitted_at','approved_by','ra_approver','reviewed_by','approved_date','approved_at','reviewed_at','rejected_by','rejection_reason','ra_sign_assessor','ra_sign_assessor_date','ra_sign_reviewer','ra_sign_reviewer_date','ra_sign_approver','ra_sign_approver_date','sign_assessor','sign_assessor_date','sign_reviewer','sign_reviewer_date','sign_approver','sign_approver_date','created_at','created_by'];
 -- JSA has planned reviewer/approver names, not a published approval/signature command.
 if p_table='jsa_records' and st='draft' and p_command='save' then
  if p_body?'reviewed_by' then body_value:=body_value||jsonb_build_object('reviewed_by',p_body->'reviewed_by');end if;
  if p_body?'approved_by' then body_value:=body_value||jsonb_build_object('approved_by',p_body->'approved_by');end if;
 end if;
 if p_command='save' then
  if p_id is not null and st in('submitted','pending_review','pending_approval','approved','active','completed','closed') and actor.role not in('admin','hse_manager','sephs_admin') then raise exception 'AURIS_RISK_LOCKED' using errcode='42501';end if;
  if body_value ?| array['id','company_id','created_by'] and ((body_value?'id' and body_value->>'id'<>id_value::text) or (body_value?'company_id' and body_value->>'company_id'<>p_company_id::text) or (p_id is not null and body_value?'created_by' and body_value->'created_by' is distinct from old_value->'created_by')) then raise exception 'AURIS_RISK_IDENTITY_IMMUTABLE' using errcode='42501';end if;
  new_value:=old_value||body_value;
  if p_id is not null and st in('active','approved') and (new_value-'updated_at') is distinct from (old_value-'updated_at') then raise exception 'AURIS_RISK_APPROVED_FACTS_LOCKED: Release or revise the assessment before changing approved facts; historical active JSA requires a new Draft' using errcode='42501';end if;
  if p_id is not null and new_value->'risk_matrix_snapshot' is distinct from old_value->'risk_matrix_snapshot' then raise exception 'AURIS_RISK_RECORDED_MATRIX_IMMUTABLE' using errcode='42501';end if;
 elsif p_command='submit' then
  if p_table<>'risk_assessments' or st not in('draft','rejected') then raise exception 'AURIS_RISK_TRANSITION_DENIED' using errcode='42501';end if;
  -- Submission may carry factual corrections, but cannot carry approvals or identity changes.
  if body_value ?| array['id','company_id','revision','created_by','created_at','approved_by','reviewed_by','ra_sign_approver','ra_sign_reviewer'] then body_value:=body_value-array['id','company_id','revision','created_by','created_at','approved_by','reviewed_by','ra_sign_approver','ra_sign_reviewer'];end if;
  new_value:=old_value||body_value||jsonb_build_object('submitted_by',actor_name,'submitted_at',now_value,'ra_sign_assessor',actor_name,'ra_sign_assessor_date',current_date,'sign_assessor',actor_name,'sign_assessor_date',current_date);target:='pending_review';
 else
  if p_id is null then raise exception 'AURIS_RISK_DRAFT_FIRST' using errcode='22023';end if;
  new_value:=old_value;
  if p_table='jsa_records' and p_command<>'delete' then raise exception 'AURIS_RISK_JSA_RECORDED_STATE_ONLY' using errcode='42501';end if;
  if p_command='reject' then
   if actor.role not in('admin','hse_manager','sephs_admin') or nullif(btrim(p_reason),'') is null then raise exception 'AURIS_RISK_REJECTION_DENIED' using errcode='42501';end if;
   context_value:=public.risk_workflow_context(old_value,st,'rejected');
   select * into binding from public.risk_workflow_authorisations where company_id=p_company_id and source_id=p_id and status='pending' for update;
   target:='rejected';new_value:=new_value||jsonb_build_object('rejection_reason',btrim(p_reason));
  elsif p_command='approve' then
   select * into binding from public.risk_workflow_authorisations where company_id=p_company_id and source_id=p_id and status='pending' for update;
   if not found or binding.source_digest<>public.risk_workflow_digest(old_value) then raise exception 'AURIS_RISK_APPROVAL_BINDING_REQUIRED' using errcode='40001';end if;
   perform public.risk_workflow_context(old_value,st,'active');
   initial_state:=binding.context_json->>'approval_from';context_value:=public.risk_workflow_context(old_value,initial_state,'active',false);
   if public.risk_workflow_digest(context_value)<>binding.context_digest then raise exception 'AURIS_RISK_POLICY_CHANGED' using errcode='40001';end if;
   stage:=binding.context_json->'stages'->(binding.current_step_no-1);
   can_approve:=actor.role='sephs_admin' or (coalesce((stage->>'fallback_admin')::boolean,false) and actor.role in('admin','hse_manager')) or (nullif(stage->>'approver_role','') is not null and actor.role=stage->>'approver_role') or (nullif(stage->>'approver_email','') is not null and lower(actor.email)=lower(stage->>'approver_email')) or (actor.person_id is not null and actor.person_id::text=stage->>'approver_person_id' and exists(select 1 from public.people where id=actor.person_id and company_id=p_company_id));
   if not coalesce(can_approve,false) then raise exception 'AURIS_RISK_APPROVER_DENIED' using errcode='42501';end if;
   if binding.current_step_no<jsonb_array_length(binding.context_json->'stages') then target:='pending_approval';new_value:=new_value||jsonb_build_object('reviewed_by',actor_name,'reviewed_at',now_value,'ra_sign_reviewer',actor_name,'ra_sign_reviewer_date',current_date,'sign_reviewer',actor_name,'sign_reviewer_date',current_date);
   else target:='active';new_value:=new_value||jsonb_build_object('approved_by',actor_name,'ra_approver',actor_name,'approved_at',now_value,'approved_date',current_date,'ra_sign_approver',actor_name,'ra_sign_approver_date',current_date,'sign_approver',actor_name,'sign_approver_date',current_date);end if;
  elsif p_command in('release','revise') then
   if actor.role not in('admin','hse_manager','sephs_admin') or nullif(btrim(p_reason),'') is null then raise exception 'AURIS_RISK_RELEASE_DENIED' using errcode='42501';end if;
   target:='draft';new_value:=new_value||jsonb_build_object('revision',coalesce((old_value->>'revision')::integer,1)+1,'revision_notes',p_reason,'submitted_by',null,'submitted_at',null,'approved_by',null,'ra_approver',null,'approved_at',null,'approved_date',null,'reviewed_by',null,'reviewed_at',null,'rejected_by',null,'ra_sign_assessor',null,'ra_sign_assessor_date',null,'sign_assessor',null,'sign_assessor_date',null,'ra_sign_reviewer',null,'ra_sign_reviewer_date',null,'ra_sign_approver',null,'ra_sign_approver_date',null,'sign_reviewer',null,'sign_reviewer_date',null,'sign_approver',null,'sign_approver_date',null,'rejection_reason',null);
  elsif p_command='archive' then if actor.role not in('manager','admin','sephs_admin') then raise exception 'AURIS_RISK_ARCHIVE_DENIED' using errcode='42501';end if;target:='archived';
  elsif p_command='request_review' then if st='active' then target:='review';end if;
  elsif p_command='bind_approval' then if actor.role not in('admin','hse_manager','sephs_admin') or st not in('pending_review','pending_approval','review') then raise exception 'AURIS_RISK_REBIND_DENIED' using errcode='42501';end if;target:=st;
  elsif p_command='delete' then if actor.role not in('manager','admin','sephs_admin') or st not in('draft','rejected','archived') then raise exception 'AURIS_RISK_DELETE_DENIED' using errcode='42501';end if;
  end if;
 end if;
 if p_table='risk_assessments' and p_command in('submit','bind_approval') then
  if nullif(btrim(new_value->>'title'),'') is null or nullif(btrim(new_value->>'assessed_by'),'') is null or coalesce(nullif(new_value->>'ra_date',''),nullif(new_value->>'assessment_date',''),nullif(new_value->>'date','')) is null or nullif(new_value->>'review_date','') is null then raise exception 'AURIS_RISK_ASSESSMENT_REQUIRED_FIELDS' using errcode='22023';end if;
  initial_state:=case when p_command='submit' then st else 'draft' end;
  perform public.risk_workflow_context(new_value,initial_state,'pending_review');
  context_value:=public.risk_workflow_context(new_value,'pending_review','active',false);
  context_value:=context_value||jsonb_build_object('approval_from','pending_review');
 end if;
 if p_table='risk_assessments' and p_command in('archive','release','revise','request_review') and target<>st then perform public.risk_workflow_context(new_value,st,target);end if;
 if p_id is null then
  new_value:=jsonb_build_object('id',id_value,'company_id',p_company_id,'created_by',actor.id,'created_at',now_value,'revision',1,'rows','[]'::jsonb)||new_value;
  prefix:=case coalesce(new_value->>'ra_type_v2',new_value->>'ra_type') when 'task' then 'TRA' when 'hira' then 'HIRA' when 'dynamic' then 'DRA' when 'environmental' then 'ERA' else 'GRA' end||'-'||extract(year from current_date)::text||'-';
  if p_table='risk_assessments' and nullif(new_value->>'ra_ref','') is null then perform pg_advisory_xact_lock(hashtextextended(p_company_id::text||prefix,0));select coalesce(max(substring(ra_ref from '[0-9]+$')::integer),0)+1 into seq from public.risk_assessments where company_id=p_company_id and ra_ref like prefix||'%';new_value:=new_value||jsonb_build_object('ra_ref',prefix||lpad(seq::text,3,'0'));end if;
 end if;
 new_value:=new_value||jsonb_build_object('id',id_value,'company_id',p_company_id,'status',target,'updated_at',now_value);
 execute format('select to_jsonb(jsonb_populate_record(null::public.%I,$1))',p_table) into new_value using new_value;
 effect:=jsonb_build_object('reason',p_reason,'context',context_value,'binding_id',binding.id,'next_step',case when p_command='approve' and target='pending_approval' then binding.current_step_no+1 else binding.current_step_no end);
 insert into public.risk_workflow_leases(backend,transaction_id,actor,company_id,source_table,source_id,command,operation,old_json,new_json,effects) values(pg_backend_pid(),txid_current(),actor.id,p_company_id,p_table,id_value,p_command,operation,case when p_id is null then null else p_old end,case when p_command='delete' then null else new_value end,effect) returning id into lease_id;
 return jsonb_build_object('lease_id',lease_id,'record',case when p_command='delete' then null else new_value end,'operation',operation,'previous_status',case when p_id is null then null else st end);
end$$;

create or replace function public.guard_risk_workflow() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare old_value jsonb:=case when tg_op='INSERT' then null else to_jsonb(old) end;new_value jsonb:=case when tg_op='DELETE' then null else to_jsonb(new) end;lease public.risk_workflow_leases;actor public.profiles;st text;protected text[]:=array['status','revision','previous_revision_id','submitted_by','submitted_at','approved_by','approved_at','approved_date','reviewed_by','reviewed_at','rejected_by','rejection_reason','ra_approver','ra_sign_assessor','ra_sign_assessor_date','ra_sign_reviewer','ra_sign_reviewer_date','ra_sign_approver','ra_sign_approver_date','sign_assessor','sign_assessor_date','sign_reviewer','sign_reviewer_date','sign_approver','sign_approver_date'];k text;
begin
 if auth.uid() is null then if current_setting('role',true) in('authenticated','anon') then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;if tg_op='DELETE' then return old;else return new;end if;end if;
 select * into actor from public.profiles where id=auth.uid() and status='active';
 if actor.id is null or not public.user_access_allowed('risk',case tg_op when 'INSERT' then 'create' when 'DELETE' then 'delete' else 'edit' end) or not public.auris_can_access_company(coalesce((new_value->>'company_id')::uuid,(old_value->>'company_id')::uuid)) then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;
 if tg_table_name='jsa_records' and coalesce(old_value->>'status',new_value->>'status','draft')='draft' then protected:=array_remove(array_remove(protected,'reviewed_by'),'approved_by');end if;
 select l.* into lease from public.risk_workflow_leases l where l.backend=pg_backend_pid() and l.transaction_id=txid_current() and l.actor=auth.uid() and l.source_table=tg_table_name and l.source_id=coalesce((new_value->>'id')::uuid,(old_value->>'id')::uuid) and l.operation=tg_op;
 if found then if old_value is distinct from lease.old_json or new_value is distinct from lease.new_json then raise exception 'AURIS_RISK_LEASE_MISMATCH' using errcode='42501';end if;if tg_op='DELETE' then return old;else return new;end if;end if;
 if actor.role not in('admin','hse_manager','hse_officer','manager','site_manager','supervisor','risk_assessor','risk_reviewer','sephs_admin') then raise exception 'AURIS_RISK_ROLE_DENIED' using errcode='42501';end if;
 if tg_op='DELETE' then raise exception 'AURIS_RISK_COMMAND_REQUIRED' using errcode='42501';end if;
 if tg_op='INSERT' then
  if coalesce(new_value->>'status','draft')<>'draft' or coalesce((new_value->>'revision')::integer,1)<>1 then raise exception 'AURIS_RISK_DRAFT_FIRST' using errcode='42501';end if;
  foreach k in array protected loop if k not in('status','revision') and nullif(new_value->>k,'') is not null then raise exception 'AURIS_RISK_PROTECTED_FIELD: %',k using errcode='42501';end if;end loop;
  new.created_by:=auth.uid();new.created_at:=clock_timestamp();
  new.status:='draft';new.revision:=coalesce(new.revision,1);
 else
  if new_value->'id' is distinct from old_value->'id' or new_value->'company_id' is distinct from old_value->'company_id' or new_value->'created_by' is distinct from old_value->'created_by' or new_value->'created_at' is distinct from old_value->'created_at' then raise exception 'AURIS_RISK_IDENTITY_IMMUTABLE' using errcode='42501';end if;
  foreach k in array protected loop if new_value->k is distinct from old_value->k then raise exception 'AURIS_RISK_COMMAND_REQUIRED: %',k using errcode='42501';end if;end loop;
  if old_value->>'status' in('active','approved') and (new_value-'updated_at') is distinct from (old_value-'updated_at') then raise exception 'AURIS_RISK_APPROVED_FACTS_LOCKED: Release or revise before changing approved facts; historical active JSA requires a new Draft' using errcode='42501';end if;
  if tg_table_name='risk_assessments' and new_value->'risk_matrix_snapshot' is distinct from old_value->'risk_matrix_snapshot' then raise exception 'AURIS_RISK_RECORDED_MATRIX_IMMUTABLE' using errcode='42501';end if;
  if old_value->>'status' in('submitted','pending_review','pending_approval','approved','active','completed','closed') and actor.role not in('admin','hse_manager','sephs_admin') then raise exception 'AURIS_RISK_LOCKED' using errcode='42501';end if;
 end if;
 new.updated_at:=clock_timestamp();return new;
end$$;

create or replace function public.finish_risk_workflow() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare lease public.risk_workflow_leases;source uuid:=coalesce(new.id,old.id);company uuid:=coalesce(new.company_id,old.company_id);binding public.risk_workflow_authorisations;request_id uuid;context_value jsonb;new_value jsonb:=case when tg_op='DELETE' then null else to_jsonb(new) end;old_value jsonb:=case when tg_op='INSERT' then null else to_jsonb(old) end;actor_name text;
begin
 if auth.uid() is null then return null;end if;
 select * into lease from public.risk_workflow_leases where backend=pg_backend_pid() and transaction_id=txid_current() and actor=auth.uid() and source_table=tg_table_name and source_id=source and operation=tg_op for update;
 if found then
  update public.risk_workflow_leases set effects=effects||'{"finalising_approval":true}'::jsonb where id=lease.id;
  context_value:=lease.effects->'context';
  if lease.command in('submit','bind_approval') then
   update public.approval_requests set status='cancelled',completed_at=clock_timestamp(),released_by=auth.uid(),release_reason='Superseded by a newly bound source approval',updated_at=clock_timestamp() where id in(select approval_request_id from public.risk_workflow_authorisations where company_id=company and source_id=source and status='pending') and status='pending';
   update public.risk_workflow_authorisations set status='superseded',updated_at=clock_timestamp() where company_id=company and source_id=source and status='pending';
   insert into public.approval_requests(company_id,module_name,related_table,related_id,workflow_id,current_step_no,status,submitted_by,approval_stages,policy_version) values(company,'risk','risk_assessments',source,(context_value->>'route_id')::uuid,1,'pending',auth.uid(),context_value->'stages',context_value->>'policy_version') returning id into request_id;
   insert into public.risk_workflow_authorisations(company_id,source_id,source_digest,context_digest,context_json,approval_request_id,created_by) values(company,source,public.risk_workflow_digest(new_value),public.risk_workflow_digest(context_value-'approval_from'),context_value,request_id,auth.uid());
  elsif lease.command in('approve','reject') then
   select * into binding from public.risk_workflow_authorisations where id=(lease.effects->>'binding_id')::uuid for update;
   select coalesce(full_name,email,id::text) into actor_name from public.profiles where id=auth.uid();
   if binding.id is not null then
   insert into public.approval_decisions(request_id,step_no,decision,decided_by,decided_by_name,comments) values(binding.approval_request_id,binding.current_step_no,case lease.command when 'approve' then 'approved' else 'rejected' end,auth.uid(),actor_name,lease.effects->>'reason');
   update public.risk_workflow_authorisations set source_digest=public.risk_workflow_digest(new_value),current_step_no=coalesce((lease.effects->>'next_step')::integer,current_step_no),status=case new_value->>'status' when 'active' then 'approved' when 'rejected' then 'rejected' else 'pending' end,updated_at=clock_timestamp() where id=binding.id;
   update public.approval_requests set current_step_no=coalesce((lease.effects->>'next_step')::integer,current_step_no),status=case new_value->>'status' when 'active' then 'approved' when 'rejected' then 'rejected' else 'pending' end,completed_at=case when new_value->>'status' in('active','rejected') then clock_timestamp() else null end,updated_at=clock_timestamp() where id=binding.approval_request_id;
   end if;
  elsif lease.command in('release','revise','archive','delete','request_review') then
   update public.approval_requests set status='cancelled',completed_at=clock_timestamp(),released_by=auth.uid(),release_reason=coalesce(lease.effects->>'reason','Source approval superseded'),updated_at=clock_timestamp() where id in(select approval_request_id from public.risk_workflow_authorisations where company_id=company and source_id=source and status='pending') and status='pending';
   update public.risk_workflow_authorisations set status='superseded',updated_at=clock_timestamp() where company_id=company and source_id=source and status='pending';
   if lease.command in('release','revise') then
    update public.risk_workflow_leases set effects=effects||'{"finalising_revision":true}'::jsonb where id=lease.id;
    insert into public.ra_revisions(company_id,ra_id,revision,snapshot,changed_by,change_notes) values(company,source,coalesce((old_value->>'revision')::integer,1),old_value,auth.uid()::text,lease.effects->>'reason');
   end if;
  end if;
 end if;
 insert into public.risk_workflow_audit(company_id,source_table,source_id,command,actor,reason,before_json,after_json,context_json) values(company,tg_table_name,source,coalesce(lease.command,lower(tg_op)),auth.uid(),lease.effects->>'reason',old_value,new_value,context_value);
 if lease.id is not null then delete from public.risk_workflow_leases where id=lease.id;end if;return null;
end$$;

-- Existing generic approval APIs remain available, but cannot rewrite server-bound RA evidence.
create or replace function public.guard_bound_risk_approval_evidence() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare request_ids uuid[];binding public.risk_workflow_authorisations;old_value jsonb:=case when tg_op='INSERT' then null else to_jsonb(old) end;new_value jsonb:=case when tg_op='DELETE' then null else to_jsonb(new) end;
begin
 if auth.uid() is null then
  if current_setting('role',true) in('authenticated','anon') then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 if tg_table_name='approval_requests' then request_ids:=array[(old_value->>'id')::uuid,(new_value->>'id')::uuid];else request_ids:=array[(old_value->>'request_id')::uuid,(new_value->>'request_id')::uuid];end if;
 for binding in select b.* from public.risk_workflow_authorisations b where b.approval_request_id=any(request_ids) loop
  if not exists(select 1 from public.risk_workflow_leases l where l.backend=pg_backend_pid() and l.transaction_id=txid_current() and l.actor=auth.uid() and l.company_id=binding.company_id and l.source_table='risk_assessments' and l.source_id=binding.source_id and l.command in('approve','reject','submit','bind_approval','release','revise','archive','delete','request_review') and l.effects->>'finalising_approval'='true') then raise exception 'AURIS_RISK_BOUND_APPROVAL_IMMUTABLE' using errcode='42501';end if;
 end loop;
 if tg_op='DELETE' then return old;else return new;end if;
end$$;

-- Active approval basis is immutable. New field findings remain append-only until explicit review/release.
create or replace function public.guard_approved_risk_basis() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare old_value jsonb:=case when tg_op='INSERT' then null else to_jsonb(old) end;new_value jsonb:=case when tg_op='DELETE' then null else to_jsonb(new) end;owner_row record;
begin
 if auth.uid() is null then
  if current_setting('role',true) in('authenticated','anon') then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 -- Saving an identical payload may touch only updated_at; no approval-relevant fact changes.
 if tg_op='UPDATE' and (new_value-'updated_at') is not distinct from (old_value-'updated_at') then return new;end if;
 if not(coalesce(old_value->>'record_type','') in('assessment_profile','control_verification') or coalesce(new_value->>'record_type','') in('assessment_profile','control_verification')) then
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 -- Serialise child changes with source activation/correction, including both ends of reassignment.
 for owner_row in select r.id,r.company_id,r.status from public.risk_assessments r
  where (r.company_id=(old_value->>'company_id')::uuid and r.id::text=old_value->>'risk_assessment_id')
     or (r.company_id=(new_value->>'company_id')::uuid and r.id::text=new_value->>'risk_assessment_id')
  order by r.company_id,r.id for share
 loop
  if owner_row.status in('active','approved') then
   if old_value->>'company_id'=owner_row.company_id::text and old_value->>'risk_assessment_id'=owner_row.id::text and old_value->>'record_type' in('assessment_profile','control_verification') then raise exception 'AURIS_RISK_APPROVED_BASIS_LOCKED: Request review, release or revise the assessment before changing its recorded basis' using errcode='42501';end if;
   if new_value->>'company_id'=owner_row.company_id::text and new_value->>'risk_assessment_id'=owner_row.id::text then
    if new_value->>'record_type'='assessment_profile' then raise exception 'AURIS_RISK_APPROVED_BASIS_LOCKED: Request review, release or revise before replacing an approved assessment profile' using errcode='42501';end if;
    if new_value->>'record_type'='control_verification' and tg_op<>'INSERT' then raise exception 'AURIS_RISK_APPROVED_BASIS_LOCKED: Append a new finding instead of moving or converting a record into an Active assessment' using errcode='42501';end if;
    if new_value->>'record_type'='control_verification' and exists(select 1 from public.risk_workflow_authorisations b cross join lateral jsonb_array_elements(coalesce(b.context_json->'verifications','[]')) v where b.company_id=owner_row.company_id and b.source_id=owner_row.id and b.status='approved' and v.value->>'id'=new_value->>'id') then raise exception 'AURIS_RISK_APPROVED_BASIS_LOCKED: A captured proof identity cannot be replaced while Active' using errcode='42501';end if;
   end if;
  end if;
 end loop;
 if tg_op='DELETE' then return old;else return new;end if;
end$$;

-- Revision history is created only while the matching source command is finalising.
create or replace function public.guard_risk_revision_history() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare lease public.risk_workflow_leases;
begin
 if auth.uid() is null then
  if current_setting('role',true) in('authenticated','anon') then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 if tg_op<>'INSERT' then raise exception 'AURIS_RISK_HISTORY_IMMUTABLE' using errcode='42501';end if;
 select l.* into lease from public.risk_workflow_leases l where l.backend=pg_backend_pid() and l.transaction_id=txid_current() and l.actor=auth.uid() and l.source_table='risk_assessments' and l.source_id=new.ra_id and l.company_id=new.company_id and l.operation='UPDATE' and l.command in('release','revise') and l.effects->>'finalising_revision'='true';
 if not found or new.snapshot is distinct from lease.old_json or new.revision is distinct from coalesce((lease.old_json->>'revision')::integer,1) or new.changed_by is distinct from auth.uid()::text or new.change_notes is distinct from lease.effects->>'reason' then raise exception 'AURIS_RISK_HISTORY_COMMAND_REQUIRED' using errcode='42501';end if;
 return new;
end$$;

create or replace function public.risk_assessment_command(p_company_id uuid,p_table text,p_id uuid,p_expected_updated_at timestamptz,p_command text,p_body jsonb default '{}',p_reason text default '') returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare old_value jsonb;plan jsonb;result_value jsonb;source_id_value uuid;columns_value text;profile_id text;governance jsonb:=p_body->'_governance';review_value jsonb:=p_body->'_review_event';request_value jsonb;policy_value text;
begin
 if p_table not in('risk_assessments','jsa_records') then raise exception 'AURIS_RISK_COMMAND_INVALID' using errcode='22023';end if;
 if p_id is not null then
  execute format('select to_jsonb(t) from public.%I t where id=$1 and company_id=$2 for update',p_table) into old_value using p_id,p_company_id;
  if old_value is null then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;
  if (old_value->>'updated_at')::timestamptz is distinct from p_expected_updated_at then raise exception 'AURIS_RISK_CONFLICT' using errcode='40001';end if;
 end if;
 if governance is not null and p_table='risk_assessments' and p_id is not null and p_command in('save','submit') then
  if jsonb_typeof(governance)<>'object' then raise exception 'AURIS_RISK_GOVERNANCE_INVALID' using errcode='22023';end if;
  if old_value->>'status' in('active','approved') and not exists(select 1 from public.risk_assessment_operational_records where company_id=p_company_id and risk_assessment_id=p_id::text and record_type='assessment_profile' and status='current' and payload=governance) then raise exception 'AURIS_RISK_APPROVED_FACTS_LOCKED: Release or revise before changing approved governance facts' using errcode='42501';end if;
  select id into profile_id from public.risk_assessment_operational_records where company_id=p_company_id and risk_assessment_id=p_id::text and record_type='assessment_profile' and status='current';
  if profile_id is null then insert into public.risk_assessment_operational_records(company_id,risk_assessment_id,record_type,title,status,payload,created_by) values(p_company_id,p_id::text,'assessment_profile','Assessment governance profile','current',governance,auth.uid());else update public.risk_assessment_operational_records set payload=governance,updated_at=clock_timestamp() where id=profile_id and company_id=p_company_id;end if;
 end if;
 plan:=public.risk_assessment_prepare(p_company_id,p_table,p_id,old_value,p_command,p_body,p_reason);source_id_value:=coalesce(p_id,(plan->'record'->>'id')::uuid);
 if plan->>'operation'='INSERT' then execute format('insert into public.%I select (jsonb_populate_record(null::public.%I,$1)).* returning to_jsonb(%I)',p_table,p_table,p_table) into result_value using plan->'record';
 elsif plan->>'operation'='DELETE' then execute format('delete from public.%I where id=$1 and company_id=$2 returning to_jsonb(%I)',p_table,p_table) into result_value using source_id_value,p_company_id;if result_value is null then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;result_value:=null;
 else select string_agg(format('%I=r.%I',attname,attname),',') into columns_value from pg_attribute where attrelid=('public.'||p_table)::regclass and attnum>0 and not attisdropped;execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I,$1) r where t.id=$2 and t.company_id=$3 returning to_jsonb(t)',p_table,columns_value,p_table) into result_value using plan->'record',source_id_value,p_company_id;end if;
 if plan->>'operation'<>'DELETE' and result_value is null then raise exception 'AURIS_RISK_DENIED' using errcode='42501';end if;
 if governance is not null and p_table='risk_assessments' and p_id is null and p_command='save' then insert into public.risk_assessment_operational_records(company_id,risk_assessment_id,record_type,title,status,payload,created_by) values(p_company_id,source_id_value::text,'assessment_profile','Assessment governance profile','current',governance,auth.uid());end if;
 if review_value is not null and p_command='request_review' then
  if jsonb_typeof(review_value)<>'object' or nullif(btrim(review_value->>'title'),'') is null then raise exception 'AURIS_RISK_REVIEW_INVALID' using errcode='22023';end if;
  if not exists(select 1 from public.risk_assessment_operational_records where company_id=p_company_id and risk_assessment_id=source_id_value::text and record_type='review_event' and idempotency_key=review_value->>'idempotency_key') then insert into public.risk_assessment_operational_records(company_id,risk_assessment_id,record_type,title,status,due_at,payload,idempotency_key,created_by) values(p_company_id,source_id_value::text,'review_event',review_value->>'title','open',nullif(review_value->>'due_at','')::timestamptz,coalesce(review_value->'payload','{}'),review_value->>'idempotency_key',auth.uid());end if;
 end if;
 select to_jsonb(r) into request_value from public.risk_workflow_authorisations b join public.approval_requests r on r.id=b.approval_request_id where b.company_id=p_company_id and b.source_id=source_id_value and p_table='risk_assessments' order by b.created_at desc,b.id desc limit 1;
 return jsonb_build_object('record',result_value,'approval_request',request_value,'policy_version',request_value->>'policy_version','command',p_command,'previous_status',plan->>'previous_status');
end$$;

drop trigger if exists risk_workflow_guard on public.risk_assessments;
create trigger risk_workflow_guard before insert or update or delete on public.risk_assessments for each row execute function public.guard_risk_workflow();
drop trigger if exists risk_workflow_finish on public.risk_assessments;
create trigger risk_workflow_finish after insert or update or delete on public.risk_assessments for each row execute function public.finish_risk_workflow();
drop trigger if exists risk_workflow_guard on public.jsa_records;
create trigger risk_workflow_guard before insert or update or delete on public.jsa_records for each row execute function public.guard_risk_workflow();
drop trigger if exists risk_workflow_finish on public.jsa_records;
create trigger risk_workflow_finish after insert or update or delete on public.jsa_records for each row execute function public.finish_risk_workflow();
drop trigger if exists risk_revision_history_guard on public.ra_revisions;
create trigger risk_revision_history_guard before insert or update or delete on public.ra_revisions for each row execute function public.guard_risk_revision_history();
drop trigger if exists risk_bound_approval_guard on public.approval_requests;
create trigger risk_bound_approval_guard before insert or update or delete on public.approval_requests for each row execute function public.guard_bound_risk_approval_evidence();
drop trigger if exists risk_bound_approval_guard on public.approval_decisions;
create trigger risk_bound_approval_guard before insert or update or delete on public.approval_decisions for each row execute function public.guard_bound_risk_approval_evidence();
drop trigger if exists risk_approved_basis_guard on public.risk_assessment_operational_records;
create trigger risk_approved_basis_guard before insert or update or delete on public.risk_assessment_operational_records for each row execute function public.guard_approved_risk_basis();
revoke all on function public.risk_workflow_digest(jsonb),public.risk_workflow_band(jsonb),public.risk_workflow_context(jsonb,text,text,boolean),public.guard_risk_workflow(),public.finish_risk_workflow(),public.guard_risk_revision_history(),public.guard_bound_risk_approval_evidence(),public.guard_approved_risk_basis() from public,anon,authenticated;
revoke all on function public.risk_assessment_prepare(uuid,text,uuid,jsonb,text,jsonb,text),public.risk_assessment_command(uuid,text,uuid,timestamptz,text,jsonb,text) from public,anon;
grant execute on function public.risk_assessment_prepare(uuid,text,uuid,jsonb,text,jsonb,text),public.risk_assessment_command(uuid,text,uuid,timestamptz,text,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;

-- Receipt follows the committed installation. It reads metadata, never document/customer contents.
select 'Risk approval commands and source/history guards installed. Existing records retained. API schema reload requested.' as result,
 p.oid::regprocedure::text as signature,p.proargnames as named_arguments,
 not p.prosecdef as caller_row_security_retained,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_access,
 not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('anon','public.risk_assessment_prepare(uuid,text,uuid,jsonb,text,jsonb,text)','EXECUTE') as anonymous_access_blocked,
 not has_table_privilege('authenticated','public.risk_workflow_leases','SELECT,INSERT,UPDATE,DELETE') as private_capability_access_blocked,
 (select count(*)=5 from pg_trigger where not tgisinternal and tgenabled='O' and ((tgrelid in('public.risk_assessments'::regclass,'public.jsa_records'::regclass) and tgname in('risk_workflow_guard','risk_workflow_finish')) or (tgrelid='public.ra_revisions'::regclass and tgname='risk_revision_history_guard'))) as source_and_history_guards_enabled,
 (select count(*)=2 from pg_trigger where not tgisinternal and tgenabled='O' and tgrelid in('public.approval_requests'::regclass,'public.approval_decisions'::regclass) and tgname='risk_bound_approval_guard') as bound_approval_evidence_guards_enabled,
 exists(select 1 from pg_trigger where not tgisinternal and tgenabled='O' and tgrelid='public.risk_assessment_operational_records'::regclass and tgname='risk_approved_basis_guard') as approved_child_basis_guard_enabled,
 (select bool_and(relrowsecurity) from pg_class where oid in('public.risk_assessments'::regclass,'public.jsa_records'::regclass,'public.ra_revisions'::regclass,'public.risk_assessment_operational_records'::regclass,'public.risk_workflow_leases'::regclass,'public.risk_workflow_authorisations'::regclass,'public.risk_workflow_audit'::regclass)) as row_security_retained,
 (select count(*)=16 from pg_policy where polrelid in('public.risk_assessments'::regclass,'public.jsa_records'::regclass,'public.ra_revisions'::regclass,'public.risk_assessment_operational_records'::regclass) and polname in('risk_current_user_view','risk_current_user_create','risk_current_user_edit','risk_current_user_delete') and not polpermissive) as current_user_action_policies_enabled
from pg_proc p where p.oid='public.risk_assessment_command(uuid,text,uuid,timestamptz,text,jsonb,text)'::regprocedure;
