-- Read-only setup and full-field fingerprints. No business contents are returned.
begin transaction read only;
do $inventory$
declare
 names text[]:=array['compliance_gaps','legal_requirements','compliance_assessments','legal_assurance_history','legal_compliance_records','legal_changes','compliance_calendar','action_tracker','record_relationships','relationship_module_registry'];
 name text;rel regclass;entry jsonb;tables jsonb:='[]';routines jsonb;helpers text[]:=array[
  'auth.uid()','auth.role()','public.auth_company_id()','public.is_sephs_admin()',
  'public.auris_can_access_company(uuid)','public.user_access_allowed(text,text)',
  'public.legal_assurance_actor(uuid,boolean)','public.save_legal_assessment(uuid,integer,jsonb,jsonb,text,text)',
  'public.save_legal_requirement(uuid,timestamp with time zone,jsonb,jsonb)',
  'public.save_legal_requirement(uuid,timestamp with time zone,jsonb,jsonb,boolean)',
  'public.save_legal_evidence(text,integer,jsonb,text,text)',
  'public.save_legal_change(uuid,integer,jsonb,text,text)',
  'public.verify_legal_source(uuid,timestamp with time zone,text)',
  'public.guard_legal_requirement_assurance()',
  'public.create_record_relationship(uuid,text,text,text,text,text,text,text,text,text,text,text,jsonb,boolean)',
  'public.relationship_endpoint_exists(uuid,text,text,text)','public.relationship_endpoint_state(uuid,text,text,text)',
  'public.save_legal_gap(uuid,timestamp with time zone,jsonb,text,uuid)','public.guard_legal_gap_identity_history()'];
begin
 foreach name in array names loop
  rel:=to_regclass('public.'||name);
  if rel is null then tables:=tables||jsonb_build_array(jsonb_build_object('table',name,'installed',false));continue;end if;
  execute format($query$
   select jsonb_build_object('table',%L,'installed',true,
    'count',(select count(*) from public.%I),
    'all_fields_md5',(select md5(coalesce(string_agg(to_jsonb(t)::text,E'\n' order by to_jsonb(t)::text),'')) from public.%I t),
    'field_md5',(select coalesce(jsonb_object_agg(field,digest),'{}') from(
      select e.key field,md5(string_agg(e.value::text,E'\n' order by coalesce(to_jsonb(t)->>'id',to_jsonb(t)::text))) digest
      from public.%I t cross join lateral jsonb_each(to_jsonb(t)) e group by e.key
    ) h),
    'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) order by a.attnum)
      from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=%L::regclass and a.attnum>0 and not a.attisdropped),
    'row_security',(select relrowsecurity from pg_class where oid=%L::regclass),
    'force_row_security',(select relforcerowsecurity from pg_class where oid=%L::regclass),
    'acl',(select relacl::text from pg_class where oid=%L::regclass),
    'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by policyname),'[]') from pg_policies p where schemaname='public' and tablename=%L),
    'constraints',(select coalesce(jsonb_agg(jsonb_build_object('name',conname,'validated',convalidated,'definition',pg_get_constraintdef(oid)) order by conname),'[]') from pg_constraint where conrelid=%L::regclass),
    'indexes',(select coalesce(jsonb_agg(jsonb_build_object('name',indexrelid::regclass::text,'unique',indisunique,'valid',indisvalid,'definition',pg_get_indexdef(indexrelid)) order by indexrelid::regclass::text),'[]') from pg_index where indrelid=%L::regclass),
    'triggers',(select coalesce(jsonb_agg(jsonb_build_object('name',t.tgname,'enabled',t.tgenabled,'definition',pg_get_triggerdef(t.oid),'routine',t.tgfoid::regprocedure::text,'body',p.prosrc,'definer',p.prosecdef,'config',p.proconfig,'acl',p.proacl::text) order by t.tgname),'[]') from pg_trigger t join pg_proc p on p.oid=t.tgfoid where t.tgrelid=%L::regclass and not t.tgisinternal))
  $query$,name,name,name,name,rel::text,rel::text,rel::text,rel::text,name,rel::text,rel::text,rel::text) into entry;
  tables:=tables||jsonb_build_array(entry);
 end loop;
 select jsonb_agg(jsonb_build_object('signature',h.signature,'installed',p.oid is not null,'body',p.prosrc,'return_type',pg_get_function_result(p.oid),'named_arguments',p.proargnames,'definer',p.prosecdef,'config',p.proconfig,'owner',pg_get_userbyid(p.proowner),'acl',p.proacl::text,
   'authenticated_execute',case when p.oid is null then null else has_function_privilege('authenticated',p.oid,'EXECUTE') end,
   'anonymous_execute',case when p.oid is null then null else has_function_privilege('anon',p.oid,'EXECUTE') end) order by h.signature)
 into routines from unnest(helpers) h(signature) left join pg_proc p on p.oid=to_regprocedure(h.signature);
 perform set_config('auris.action_legal_readonly_inventory',jsonb_build_object('tables',tables,'routines',routines,
  'caller_row_security',current_setting('row_security'),
  'schema_acls',(select jsonb_agg(jsonb_build_object('name',nspname,'acl',nspacl::text) order by nspname) from pg_namespace where nspname in('public','auth')),
  'registry',(select coalesce(jsonb_agg(to_jsonb(r) order by module_key,table_name),'[]') from public.relationship_module_registry r where(module_key,table_name) in(('legal','compliance_gaps'),('action','action_tracker'))),
  'registry_row_md5',(select coalesce(jsonb_object_agg(module_key||':'||table_name,md5(to_jsonb(r)::text)),'{}') from public.relationship_module_registry r)
 )::text,true);
end $inventory$;
select current_setting('auris.action_legal_readonly_inventory')::jsonb as action_legal_review_inventory;
rollback;
