-- Save the SDS decision and replacement of the former current version in one caller transaction.
-- Existing validation, approval-impact, review-action, tenant and module guards remain authoritative.
begin;

do $chemical_atomic_prerequisites$
declare relation regclass; table_name text; existing regprocedure; item record; enabled integer;
begin
  foreach table_name in array array['chemical_register','chemical_sds_versions','chemical_use_approvals'] loop
    relation:=to_regclass('public.'||table_name);
    if relation is null or not (select relrowsecurity from pg_class where oid=relation) then
      raise exception 'Existing Chemical tables and reviewed RLS are required before atomic SDS saving';
    end if;
  end loop;
  if to_regprocedure('auth.uid()') is null or to_regprocedure('auth.role()') is null or to_regprocedure('public.user_access_allowed(text,text)') is null
    or to_regprocedure('public.chemical_sds_validation_guard()') is null or to_regprocedure('public.chemical_sds_change_impact()') is null
    or to_regprocedure('public.chemical_sds_review_action()') is null or to_regprocedure('public.chemical_use_assurance_guard()') is null or to_regprocedure('public.chemical_use_link_guard()') is null then
    raise exception 'Install the existing canonical Chemical source-storage and assurance prerequisites first';
  end if;
  for item in select * from (values
    ('chemical_register','sds_file_url'),('chemical_register','sds_file_path'),('chemical_register','sds_file_mime'),
    ('chemical_sds_versions','file_url'),('chemical_sds_versions','file_path'),('chemical_sds_versions','file_mime'),
    ('chemical_sds_versions','emergency_summary'),('chemical_sds_versions','emergency_summary_reviewed_at'),('chemical_sds_versions','emergency_summary_reviewed_by'),
    ('chemical_use_approvals','sds_review_required'),('chemical_use_approvals','owner_person_id'),('chemical_use_approvals','site_id'),('chemical_use_approvals','ppe_item_id'),('chemical_use_approvals','risk_assessment_id')) as required(table_name,column_name) loop
    if not exists(select 1 from pg_attribute a where a.attrelid=to_regclass('public.'||item.table_name) and a.attname=item.column_name and a.attnum>0 and not a.attisdropped) then
      raise exception 'Canonical Chemical column %.% is required before atomic SDS saving',item.table_name,item.column_name;
    end if;
  end loop;
  select count(*) into enabled from (values
    ('chemical_use_approvals','chemical_use_link_guard','public.chemical_use_link_guard()'),
    ('chemical_sds_versions','chemical_sds_validation_guard','public.chemical_sds_validation_guard()'),
    ('chemical_use_approvals','chemical_use_assurance_guard','public.chemical_use_assurance_guard()'),
    ('chemical_sds_versions','chemical_sds_change_impact','public.chemical_sds_change_impact()'),
    ('chemical_sds_versions','chemical_sds_delete_impact','public.chemical_sds_change_impact()'),
    ('chemical_sds_versions','chemical_sds_review_action','public.chemical_sds_review_action()')) as required(table_name,trigger_name,function_name)
    join pg_trigger t on t.tgrelid=to_regclass('public.'||required.table_name) and t.tgname=required.trigger_name
      and t.tgfoid=to_regprocedure(required.function_name) and t.tgenabled in ('O','A') and not t.tgisinternal;
  if enabled<>6 then raise exception 'All six existing canonical Chemical assurance triggers must be enabled before atomic SDS saving';end if;
  existing:=to_regprocedure('public.save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb)');
  if existing is not null and obj_description(existing,'pg_proc') is distinct from 'AURIS360 Chemical SDS atomic save v1' then
    raise exception 'Existing atomic SDS save differs from this reviewed installer; review it before replacement';
  end if;
end $chemical_atomic_prerequisites$;

