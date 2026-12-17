-- TARGETED STAGING-ONLY legacy access prerequisite repair. No business-row DML.
-- Source: released 42696db migrations 20260927010000 and 20260927020000.
-- Restores only two absent routines, one trigger, four restrictive profile
-- policies and the missing database-scoped RPC hook. Matching helpers and all
-- Auth functions are retained. This is not a blanket feature/schema upgrade.
-- Before execution, confirm the browser project is beoutmqttgfyyzndcdxu and
-- add SET LOCAL auris.staging_access_prerequisite_target='beoutmqttgfyyzndcdxu'
-- immediately after BEGIN. This marker is target attestation, not SQL proof
-- of a Supabase project identity; the SQL Editor URL remains authoritative.
-- Does not activate MFA, change Storage policies/visibility, create buckets,
-- or restore unrelated missing module-specific RLS policies.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='90s';
SET LOCAL search_path=pg_catalog;

DO $reviewed_preflight$
DECLARE item record; installed record; expected_columns text; authenticator_id oid; authenticated_id oid; database_id oid; hook text;
BEGIN
  IF current_setting('auris.staging_access_prerequisite_target',true) IS DISTINCT FROM 'beoutmqttgfyyzndcdxu' THEN
    RAISE EXCEPTION 'Confirm the reviewed staging project in the browser before installing this prerequisite patch';
  END IF;
  IF current_user NOT IN ('postgres','supabase_admin') OR current_database()<>'postgres' THEN
    RAISE EXCEPTION 'This patch requires the reviewed staging owner database context';
  END IF;
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relispartition) NOT IN (265,267) THEN
    RAISE EXCEPTION 'Public schema no longer matches the reviewed staging footprint; reconcile before applying';
  END IF;
  IF to_regclass('public.profiles') IS NULL OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.profiles'::regclass AND relrowsecurity) THEN
    RAISE EXCEPTION 'Reviewed profile table and existing RLS are required';
  END IF;
  SELECT encode(sha256(convert_to(string_agg(a.attname||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text,'|' ORDER BY a.attnum),'UTF8')),'hex') INTO expected_columns
    FROM pg_attribute a WHERE a.attrelid='public.profiles'::regclass AND a.attnum>0 AND NOT a.attisdropped;
  IF expected_columns IS DISTINCT FROM 'd04eff071c92cd360c7f30af142a5c65cdef337d270f86a9009b9f5196b319ec' THEN
    RAISE EXCEPTION 'Profile columns differ from the captured staging/released prerequisite';
  END IF;
  -- These five helpers already match the released routine bodies and settings.
  -- Check their captured contracts and leave their definitions/ACLs untouched.
  FOR item IN SELECT * FROM (VALUES
      ('public.admin_link_user_person(uuid,uuid,uuid,jsonb,uuid,boolean,boolean)','4e356821d2feebdde2bb3fc08a751ba3b9e3cc29349e4e01b814df7fc4d6c546','964a31fbba2ec30aecd90e3712b2bd7333e17f905cb023b17f140fb3d23ce8b9',true,'v'),
      ('public.current_user_company()','8d55834744ef6ad37ff09fa408f8f115baadba2f03bb438459011458592c45b0','04a0ab2438c6bb93ba338cd53c9c4807c2a7f0c3872a0442221c8d4eef4161be',true,'s'),
      ('public.current_user_role()','7b2857d897a2419358319b7114b1a02cb59a02617f0b3e45b4fdbb0820f67e85','04a0ab2438c6bb93ba338cd53c9c4807c2a7f0c3872a0442221c8d4eef4161be',true,'s'),
      ('public.guard_profile_person_company()','f7b5c60a42f204ee9360c796c0e7d518e8e3069060ea58440ad01125ea086660','964a31fbba2ec30aecd90e3712b2bd7333e17f905cb023b17f140fb3d23ce8b9',true,'v'),
      ('public.user_access_allowed(text,text)','5f015725e7776473ed25b1cbe7b851102c0168d5277d01d7b6e38ecce472752d','964a31fbba2ec30aecd90e3712b2bd7333e17f905cb023b17f140fb3d23ce8b9',true,'s')
    ) expected(signature,body_sha256,settings_sha256,security_definer,volatility) LOOP
    SELECT p.* INTO installed FROM pg_proc p WHERE p.oid=to_regprocedure(item.signature);
    IF NOT FOUND OR installed.prosecdef IS DISTINCT FROM item.security_definer OR installed.provolatile::text<>item.volatility
      OR encode(sha256(convert_to(regexp_replace(installed.prosrc,E'\r\n?',E'\n','g'),'UTF8')),'hex')<>item.body_sha256
      OR encode(sha256(convert_to(coalesce(installed.proconfig::text,''),'UTF8')),'hex')<>item.settings_sha256 THEN
      RAISE EXCEPTION 'Matching prerequisite helper changed: %',item.signature;
    END IF;
  END LOOP;
  -- Existing objects with these names must already be the exact released guard,
  -- otherwise refuse rather than silently replace a different access control.
  FOR item IN SELECT * FROM (VALUES
      ('public.guard_profile_user_access()','9e53b506fff5a911b8511a05c13c414c6ecff813d27cd0c756fa5dfdd83e8332'),
      ('public.user_access_preflight()','cc57ca2f61f1aae11f5980ae8d1ef4e9176b910e232a1018827e473f58fd5787')
    ) expected(signature,body_sha256) LOOP
    SELECT p.* INTO installed FROM pg_proc p WHERE p.oid=to_regprocedure(item.signature);
    IF FOUND AND (NOT installed.prosecdef OR installed.provolatile<>'v'
      OR installed.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, public']::text[]
      OR encode(sha256(convert_to(regexp_replace(installed.prosrc,E'\r\n?',E'\n','g'),'UTF8')),'hex')<>item.body_sha256) THEN
      RAISE EXCEPTION 'Existing access guard has an unreviewed definition: %',item.signature;
    END IF;
  END LOOP;
  SELECT t.* INTO installed FROM pg_trigger t WHERE t.tgrelid='public.profiles'::regclass AND t.tgname='profile_user_access_guard' AND NOT t.tgisinternal;
  IF FOUND AND (installed.tgfoid IS DISTINCT FROM to_regprocedure('public.guard_profile_user_access()')
    OR installed.tgtype<>23 OR installed.tgenabled<>'O' OR installed.tgnargs<>0 OR installed.tgqual IS NOT NULL) THEN
    RAISE EXCEPTION 'Existing profile access trigger has an unreviewed binding';
  END IF;
  SELECT oid INTO authenticator_id FROM pg_roles WHERE rolname='authenticator';
  SELECT oid INTO authenticated_id FROM pg_roles WHERE rolname='authenticated';
  SELECT oid INTO database_id FROM pg_database WHERE datname=current_database();
  IF authenticator_id IS NULL OR authenticated_id IS NULL THEN RAISE EXCEPTION 'Required API roles are unavailable';END IF;
  FOR item IN SELECT * FROM (VALUES
      ('user_profile_create','a','536236e9570289dab3df4281eee0dacf943b36fa8ee193974d0b321673419e66'),
      ('user_profile_delete','d','1f5de2d2e9897e1ffac47cc34d638740fecf084aa9f820b21bb6d4638a7cb112'),
      ('user_profile_edit','w','5eedb7784bbfac585fe87f5f9080a1c40bf20c51748e550e82683285a5eb29b7'),
      ('user_profile_view','r','88771375d954722dff855a76a9e218402342e4b2b85d80b71354def88e09d521')
    ) expected(policy_name,command,expressions_sha256) LOOP
    SELECT p.* INTO installed FROM pg_policy p WHERE p.polrelid='public.profiles'::regclass AND p.polname=item.policy_name;
    IF FOUND AND (installed.polpermissive OR installed.polcmd::text<>item.command OR installed.polroles<>ARRAY[authenticated_id]
      OR encode(sha256(convert_to(coalesce(pg_get_expr(installed.polqual,installed.polrelid),'')||E'\n'||coalesce(pg_get_expr(installed.polwithcheck,installed.polrelid),''),'UTF8')),'hex')<>item.expressions_sha256) THEN
      RAISE EXCEPTION 'Existing profile policy has an unreviewed definition: %',item.policy_name;
    END IF;
  END LOOP;
  hook:=current_setting('pgrst.db_pre_request',true);
  IF coalesce(hook,'') NOT IN ('','public.user_access_preflight','public.auris_security_pre_request')
    OR coalesce(current_setting('pgrst.db_pre_config',true),'')<>'' THEN
    RAISE EXCEPTION 'Review and compose the existing PostgREST configuration before installing the legacy hook';
  END IF;
  IF EXISTS(SELECT 1 FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) v(config)
    WHERE s.setdatabase IN (0,database_id) AND s.setrole IN (0,authenticator_id) AND
      ((split_part(v.config,'=',1)='pgrst.db_pre_request' AND substr(v.config,length('pgrst.db_pre_request=')+1) NOT IN ('','public.user_access_preflight','public.auris_security_pre_request'))
      OR (split_part(v.config,'=',1)='pgrst.db_pre_config' AND substr(v.config,length('pgrst.db_pre_config=')+1)<>''))) THEN
    RAISE EXCEPTION 'Review and compose the existing PostgREST configuration before installing the legacy hook';
  END IF;
