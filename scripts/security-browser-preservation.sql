-- READ ONLY full-content preservation snapshot for the browser SQL Editor.
-- Run the quicker security-browser-preflight.sql first and verify STAGING identity.
-- Run before and after changes in a quiet window. No temporary/persistent DDL,
-- helper installation, psql commands, business-row output or object paths.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '10min';
SET LOCAL lock_timeout = '5s';
SET LOCAL row_security = off;
SET LOCAL search_path = pg_catalog;
SET LOCAL timezone = 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL IntervalStyle = 'postgres';
SET LOCAL extra_float_digits = 3;

WITH relations AS MATERIALIZED (
  SELECT c.oid,n.nspname AS schema_name,c.relname AS table_name,c.relrowsecurity,c.relforcerowsecurity
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname IN ('public','auth','storage') AND c.relkind IN ('r','p') AND NOT c.relispartition
),
table_queries AS MATERIALIZED (
  SELECT r.schema_name,r.table_name,
    format($query$SELECT jsonb_build_object('schema',%L,'table',%L,'rows',count(*)::text,
      'columns_sha256',%L,'rls_enabled',%L::boolean,'force_rls',%L::boolean,
      'content_sha256',encode(sha256(convert_to(coalesce(string_agg(row_hash,'' ORDER BY row_hash COLLATE "C"),''),'UTF8')),'hex'))::text AS payload
      FROM (SELECT encode(sha256(convert_to(to_jsonb(row_value)::text,'UTF8')),'hex') AS row_hash FROM %I.%I row_value) hashed_rows$query$,
      r.schema_name,r.table_name,
      (SELECT encode(sha256(convert_to(string_agg(a.attname||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text,'|' ORDER BY a.attnum),'UTF8')),'hex') FROM pg_attribute a WHERE a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped),
      r.relrowsecurity,r.relforcerowsecurity,r.schema_name,r.table_name) AS sql
  FROM relations r
),
table_snapshots AS MATERIALIZED (
  SELECT q.schema_name,q.table_name,x.payload::jsonb AS payload FROM table_queries q
  CROSS JOIN LATERAL XMLTABLE('/table/row' PASSING query_to_xml(q.sql,false,false,'') COLUMNS payload text PATH 'payload') x
),
sequence_queries AS MATERIALIZED (
  SELECT n.nspname AS schema_name,c.relname AS sequence_name,
    format($query$SELECT jsonb_build_object('schema',%L,'sequence',%L,'last_value',last_value::text,'is_called',is_called)::text AS payload FROM %I.%I$query$,n.nspname,c.relname,n.nspname,c.relname) AS sql
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname IN ('public','auth','storage') AND c.relkind='S'
),
sequence_snapshots AS MATERIALIZED (
  SELECT q.schema_name,q.sequence_name,x.payload::jsonb AS payload FROM sequence_queries q
  CROSS JOIN LATERAL XMLTABLE('/table/row' PASSING query_to_xml(q.sql,false,false,'') COLUMNS payload text PATH 'payload') x
)
SELECT jsonb_build_object(
  'format_version',1,'kind','browser_database_preservation','captured_at',transaction_timestamp(),
  'database',current_database(),'current_role',current_user,'session_role',session_user,
  'read_only',current_setting('transaction_read_only')='on','no_rls_filtered_subsets',current_setting('row_security')='off',
  'schemas',jsonb_build_array('public','auth','storage'),
  'all_schemas_present',(SELECT count(*) FROM pg_namespace WHERE nspname IN ('public','auth','storage'))=3,
  'all_table_results_present',(SELECT count(*) FROM table_snapshots)=(SELECT count(*) FROM relations),
  'all_sequence_results_present',(SELECT count(*) FROM sequence_snapshots)=(SELECT count(*) FROM sequence_queries),
  'tables',(SELECT coalesce(jsonb_agg(t.payload ORDER BY t.schema_name,t.table_name),'[]'::jsonb) FROM table_snapshots t),
  'sequences',(SELECT coalesce(jsonb_agg(s.payload ORDER BY s.schema_name,s.sequence_name),'[]'::jsonb) FROM sequence_snapshots s),
  'limits',jsonb_build_array('This hashes all selected database row values inside PostgreSQL and returns only table aggregates.',
    'Storage object metadata is included; external stored file bytes are not in a PostgreSQL table and require separate API byte hashing.',
    'Sequence state is not MVCC transactional; stop relevant writes during comparison.',
    'Active sessions, cron workers and uploads can legitimately change data between captures.',
    'Added security tables or columns and intended policy-state edits appear as differences; retain and investigate the strict baseline.',
    'Missing schemas or incomplete result flags mean preservation evidence is incomplete.',
    'No backup, successful restore, RLS behavior or hosted access outcome is proven by this fingerprint.')
) AS security_preservation;
ROLLBACK;