-- The canonical Chemical review trigger and high-risk follow-up use these exact source identities.
-- Extend only the observed baseline/legal variants; preserve every previous allowed value and closure guard.
do $chemical_action_sources$
declare item record; actual text; expected text; candidate text[]; approved text[]; values_sql text;
begin
  for item in select * from (values
    ('action_tracker_source_module_check','source_module',array['inspection','event','risk_assessment','investigation','meeting','permit','noise_survey','kpi','manual']::text[],array['chemical']::text[]),
    ('action_tracker_source_type_check','source_type',array['incident','audit','inspection','complaint','risk_assessment','toolbox_talk','permit','noise_survey','observation','meeting','ohealth','esg','emergency','ppe','kpi','manual','other']::text[],array['chemical','sds_validation']::text[])
  ) as reviewed(constraint_name,column_name,baseline_values,chemical_values) loop
    select regexp_replace(pg_get_constraintdef(c.oid),'\s+','','g') into actual from pg_constraint c
      where c.conrelid='public.action_tracker'::regclass and c.conname=item.constraint_name and c.contype='c';
    approved:=null;
    for candidate in select item.baseline_values union all select item.baseline_values||array['legal'] union all
      select item.baseline_values||item.chemical_values union all select item.baseline_values||array['legal']||item.chemical_values loop
      select string_agg(quote_literal(v)||'::text',',' order by ordinal) into values_sql from unnest(candidate) with ordinality entries(v,ordinal);
      expected:=regexp_replace(format('CHECK ((%I = ANY (ARRAY[%s])))',item.column_name,values_sql),'\s+','','g');
      if actual=expected then approved:=candidate;exit;end if;
    end loop;
    if approved is null then raise exception 'Existing Action source constraint % differs from the reviewed baseline/legal variants; no constraint or closure guard was weakened',item.constraint_name;end if;
    if not item.chemical_values<@approved then
      approved:=approved||item.chemical_values;
      select string_agg(quote_literal(v),',' order by ordinal) into values_sql from unnest(approved) with ordinality entries(v,ordinal);
      execute format('alter table public.action_tracker drop constraint %I',item.constraint_name);
      execute format('alter table public.action_tracker add constraint %I check (%I in (%s)) not valid',item.constraint_name,item.column_name,values_sql);
    end if;
    execute format('alter table public.action_tracker validate constraint %I',item.constraint_name);
  end loop;
end $chemical_action_sources$;

-- A source validation supplies evidence; it does not approve Master Action Plan closure.
-- Accept only the checked-in v1 or this reviewed v2 helper, retaining every independent Action guard.
do $chemical_review_action_version$
declare existing regprocedure:=to_regprocedure('public.chemical_sds_review_action()');body_hash text;definer boolean;
begin
  select md5(regexp_replace(prosrc,'\s+','','g')),prosecdef into body_hash,definer from pg_proc where oid=existing;
  if body_hash not in ('0ae358804d2d27c87553b5f3762636aa','2aff3764a48d6b6771f0daebf7152b5a') or definer is distinct from true then
    raise exception 'Existing Chemical SDS review Action helper differs from the reviewed v1/v2 source; independent closure guards were not changed';
  end if;
end $chemical_review_action_version$;
create or replace function public.chemical_sds_review_action() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $chemical_review_action_v2$
declare product_name text; due_on date; evidence_marker text;
begin
  if new.validation_status in ('pending','invalid') or new.material_change then
    if not exists (select 1 from public.action_tracker a where a.company_id=new.company_id
      and a.source_module='chemical' and a.source_type='sds_validation' and a.source_id=new.id
      and a.status not in ('closed','cancelled')) then
      select c.product_name,c.review_date into product_name,due_on from public.chemical_register c
        where c.id=new.chemical_id and c.company_id=new.company_id;
      insert into public.action_tracker
        (company_id,source_module,source_type,source_id,source_ref,title,description,target_date,priority,status,created_by)
      values (new.company_id,'chemical','sds_validation',new.id,coalesce(new.file_name,'SDS'),
        'Review SDS for '||coalesce(product_name,'chemical'),
        case when new.material_change then 'Assess changed hazards, controls and affected use approvals.'
          else 'Complete competent SDS validation before approving use.' end,
        due_on,case when new.material_change then 'high' else 'medium' end,'open',auth.uid());
    end if;
  elsif new.validation_status='current' then
    evidence_marker:='SDS validation evidence recorded ['||new.id::text||']. Verify and close this action independently through Master Action Plan.';
    update public.action_tracker a
      set progress_notes=concat_ws(E'\n',nullif(a.progress_notes,''),evidence_marker),updated_at=clock_timestamp()
      where a.company_id=new.company_id and a.source_module='chemical'
        and a.source_type='sds_validation' and a.source_id=new.id and a.status not in ('closed','cancelled')
        and position('SDS validation evidence recorded ['||new.id::text||']' in coalesce(a.progress_notes,''))=0;
  end if;
  return new;
