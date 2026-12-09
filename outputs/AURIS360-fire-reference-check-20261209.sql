-- Read-only metadata needed to prepare the existing Fire prerequisite installer.
select jsonb_build_object(
 'certificate_site_id',exists(select 1 from pg_attribute where attrelid=to_regclass('public.fire_certificates') and attname='site_id' and attnum>0 and not attisdropped),
 'equipment_site_id',exists(select 1 from pg_attribute where attrelid=to_regclass('public.fire_equipment') and attname='site_id' and attnum>0 and not attisdropped),
 'reference_guard',to_regprocedure('public.fire_reference_scope()') is not null,
 'checked_by',current_user,
 'workflow_helpers',jsonb_build_object('auth_uid',to_regprocedure('auth.uid()') is not null,'auth_company_id',to_regprocedure('public.auth_company_id()') is not null,'is_sephs_admin',to_regprocedure('public.is_sephs_admin()') is not null,'current_user_role',to_regprocedure('public.current_user_role()') is not null),
 'default_acl',(select coalesce(jsonb_agg(jsonb_build_object('owner',pg_get_userbyid(d.defaclrole),'schema',n.nspname,'type',d.defaclobjtype,'acl',d.defaclacl::text)),'[]'::jsonb) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace where d.defaclobjtype='r' and (d.defaclnamespace=0 or n.nspname='public')),
 'noise_map_privileges',jsonb_build_object('select',has_table_privilege('authenticated',to_regclass('public.noise_mgmt_maps'),'SELECT'),'insert',has_table_privilege('authenticated',to_regclass('public.noise_mgmt_maps'),'INSERT'),'update',has_table_privilege('authenticated',to_regclass('public.noise_mgmt_maps'),'UPDATE'),'delete',has_table_privilege('authenticated',to_regclass('public.noise_mgmt_maps'),'DELETE')),
 'triggers',(select coalesce(jsonb_agg(jsonb_build_object('table',tgrelid::regclass::text,'name',tgname,'enabled',tgenabled,'function',tgfoid::regprocedure::text) order by tgname),'[]'::jsonb) from pg_trigger where not tgisinternal and tgrelid in (to_regclass('public.fire_certificates'),to_regclass('public.fire_equipment')))
) as fire_reference_setup;