END;
$reviewed_preflight$;

create or replace function public.guard_profile_user_access() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor public.profiles;
begin
  if auth.uid() is null then return new; end if;
  if tg_op='INSERT' then
    if coalesce(new.permissions,'{}'::jsonb)<>'{}'::jsonb or new.person_id is not null or coalesce(new.role,'user') not in ('user','employee') then
      raise exception 'User access and privileged accounts must be provisioned by an administrator' using errcode='42501';
    end if;
    return new;
  end if;
  if new.permissions is distinct from old.permissions or new.person_id is distinct from old.person_id then
    select * into actor from public.profiles where id=auth.uid();
    if actor.status is distinct from 'active' or actor.id=old.id or old.role='sephs_admin'
       or not public.user_access_allowed('users','edit')
       or not (actor.role='sephs_admin' or (actor.role='admin' and actor.company_id=old.company_id and new.company_id=old.company_id)) then
      raise exception 'Only an authorised administrator can change another user access' using errcode='42501';
    end if;
  end if;
  if auth.uid()=old.id and (new.role is distinct from old.role or new.company_id is distinct from old.company_id or new.status is distinct from old.status) then
    raise exception 'You cannot change your own role, company or account status' using errcode='42501';
  end if;
  return new;
end $$;

create or replace function public.user_access_preflight() returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare request_path text; rpc_name text; routine_source text; entry record; denied_tables jsonb; actor public.profiles;
begin
  if auth.uid() is null then return; end if;
  select * into actor from public.profiles where id=auth.uid();
  if actor.role='sephs_admin' or actor.permissions->'access_v1' is null then return; end if;
  request_path:=current_setting('request.path',true);
  if request_path not like '/rpc/%' then return; end if;
  rpc_name:=split_part(substring(request_path from 6),'?',1);
  denied_tables:='{"people":"people","people_certifications":"people","events":"events","inspections":"inspection","toolbox_talks":"meetings.tbt","hse_meetings":"meetings.schedule","meeting_actions":"meetings.minutes","work_schedule":"workschedule","work_schedule_links":"workschedule","permits":"permit","risk_assessments":"risk","risk_assessment_items":"risk","risk_assessment_operational_records":"risk","risk_assessment_relationships":"risk","tools_register":"tools","tool_inspections":"tools","ppe_catalogue":"ppe","ppe_inspections":"ppe.inspections","ppe_issuance":"ppe.issuance","ppe_replacements":"ppe.replacements","documents":"documents","training_needs":"training.tna","kpis":"kpi","kpis_v2":"kpi","kpi_indicators":"kpi","kpi_monthly_data":"kpi.monthly","company_settings":"settings.company","approval_workflows":"settings.workflows","approval_workflow_steps":"settings.workflows","notification_settings":"settings.notifications","notification_escalation_settings":"settings.notifications","notification_acknowledgement_settings":"settings.notifications","investigations":"events","incident_evidence":"events","incident_mgmt_records":"events","incident_mgmt_config_records":"events","bbs_observation_details":"observation","bbs_observation_responses":"observation","bbs_observation_barriers":"observation","bbs_programmes":"observation","bbs_feedback":"observation","bbs_quality_reviews":"observation","bbs_recognitions":"observation","bbs_themes":"observation","inspection_items":"inspection","inspection_actions":"inspection","prestart_inspections":"inspection","checklist_templates":"inspection","action_tracker":"actions","jsa_records":"risk","equipment_assurance_records":"tools","equipment_assurance_profiles":"tools","equipment_defects":"tools","equipment_movements":"tools","equipment_maintenance_events":"tools","fuel_consumption":"fleet","atex_areas":"atex","fire_certificates":"fire.certs","fire_equipment":"fire.equipment","fire_inspections":"fire.inspections","fire_inspection_findings":"fire.inspections","fire_layouts":"fire.layout","fire_layout_symbols":"fire.layout","chemical_register":"chemical","chemical_sds_versions":"chemical","chemical_inventory_events":"chemical.inventory","chemical_use_approvals":"chemical.approvals","emergency_equipment":"emergency.equipment","emergency_drills":"emergency.drills","emergency_plans":"emergency.plans","emergency_activations":"emergency.activations","ert_members":"emergency.ert","muster_points":"emergency.muster","bcp_records":"emergency.bcp","contractors":"contractor","contractor_documents":"contractor","contractor_authorisations":"contractor.atw","contractor_evaluations":"contractor.eval","contractor_incidents":"contractor.incidents","contractor_preassessments":"contractor.preassess","contractor_assurance_profiles":"contractor","contractor_mobilisation_gates":"contractor","contractor_work_packages":"contractor","document_control_records":"documents","document_control_revisions":"documents","document_control_files":"documents","document_control_config":"documents","doc_revisions":"documents","doc_controlled_copies":"documents.copies","doc_acknowledgements":"documents.ack","induction_records":"training.induction","competencies":"training.competency","competency_matrix":"training.competency","training_plan":"training.plan","noise_measurements":"noise","noise_surveys":"noise","noise_mgmt_assessment_profiles":"noise","noise_mgmt_control_plans":"noise","noise_mgmt_exposure_assessments":"noise","noise_mgmt_field_surveys":"noise","noise_mgmt_health_statuses":"noise","noise_mgmt_hearing_protectors":"noise","noise_mgmt_instruments":"noise","noise_mgmt_maps":"noise","noise_mgmt_measurement_plans":"noise","noise_mgmt_measurements":"noise","noise_mgmt_programmes":"noise","noise_mgmt_reports":"noise","noise_mgmt_segs":"noise","noise_mgmt_sources":"noise","noise_mgmt_tasks":"noise","master_data_records":"master-data","master_data_revisions":"master-data","master_data_dependencies":"master-data","master_data_import_batches":"master-data","master_data_import_rows":"master-data","medical_surveillance":"ohealth.surveillance","occupational_diseases":"ohealth.disease","audiometry_records":"ohealth.audiometry","exposure_monitoring":"ohealth.exposure","esg_targets":"esg","environmental_inspections":"esg.inspections","hazardous_waste":"esg.hazwaste","waste_records":"esg.waste","water_usage":"esg.water","legal_register":"legal.register","legal_requirements":"legal","legal_changes":"legal.changes","legislative_changes":"legal.changes","legal_compliance_records":"legal","legal_compliance_relationships":"legal","compliance_assessments":"legal.assessments","compliance_audits":"legal","compliance_calendar":"legal.calendar","compliance_gaps":"legal.gaps","sop_documents":"sop","sop_video_evidence":"sop","sop_video_projects":"sop","sop_video_relationships":"sop","swms_configuration_versions":"swms","swms_operational_records":"swms","swms_relationships":"swms","moc_change_requests":"moc","objectives":"kpi","kpi_config_versions":"kpi","kpi_config_audit":"kpi","kpi_monthly_reviews":"kpi.monthly","custom_fields":"settings.modules","custom_field_values":"settings.modules","automation_rules":"settings.workflows","workflow_policy_versions":"settings.workflows","workflow_policy_events":"settings.workflows","person_identity_backfill_review":"settings.data","person_identity_decisions":"settings.data","location_identity_backfill_review":"settings.data","whatsapp_channel_settings":"settings.notifications","integrations":"integrations","integration_sync_log":"integrations","elearning_courses":"training.elearning","elearning_enrolments":"training.elearning","elearning_quiz_attempts":"training.elearning","learning_course_governance":"training.elearning","learning_practical_assessments":"training.elearning","training_sessions":"training","training_requirements":"training","training_followup":"training.followup","safety_observations":"observation","tool_checklist_templates":"tools","training_plans":"training.plan","training_records":"training.followup","training_matrix":"training.matrix","training_needs_analysis":"training.tna"}'::jsonb;
  for entry in
    with recursive called(oid,src,visited) as (
      select p.oid,p.prosrc,array[p.oid] from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=rpc_name
      union all
      select p.oid,p.prosrc,c.visited||p.oid from called c join pg_proc p on c.src ~ ('\m'||p.proname||'\M[[:space:]]*\(') join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and not p.oid=any(c.visited) and cardinality(c.visited)<12
    ) select distinct src from called
  loop
    for routine_source,rpc_name in select key,value from jsonb_each_text(denied_tables) loop
      if entry.src ~ ('\m'||routine_source||'\M') and not public.user_access_allowed(rpc_name,'view') then
        raise exception 'This RPC accesses a module unavailable to your account' using errcode='42501';
      end if;
    end loop;
  end loop;