end $chemical_review_action_v2$;
comment on function public.chemical_sds_review_action() is 'AURIS360 Chemical SDS review Action evidence v2; independent verification and closure retained';

create or replace function public.save_chemical_sds_version(
  p_company_id uuid,p_chemical_id uuid,p_id uuid,p_expected_updated_at timestamptz,
  p_expected_current_id uuid,p_expected_product_updated_at timestamptz,p_body jsonb
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $chemical_atomic_save$
declare
  actor uuid:=auth.uid(); actor_profile public.profiles; product public.chemical_register;
  previous public.chemical_sds_versions; saved public.chemical_sds_versions;
  current_ids uuid[]; current_id uuid; retired_ids uuid[]:='{}';
  desired public.chemical_sds_versions; create_new boolean; reviewed boolean; field_name text;
begin
  if actor is null or auth.role() is distinct from 'authenticated' then
    raise exception 'Sign in with an authorised human account to record SDS validation' using errcode='42501';
  end if;
  select * into actor_profile from public.profiles where id=actor and status='active';
  if not found or p_company_id is null or p_chemical_id is null
    or (actor_profile.company_id is distinct from p_company_id and actor_profile.role is distinct from 'sephs_admin')
    or coalesce(actor_profile.role,'') not in ('sephs_admin','company_admin','admin','hse_manager','hse_officer','manager','site_manager','supervisor')
    or not coalesce(public.user_access_allowed('chemical','view'),false) or not coalesce(public.user_access_allowed('chemical','edit'),false) then
    raise exception 'Chemical edit access in the selected company is required' using errcode='42501';
  end if;
  if p_body is null or jsonb_typeof(p_body)<>'object' then raise exception 'Enter an SDS validation record' using errcode='22023';end if;
  for field_name in select jsonb_object_keys(p_body) loop
    if field_name<>all(array['company_id','chemical_id','file_name','file_url','file_path','file_mime','revision_date','source_reference','language_code','jurisdiction','extraction_status','validation_status','reviewer_id','reviewer_name','validated_at','material_change','impact_summary','emergency_summary','emergency_summary_reviewed','emergency_summary_reviewed_at','emergency_summary_reviewed_by','created_by','updated_at']) then
      raise exception 'The SDS request contains an unsupported field' using errcode='22023';
    end if;
  end loop;
  if (p_body ? 'company_id' and (p_body->>'company_id')::uuid is distinct from p_company_id)
    or (p_body ? 'chemical_id' and (p_body->>'chemical_id')::uuid is distinct from p_chemical_id)
    or (nullif(p_body->>'reviewer_id','') is not null and (p_body->>'reviewer_id')::uuid is distinct from actor)
    or (nullif(p_body->>'emergency_summary_reviewed_by','') is not null and (p_body->>'emergency_summary_reviewed_by')::uuid is distinct from actor)
    or (nullif(p_body->>'created_by','') is not null and (p_body->>'created_by')::uuid is distinct from actor) then
    raise exception 'Record the SDS decision as the current authorised reviewer' using errcode='42501';
  end if;

  -- The product lock serialises this RPC per product; caller RLS and UPDATE privileges still apply.
  select * into product from public.chemical_register where id=p_chemical_id and company_id=p_company_id for update;
  if not found then raise exception 'The saved product is unavailable in the selected company' using errcode='42501';end if;
  if p_expected_product_updated_at is null or product.updated_at is distinct from p_expected_product_updated_at then
    raise exception 'The saved product changed. Reopen it before recording SDS validation' using errcode='40001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('chemical-sds/'||p_company_id::text||'/'||p_chemical_id::text,0));
  if p_id is not null then
    select * into previous from public.chemical_sds_versions where id=p_id and company_id=p_company_id and chemical_id=p_chemical_id for update;
    if not found or p_expected_updated_at is null or previous.updated_at is distinct from p_expected_updated_at then
      raise exception 'The SDS record changed or is unavailable. Reopen it before saving' using errcode='40001';
    end if;
  elsif p_expected_updated_at is not null then raise exception 'A new SDS version cannot include an existing-row timestamp' using errcode='22023';end if;
  perform 1 from public.chemical_sds_versions where company_id=p_company_id and chemical_id=p_chemical_id and validation_status='current' for update;
  select coalesce(array_agg(id order by id),'{}') into current_ids from public.chemical_sds_versions
    where company_id=p_company_id and chemical_id=p_chemical_id and validation_status='current';
  if cardinality(current_ids)>1 then raise exception 'Several SDS versions are marked current. Resolve that conflict before saving' using errcode='40001';end if;
  current_id:=current_ids[1];
  if current_id is distinct from p_expected_current_id then raise exception 'The current SDS changed. Reload its history before saving' using errcode='40001';end if;

  desired.company_id:=p_company_id;desired.chemical_id:=p_chemical_id;
  desired.file_name:=nullif(btrim(p_body->>'file_name'),'');desired.file_url:=nullif(btrim(p_body->>'file_url'),'');
  desired.file_path:=nullif(btrim(p_body->>'file_path'),'');desired.file_mime:=nullif(btrim(p_body->>'file_mime'),'');
  desired.revision_date:=nullif(p_body->>'revision_date','')::date;
  if desired.file_name is null then raise exception 'Save the product and identify its SDS file before recording validation' using errcode='22023';end if;
  if (desired.file_name,desired.file_url,desired.file_path,desired.file_mime,desired.revision_date) is distinct from
    (nullif(btrim(product.sds_file_name),''),nullif(btrim(product.sds_file_url),''),nullif(btrim(product.sds_file_path),''),nullif(btrim(product.sds_file_mime),''),product.sds_revision_date) then
    raise exception 'The SDS source differs from the saved product. Save or reopen the product first' using errcode='40001';
  end if;
  desired.source_reference:=nullif(btrim(p_body->>'source_reference'),'');desired.language_code:=nullif(btrim(p_body->>'language_code'),'');
  desired.jurisdiction:=nullif(btrim(p_body->>'jurisdiction'),'');desired.extraction_status:=coalesce(nullif(p_body->>'extraction_status',''),'extracted');
  desired.validation_status:=coalesce(nullif(p_body->>'validation_status',''),'pending');desired.material_change:=coalesce((p_body->>'material_change')::boolean,false);
  desired.impact_summary:=nullif(btrim(p_body->>'impact_summary'),'');desired.emergency_summary:=coalesce(nullif(p_body->'emergency_summary','null'::jsonb),'{}'::jsonb);
  if desired.validation_status not in ('pending','validated','current','superseded','invalid') or desired.extraction_status not in ('uploaded','extracted','extraction_failed','manual_entry') or jsonb_typeof(desired.emergency_summary)<>'object' then
    raise exception 'Enter a supported validation state and emergency-summary object' using errcode='22023';
  end if;
  reviewed:=coalesce((p_body->>'emergency_summary_reviewed')::boolean,
    nullif(p_body->>'emergency_summary_reviewed_at','') is not null or nullif(p_body->>'emergency_summary_reviewed_by','') is not null);
  if desired.validation_status in ('validated','current') then
    desired.reviewer_id:=actor;desired.reviewer_name:=coalesce(nullif(actor_profile.full_name,''),actor::text);desired.validated_at:=clock_timestamp();
  end if;
  if reviewed then
    if desired.validation_status<>'current' or desired.material_change then raise exception 'Review the emergency summary only with a current SDS and no unresolved material change' using errcode='22023';end if;
    foreach field_name in array array['hazards','first_aid','ppe','storage'] loop
      if jsonb_typeof(desired.emergency_summary->field_name) is distinct from 'string' or nullif(btrim(desired.emergency_summary->>field_name),'') is null then
        raise exception 'Complete all four reviewed emergency-summary fields' using errcode='22023';
      end if;
    end loop;
    desired.emergency_summary_reviewed_by:=actor;desired.emergency_summary_reviewed_at:=clock_timestamp();
  end if;
  create_new:=p_id is null or (previous.file_name,previous.file_url,previous.file_path,previous.file_mime,previous.revision_date) is distinct from
    (desired.file_name,desired.file_url,desired.file_path,desired.file_mime,desired.revision_date);
  if create_new and not coalesce(public.user_access_allowed('chemical','create'),false) then raise exception 'Chemical create access is required for a new SDS version' using errcode='42501';end if;
  if exists(select 1 from public.chemical_sds_versions where company_id=p_company_id and chemical_id=p_chemical_id
    and file_name=desired.file_name and revision_date is not distinct from desired.revision_date and (create_new or id<>p_id)) then
    raise exception 'That SDS file and revision already exist. Reopen the existing version' using errcode='23505';
  end if;

  -- Retiring first also supports an existing one-current unique index. Every trigger effect rolls back on a later failure.
  if desired.validation_status='current' then
    with retired as (
      update public.chemical_sds_versions set validation_status='superseded',emergency_summary_reviewed_at=null,emergency_summary_reviewed_by=null,updated_at=clock_timestamp()
      where company_id=p_company_id and chemical_id=p_chemical_id and validation_status='current' and (create_new or id<>p_id) returning id
    ) select coalesce(array_agg(id order by id),'{}') into retired_ids from retired;
  end if;
  if create_new then
    insert into public.chemical_sds_versions(company_id,chemical_id,file_name,file_url,file_path,file_mime,revision_date,source_reference,language_code,jurisdiction,extraction_status,validation_status,reviewer_id,reviewer_name,validated_at,material_change,impact_summary,emergency_summary,emergency_summary_reviewed_at,emergency_summary_reviewed_by,created_by,updated_at)
    values(desired.company_id,desired.chemical_id,desired.file_name,desired.file_url,desired.file_path,desired.file_mime,desired.revision_date,desired.source_reference,desired.language_code,desired.jurisdiction,desired.extraction_status,desired.validation_status,desired.reviewer_id,desired.reviewer_name,desired.validated_at,desired.material_change,desired.impact_summary,desired.emergency_summary,desired.emergency_summary_reviewed_at,desired.emergency_summary_reviewed_by,actor,clock_timestamp()) returning * into saved;
  else
    update public.chemical_sds_versions set file_name=desired.file_name,file_url=desired.file_url,file_path=desired.file_path,file_mime=desired.file_mime,revision_date=desired.revision_date,
      source_reference=desired.source_reference,language_code=desired.language_code,jurisdiction=desired.jurisdiction,extraction_status=desired.extraction_status,validation_status=desired.validation_status,
      reviewer_id=desired.reviewer_id,reviewer_name=desired.reviewer_name,validated_at=desired.validated_at,material_change=desired.material_change,impact_summary=desired.impact_summary,
      emergency_summary=desired.emergency_summary,emergency_summary_reviewed_at=desired.emergency_summary_reviewed_at,emergency_summary_reviewed_by=desired.emergency_summary_reviewed_by,updated_at=clock_timestamp()
      where id=p_id and company_id=p_company_id and chemical_id=p_chemical_id and updated_at=p_expected_updated_at returning * into saved;
    if not found then raise exception 'The SDS save was not confirmed. Reload before retrying' using errcode='40001';end if;
  end if;
  if saved.id is null or saved.company_id is distinct from p_company_id or saved.chemical_id is distinct from p_chemical_id then
    raise exception 'The SDS save was not confirmed. Reload before retrying' using errcode='40001';
  end if;
  if cardinality(retired_ids)>0 then update public.chemical_sds_versions set superseded_by=saved.id where id=any(retired_ids) and company_id=p_company_id and chemical_id=p_chemical_id;end if;
  if desired.validation_status='current' then
    select coalesce(array_agg(id order by id),'{}') into current_ids from public.chemical_sds_versions where company_id=p_company_id and chemical_id=p_chemical_id and validation_status='current';
    if cardinality(current_ids)<>1 or current_ids[1] is distinct from saved.id then raise exception 'The current SDS replacement was not confirmed. Reload before retrying' using errcode='40001';end if;
  end if;
  return jsonb_build_object('record',to_jsonb(saved),'retired_ids',to_jsonb(retired_ids),'created_new_version',create_new);
end $chemical_atomic_save$;
comment on function public.save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb) is 'AURIS360 Chemical SDS atomic save v1';
revoke all on function public.save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb) from public,anon;
grant execute on function public.save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
