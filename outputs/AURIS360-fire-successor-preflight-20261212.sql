-- READ ONLY: FC-01 successor-history prerequisites and preservation inventory.
-- No installer, DDL, writes, business contents, record IDs or personal details are returned.
-- Compare under equivalent administrative visibility/timezone during a stable interval.
-- Fingerprints cover ordered IDs and updated_at only when present, not every content field.
with expected_tables(table_name) as (values
 ('fire_certificates'),('fire_equipment'),('fire_inspections')
), expected_columns(table_name,column_name,type_name) as (values
 ('fire_certificates','id','uuid'),('fire_certificates','company_id','uuid'),
 ('fire_certificates','supersedes_certificate_id','uuid'),('fire_certificates','site_id','uuid'),
 ('fire_certificates','created_at','timestamptz'),('fire_certificates','updated_at','timestamptz'),
 ('fire_equipment','id','uuid'),('fire_equipment','company_id','uuid'),('fire_equipment','certificate_id','uuid'),
 ('fire_equipment','site_id','uuid'),('fire_equipment','next_service_date','date'),
 ('fire_inspections','id','uuid'),('fire_inspections','company_id','uuid'),
 ('fire_inspections','certificate_id','uuid'),('fire_inspections','inspection_date','date'),
 ('sites','id','uuid'),('sites','company_id','uuid')
), tables as (
 select e.table_name,c.oid,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text acl,
   exists(select 1 from pg_attribute a where a.attrelid=c.oid and a.attname='id' and a.attnum>0 and not a.attisdropped) has_id,
   exists(select 1 from pg_attribute a where a.attrelid=c.oid and a.attname='updated_at' and a.attnum>0 and not a.attisdropped) has_updated_at
 from expected_tables e left join pg_class c on c.oid=to_regclass('public.'||e.table_name)
), row_inventory as (
 select t.table_name,case when t.relkind in ('r','p') then query_to_xml(format($rows$
   select count(*)::bigint row_count,%2$s ids_updated_at_md5 from public.%1$I item
 $rows$,t.table_name,case when not t.has_id then 'null::text' else format(
   $hash$md5(coalesce(string_agg(%s::text,E'\n' order by to_jsonb(item)->>'id'),''))$hash$,
   case when t.has_updated_at then $fields$jsonb_build_array(to_jsonb(item)->'id',to_jsonb(item)->'updated_at')$fields$
     else $fields$jsonb_build_array(to_jsonb(item)->'id')$fields$ end) end),true,false,'') end details
 from tables t
), canonical_triggers(table_name,trigger_name) as (values
 ('fire_certificates','fire_certificate_reference_scope'),('fire_equipment','fire_equipment_reference_scope')
), triggers as (
 select c.relname table_name,t.tgname,t.tgenabled,t.tgtype,pg_get_triggerdef(t.oid) definition,
   p.oid function_oid,p.oid::regprocedure::text function_name,p.prosecdef,p.proconfig,md5(p.prosrc) body_md5,
   exists(select 1 from canonical_triggers x where x.table_name=c.relname and x.trigger_name=t.tgname) canonical_reference_guard
 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_proc p on p.oid=t.tgfoid
 where not t.tgisinternal and c.oid in(select oid from tables)
), policy_inventory as (
 select c.relname table_name,p.polname,p.polcmd,p.polpermissive,p.polroles::text roles,
   pg_get_expr(p.polqual,p.polrelid) using_expression,pg_get_expr(p.polwithcheck,p.polrelid) check_expression
 from pg_policy p join pg_class c on c.oid=p.polrelid where c.oid in(select oid from tables)
), reference_guard as (
 select p.*,md5(regexp_replace(p.prosrc,'\s+','','g')) normalized_body_md5
 from pg_proc p where p.oid=to_regprocedure('public.fire_reference_scope()')
), successors as (
 select case when exists(select 1 from tables where table_name='fire_certificates' and relkind in ('r','p') and has_id)
   and exists(select 1 from pg_attribute where attrelid=to_regclass('public.fire_certificates')
     and attname='supersedes_certificate_id' and attnum>0 and not attisdropped)
 then query_to_xml($links$
   select count(*) filter(where to_jsonb(child)->>'supersedes_certificate_id' is not null)::bigint linked_successors,
     count(*) filter(where to_jsonb(child)->>'supersedes_certificate_id'=to_jsonb(child)->>'id')::bigint self_links,
     count(*) filter(where to_jsonb(child)->>'supersedes_certificate_id' is not null and previous_certificate.id is null)::bigint orphan_links,
     count(*) filter(where previous_certificate.id is not null and previous_certificate.company_id is distinct from child.company_id)::bigint cross_company_links
   from public.fire_certificates child left join public.fire_certificates previous_certificate
     on previous_certificate.id::text=to_jsonb(child)->>'supersedes_certificate_id'
 $links$,true,false,'') end details
)
select jsonb_build_object(
 'checked_by',current_user,'timezone',current_setting('TimeZone'),
 'tables',(select jsonb_agg(jsonb_build_object('table',t.table_name,'installed',coalesce(t.relkind in ('r','p'),false),
   'rls',t.relrowsecurity,'force_rls',t.relforcerowsecurity,'acl',t.acl,
   'authenticated_select',case when t.oid is not null then has_table_privilege('authenticated',t.oid,'SELECT') end,
   'anon_select',case when t.oid is not null then has_table_privilege('anon',t.oid,'SELECT') end,
   'rows',((xpath('/table/row/row_count/text()',r.details))[1]::text)::bigint,
   'fingerprint_fields',case when not t.has_id then array[]::text[] when t.has_updated_at then array['id','updated_at'] else array['id'] end,
   'ids_updated_at_md5',(xpath('/table/row/ids_updated_at_md5/text()',r.details))[1]::text) order by t.table_name)
   from tables t left join row_inventory r using(table_name)),
 'column_gaps',(select coalesce(jsonb_agg(jsonb_build_object('table',x.table_name,'column',x.column_name,'expected_type',x.type_name,
   'actual_type',format_type(a.atttypid,a.atttypmod)) order by x.table_name,x.column_name),'[]'::jsonb)
   from expected_columns x left join pg_attribute a on a.attrelid=to_regclass('public.'||x.table_name)
     and a.attname=x.column_name and a.attnum>0 and not a.attisdropped
   where a.attnum is null or a.atttypid is distinct from to_regtype(x.type_name)::oid),
 'helpers',(select jsonb_object_agg(signature,to_regprocedure(signature) is not null) from (values
   ('auth.uid()'),('public.auth_company_id()'),('public.is_sephs_admin()'),
   ('public.user_access_allowed(text,text)'),('public.guard_module_user_access()')) h(signature)),
 'reference_guard',jsonb_build_object('installed',exists(select 1 from reference_guard),
   'security_invoker',(select not prosecdef from reference_guard),'settings',(select proconfig from reference_guard),
   'normalized_body_md5',(select normalized_body_md5 from reference_guard),
   'body_variant',(select case normalized_body_md5 when '3c43dffd749d1a64830bff5702c72f7d' then 'reviewed_previous_certificate_alias'
     when '0cd6ab614430f58ac7078eaa95d37410' then 'original_OLD_alias_requires_review' else 'unreviewed_definition' end from reference_guard),
   'definition',(select pg_get_functiondef(oid) from reference_guard)),
 'canonical_reference_guards',(select jsonb_agg(jsonb_build_object('table',x.table_name,'name',x.trigger_name,
   'installed',t.tgname is not null,'enabled',t.tgenabled,'correct_function',t.function_oid=to_regprocedure('public.fire_reference_scope()'),
   'definition',t.definition) order by x.table_name) from canonical_triggers x left join triggers t
     on t.table_name=x.table_name and t.tgname=x.trigger_name),
 'triggers',(select coalesce(jsonb_agg(to_jsonb(t)-'function_oid' order by table_name,tgname),'[]'::jsonb) from triggers t),
 'preexisting_guard_md5',(select md5(coalesce(string_agg(to_jsonb(t)::text,E'\n' order by table_name,tgname),''))
   from triggers t where not canonical_reference_guard),
 'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by table_name,polname),'[]'::jsonb) from policy_inventory p),
 'policy_md5',(select md5(coalesce(string_agg(to_jsonb(p)::text,E'\n' order by table_name,polname),'')) from policy_inventory p),
 'table_acl_md5',(select md5(coalesce(string_agg(jsonb_build_array(table_name,acl)::text,E'\n' order by table_name),'')) from tables),
 'reference_constraints',(select coalesce(jsonb_agg(jsonb_build_object('table',c.conrelid::regclass::text,'name',c.conname,
   'validated',c.convalidated,'definition',pg_get_constraintdef(c.oid)) order by c.conrelid::regclass::text,c.conname),'[]'::jsonb)
   from pg_constraint c where c.conrelid in(select oid from tables) and c.contype='f'),
 'successor_relationship_counts',(select case when details is null then null else jsonb_build_object(
   'linked_successors',((xpath('/table/row/linked_successors/text()',details))[1]::text)::bigint,
   'self_links',((xpath('/table/row/self_links/text()',details))[1]::text)::bigint,
   'orphan_links',((xpath('/table/row/orphan_links/text()',details))[1]::text)::bigint,
   'cross_company_links',((xpath('/table/row/cross_company_links/text()',details))[1]::text)::bigint) end from successors)
) as fire_successor_prerequisite_inventory;