end $$;

REVOKE ALL ON FUNCTION public.guard_profile_user_access() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.guard_profile_user_access() TO authenticated;
REVOKE ALL ON FUNCTION public.user_access_preflight() FROM PUBLIC,anon;
-- PostgREST invokes its hook for anonymous and server-role requests too. Both
-- must reach the existing subjectless no-op branch. Execution of this void
-- guard grants no table, provisioning or application-RPC privileges.
GRANT EXECUTE ON FUNCTION public.user_access_preflight() TO anon,authenticated,service_role;

DO $install_missing$
DECLARE authenticator_id oid; database_id oid;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.profiles'::regclass AND tgname='profile_user_access_guard' AND NOT tgisinternal) THEN
    CREATE TRIGGER profile_user_access_guard BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_user_access();
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.profiles'::regclass AND polname='user_profile_view') THEN
    create policy user_profile_view on public.profiles as restrictive for select to authenticated using (id=auth.uid() or public.user_access_allowed('users','view'));
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.profiles'::regclass AND polname='user_profile_create') THEN
    create policy user_profile_create on public.profiles as restrictive for insert to authenticated with check (id=auth.uid() or public.user_access_allowed('users','create'));
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.profiles'::regclass AND polname='user_profile_edit') THEN
    create policy user_profile_edit on public.profiles as restrictive for update to authenticated using ((id=auth.uid() and public.user_access_allowed('settings.personal','edit')) or (id<>auth.uid() and public.user_access_allowed('users','edit'))) with check ((id=auth.uid() and public.user_access_allowed('settings.personal','edit')) or (id<>auth.uid() and public.user_access_allowed('users','edit')));
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.profiles'::regclass AND polname='user_profile_delete') THEN
    create policy user_profile_delete on public.profiles as restrictive for delete to authenticated using (public.user_access_allowed('users','delete'));
  END IF;
  SELECT oid INTO authenticator_id FROM pg_roles WHERE rolname='authenticator';
  SELECT oid INTO database_id FROM pg_database WHERE datname=current_database();
  -- Never downgrade an already installed composed MFA hook. Unknown hooks were
  -- refused above. With no composed hook, restore only this database's legacy RPC
  -- guard, leaving other databases and every existing global role setting alone.
  IF coalesce(current_setting('pgrst.db_pre_request',true),'')<>'public.auris_security_pre_request' AND NOT EXISTS(
    SELECT 1 FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) v(config)
    WHERE s.setdatabase IN (0,database_id) AND s.setrole IN (0,authenticator_id) AND v.config='pgrst.db_pre_request=public.auris_security_pre_request') THEN
    EXECUTE format('ALTER ROLE authenticator IN DATABASE %I SET pgrst.db_pre_request=%L',current_database(),'public.user_access_preflight');
  END IF;
END;
$install_missing$;
NOTIFY pgrst,'reload config';
NOTIFY pgrst,'reload schema';
COMMIT;

