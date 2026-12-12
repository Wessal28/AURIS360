-- READ ONLY Fleet enriched preservation inventory. Original dedd9 preflight is unchanged.
-- Compare captured_old_columns_md5 using the matching environment; arrays are frozen from actual live receipts.
-- Schema/function definitions are metadata; business rows are returned only as counts/hashes.
-- Use equivalent administrative visibility and timezone for before/after comparison.
with expected_tables(table_name) as(values
 ('tools_register'),('tool_inspections'),('equipment_defects'),('equipment_maintenance_events'),
 ('fleet_service_schedule_audit'),('fleet_inspection_edit_audit'),('fuel_consumption'),('events'),('action_tracker')
), required_columns as(
 select table_name,unnest(string_to_array(columns,',')) column_name from(values
  ('profiles','id,company_id,role,status,permissions'),
  ('tools_register','id,company_id,is_vehicle,category,name,registration_number,ref_number,assigned_to,assigned_to_name,location,inspection_frequency,status,created_at,updated_at'),
  ('tool_inspections','id,company_id,tool_id,inspection_date,inspection_type,inspected_by,inspected_by_name,overall_result,checklist_results,defects_found,actions_taken,next_inspection_date,signed_off,notes,created_by,created_at,updated_at,status,fleet_edit_revision'),
  ('equipment_defects','id,company_id,equipment_id,reference,source,severity,description,reported_by,reported_date,status,quarantine_location,release_required,corrective_action_reference,verification_result,verified_by,verified_at,created_by,created_at,updated_at'),
  ('equipment_maintenance_events','id,company_id,equipment_id,reference,maintenance_type,status,problem_description,work_performed,planned_date,completed_date,technician,cost,evidence_reference,release_required,release_status,post_work_test_reference,release_authority,release_date,external_job_number,service_interval_days,service_interval_km,service_interval_hours,completed_meter,next_due_date,next_due_meter,service_schedule_override_reason,fleet_released_at,notes,created_by,created_at,updated_at'),
  ('fleet_service_schedule_audit','id,company_id,maintenance_event_id,changed_at,changed_by,reason,previous_schedule,new_schedule'),
  ('fleet_inspection_edit_audit','id,company_id,inspection_id,changed_at,changed_by,before_record,after_record'),
  ('fuel_consumption','id,company_id,record_date,fuel_type,quantity,unit,vehicle_equipment,equipment_id,carbon_kg,factor_value,factor_unit,factor_source,factor_version,factor_source_url,factor_scope,factor_confirmed,document_reference'),
  ('events','id,company_id,event_ref,event_type,vehicle_reg,event_date,created_at,created_by'),
  ('action_tracker','id,company_id,source_module,source_type,source_id,source_ref,title,description,responsible,target_date,priority,status,created_by')
 ) spec(table_name,columns)
), captured_columns(environment,table_name,columns) as(values
 ('staging','action_tracker',array['action_no','action_ref','action_type','actual_cost','area_id','area_name_snapshot','assigned_by','assigned_date','assigned_to_id','assigned_to_name','assignee_organization_snapshot','assignee_role_snapshot','closure_approved_by','closure_approved_date','closure_checklist','closure_notes','closure_rejected_reason','comments','company_id','completed_date','completion_date','created_at','created_by','date_extended','department','description','due_date','effectiveness_rating','escalated','escalated_at','escalated_to','escalation_level','escalation_reason','estimated_cost','evidence','extension_reason','id','instructions','location','meeting_recommendation_key','priority','progress_notes','progress_pct','recurrence_prevented','related_id','requires_closure_approval','requires_verification','responsible','root_cause','site_id','site_name_snapshot','source_id','source_module','source_ref','source_type','start_date','status','target_date','target_date_original','title','updated_at','verification_method','verification_notes','verification_status','verified_by','verified_date']::text[]),
 ('staging','equipment_defects',array['company_id','corrective_action_reference','created_at','created_by','description','disposition','equipment_id','evidence_reference','id','quarantine_location','reference','release_authority','release_date','release_required','reported_by','reported_date','severity','source','status','tag_reference','updated_at','verification_result','verified_at','verified_by']::text[]),
 ('staging','equipment_maintenance_events',array['company_id','completed_date','cost','created_at','created_by','equipment_id','evidence_reference','id','maintenance_type','notes','parts_used','planned_date','post_work_test_reference','problem_description','reference','release_authority','release_date','release_required','release_status','requested_date','status','technician','updated_at','work_performed']::text[]),
 ('staging','events',array['action_due_date','area_id','area_name_snapshot','assigned_to','assigned_to_id','assigned_to_name','body_part','closed_date','company_id','confidentiality','corrective_action','created_at','created_by','damage_estimate','department','description','due_date','emergency_gate','environmental_media','estimated_time','event_date','event_datetime','event_ref','event_time','event_type','gps_address','id','idempotency_key','immediate_action','immediate_danger','incident_number','incident_subtype','injured_person','injury_type','investigation_id','investigation_level','investigation_ref','investigation_required','lat','lifecycle_version','likelihood','lng','location','lost_time_days','notification_deadline','person_id','person_involved','potential_severity','property_owner','quantity_released','regulator_notified','regulator_ref','regulatory_required','reported_by','reported_by_id','reported_by_name','reporter_mode','restricted_work_days','root_cause','severity','site_id','site_name_snapshot','status','submitted_at','target_closure_date','title','treatment','triage_status','updated_at','vehicle_reg','witnesses','work_activity']::text[]),
 ('staging','fleet_inspection_edit_audit',array[]::text[]),
 ('staging','fleet_service_schedule_audit',array[]::text[]),
 ('staging','fuel_consumption',array['carbon_kg','company_id','cost','created_at','created_by','currency','department','fuel_type','id','meter_reading_end','meter_reading_start','notes','purpose','quantity','record_date','unit','vehicle_equipment']::text[]),
 ('staging','tool_inspections',array['actions_taken','archive_reason','archived_at','archived_by','archived_by_name','checklist_results','company_id','created_at','created_by','defects_found','id','inspected_by','inspected_by_name','inspection_date','inspection_type','next_inspection_date','notes','overall_result','signed_off','status','tool_id','updated_at']::text[]),
 ('staging','tools_register',array['assigned_to','assigned_to_name','brand','category','company_id','created_at','created_by','description','id','inspection_frequency','is_vehicle','last_statutory_date','location','model','name','next_statutory_date','notes','purchase_date','ref_number','registration_number','requires_statutory','serial_number','status','statutory_body','statutory_type','updated_at']::text[]),
 ('production','action_tracker',array['action_no','action_ref','action_type','actual_cost','area_id','area_name_snapshot','assigned_by','assigned_date','assigned_to_id','assigned_to_name','assignee_organization_snapshot','assignee_role_snapshot','closure_approved_by','closure_approved_date','closure_checklist','closure_notes','closure_rejected_reason','comments','company_id','completed_date','completion_date','created_at','created_by','date_extended','department','description','due_date','effectiveness_rating','escalated','escalated_at','escalated_to','escalation_level','escalation_reason','estimated_cost','evidence','extension_reason','id','instructions','location','meeting_recommendation_key','priority','progress_notes','progress_pct','recurrence_prevented','related_id','requires_closure_approval','requires_verification','responsible','root_cause','site_id','site_name_snapshot','source_id','source_module','source_ref','source_type','start_date','status','target_date','target_date_original','title','updated_at','verification_method','verification_notes','verification_status','verified_by','verified_date']::text[]),
 ('production','equipment_defects',array['company_id','corrective_action_reference','created_at','created_by','description','disposition','equipment_id','evidence_reference','id','quarantine_location','reference','release_authority','release_date','release_required','reported_by','reported_date','severity','source','status','tag_reference','updated_at','verification_result','verified_at','verified_by']::text[]),
 ('production','equipment_maintenance_events',array['company_id','completed_date','cost','created_at','created_by','equipment_id','evidence_reference','id','maintenance_type','notes','parts_used','planned_date','post_work_test_reference','problem_description','reference','release_authority','release_date','release_required','release_status','requested_date','status','technician','updated_at','work_performed']::text[]),
 ('production','events',array['action_due_date','area_id','area_name_snapshot','assigned_to','assigned_to_id','assigned_to_name','body_part','closed_date','company_id','confidentiality','corrective_action','created_at','created_by','damage_estimate','department','description','due_date','emergency_gate','environmental_media','estimated_time','event_date','event_datetime','event_ref','event_time','event_type','gps_address','id','idempotency_key','immediate_action','immediate_danger','incident_number','incident_subtype','injured_person','injury_type','investigation_id','investigation_level','investigation_ref','investigation_required','lat','lifecycle_version','likelihood','lng','location','lost_time_days','notification_deadline','person_id','person_involved','potential_severity','property_owner','quantity_released','regulator_notified','regulator_ref','regulatory_required','reported_by','reported_by_id','reported_by_name','reporter_mode','restricted_work_days','root_cause','severity','site_id','site_name_snapshot','status','submitted_at','target_closure_date','title','treatment','triage_status','updated_at','vehicle_reg','witnesses','work_activity']::text[]),
 ('production','fleet_inspection_edit_audit',array['after_record','before_record','changed_at','changed_by','company_id','id','inspection_id']::text[]),
 ('production','fleet_service_schedule_audit',array[]::text[]),
 ('production','fuel_consumption',array['carbon_kg','company_id','cost','created_at','created_by','currency','department','fuel_type','id','meter_reading_end','meter_reading_start','notes','purpose','quantity','record_date','unit','vehicle_equipment']::text[]),
 ('production','tool_inspections',array['actions_taken','archive_reason','archived_at','archived_by','archived_by_name','checklist_results','company_id','created_at','created_by','defects_found','fleet_edit_revision','id','inspected_by','inspected_by_name','inspection_date','inspection_type','next_inspection_date','notes','overall_result','signed_off','status','tool_id','updated_at']::text[]),
 ('production','tools_register',array['assigned_to','assigned_to_name','brand','category','company_id','created_at','created_by','description','id','inspection_frequency','is_vehicle','last_statutory_date','location','model','name','next_statutory_date','notes','purchase_date','ref_number','registration_number','requires_statutory','serial_number','status','statutory_body','statutory_type','updated_at']::text[])
), tables as(
 select e.table_name,c.oid,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text acl,
   exists(select 1 from pg_attribute a where a.attrelid=c.oid and a.attname='updated_at' and a.attnum>0 and not a.attisdropped) has_updated_at
 from expected_tables e left join pg_class c on c.oid=to_regclass('public.'||e.table_name)
), fingerprints as(
 select t.table_name,case when t.relkind in('r','p') then query_to_xml(format($rows$
   select count(*)::bigint row_count,
     md5(coalesce(string_agg(%2$s::text,E'\n' order by to_jsonb(item)->>'id'),'')) ids_updated_at_md5,
     md5(coalesce(string_agg(to_jsonb(item)::text,E'\n' order by to_jsonb(item)->>'id'),'')) full_content_md5,
     md5(coalesce(string_agg((select jsonb_object_agg(k,v) from jsonb_each(to_jsonb(item)) e(k,v) where k=any(%3$L::text[]))::text,E'\n' order by to_jsonb(item)->>'id'),'')) staging_old_columns_md5,
     md5(coalesce(string_agg((select jsonb_object_agg(k,v) from jsonb_each(to_jsonb(item)) e(k,v) where k=any(%4$L::text[]))::text,E'\n' order by to_jsonb(item)->>'id'),'')) production_old_columns_md5
   from public.%1$I item
 $rows$,t.table_name,case when t.has_updated_at then $fields$jsonb_build_array(to_jsonb(item)->'id',to_jsonb(item)->'updated_at')$fields$
   else $fields$jsonb_build_array(to_jsonb(item)->'id')$fields$ end,(select columns from captured_columns where environment='staging' and table_name=t.table_name),(select columns from captured_columns where environment='production' and table_name=t.table_name)),true,false,'') end details from tables t
), routines(signature) as(values
 ('public.record_fleet_monthly_check(uuid,uuid,date,text,jsonb,text,text)'),
 ('public.update_fleet_monthly_check(uuid,uuid,jsonb,date,text,jsonb,text,text)'),
 ('public.audit_fleet_inspection_edit()'),('public.audit_fleet_service_schedule()'),
 ('public.guard_fleet_service_release()'),('public.guard_fleet_vehicle_reactivation()'),
 ('public.flag_fleet_incident_review()'),('public.esg_fuel_assurance_guard()')
), canonical_triggers(table_name,trigger_name) as(values
 ('tool_inspections','fleet_inspection_edit_audit_update'),
 ('equipment_maintenance_events','fleet_service_schedule_audit_update'),
 ('equipment_maintenance_events','fleet_service_release_guard'),
 ('tools_register','fleet_vehicle_reactivation_guard'),('events','fleet_incident_review_task'),('fuel_consumption','esg_fuel_assurance_guard')
), triggers as(
 select c.relname table_name,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) definition,p.oid::regprocedure::text function_name,
   p.prosecdef,p.proconfig,md5(p.prosrc) body_md5,
   exists(select 1 from canonical_triggers x where x.table_name=c.relname and x.trigger_name=t.tgname) canonical_binding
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
   'captured_old_columns_md5',jsonb_build_object('staging',(xpath('/table/row/staging_old_columns_md5/text()',f.details))[1]::text,'production',(xpath('/table/row/production_old_columns_md5/text()',f.details))[1]::text),
   'captured_old_columns',(select jsonb_object_agg(environment,to_jsonb(columns)) from captured_columns where table_name=t.table_name),
   'content_columns',(select coalesce(jsonb_agg(a.attname order by a.attname),'[]'::jsonb) from pg_attribute a where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped)) order by t.table_name)
   from tables t left join fingerprints f using(table_name)),
 'missing_columns',(select coalesce(jsonb_agg(jsonb_build_object('table',x.table_name,'column',x.column_name) order by x.table_name,x.column_name),'[]'::jsonb)
   from required_columns x where not exists(select 1 from pg_attribute a where a.attrelid=to_regclass('public.'||x.table_name) and a.attname=x.column_name and a.attnum>0 and not a.attisdropped)),
 'columns',(select coalesce(jsonb_agg(jsonb_build_object('table',t.table_name,'column',a.attname,'type',format_type(a.atttypid,a.atttypmod),
   'not_null',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) order by t.table_name,a.attnum),'[]'::jsonb)
   from tables t join pg_attribute a on a.attrelid=t.oid and a.attnum>0 and not a.attisdropped left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum),
 'routines',(select jsonb_agg(jsonb_build_object('signature',r.signature,'installed',p.oid is not null,'argnames',p.proargnames,'argument_defaults',p.pronargdefaults,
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
 'preexisting_guard_md5',(select md5(coalesce(string_agg(to_jsonb(t)::text,E'\n' order by table_name,tgname),'')) from triggers t where not canonical_binding),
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
 'optional_columns',(select jsonb_agg(jsonb_build_object('table',x.table_name,'column',x.column_name,'installed',a.attnum is not null,'type',format_type(a.atttypid,a.atttypmod)) order by x.table_name,x.column_name)
   from(values('tools_register','vehicle_type'),('fuel_consumption','odometer'),('fuel_consumption','meter_reading_start'),('fuel_consumption','meter_reading_end')) x(table_name,column_name)
   left join pg_attribute a on a.attrelid=to_regclass('public.'||x.table_name) and a.attname=x.column_name and a.attnum>0 and not a.attisdropped)
) as fleet_review_prerequisite_inventory;
