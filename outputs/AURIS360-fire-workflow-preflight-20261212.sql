-- READ ONLY supplemental Fire workflow metadata/preservation inventory.
-- Complements the frozen FC-01 successor query; no business contents or IDs are returned.
-- Counts/fingerprints require equivalent administrative visibility/timezone and a stable interval.
with expected_tables(table_name) as (values ('fire_equipment_services'),('fire_inspection_findings'),('action_tracker')),
 expected_columns(table_name,column_name,type_name) as (values
 ('fire_equipment_services','id','uuid'),('fire_equipment_services','company_id','uuid'),('fire_equipment_services','equipment_id','uuid'),
 ('fire_equipment_services','service_date','date'),('fire_equipment_services','next_due_date','date'),
 ('fire_equipment_services','performed_by','text'),('fire_equipment_services','result','text'),
 ('fire_equipment_services','notes','text'),('fire_equipment_services','recorded_by','uuid'),('fire_equipment_services','created_at','timestamptz'),
 ('fire_inspection_findings','id','uuid'),('fire_inspection_findings','company_id','uuid'),('fire_inspection_findings','inspection_id','uuid'),
 ('fire_inspection_findings','finding','text'),('fire_inspection_findings','severity','text'),('fire_inspection_findings','action_required','text'),
 ('fire_inspection_findings','responsible_person','text'),('fire_inspection_findings','due_date','date'),
 ('fire_inspection_findings','status','text'),('fire_inspection_findings','action_id','uuid'),('fire_inspection_findings','created_at','timestamptz')
), tables as (
 select e.table_name,c.oid,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text acl,
   exists(select 1 from pg_attribute a where a.attrelid=c.oid and a.attname='updated_at' and a.attnum>0 and not a.attisdropped) has_updated_at
 from expected_tables e left join pg_class c on c.oid=to_regclass('public.'||e.table_name)
), fingerprints as (
 select t.table_name,case when t.relkind in ('r','p') then query_to_xml(format($rows$
   select count(*)::bigint row_count,md5(coalesce(string_agg(%2$s::text,E'\n' order by to_jsonb(item)->>'id'),'')) ids_updated_at_md5
   from public.%1$I item
 $rows$,t.table_name,case when t.has_updated_at then $fields$jsonb_build_array(to_jsonb(item)->'id',to_jsonb(item)->'updated_at')$fields$
   else $fields$jsonb_build_array(to_jsonb(item)->'id')$fields$ end),true,false,'') end details
 from tables t
), routines(signature) as (values
 ('public.record_fire_equipment_service(uuid,uuid,date,date,text,text,text)'),
 ('public.fire_finding_action()'),('public.process_fire_due_reminders(date)'),
 ('public.guard_action_closure()'),('public.log_action_closure()')
), policies as (
 select c.relname table_name,p.polname,p.polcmd,p.polpermissive,p.polroles::text roles,
   pg_get_expr(p.polqual,p.polrelid) using_expression,pg_get_expr(p.polwithcheck,p.polrelid) check_expression
 from pg_policy p join pg_class c on c.oid=p.polrelid where c.oid in(select oid from tables)
), triggers as (
 select c.relname table_name,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) definition,p.oid::regprocedure::text function_name,
   p.prosecdef,p.proconfig,md5(p.prosrc) body_md5
 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_proc p on p.oid=t.tgfoid
 where not t.tgisinternal and c.oid in(select oid from tables)
)
select jsonb_build_object(
 'checked_by',current_user,'timezone',current_setting('TimeZone'),
 'tables',(select jsonb_agg(jsonb_build_object('table',t.table_name,'installed',coalesce(t.relkind in ('r','p'),false),
   'rls',t.relrowsecurity,'force_rls',t.relforcerowsecurity,'acl',t.acl,
   'authenticated',case when t.oid is not null then jsonb_build_object(
     'select',has_table_privilege('authenticated',t.oid,'SELECT'),'insert',has_table_privilege('authenticated',t.oid,'INSERT'),
     'update',has_table_privilege('authenticated',t.oid,'UPDATE'),'delete',has_table_privilege('authenticated',t.oid,'DELETE')) end,
   'anon_select',case when t.oid is not null then has_table_privilege('anon',t.oid,'SELECT') end,
   'rows',((xpath('/table/row/row_count/text()',f.details))[1]::text)::bigint,
   'fingerprint_fields',case when t.has_updated_at then array['id','updated_at'] else array['id'] end,
   'ids_updated_at_md5',(xpath('/table/row/ids_updated_at_md5/text()',f.details))[1]::text) order by t.table_name)
   from tables t left join fingerprints f using(table_name)),
 'column_gaps',(select coalesce(jsonb_agg(jsonb_build_object('table',x.table_name,'column',x.column_name,
   'expected_type',x.type_name,'actual_type',format_type(a.atttypid,a.atttypmod)) order by x.table_name,x.column_name),'[]'::jsonb)
   from expected_columns x left join pg_attribute a on a.attrelid=to_regclass('public.'||x.table_name)
     and a.attname=x.column_name and a.attnum>0 and not a.attisdropped
   where a.attnum is null or a.atttypid is distinct from to_regtype(x.type_name)::oid),
 'routines',(select jsonb_agg(jsonb_build_object('signature',r.signature,'installed',p.oid is not null,
   'argnames',p.proargnames,'security_definer',p.prosecdef,'settings',p.proconfig,
   'normalized_body_md5',md5(regexp_replace(p.prosrc,'\s+','','g')),
   'authenticated_execute',case when p.oid is not null then has_function_privilege('authenticated',p.oid,'EXECUTE') end,
   'anon_execute',case when p.oid is not null then has_function_privilege('anon',p.oid,'EXECUTE') end,
   'service_role_execute',case when p.oid is not null then has_function_privilege('service_role',p.oid,'EXECUTE') end,
   'acl',p.proacl::text,'definition',case when r.signature like 'public.%fire%' then pg_get_functiondef(p.oid) end) order by r.signature)
   from routines r left join pg_proc p on p.oid=to_regprocedure(r.signature)),
 'inspection_result_default',(select pg_get_expr(d.adbin,d.adrelid) from pg_attribute a left join pg_attrdef d
   on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=to_regclass('public.fire_inspections')
   and a.attname='overall_result' and a.attnum>0 and not a.attisdropped),
 'workflow_constraints',(select coalesce(jsonb_agg(jsonb_build_object('table',c.conrelid::regclass::text,'name',c.conname,
   'validated',c.convalidated,'definition',pg_get_constraintdef(c.oid),'delete_action',c.confdeltype)
   order by c.conrelid::regclass::text,c.conname),'[]'::jsonb) from pg_constraint c where
   (c.conrelid in(to_regclass('public.fire_equipment_services'),to_regclass('public.fire_inspection_findings')) and c.contype in ('c','f'))
   or (c.conrelid=to_regclass('public.fire_inspections') and c.conname='fire_inspection_closed_result_check')),
 'triggers',(select coalesce(jsonb_agg(to_jsonb(t) order by table_name,tgname),'[]'::jsonb) from triggers t),
 'preexisting_guard_md5',(select md5(coalesce(string_agg(to_jsonb(t)::text,E'\n' order by table_name,tgname),''))
   from triggers t where not (table_name='fire_inspection_findings' and tgname='fire_finding_action')),
 'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by table_name,polname),'[]'::jsonb) from policies p),
 'policy_md5',(select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by table_name,polname),'')) from policies p),
 'table_acl_md5',(select md5(coalesce(string_agg(jsonb_build_array(table_name,acl)::text,E'\n' order by table_name),'')) from tables)
) as fire_workflow_prerequisite_inventory;
