-- Read-only metadata for exact Legal/Action read dependencies. No business rows.
begin read only;
select jsonb_build_object(
 'relations',(select jsonb_agg(jsonb_build_object('name',x.relname,'kind',x.relkind,'owner',pg_get_userbyid(x.relowner),'acl',x.relacl::text,'effective_acl',coalesce(x.relacl,acldefault(case when x.relkind='S' then 'S'::"char" else 'r'::"char" end,x.relowner))::text,'row_security',x.relrowsecurity,'force_row_security',x.relforcerowsecurity,'options',x.reloptions) order by x.relname) from pg_class x where x.relnamespace='public'::regnamespace and x.relkind in('r','p','v','m','S')),
 'schema_acls',(select jsonb_agg(jsonb_build_object('name',nspname,'acl',nspacl::text) order by nspname) from pg_namespace where nspname in('auth','public')),
 'relation','public.record_relationships_bidirectional',
 'installed',c.oid is not null,
 'owner',pg_get_userbyid(c.relowner),
 'acl',c.relacl::text,
 'options',c.reloptions,
 'definition',case when c.oid is null then null else pg_get_viewdef(c.oid,true) end,
 'authenticated_select',case when c.oid is null then null else has_table_privilege('authenticated',c.oid,'SELECT') end,
 'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 'helpers',(select jsonb_agg(jsonb_build_object('signature',s.signature,'installed',p.oid is not null,'owner',pg_get_userbyid(p.proowner),'acl',p.proacl::text,'definer',p.prosecdef,'config',p.proconfig,'body',p.prosrc,'authenticated_execute',case when p.oid is null then null else has_function_privilege('authenticated',p.oid,'EXECUTE') end) order by s.signature)
  from(values('public.current_user_role()'),('public.current_user_company()')) s(signature)
  left join pg_proc p on p.oid=to_regprocedure(s.signature))
) as action_legal_existing_read_dependencies
from(select to_regclass('public.record_relationships_bidirectional') oid) r left join pg_class c on c.oid=r.oid;
rollback;
