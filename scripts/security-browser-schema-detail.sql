-- READ ONLY staging follow-up for the 26 differing column fingerprints, plus
-- profiles (whose column fingerprint already matched). No business-row reads.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '90s';
SET LOCAL lock_timeout = '5s';
SET LOCAL row_security = off;
SET LOCAL search_path = pg_catalog;
WITH requested(table_name) AS (VALUES
 ('action_tracker'),('approval_requests'),('atex_areas'),('audiometry_records'),('audit_findings'),('authorisations'),
 ('doc_acknowledgements'),('doc_controlled_copies'),('emergency_activations'),('emergency_drills'),('exposure_monitoring'),
 ('fire_layouts'),('fuel_consumption'),('hazardous_waste'),('medical_surveillance'),('muster_points'),
 ('noise_mgmt_control_plans'),('noise_mgmt_exposure_assessments'),('noise_mgmt_maps'),('noise_mgmt_measurements'),
 ('noise_mgmt_reports'),('safety_alerts'),('spill_reports'),('spirometry_records'),('water_usage'),('work_item_delegations'),('profiles')
), columns AS MATERIALIZED (
 SELECT c.relname AS table_name,a.attname AS column_name,format_type(a.atttypid,a.atttypmod) AS data_type,
   a.attnotnull AS not_null,a.attnum AS position,a.attidentity AS identity_kind,a.attgenerated AS generated_kind,
   encode(sha256(convert_to(coalesce(pg_get_expr(d.adbin,d.adrelid),''),'UTF8')),'hex') AS default_expression_sha256
 FROM requested r JOIN pg_class c ON c.relname=r.table_name JOIN pg_namespace n ON n.oid=c.relnamespace AND n.nspname='public'
 JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
 LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
), helpers AS MATERIALIZED (
 SELECT p.proname AS routine_name,pg_get_function_identity_arguments(p.oid) AS identity_arguments,
   p.prosecdef AS security_definer,p.provolatile AS volatility,
   encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') AS definition_sha256,
   encode(sha256(convert_to(regexp_replace(p.prosrc,E'\r\n?',E'\n','g'),'UTF8')),'hex') AS normalized_line_endings_body_sha256,
   encode(sha256(convert_to(regexp_replace(p.prosrc,'[[:space:]]+','','g'),'UTF8')),'hex') AS whitespace_removed_body_sha256,
   encode(sha256(convert_to(coalesce(p.proconfig::text,''),'UTF8')),'hex') AS settings_sha256
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('user_access_allowed','admin_link_user_person','current_user_role','current_user_company','guard_profile_person_company')
)
SELECT jsonb_build_object('format_version',1,'kind','staging_security_schema_details',
 'captured_at',transaction_timestamp(),'database',current_database(),'current_role',current_user,
 'read_only',current_setting('transaction_read_only')='on',
 'columns',(SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.table_name,c.position),'[]'::jsonb) FROM columns c),
 'helpers',(SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.routine_name,h.identity_arguments),'[]'::jsonb) FROM helpers h),
 'limits',jsonb_build_array('No business rows, default expressions, function bodies, filenames or credentials are returned.',
   'Whitespace-removed hashes are diagnostic only: they are not semantic-equivalence proof.',
   'Auth platform helpers are intentionally excluded; replay-bootstrap Auth differences must not be installed on Supabase.')
) AS security_schema_details;
ROLLBACK;
