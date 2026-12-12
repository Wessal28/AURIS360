-- Read-only Chemical setup and preservation baseline/postcheck. One compact result.
-- Run under equivalent administrative visibility/timezone before and after installation.
-- Counts and ordered ID/available-updated_at hashes do not hash every content field.
with expected_tables(table_name) as (values
 ('chemical_register'),('chemical_sds_versions'),('chemical_use_approvals'),('chemical_inventory_events'),('action_tracker')
), expected_columns(table_name,column_name) as (values
 ('chemical_register','sds_file_url'),('chemical_register','sds_file_path'),('chemical_register','sds_file_mime'),
 ('chemical_sds_versions','file_url'),('chemical_sds_versions','file_path'),('chemical_sds_versions','file_mime'),
 ('chemical_sds_versions','emergency_summary'),('chemical_sds_versions','emergency_summary_reviewed_at'),('chemical_sds_versions','emergency_summary_reviewed_by'),
 ('chemical_use_approvals','sds_review_required'),('chemical_use_approvals','owner_person_id'),('chemical_use_approvals','site_id'),('chemical_use_approvals','ppe_item_id'),('chemical_use_approvals','risk_assessment_id')
), row_sources(table_name,row_data) as (
 select 'chemical_register',to_jsonb(t) from public.chemical_register t union all
 select 'chemical_sds_versions',to_jsonb(t) from public.chemical_sds_versions t union all
 select 'chemical_use_approvals',to_jsonb(t) from public.chemical_use_approvals t union all
 select 'chemical_inventory_events',to_jsonb(t) from public.chemical_inventory_events t union all
 select 'action_tracker',to_jsonb(t) from public.action_tracker t
), fingerprints as (
 select table_name,count(*)::bigint row_count,
 md5(coalesce(string_agg(jsonb_build_array(row_data->'id',row_data->'updated_at')::text,E'\n' order by row_data->>'id',row_data->>'updated_at'),'')) ids_updated_at_md5
 from row_sources group by table_name
), tables as (
 select e.table_name,c.oid,c.relrowsecurity,coalesce(f.row_count,0) row_count,coalesce(f.ids_updated_at_md5,md5('')) ids_updated_at_md5,c.relacl::text acl
 from expected_tables e left join pg_class c on c.oid=to_regclass('public.'||e.table_name) left join fingerprints f using(table_name)
), policies as (
 select md5(coalesce(string_agg(jsonb_build_array(c.relname,p.polname,p.polcmd,p.polpermissive,p.polroles::text,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))::text,E'\n' order by c.relname,p.polname),'')) value
 from pg_policy p join pg_class c on c.oid=p.polrelid where c.oid in(select oid from tables)
), canonical_triggers(table_name,trigger_name,function_name) as (values
 ('chemical_use_approvals','chemical_use_link_guard','public.chemical_use_link_guard()'),
 ('chemical_sds_versions','chemical_sds_validation_guard','public.chemical_sds_validation_guard()'),
 ('chemical_use_approvals','chemical_use_assurance_guard','public.chemical_use_assurance_guard()'),
 ('chemical_sds_versions','chemical_sds_change_impact','public.chemical_sds_change_impact()'),
 ('chemical_sds_versions','chemical_sds_delete_impact','public.chemical_sds_change_impact()'),
 ('chemical_sds_versions','chemical_sds_review_action','public.chemical_sds_review_action()')
), existing_guards as (
 select md5(coalesce(string_agg(jsonb_build_array(c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid),p.prosecdef,p.proconfig,md5(p.prosrc))::text,E'\n' order by c.relname,t.tgname),'')) value
 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_proc p on p.oid=t.tgfoid
 where not t.tgisinternal and c.oid in(select oid from tables)
 and not exists(select 1 from canonical_triggers x where x.table_name=c.relname and x.trigger_name=t.tgname)
), rpc as (
 select p.* from pg_proc p where p.oid=to_regprocedure('public.save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb)')
)
select jsonb_build_object(
 'preservation',(select jsonb_agg(jsonb_build_object('table',table_name,'rows',row_count,'ids_updated_at_md5',ids_updated_at_md5,'rls',relrowsecurity) order by table_name) from tables),
 'table_acl_md5',(select md5(coalesce(string_agg(jsonb_build_array(table_name,acl)::text,E'\n' order by table_name),'')) from tables),
 'policy_md5',(select value from policies),'preexisting_guard_md5',(select value from existing_guards),
 'missing_columns',(select coalesce(jsonb_agg(e.table_name||'.'||e.column_name order by e.table_name,e.column_name),'[]'::jsonb) from expected_columns e
   where not exists(select 1 from pg_attribute a where a.attrelid=to_regclass('public.'||e.table_name) and a.attname=e.column_name and a.attnum>0 and not a.attisdropped)),
 'enabled_canonical_guards',(select count(*) from canonical_triggers x join pg_trigger t on t.tgrelid=to_regclass('public.'||x.table_name) and t.tgname=x.trigger_name
   and t.tgfoid=to_regprocedure(x.function_name) and t.tgenabled in ('O','A') and not t.tgisinternal),
 'action_source_checks',(select coalesce(jsonb_agg(jsonb_build_object('name',c.conname,'definition',pg_get_constraintdef(c.oid)) order by c.conname),'[]'::jsonb)
   from pg_constraint c where c.conrelid='public.action_tracker'::regclass and c.conname in ('action_tracker_source_module_check','action_tracker_source_type_check')),
 'rpc',jsonb_build_object('installed',exists(select 1 from rpc),'argnames',(select proargnames from rpc),
   'security_invoker',coalesce((select not prosecdef from rpc),false),
   'authenticated_execute',coalesce((select has_function_privilege('authenticated',oid,'EXECUTE') from rpc),false),
   'anon_execute',coalesce((select has_function_privilege('anon',oid,'EXECUTE') from rpc),false))
) as chemical_sds_atomic_check;
