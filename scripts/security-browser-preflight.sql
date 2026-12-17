-- READ ONLY: run in the approved STAGING SQL Editor first.
-- Confirm browser project ref beoutmqttgfyyzndcdxu before executing. SQL settings
-- may not expose a reliable project ref; an absent hint is explicitly unverified.
-- This is the inexpensive catalog/count preflight, not the full data snapshot.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '90s';
SET LOCAL lock_timeout = '5s';
SET LOCAL row_security = off;
SET LOCAL search_path = pg_catalog;
SET LOCAL timezone = 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL IntervalStyle = 'postgres';
SET LOCAL extra_float_digits = 3;

WITH
context AS MATERIALIZED (
  SELECT current_database() AS database_name,current_user AS current_role,session_user AS session_role,
    current_setting('server_version') AS server_version,
    current_setting('transaction_read_only')='on' AS read_only,
    current_setting('row_security')='off' AS no_rls_filtered_subsets,
    coalesce(
      substring(current_setting('supabase.project_ref',true) FROM '^([a-z]{20})$'),
      substring(current_setting('app.settings.supabase_url',true) FROM '^https://([a-z]{20})\.supabase\.co/?$'),
      substring(current_setting('app.settings.api_external_url',true) FROM '^https://([a-z]{20})\.supabase\.co/?$')
    ) AS project_ref_hint
),
relations AS MATERIALIZED (
  SELECT c.oid,n.nspname AS schema_name,c.relname AS table_name,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.reltuples
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname IN ('public','auth','storage') AND c.relkind IN ('r','p') AND NOT c.relispartition
),
selected_roles AS MATERIALIZED (
  SELECT oid,rolname,rolsuper,rolbypassrls,rolcanlogin FROM pg_roles
  WHERE rolname IN ('anon','authenticated','service_role','authenticator','postgres','supabase_admin')
),
hook_settings AS MATERIALIZED (
  SELECT CASE WHEN s.setdatabase=0 THEN 'all_databases' ELSE 'current_database' END AS database_scope,
    coalesce(r.rolname,'all_roles') AS role_scope,split_part(setting.config,'=',1) AS setting_name,
    CASE WHEN substr(setting.config,strpos(setting.config,'=')+1) ~ '^([a-zA-Z_][a-zA-Z_0-9]*\.)?[a-zA-Z_][a-zA-Z_0-9]*$'
      OR substr(setting.config,strpos(setting.config,'=')+1)='' THEN substr(setting.config,strpos(setting.config,'=')+1)
      ELSE '[nonstandard value withheld]' END AS function_name,
    encode(sha256(convert_to(setting.config,'UTF8')),'hex') AS setting_sha256
  FROM pg_db_role_setting s
  LEFT JOIN pg_roles r ON r.oid=s.setrole
  CROSS JOIN LATERAL unnest(s.setconfig) setting(config)
  WHERE s.setdatabase IN (0,(SELECT oid FROM pg_database WHERE datname=current_database()))
    AND (s.setrole=0 OR r.rolname='authenticator')
    AND split_part(setting.config,'=',1) IN ('pgrst.db_pre_request','pgrst.db_pre_config')
),
helpers AS MATERIALIZED (
  SELECT n.nspname AS schema_name,p.proname AS routine_name,pg_get_function_identity_arguments(p.oid) AS identity_arguments,
    p.prosecdef AS security_definer,p.provolatile AS volatility,
    encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') AS definition_sha256,
    encode(sha256(convert_to(coalesce(p.proconfig::text,''),'UTF8')),'hex') AS settings_sha256,
    (SELECT coalesce(jsonb_object_agg(r.rolname,has_function_privilege(r.oid,p.oid,'EXECUTE')),'{}'::jsonb)
      FROM selected_roles r WHERE r.rolname IN ('anon','authenticated','service_role')) AS executable_by
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE (n.nspname='auth' AND p.proname IN ('uid','role','jwt')) OR
    (n.nspname='public' AND p.proname IN ('current_user_role','current_user_company','user_access_allowed',
      'guard_profile_user_access','guard_profile_person_company','guard_profile_administration_boundary',
      'user_access_preflight','auris_mfa_status','auris_mfa_satisfied','auris_security_pre_request',
      'private_storage_object_allowed','set_private_storage_cutover','admin_link_user_person'))
),
policies AS MATERIALIZED (
  SELECT p.schemaname,p.tablename,p.policyname,p.permissive,p.cmd,p.roles,
    encode(sha256(convert_to(coalesce(p.qual,'')||E'\n'||coalesce(p.with_check,''),'UTF8')),'hex') AS expressions_sha256
  FROM pg_policies p WHERE
    (p.schemaname='public' AND p.tablename IN ('profiles','auris_account_security_policy','private_storage_cutover_state'))
    OR (p.schemaname='storage' AND p.tablename IN ('objects','buckets'))
),
triggers AS MATERIALIZED (
  SELECT n.nspname AS schema_name,c.relname AS table_name,t.tgname AS trigger_name,t.tgenabled AS enabled,
    t.tgfoid::regprocedure::text AS function_identity,
    encode(sha256(convert_to(pg_get_triggerdef(t.oid,true),'UTF8')),'hex') AS definition_sha256
  FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE NOT t.tgisinternal AND ((n.nspname='public' AND c.relname IN ('profiles','people')) OR (n.nspname='storage' AND c.relname IN ('objects','buckets')))
),
count_queries(label,sql) AS MATERIALIZED (
  SELECT 'profiles',$query$SELECT jsonb_build_object('total',count(*)::text,'active',count(*) FILTER(WHERE status='active')::text,'active_privileged',count(*) FILTER(WHERE status='active' AND role IN ('admin','sephs_admin'))::text)::text AS payload FROM public.profiles$query$
    WHERE to_regclass('public.profiles') IS NOT NULL
  UNION ALL SELECT 'auth_users','SELECT jsonb_build_object(''total'',count(*)::text)::text AS payload FROM auth.users' WHERE to_regclass('auth.users') IS NOT NULL
  UNION ALL SELECT 'mfa_factors',$query$SELECT jsonb_build_object('total',count(*)::text,'verified',count(*) FILTER(WHERE status='verified')::text)::text AS payload FROM auth.mfa_factors$query$ WHERE to_regclass('auth.mfa_factors') IS NOT NULL
  UNION ALL SELECT 'storage_buckets',$query$SELECT jsonb_build_object('total',count(*)::text,'known_buckets',coalesce(jsonb_agg(jsonb_build_object('id',b.id,'public',b.public,'metadata_sha256',encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')) ORDER BY b.id) FILTER(WHERE b.id IN ('documents','layouts','logos')),'[]'::jsonb))::text AS payload FROM storage.buckets b$query$ WHERE to_regclass('storage.buckets') IS NOT NULL
  UNION ALL SELECT 'storage_objects',$query$SELECT jsonb_build_object('total',count(*)::text,'documents',count(*) FILTER(WHERE bucket_id='documents')::text,'layouts',count(*) FILTER(WHERE bucket_id='layouts')::text,'document_layout_paths_without_uuid_prefix',count(*) FILTER(WHERE bucket_id IN ('documents','layouts') AND name !~ '^[0-9a-fA-F-]{36}/[^/].*')::text)::text AS payload FROM storage.objects$query$ WHERE to_regclass('storage.objects') IS NOT NULL
  UNION ALL SELECT 'mfa_policy',$query$SELECT jsonb_build_object('rows',count(*)::text,'mandatory_privileged',coalesce(bool_or(privileged_mfa_required),false),'last_activation',max(activated_at))::text AS payload FROM public.auris_account_security_policy$query$ WHERE to_regclass('public.auris_account_security_policy') IS NOT NULL
  UNION ALL SELECT 'migration_history',$query$SELECT jsonb_build_object('rows',count(*)::text,'latest_version',max(version::text),'versions_sha256',encode(sha256(convert_to(coalesce(string_agg(version::text,',' ORDER BY version::text),''),'UTF8')),'hex'))::text AS payload FROM supabase_migrations.schema_migrations$query$ WHERE to_regclass('supabase_migrations.schema_migrations') IS NOT NULL
),
counts AS MATERIALIZED (
  SELECT q.label,x.payload::jsonb AS payload FROM count_queries q
  CROSS JOIN LATERAL XMLTABLE('/table/row' PASSING query_to_xml(q.sql,false,false,'') COLUMNS payload text PATH 'payload') x
)
SELECT jsonb_build_object(
  'format_version',1,'kind','security_catalog_preflight','captured_at',transaction_timestamp(),
  'context',(SELECT to_jsonb(c)||jsonb_build_object('expected_staging_ref','beoutmqttgfyyzndcdxu',
    'sql_project_identity_verified',coalesce(c.project_ref_hint='beoutmqttgfyyzndcdxu',false),
    'browser_project_confirmation_required',c.project_ref_hint IS NULL) FROM context c),
  'schema_inventory',(SELECT jsonb_agg(jsonb_build_object('schema',s.name,'present',to_regnamespace(s.name) IS NOT NULL,
    'tables',(SELECT count(*) FROM relations r WHERE r.schema_name=s.name),
    'rls_tables',(SELECT count(*) FROM relations r WHERE r.schema_name=s.name AND r.relrowsecurity),
    'policies',(SELECT count(*) FROM pg_policies p WHERE p.schemaname=s.name),
    'routines',(SELECT count(*) FROM information_schema.routines r WHERE r.routine_schema=s.name)) ORDER BY s.name)
    FROM (VALUES('public'),('auth'),('storage')) s(name)),
  'roles',(SELECT coalesce(jsonb_agg(to_jsonb(r)-'oid' ORDER BY r.rolname),'[]'::jsonb) FROM selected_roles r),
  'hook_settings',(SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.database_scope,h.role_scope,h.setting_name),'[]'::jsonb) FROM hook_settings h),
  'helpers',(SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.schema_name,h.routine_name,h.identity_arguments),'[]'::jsonb) FROM helpers h),
  'expected_helper_presence',(SELECT jsonb_object_agg(s.signature,to_regprocedure(s.signature) IS NOT NULL) FROM (VALUES
    ('public.user_access_allowed(text,text)'),('public.user_access_preflight()'),('public.guard_profile_user_access()'),
    ('public.guard_profile_person_company()'),('public.admin_link_user_person(uuid,uuid,uuid,jsonb,uuid,boolean,boolean)'),
    ('public.auris_mfa_status()'),('public.auris_mfa_satisfied()'),('public.auris_security_pre_request()'),
    ('public.private_storage_object_allowed(text,text)'),('public.set_private_storage_cutover(boolean,jsonb)'),
    ('public.guard_profile_administration_boundary()')) s(signature)),
  'public_table_catalog',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',r.table_name,'rls',r.relrowsecurity,'force_rls',r.relforcerowsecurity,
    'columns_sha256',(SELECT encode(sha256(convert_to(string_agg(a.attname||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text,'|' ORDER BY a.attnum),'UTF8')),'hex') FROM pg_attribute a WHERE a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped)) ORDER BY r.table_name),'[]'::jsonb) FROM relations r WHERE r.schema_name='public'),
  'relevant_policies',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.schemaname,p.tablename,p.policyname),'[]'::jsonb) FROM policies p),
  'relevant_triggers',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.schema_name,t.table_name,t.trigger_name),'[]'::jsonb) FROM triggers t),
  'public_rls_tables_without_mfa_guard',(SELECT coalesce(jsonb_agg(r.table_name ORDER BY r.table_name),'[]'::jsonb) FROM relations r
    WHERE r.schema_name='public' AND r.relrowsecurity AND r.table_name<>'auris_account_security_policy'
      AND NOT EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=r.oid AND p.polname='auris_mfa_guard' AND NOT p.polpermissive)),
  'counts',(SELECT coalesce(jsonb_object_agg(c.label,c.payload),'{}'::jsonb) FROM counts c),
  'limits',jsonb_build_array('No business rows, object names, tokens or credentials are returned.',
    'Missing MFA guards may be expected before separately authorised activation.',
    'Catalog presence and hashes do not prove deployed HTTP, edge-function, MFA or Storage access behavior.',
    'Migration history can omit manually installed SQL; compare installed definitions too.',
    'This preflight contains counts and metadata, not a data backup or object-byte preservation proof.')
) AS security_preflight;
ROLLBACK;
