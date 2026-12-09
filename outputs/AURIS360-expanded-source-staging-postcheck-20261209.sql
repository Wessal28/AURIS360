-- READ ONLY: post-install staging metadata verification for approved commit da2617ab6ef4306a618a5b4787c2e910684a1992.
-- No business rows are selected and no objects or records are changed.
with required(name,expected_policies) as(values
 ('hse_exposure_periods',3),('hse_rate_targets',3),('noise_mgmt_map_versions',2),('noise_mgmt_map_points',2),
 ('noise_mgmt_map_layers',2),('noise_mgmt_map_surfaces',2),('noise_mgmt_map_reviews',2),('noise_mgmt_config_records',2)
), relations as(
 select r.name,c.oid is not null as installed,c.relrowsecurity as row_security,
 case when c.oid is null then false else has_table_privilege('authenticated',c.oid,'SELECT') end as authenticated_select,
 (select count(*) from pg_policies p where p.schemaname='public' and p.tablename=r.name) as policy_count,r.expected_policies
 from required r left join pg_class c on c.oid=to_regclass('public.'||r.name)
), links as(
 select x.relation,x.column_name,x.target,
 exists(select 1 from pg_attribute a where a.attrelid=to_regclass('public.'||x.relation) and a.attname=x.column_name and a.atttypid='uuid'::regtype and not a.attisdropped) as uuid_column,
 exists(select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey) where c.contype='f' and c.convalidated and c.conrelid=to_regclass('public.'||x.relation) and a.attname=x.column_name and c.confrelid=to_regclass('public.'||x.target)) as validated_reference
 from(values('fire_certificates','supersedes_certificate_id','fire_certificates'),('fire_certificates','site_id','sites'),('fire_equipment','site_id','sites')) x(relation,column_name,target)
), guards as(
 select x.relation,x.name,t.tgenabled,pg_get_triggerdef(t.oid) as definition,
 coalesce(t.tgenabled in('O','A') and t.tgtype=23 and t.tgfoid=to_regprocedure('public.fire_reference_scope()') and
 array(select a.attname::text from pg_attribute a where a.attrelid=t.tgrelid and a.attnum=any(t.tgattr) order by a.attname)=x.columns,false) as reviewed_guard
 from(values('fire_certificates','fire_certificate_reference_scope',array['company_id','site_id','supersedes_certificate_id']),('fire_equipment','fire_equipment_reference_scope',array['company_id','site_id'])) x(relation,name,columns)
 left join pg_trigger t on t.tgrelid=to_regclass('public.'||x.relation) and t.tgname=x.name and not t.tgisinternal
), baseline_policies as(select value as policy from jsonb_array_elements($baseline$[{"table":"fire_certificates","name":"tenant_all_fire_certs","check":null,"roles":["public"],"using":"((company_id = auth_company_id()) OR is_sephs_admin())","command":"ALL"},{"table":"fire_equipment","name":"tenant_all_fire_equip","check":null,"roles":["public"],"using":"((company_id = auth_company_id()) OR is_sephs_admin())","command":"ALL"},{"table":"fire_inspections","name":"tenant_all_fire_insp","check":null,"roles":["public"],"using":"((company_id = auth_company_id()) OR is_sephs_admin())","command":"ALL"},{"table":"noise_mgmt_assessment_profiles","name":"noise_mgmt_assessment_profiles_tenant_read","check":null,"roles":["public"],"using":"(EXISTS ( SELECT 1\n FROM profiles p\n WHERE ((p.id = auth.uid()) AND ((p.role = 'sephs_admin'::text) OR (p.company_id = noise_mgmt_assessment_profiles.company_id)))))","command":"SELECT"},{"table":"noise_mgmt_assessment_profiles","name":"noise_mgmt_assessment_profiles_tenant_write","check":"(EXISTS ( SELECT 1\n FROM profiles p\n WHERE ((p.id = auth.uid()) AND ((p.role = 'sephs_admin'::text) OR ((p.company_id = noise_mgmt_assessment_profiles.company_id) AND (p.role = ANY (ARRAY['admin'::text, 'hse_manager'::text, 'hse_officer'::text, 'manager'::text, 'site_manager'::text, 'supervisor'::text, 'auditor'::text])))))))","roles":["public"],"using":"(EXISTS ( SELECT 1\n FROM profiles p\n WHERE ((p.id = auth.uid()) AND ((p.role = 'sephs_admin'::text) OR ((p.company_id = noise_mgmt_assessment_profiles.company_id) AND (p.role = ANY (ARRAY['admin'::text, 'hse_manager'::text, 'hse_officer'::text, 'manager'::text, 'site_manager'::text, 'supervisor'::text, 'auditor'::text])))))))","command":"ALL"},{"table":"noise_mgmt_maps","name":"noise_mgmt_maps_tenant_read","check":null,"roles":["public"],"using":"(EXISTS ( SELECT 1\n FROM profiles p\n WHERE ((p.id = auth.uid()) AND ((p.role = 'sephs_admin'::text) OR (p.company_id = noise_mgmt_maps.company_id)))))","command":"SELECT"},{"table":"noise_mgmt_maps","name":"noise_mgmt_maps_tenant_write","check":"(EXISTS ( SELECT 1\n FROM profiles p\n WHERE ((p.id = auth.uid()) AND ((p.role = 'sephs_admin'::text) OR ((p.company_id = noise_mgmt_maps.company_id) AND (p.role = ANY (ARRAY['admin'::text, 'hse_manager'::text, 'hse_officer'::text, 'manager'::text, 'site_manager'::text, 'supervisor'::text, 'auditor'::text])))))))","roles":["public"],"using":"(EXISTS ( SELECT 1\n FROM profiles p\n WHERE ((p.id = auth.uid()) AND ((p.role = 'sephs_admin'::text) OR ((p.company_id = noise_mgmt_maps.company_id) AND (p.role = ANY (ARRAY['admin'::text, 'hse_manager'::text, 'hse_officer'::text, 'manager'::text, 'site_manager'::text, 'supervisor'::text, 'auditor'::text])))))))","command":"ALL"}]$baseline$::jsonb)), actual_policies as(
 select jsonb_build_object('table',p.tablename,'name',p.policyname,'command',p.cmd,'roles',to_jsonb(p.roles),'using',p.qual,'check',p.with_check) as policy from pg_policies p where p.schemaname='public'
), policy_comparison as(
 select b.policy,exists(select 1 from actual_policies a where a.policy=b.policy) as exact_text_match,
 exists(select 1 from actual_policies a where (a.policy-'using'-'check')=(b.policy-'using'-'check')
  and regexp_replace(a.policy->>'using','\s+',' ','g') is not distinct from regexp_replace(b.policy->>'using','\s+',' ','g')
  and regexp_replace(a.policy->>'check','\s+',' ','g') is not distinct from regexp_replace(b.policy->>'check','\s+',' ','g')) as formatting_independent_match
 from baseline_policies b
)
select jsonb_build_object(
 'environment','staging metadata check only','checked_by',current_user,
 'all_eight_sources_ready',(select count(*)=8 and bool_and(installed and row_security and authenticated_select and policy_count=expected_policies) from relations),
 'relations',(select jsonb_agg(to_jsonb(r) order by name) from relations r),
 'all_three_fire_links_ready',(select count(*)=3 and bool_and(uuid_column and validated_reference) from links),
 'fire_links',(select jsonb_agg(to_jsonb(l) order by relation,column_name) from links l),
 'both_fire_guards_reviewed',(select count(*)=2 and bool_and(reviewed_guard) from guards),
 'fire_guards',(select jsonb_agg(to_jsonb(g) order by relation) from guards g),
 'fire_helper_invoker',coalesce((select not prosecdef and prorettype='trigger'::regtype from pg_proc where oid=to_regprocedure('public.fire_reference_scope()')),false),
 'fire_helper_body_matches_reviewed',coalesce((select btrim(regexp_replace(prosrc,'\s+',' ','g'))=btrim(regexp_replace($reviewed$begin
  if tg_table_name='fire_certificates' then
    if new.supersedes_certificate_id=new.id then raise exception 'A certificate cannot replace itself'; end if;
    if new.supersedes_certificate_id is not null and not exists
      (select 1 from public.fire_certificates previous_certificate where previous_certificate.id=new.supersedes_certificate_id and previous_certificate.company_id=new.company_id) then
      raise exception 'Previous certificate must belong to the same company';
    end if;
  end if;
  if new.site_id is not null and not exists
    (select 1 from public.sites s where s.id=new.site_id and s.company_id=new.company_id) then
    raise exception 'Site or area must belong to the same company';
  end if;
  return new;
end$reviewed$,'\s+',' ','g')) from pg_proc where oid=to_regprocedure('public.fire_reference_scope()')),false),
 'staging_baseline_policies_retained',not exists(select 1 from policy_comparison where not formatting_independent_match),
 'staging_baseline_policy_exact_text_match',(select bool_and(exact_text_match) from policy_comparison),
 'staging_baseline_normalized_predicates_match',(select bool_and(formatting_independent_match) from policy_comparison),
 'baseline_policy_comparison','Table, name, command and roles must match exactly. Known USING/CHECK expressions ignore whitespace only; saved baseline indentation differs from native PostgreSQL pretty printing.',
 'baseline_policy_format_differences',(select coalesce(jsonb_agg(jsonb_build_object('table',policy->>'table','name',policy->>'name')),'[]'::jsonb) from policy_comparison where not exact_text_match and formatting_independent_match),
 'baseline_policy_mismatches',(select coalesce(jsonb_agg(policy),'[]'::jsonb) from policy_comparison where not formatting_independent_match),
 'staging_access_guard_baseline_unchanged',not exists(select 1 from pg_trigger where not tgisinternal and tgrelid in('public.fire_certificates'::regclass,'public.fire_equipment'::regclass) and tgname in('module_user_access_guard','section_user_access_guard')),
 'existing_parent_row_security',(select count(*)=4 and bool_and(relrowsecurity) from pg_class where oid in('public.fire_certificates'::regclass,'public.fire_equipment'::regclass,'public.noise_mgmt_maps'::regclass,'public.noise_mgmt_assessment_profiles'::regclass)),
 'existing_parent_auth_select',jsonb_build_object('fire_certificates',has_table_privilege('authenticated','public.fire_certificates','SELECT'),'fire_equipment',has_table_privilege('authenticated','public.fire_equipment','SELECT'),'noise_mgmt_maps',has_table_privilege('authenticated','public.noise_mgmt_maps','SELECT'),'noise_mgmt_assessment_profiles',has_table_privilege('authenticated','public.noise_mgmt_assessment_profiles','SELECT')),
 'limits','Metadata only. Staging had zero module/section Fire guards before installation; unchanged means they remain absent, not installed. Production originally had four and has not been changed. This check does not establish browser recovery, authorised-user RLS results, record counts, populated exposure hours or commercial readiness.'
) as staging_source_postcheck;
