-- READ ONLY compact Audits prerequisite/preservation inventory. Original5564 is unchanged.
-- Notification history uses count/ordered PK+time hashes only; no payload serialization/expansion.
-- One SELECT; no producer/worker/RPC is invoked, no schema or record is changed.
-- Only metadata, aggregate counts and digests are returned. Scheduler commands
-- and business values (including recipients/evidence/checklists) are not returned.
with expected_tables(name) as(values
 ('inspections'),('inspection_items'),('inspection_actions'),('audit_findings'),
 ('checklist_templates'),('prestart_inspections'),('inspection_reviewer_grants'),
 ('inspection_escalation_policy'),('action_tracker'),('notification_settings'),
 ('notification_queue'),('notification_events'),('user_notifications')
), tables as(
 select x.name,c.oid,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text acl,
  coalesce((select array_agg(a.attname::text order by key.ordinality) from pg_constraint pk
   cross join lateral unnest(pk.conkey) with ordinality key(attnum,ordinality)
   join pg_attribute a on a.attrelid=pk.conrelid and a.attnum=key.attnum
   where pk.conrelid=c.oid and pk.contype='p'),array[]::text[]) key_fields,
  exists(select 1 from pg_attribute where attrelid=c.oid and attname='updated_at' and attnum>0 and not attisdropped) has_updated_at
 from expected_tables x left join pg_class c on c.oid=to_regclass('public.'||x.name)
), fingerprints as(
 select t.name,case when t.oid is not null then query_to_xml(format(case when t.name in('notification_queue','notification_events','user_notifications') then $history_identity_hash$
  select count(*)::bigint row_count,
   md5(coalesce(string_agg(%4$s::text,E'\n' order by %5$s::text),'')) ids_updated_at_md5,
   null::text full_content_md5,null::jsonb column_value_md5
  from public.%1$I item
 $history_identity_hash$ else $count_and_hash$
  with source as(select to_jsonb(item) record from public.%1$I item),
  ordered as(select record,coalesce((select jsonb_object_agg(k,v) from jsonb_each(record) fields(k,v) where k=any(%2$L::text[]))::text,record::text) identity_order from source)
  select count(*)::bigint row_count,
   md5(coalesce(string_agg((select jsonb_object_agg(k,v) from jsonb_each(record) fields(k,v) where k=any(%3$L::text[]))::text,E'\n' order by identity_order),'')) ids_updated_at_md5,
   md5(coalesce(string_agg(record::text,E'\n' order by identity_order),'')) full_content_md5,
   (select coalesce(jsonb_object_agg(key,field_hash),'{}'::jsonb) from(
     select key,md5(string_agg(value::text,E'\n' order by identity_order)) field_hash
     from ordered cross join lateral jsonb_each(record) values_by_field(key,value)
     group by key) hashes) column_value_md5
  from ordered
 $count_and_hash$ end,t.name,t.key_fields,t.key_fields||case when t.has_updated_at then array['updated_at'] else array[]::text[] end,
  (select 'jsonb_build_object('||string_agg(format('%L,item.%I',field,field),',' order by position)||')' from unnest(t.key_fields||case when t.has_updated_at then array['updated_at'] else array[]::text[] end) with ordinality fields(field,position)),
  (select 'jsonb_build_object('||string_agg(format('%L,item.%I',field,field),',' order by position)||')' from unnest(t.key_fields) with ordinality fields(field,position))),true,false,'') end details from tables t
), required_columns(table_name,names) as(values
 ('inspections','id,company_id,inspection_type,site,inspection_date,reference_no,status,items,created_by,created_at,updated_at,equipment_asset_id,recurrence_interval,reminder_days,recurrence_origin_id,next_due_date,review_status,reviewer_profile_id,reviewed_by_profile_id,submitted_at,reviewed_at,review_notes,sign_reviewer,sign_reviewer_date,reviewed_by,reviewed_date,activity,location,inspection_time,prestart_signed_at'),
 ('audit_findings','id,company_id,inspection_id,finding_ref,finding_type,status,description,evidence,corrective_action,linked_action_id,verification_evidence,verified_by,closed_date,created_at,updated_at'),
 ('inspection_reviewer_grants','company_id,profile_id,enabled,granted_by,updated_at'),
 ('inspection_escalation_policy','company_id,enabled,due_soon_days,level_1_overdue_days,level_2_overdue_days,level_3_overdue_days,updated_at'),
 ('notification_queue','id,company_id,recipient_profile_id,type,status,channel,priority,related_id,related_table,related_module,related_ref,record_url,metadata,idempotency_key,next_attempt_at')
), routine_specs(signature,purpose) as(values
 ('public.assign_inspection_reference()','company/date/type reference assignment'),
 ('public.guard_inspection_review()','direct-write review boundary'),
 ('public.list_inspection_reviewers(uuid)','reviewer list RPC'),
 ('public.set_inspection_reviewer_grant(uuid,boolean)','reviewer designation RPC'),
 ('public.reassign_inspection_reviewer(uuid,uuid)','pending reviewer reassignment RPC'),
 ('public.submit_inspection_for_review(uuid,uuid)','submission RPC'),
 ('public.decide_inspection_review(uuid,text,text)','independent decision RPC'),
 ('public.prepare_next_recurring_inspection()','approved recurrence creation'),
 ('public.inspection_action_awaiting_verification()','independent finding verification state'),
 ('public.process_inspection_due_reminders(date,integer)','service-only queue producer; never executed'),
 ('public.guard_inspection_section_access()','existing inspection section access'),
 ('public.notification_best_email(text[])','existing recipient helper'),
 ('public.notification_html_escape(text)','existing rendering helper')
), routines as(
 select * from routine_specs
 union all
 select p.oid::regprocedure::text,'discovered bound or audit-specific helper' from pg_proc p
 where p.pronamespace='public'::regnamespace and p.prokind='f'
  and not exists(select 1 from routine_specs r where to_regprocedure(r.signature)=p.oid)
  and(p.oid in(select tgfoid from pg_trigger where not tgisinternal and tgrelid in(select oid from tables))
   or p.prosrc~* '(inspection_escalation_policy|inspection_reviewer_grants|public[.]audit_findings)')
), triggers as(
 select c.relname table_name,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) definition,
  p.oid::regprocedure::text function_name,md5(p.prosrc) body_md5,p.prosecdef,p.proconfig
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
 'api_schema_setting',current_setting('pgrst.db_schemas',true),
 'public_schema_usage',jsonb_build_object('authenticated',has_schema_privilege('authenticated','public','USAGE'),'anon',has_schema_privilege('anon','public','USAGE')),
 'tables',(select jsonb_agg(jsonb_build_object('table',t.name,'installed',coalesce(t.relkind in('r','p'),false),
  'rls',t.relrowsecurity,'force_rls',t.relforcerowsecurity,'acl',t.acl,
  'authenticated',case when t.oid is not null then jsonb_build_object('select',has_table_privilege('authenticated',t.oid,'SELECT'),'insert',has_table_privilege('authenticated',t.oid,'INSERT'),'update',has_table_privilege('authenticated',t.oid,'UPDATE'),'delete',has_table_privilege('authenticated',t.oid,'DELETE')) end,
  'anon',case when t.oid is not null then jsonb_build_object('select',has_table_privilege('anon',t.oid,'SELECT'),'insert',has_table_privilege('anon',t.oid,'INSERT'),'update',has_table_privilege('anon',t.oid,'UPDATE'),'delete',has_table_privilege('anon',t.oid,'DELETE')) end,
  'rows',((xpath('/table/row/row_count/text()',f.details))[1]::text)::bigint,
  'fingerprint_scope',case when t.name in('notification_queue','notification_events','user_notifications') then 'identity_time_only_volatile' else 'all_columns' end,
  'identity_columns',t.key_fields||case when t.has_updated_at then array['updated_at'] else array[]::text[] end,
  'ids_updated_at_md5',(xpath('/table/row/ids_updated_at_md5/text()',f.details))[1]::text,
  'full_content_md5',(xpath('/table/row/full_content_md5/text()',f.details))[1]::text,
  'column_value_md5',((xpath('/table/row/column_value_md5/text()',f.details))[1]::text)::jsonb,
  'content_columns',(select coalesce(jsonb_agg(a.attname order by a.attname),'[]'::jsonb) from pg_attribute a where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped)) order by t.name)
  from tables t left join fingerprints f using(name)),
 'missing_columns',(select coalesce(jsonb_agg(jsonb_build_object('table',x.table_name,'column',required.column_name) order by x.table_name,required.column_name),'[]'::jsonb)
  from required_columns x cross join lateral unnest(string_to_array(x.names,',')) required(column_name)
  where not exists(select 1 from pg_attribute a where a.attrelid=to_regclass('public.'||x.table_name) and a.attname=required.column_name and a.attnum>0 and not a.attisdropped)),
 'columns',(select coalesce(jsonb_agg(jsonb_build_object('table',t.name,'column',a.attname,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) order by t.name,a.attnum),'[]'::jsonb)
  from tables t join pg_attribute a on a.attrelid=t.oid and a.attnum>0 and not a.attisdropped left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum),
 'routines',(select jsonb_agg(jsonb_build_object('signature',r.signature,'purpose',r.purpose,'installed',p.oid is not null,'argnames',p.proargnames,'argument_defaults',p.pronargdefaults,'return_type',format_type(p.prorettype,null),'returns_set',p.proretset,
  'security_definer',p.prosecdef,'settings',p.proconfig,'body_md5',md5(p.prosrc),'crlf_normalized_body_md5',md5(replace(p.prosrc,E'\r\n',E'\n')),'owner',p.proowner::regrole::text,'acl',p.proacl::text,
  'authenticated_execute',case when p.oid is not null then has_function_privilege('authenticated',p.oid,'EXECUTE') end,'anon_execute',case when p.oid is not null then has_function_privilege('anon',p.oid,'EXECUTE') end,'service_role_execute',case when p.oid is not null then has_function_privilege('service_role',p.oid,'EXECUTE') end,
  'definition',pg_get_functiondef(p.oid)) order by r.signature) from routines r left join pg_proc p on p.oid=to_regprocedure(r.signature)),
 'helpers',(select jsonb_agg(jsonb_build_object('signature',h.signature,'installed',p.oid is not null,'definition',pg_get_functiondef(p.oid),'security_definer',p.prosecdef,'settings',p.proconfig,'body_md5',md5(p.prosrc),'acl',p.proacl::text,'owner',p.proowner::regrole::text) order by h.signature)
  from helper_signatures h left join pg_proc p on p.oid=to_regprocedure(h.signature)),
 'triggers',(select coalesce(jsonb_agg(to_jsonb(t) order by table_name,tgname),'[]'::jsonb) from triggers t),
 'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by table_name,polname),'[]'::jsonb) from policies p),
 'policy_md5',(select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by table_name,polname),'')) from policies p),
 'table_acl_md5',(select md5(coalesce(string_agg(jsonb_build_array(name,acl,relrowsecurity,relforcerowsecurity)::text,E'\n' order by name),'')) from tables),
 'constraints',(select coalesce(jsonb_agg(jsonb_build_object('table',c.conrelid::regclass::text,'name',c.conname,'type',c.contype,'validated',c.convalidated,'definition',pg_get_constraintdef(c.oid)) order by c.conrelid::regclass::text,c.conname),'[]'::jsonb) from pg_constraint c where c.conrelid in(select oid from tables)),
 'indexes',(select coalesce(jsonb_agg(jsonb_build_object('table',tablename,'name',indexname,'definition',indexdef) order by tablename,indexname),'[]'::jsonb) from pg_indexes where schemaname='public' and tablename in(select name from expected_tables)),
 'permission_dependency_columns',(select jsonb_agg(jsonb_build_object('table',c.relname,'column',a.attname,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull) order by c.relname,a.attnum)
  from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped where c.oid in(to_regclass('public.profiles'),to_regclass('public.companies'))),
 'scheduler',jsonb_build_object('extensions',(select coalesce(jsonb_agg(jsonb_build_object('name',extname,'version',extversion) order by extname),'[]'::jsonb) from pg_extension where extname in('pg_cron','pg_net')),
  'cron_table_installed',to_regclass('cron.job') is not null,
  'relevant_jobs',case when to_regclass('cron.job') is not null then((xpath('/table/row/summary/text()',query_to_xml($scheduler_metadata$
   select coalesce(jsonb_agg(jsonb_build_object('name',to_jsonb(j)->>'jobname','schedule',to_jsonb(j)->>'schedule','active',to_jsonb(j)->>'active','command_md5',md5(to_jsonb(j)->>'command'),'targets_inspection',coalesce(to_jsonb(j)->>'command','')~* 'process_inspection_due_reminders') order by to_jsonb(j)->>'jobname',to_jsonb(j)->>'schedule'),'[]'::jsonb) summary
   from cron.job j where coalesce(to_jsonb(j)->>'command','')~* '(inspection|notification)'
  $scheduler_metadata$,true,false,'')))[1]::text)::jsonb else '[]'::jsonb end,
  'worker_digests',(select coalesce(jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'security_definer',p.prosecdef,'settings',p.proconfig,'body_md5',md5(p.prosrc),'acl',p.proacl::text) order by p.oid::regprocedure::text),'[]'::jsonb)
   from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in('claim_notification_queue','mark_notification_sent','process_action_notification_escalations','process_notification_acknowledgement_slas'))),
 'limitations',jsonb_build_array('Read-only SQL metadata does not prove PostgREST schema-cache exposure or a role-specific API request.','No reminder producer, scheduler, delivery worker or notification is executed.','Queue rows can change independently under existing workers; snapshots describe the observed instant.','Business values are not returned; original-field hashes cover Audits/Actions/settings. Notification history uses only counts and ordered PK/time hashes and can change independently under workers.')
) as audits_inspections_review_prerequisite_inventory;
