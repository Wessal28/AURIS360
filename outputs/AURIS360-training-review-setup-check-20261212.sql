-- Read-only Training parity/preservation check. Run before and after the staging installer.
-- One result row. Compare preservation, table_acl_md5 and policy_md5 between runs.
-- Fingerprints cover ordered IDs and updated_at only where that column exists; they do not hash record content.
-- ACL/policy hashes exclude new functions and triggers. Existing table privileges/policies should remain identical.
with
expected_tables(table_name) as (values
 ('training_plan'),('training_followup'),('people'),('competency_matrix'),('induction_records'),('authorisations')
),
expected_rpcs(signature,argnames) as (values
 ('public.create_training_attendance(uuid,uuid[],date,text)',array['p_plan_id','p_people','p_date','p_trainer']::text[]),
 ('public.review_training_evidence(uuid,text,text)',array['p_id','p_decision','p_note']::text[])
),
rpc_checks as (
 select e.signature,p.oid is not null installed,p.proargnames argnames,
   coalesce(p.proargnames=e.argnames,false) argnames_match,
   coalesce(not p.prosecdef,false) security_invoker,
   coalesce(has_function_privilege('authenticated',p.oid,'EXECUTE'),false) authenticated_execute,
   coalesce(has_function_privilege('anon',p.oid,'EXECUTE'),false) anon_execute
 from expected_rpcs e left join pg_proc p on p.oid=to_regprocedure(e.signature)
),
expected_triggers(table_name,trigger_name) as (values
 ('training_plan','training_plan_links'),('training_followup','training_record_links'),
 ('competency_matrix','competency_training_evidence'),('induction_records','induction_explicit_completion')
),
trigger_check as (
 select count(*) filter(where t.tgenabled in ('O','A') and t.tgtype=23 and t.tgnargs=0 and t.tgqual is null
   and t.tgfoid=to_regprocedure('public.guard_training_workflow_links()'))::int enabled_canonical_triggers
 from expected_triggers e left join pg_trigger t on t.tgrelid=to_regclass('public.'||e.table_name)
   and t.tgname=e.trigger_name and not t.tgisinternal
),
expected_columns(table_name,column_name) as (values
 ('training_plan','participant_ids'),('training_plan','training_provider'),('training_plan','source_training_id'),
 ('training_followup','attendance_status'),('training_followup','provider_snapshot'),('training_followup','location_snapshot'),
 ('training_followup','duration_hours'),('training_followup','certificate_url'),('training_followup','evidence_url'),
 ('training_followup','evidence_review_status'),('training_followup','evidence_review_note'),
 ('training_followup','evidence_reviewed_by'),('training_followup','evidence_reviewed_at'),
 ('authorisations','record_kind'),('authorisations','certificate_url'),('authorisations','evidence_url'),
 ('authorisations','scope'),('authorisations','restrictions'),('competency_matrix','supporting_training_id')
),
missing_columns as (
 select coalesce(jsonb_agg(e.table_name||'.'||e.column_name order by e.table_name,e.column_name),'[]'::jsonb) missing
 from expected_columns e where not exists(select 1 from pg_attribute a
   where a.attrelid=to_regclass('public.'||e.table_name) and a.attname=e.column_name and a.attnum>0 and not a.attisdropped)
),
row_sources(table_name,row_data) as (
 select 'training_plan',to_jsonb(t) from public.training_plan t union all
 select 'training_followup',to_jsonb(t) from public.training_followup t union all
 select 'people',to_jsonb(t) from public.people t union all
 select 'competency_matrix',to_jsonb(t) from public.competency_matrix t union all
 select 'induction_records',to_jsonb(t) from public.induction_records t union all
 select 'authorisations',to_jsonb(t) from public.authorisations t
),
row_fingerprints as (
 select table_name,count(*)::bigint row_count,
   md5(coalesce(string_agg(jsonb_build_array(row_data->'id',row_data->'updated_at')::text,E'\n'
     order by row_data->>'id',row_data->>'updated_at'),'')) ordered_ids_updated_at_md5
 from row_sources group by table_name
),
table_checks as (
 select e.table_name,c.oid is not null installed,coalesce(c.relrowsecurity,false) rls_enabled,
   coalesce(r.row_count,0) row_count,coalesce(r.ordered_ids_updated_at_md5,md5('')) ordered_ids_updated_at_md5,
   array(select a.attname::text from pg_attribute a where a.attrelid=c.oid and a.attname in ('id','updated_at')
     and a.attnum>0 and not a.attisdropped order by a.attname) fingerprint_columns,
   c.relacl::text table_acl
 from expected_tables e left join pg_class c on c.oid=to_regclass('public.'||e.table_name)
 left join row_fingerprints r using(table_name)
),
policy_check as (
 select md5(coalesce(string_agg(jsonb_build_array(c.relname,p.polname,p.polcmd,p.polpermissive,p.polroles::text,
   pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))::text,E'\n' order by c.relname,p.polname),'')) policy_md5
 from pg_policy p join pg_class c on c.oid=p.polrelid
 where c.oid in (select to_regclass('public.'||table_name) from expected_tables)
)
select jsonb_build_object(
 'rpcs',(select jsonb_agg(to_jsonb(r) order by signature) from rpc_checks r),
 'enabled_canonical_triggers',(select enabled_canonical_triggers from trigger_check),
 'missing_canonical_columns',(select missing from missing_columns),
 'all_six_tables_rls',(select bool_and(installed and rls_enabled) from table_checks),
 'preservation',(select jsonb_agg(to_jsonb(t)-'table_acl' order by table_name) from table_checks t),
 'table_acl_md5',(select md5(coalesce(string_agg(jsonb_build_array(table_name,table_acl)::text,E'\n' order by table_name),'')) from table_checks),
 'policy_md5',(select policy_md5 from policy_check)
) as training_setup_check;
