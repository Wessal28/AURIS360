-- READ ONLY Tools & Equipment actual-schema and preservation inventory.
-- No repair, data rewrite, permission change, reminder invocation or raw business rows.
-- Schema/function definitions are metadata; business rows are returned only as counts/hashes.
-- Use equivalent administrative visibility and timezone for before/after comparison.
with expected_tables(table_name) as(values
 ('tools_register'),('tool_inspections'),('tool_checklist_templates'),('equipment_assurance_profiles'),('equipment_movements'),('equipment_assurance_records'),('equipment_maintenance_events'),('equipment_defects'),('people'),('work_schedule'),('work_schedule_links'),('action_tracker'),('fleet_inspection_edit_audit'),('fleet_service_schedule_audit')
), required_columns as(
 select table_name,unnest(string_to_array(columns,',')) column_name from(values
  ('profiles','id,company_id,role,status,permissions'),
  ('tools_register','id,company_id,ref_number,name,category,brand,model,serial_number,location,status,assigned_to,assigned_to_name,is_vehicle,inspection_frequency,requires_statutory,statutory_type,statutory_body,last_statutory_date,next_statutory_date,distribution_board_reference,notes,created_by,created_at,updated_at'),
  ('tool_inspections','id,company_id,tool_id,inspection_type,inspection_date,inspected_by,inspected_by_name,overall_result,checklist_results,defects_found,actions_taken,next_inspection_date,signed_off,notes,status,archived_at,archived_by,archive_reason,created_by,created_at,updated_at,fleet_edit_revision'),
  ('tool_checklist_templates','id,company_id,category,check_item,sort_order'),
  ('equipment_assurance_profiles','id,company_id,equipment_id,criticality,ownership_type,owner_custodian,intended_use,permitted_environment,capacity_rating,configuration,limitations,assurance_requirements,acceptance_status,acceptance_authority,acceptance_date,review_due,critical_block,block_reason,created_by,created_at,updated_at'),
  ('equipment_movements','id,company_id,equipment_id,movement_type,linked_movement_id,holder_name,holder_reference,custody_type,task_reference,work_package_reference,site_name,location_from,location_to,issued_at,expected_return_at,returned_at,condition_out,condition_in,eligibility_verified,eligibility_evidence_reference,status,defect_noted,evidence_reference,notes,created_by,created_at'),
  ('equipment_assurance_records','id,company_id,equipment_id,record_type,reference,provider,method_standard,scope_range,tolerance,result,performed_date,expiry_date,next_due_date,restrictions,as_found,as_left,out_of_tolerance,impact_review,evidence_reference,validation_status,validated_by,validated_at,release_status,release_authority,release_date,created_by,created_at,updated_at'),
  ('equipment_maintenance_events','id,company_id,equipment_id,reference,maintenance_type,status,problem_description,work_performed,parts_used,technician,requested_date,planned_date,completed_date,post_work_test_reference,release_required,release_status,release_authority,release_date,evidence_reference,cost,notes,created_by,created_at,updated_at,fleet_released_at,service_schedule_override_reason'),
  ('equipment_defects','id,company_id,equipment_id,reference,source,severity,description,reported_by,reported_date,status,quarantine_location,tag_reference,disposition,corrective_action_reference,evidence_reference,verification_result,verified_by,verified_at,release_required,release_authority,release_date,created_by,created_at,updated_at'),
  ('people','id,company_id,first_name,last_name,status'),
  ('work_schedule','id,company_id,status,title,created_at,updated_at'),
  ('work_schedule_links','id,company_id,work_order_id,link_type,record_id,record_ref,created_at'),
  ('action_tracker','id,company_id,source_module,source_type,source_id,source_ref,title,description,responsible,status,created_by,created_at,updated_at'),
  ('fleet_inspection_edit_audit','id,company_id,inspection_id,changed_at,changed_by,before_record,after_record'),
  ('fleet_service_schedule_audit','id,company_id,maintenance_event_id,changed_at,changed_by,reason,previous_schedule,new_schedule')
 ) spec(table_name,columns)
), tables as(
 select e.table_name,c.oid,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text acl,
   exists(select 1 from pg_attribute a where a.attrelid=c.oid and a.attname='updated_at' and a.attnum>0 and not a.attisdropped) has_updated_at
 from expected_tables e left join pg_class c on c.oid=to_regclass('public.'||e.table_name)
), fingerprints as(
 select t.table_name,case when t.relkind in('r','p') then query_to_xml(format($rows$
   select count(*)::bigint row_count,
     md5(coalesce(string_agg(%2$s::text,E'\n' order by to_jsonb(item)->>'id'),'')) ids_updated_at_md5,
     md5(coalesce(string_agg(to_jsonb(item)::text,E'\n' order by to_jsonb(item)->>'id'),'')) full_content_md5
   from public.%1$I item
 $rows$,t.table_name,case when t.has_updated_at then $fields$jsonb_build_array(to_jsonb(item)->'id',to_jsonb(item)->'updated_at')$fields$
   else $fields$jsonb_build_array(to_jsonb(item)->'id')$fields$ end),true,false,'') end details from tables t
), routine_specs(signature,purpose) as(values
 ('public.guard_work_equipment_allocation()','existing store/work-allocation dependency'),
 ('public.guard_work_equipment_reopen()','existing work reopening dependency'),
 ('public.guard_work_equipment_person_assignment()','existing nominal custody dependency'),
 ('public.record_fleet_monthly_check(uuid,uuid,date,text,jsonb,text,text)','protected vehicle-only Fleet RPC'),
 ('public.update_fleet_monthly_check(uuid,uuid,jsonb,date,text,jsonb,text,text)','protected vehicle-only Fleet RPC'),
 ('public.audit_fleet_inspection_edit()','protected Fleet history'),
 ('public.audit_fleet_service_schedule()','protected Fleet history'),
 ('public.guard_fleet_service_release()','protected Fleet vehicle-only release'),
 ('public.guard_fleet_vehicle_reactivation()','protected Fleet vehicle-only activation'),
 ('public.flag_fleet_incident_review()','protected Fleet incident integration'),
 ('public.esg_fuel_assurance_guard()','protected Fleet fuel provenance'),
 ('public.process_equipment_due_reminders(date)','optional existing scheduler; not a repair prerequisite')
), routines as(
 select signature,purpose from routine_specs
 union all
 select p.oid::regprocedure::text,'discovered bound Tools/work validator or data RPC' from pg_proc p
 where p.pronamespace='public'::regnamespace and not exists(select 1 from routine_specs r where to_regprocedure(r.signature)=p.oid)
 and (p.oid in(select tgfoid from pg_trigger where not tgisinternal and tgrelid in(select oid from tables where table_name not in('people','action_tracker')))
   or p.prorettype<>'trigger'::regtype and p.prosrc ~* '(equipment_assurance_profiles|equipment_assurance_records|equipment_movements|equipment_maintenance_events|equipment_defects|tool_inspections|tools_register)' and p.proname !~ '^process_')
), canonical_triggers(table_name,trigger_name) as(values
 ('tool_inspections','fleet_inspection_edit_audit_update'),('equipment_maintenance_events','fleet_service_schedule_audit_update'),
 ('equipment_maintenance_events','fleet_service_release_guard'),('tools_register','fleet_vehicle_reactivation_guard'),
 ('work_schedule_links','guard_work_equipment_allocation'),('work_schedule','guard_work_equipment_reopen'),('tools_register','guard_work_equipment_person_assignment'),
 ('action_tracker','guard_action_closure'),('action_tracker','log_action_closure')
), triggers as(
 select c.relname table_name,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) definition,p.oid::regprocedure::text function_name,
   p.prosecdef,p.proconfig,md5(p.prosrc) body_md5,
   exists(select 1 from canonical_triggers x where x.table_name=c.relname and x.trigger_name=t.tgname) protected_binding
 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_proc p on p.oid=t.tgfoid
 where not t.tgisinternal and c.oid in(select oid from tables)
), policies as(
 select c.relname table_name,p.polname,p.polcmd,p.polpermissive,p.polroles::text roles,
   pg_get_expr(p.polqual,p.polrelid) using_expression,pg_get_expr(p.polwithcheck,p.polrelid) check_expression
 from pg_policy p join pg_class c on c.oid=p.polrelid where c.oid in(select oid from tables)
), helper_signatures(signature) as(values
 ('auth.uid()'),('auth.role()'),('public.auth_company_id()'),('public.is_sephs_admin()'),
 ('public.user_access_allowed(text,text)'),('public.guard_module_user_access()'),
 ('public.guard_action_closure()'),('public.log_action_closure()')
)
select jsonb_build_object(
 'checked_by',current_user,'timezone',current_setting('TimeZone'),
 'tables',(select jsonb_agg(jsonb_build_object('table',t.table_name,'installed',coalesce(t.relkind in('r','p'),false),
   'rls',t.relrowsecurity,'force_rls',t.relforcerowsecurity,'acl',t.acl,
   'authenticated',case when t.oid is not null then jsonb_build_object('select',has_table_privilege('authenticated',t.oid,'SELECT'),
     'insert',has_table_privilege('authenticated',t.oid,'INSERT'),'update',has_table_privilege('authenticated',t.oid,'UPDATE'),'delete',has_table_privilege('authenticated',t.oid,'DELETE')) end,
   'anon',case when t.oid is not null then jsonb_build_object('select',has_table_privilege('anon',t.oid,'SELECT'),
     'insert',has_table_privilege('anon',t.oid,'INSERT'),'update',has_table_privilege('anon',t.oid,'UPDATE'),'delete',has_table_privilege('anon',t.oid,'DELETE')) end,
   'rows',((xpath('/table/row/row_count/text()',f.details))[1]::text)::bigint,
   'fingerprint_fields',case when t.oid is null then array[]::text[] when t.has_updated_at then array['id','updated_at'] else array['id'] end,
   'ids_updated_at_md5',(xpath('/table/row/ids_updated_at_md5/text()',f.details))[1]::text,
   'full_content_md5',(xpath('/table/row/full_content_md5/text()',f.details))[1]::text,
   'content_columns',(select coalesce(jsonb_agg(a.attname order by a.attname),'[]'::jsonb) from pg_attribute a where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped)) order by t.table_name)
   from tables t left join fingerprints f using(table_name)),
 'missing_columns',(select coalesce(jsonb_agg(jsonb_build_object('table',x.table_name,'column',x.column_name) order by x.table_name,x.column_name),'[]'::jsonb)
   from required_columns x where not exists(select 1 from pg_attribute a where a.attrelid=to_regclass('public.'||x.table_name) and a.attname=x.column_name and a.attnum>0 and not a.attisdropped)),
 'columns',(select coalesce(jsonb_agg(jsonb_build_object('table',t.table_name,'column',a.attname,'type',format_type(a.atttypid,a.atttypmod),
   'not_null',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) order by t.table_name,a.attnum),'[]'::jsonb)
   from tables t join pg_attribute a on a.attrelid=t.oid and a.attnum>0 and not a.attisdropped left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum),
 'routines',(select jsonb_agg(jsonb_build_object('signature',r.signature,'purpose',r.purpose,'installed',p.oid is not null,'argnames',p.proargnames,'argument_defaults',p.pronargdefaults,
   'return_type',format_type(p.prorettype,null),'returns_set',p.proretset,'security_definer',p.prosecdef,'settings',p.proconfig,
   'body_md5',md5(p.prosrc),'normalized_body_md5',md5(regexp_replace(p.prosrc,'\s+','','g')),
   'authenticated_execute',case when p.oid is not null then has_function_privilege('authenticated',p.oid,'EXECUTE') end,
   'anon_execute',case when p.oid is not null then has_function_privilege('anon',p.oid,'EXECUTE') end,
   'owner',p.proowner::regrole::text,'acl',p.proacl::text,'definition',pg_get_functiondef(p.oid)) order by r.signature)
   from routines r left join pg_proc p on p.oid=to_regprocedure(r.signature)),
 'helpers',(select jsonb_agg(jsonb_build_object('signature',h.signature,'installed',p.oid is not null,
   'argnames',p.proargnames,'return_type',format_type(p.prorettype,null),'security_definer',p.prosecdef,'settings',p.proconfig,
   'body_md5',md5(p.prosrc),'acl',p.proacl::text,'definition',pg_get_functiondef(p.oid)) order by h.signature)
   from helper_signatures h left join pg_proc p on p.oid=to_regprocedure(h.signature)),
 'triggers',(select coalesce(jsonb_agg(to_jsonb(t) order by table_name,tgname),'[]'::jsonb) from triggers t),
 'protected_guard_md5',(select md5(coalesce(string_agg(to_jsonb(t)::text,E'\n' order by table_name,tgname),'')) from triggers t where protected_binding),
 'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by table_name,polname),'[]'::jsonb) from policies p),
 'policy_md5',(select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by table_name,polname),'')) from policies p),
 'table_acl_md5',(select md5(coalesce(string_agg(jsonb_build_array(table_name,acl)::text,E'\n' order by table_name),'')) from tables),
 'constraints',(select coalesce(jsonb_agg(jsonb_build_object('table',c.conrelid::regclass::text,'name',c.conname,'type',c.contype,
   'validated',c.convalidated,'deferrable',c.condeferrable,'definition',pg_get_constraintdef(c.oid)) order by c.conrelid::regclass::text,c.conname),'[]'::jsonb)
   from pg_constraint c where c.conrelid in(select oid from tables)),
 'indexes',(select coalesce(jsonb_agg(jsonb_build_object('table',tablename,'name',indexname,'definition',indexdef) order by tablename,indexname),'[]'::jsonb)
   from pg_indexes where schemaname='public' and tablename in(select table_name from expected_tables)),
 'source_checks',(select coalesce(jsonb_agg(jsonb_build_object('name',c.conname,'validated',c.convalidated,'definition',pg_get_constraintdef(c.oid)) order by c.conname),'[]'::jsonb)
   from pg_constraint c where c.conrelid=to_regclass('public.action_tracker') and c.contype='c' and c.conname in('action_tracker_source_module_check','action_tracker_source_type_check')),
 'inspection_storage_shapes',(select case when exists(select 1 from pg_attribute where attrelid=to_regclass('public.tool_inspections') and attname='checklist_results' and attnum>0 and not attisdropped) then
  ((xpath('/table/row/summary/text()',query_to_xml($inspection_shapes$
   with source as(select checklist_results from public.tool_inspections),items as(
    select item from source cross join lateral jsonb_array_elements(case when jsonb_typeof(checklist_results)='array' then checklist_results else '[]'::jsonb end) item
   ) select jsonb_build_object(
    'rows',(select count(*) from source),'null_checklist_rows',(select count(*) from source where checklist_results is null or jsonb_typeof(checklist_results)='null'),
    'array_rows',(select count(*) from source where jsonb_typeof(checklist_results)='array'),'other_json_shape_rows',(select count(*) from source where jsonb_typeof(checklist_results) not in('array','null')),
    'explicit_na_items',count(*) filter(where jsonb_typeof(item)='object' and item->>'result'='na'),
    'ok_items',count(*) filter(where jsonb_typeof(item)='object' and item->>'result'='ok'),
    'fail_items',count(*) filter(where jsonb_typeof(item)='object' and item->>'result'='fail'),
    'unanswered_items',count(*) filter(where jsonb_typeof(item)='object' and coalesce(btrim(item->>'result'),'')=''),
    'unrecognised_or_nonobject_items',count(*) filter(where jsonb_typeof(item) is distinct from 'object' or coalesce(btrim(item->>'result'),'')<>'' and item->>'result' not in('ok','fail','na'))
   ) summary from items
  $inspection_shapes$,true,false,'')))[1]::text)::jsonb end),
 'permission_dependencies',jsonb_build_object('profiles',jsonb_build_object(
  'installed',to_regclass('public.profiles') is not null,
  'rls',(select relrowsecurity from pg_class where oid=to_regclass('public.profiles')),
  'acl',(select relacl::text from pg_class where oid=to_regclass('public.profiles')),
  'authenticated_select',case when to_regclass('public.profiles') is not null then has_table_privilege('authenticated','public.profiles','SELECT') end,
  'columns',(select jsonb_agg(jsonb_build_object('column',a.attname,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull) order by a.attnum)
    from pg_attribute a where a.attrelid=to_regclass('public.profiles') and a.attnum>0 and not a.attisdropped and a.attname in('id','company_id','role','status','permissions')))),
 'optional_columns',(select jsonb_agg(jsonb_build_object('table',x.table_name,'column',x.column_name,'installed',a.attnum is not null,'type',format_type(a.atttypid,a.atttypmod)) order by x.table_name,x.column_name)
   from(values('tools_register','vehicle_type'),('fuel_consumption','odometer'),('fuel_consumption','meter_reading_start'),('fuel_consumption','meter_reading_end')) x(table_name,column_name)
   left join pg_attribute a on a.attrelid=to_regclass('public.'||x.table_name) and a.attname=x.column_name and a.attnum>0 and not a.attisdropped)
 ) as tools_equipment_review_prerequisite_inventory;
