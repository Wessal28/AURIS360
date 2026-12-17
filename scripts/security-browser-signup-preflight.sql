-- READ ONLY. Verify the staging project in the browser before running.
-- Catalog metadata only: no Auth users, identities, function bodies or secrets.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='30s';
SET LOCAL lock_timeout='5s';
SET LOCAL row_security=off;
SET LOCAL search_path=pg_catalog;
WITH handler AS (
 SELECT n.nspname AS schema_name,p.proname AS routine_name,
   pg_get_function_identity_arguments(p.oid) AS identity_arguments,
   format_type(p.prorettype,NULL) AS return_type,l.lanname AS language,
   pg_get_userbyid(p.proowner) AS owner_role,p.prosecdef AS security_definer,
   p.provolatile AS volatility,p.proisstrict AS strict,p.proleakproof AS leakproof,p.proparallel AS parallel,
   encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') AS definition_sha256,
   encode(sha256(convert_to(regexp_replace(p.prosrc,E'\r\n?',E'\n','g'),'UTF8')),'hex') AS normalized_line_endings_body_sha256,
   encode(sha256(convert_to(regexp_replace(p.prosrc,'[[:space:]]+','','g'),'UTF8')),'hex') AS whitespace_removed_body_sha256,
   encode(sha256(convert_to(coalesce(p.proconfig::text,''),'UTF8')),'hex') AS settings_sha256
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
 WHERE n.nspname='public' AND p.proname='handle_new_user' AND p.pronargs=0
), bindings AS (
 SELECT t.tgname AS trigger_name,t.tgenabled AS enabled,t.tgtype AS event_flags,
   pn.nspname AS function_schema,p.proname AS function_name,
   pg_get_function_identity_arguments(p.oid) AS function_arguments,
   coalesce(t.tgfoid=to_regprocedure('public.handle_new_user()'),false) AS uses_handle_new_user,
   encode(sha256(convert_to(pg_get_triggerdef(t.oid,true),'UTF8')),'hex') AS definition_sha256
 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace pn ON pn.oid=p.pronamespace
 WHERE n.nspname='auth' AND c.relname='users' AND NOT t.tgisinternal
), profile_columns AS (
 SELECT a.attname AS column_name,format_type(a.atttypid,a.atttypmod) AS data_type,a.attnotnull AS not_null
 FROM pg_attribute a WHERE a.attrelid=to_regclass('public.profiles') AND a.attnum>0 AND NOT a.attisdropped
   AND a.attname IN ('id','email','full_name','role','company_id','status','must_change_password','synthetic_email','created_at','updated_at')
)
SELECT jsonb_build_object('format_version',1,'kind','signup_catalog_preflight','captured_at',transaction_timestamp(),
 'database',current_database(),'current_role',current_user,'read_only',current_setting('transaction_read_only')='on',
 'auth_users_table_present',to_regclass('auth.users') IS NOT NULL,
 'handler',(SELECT coalesce(jsonb_agg(to_jsonb(h)),'[]'::jsonb) FROM handler h),
 'auth_user_triggers',(SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.trigger_name),'[]'::jsonb) FROM bindings b),
 'profile_columns',(SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.column_name),'[]'::jsonb) FROM profile_columns c),
 'limits',jsonb_build_array('Function/trigger metadata does not establish hosted Auth signup configuration or endpoint behavior.',
   'Whitespace-removed hashes are diagnostic, not semantic-equivalence proof. No users or signup requests were read or created.')
) AS signup_preflight;
ROLLBACK;
