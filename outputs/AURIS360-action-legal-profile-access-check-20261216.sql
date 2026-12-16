-- Optional read-only prerequisite check for the existing identity table.
-- Returns no profile names, email addresses, permissions JSON or business records.
begin read only;
select jsonb_build_object(
 'schema_acls',(select jsonb_agg(jsonb_build_object('name',nspname,'acl',nspacl::text) order by nspname) from pg_namespace where nspname in('auth','public')),
 'authenticated_auth_usage',has_schema_privilege('authenticated','auth','USAGE'),
 'authenticated_public_usage',has_schema_privilege('authenticated','public','USAGE'),
 'relation','public.profiles',
 'row_security',(select relrowsecurity from pg_class where oid='public.profiles'::regclass),
 'force_row_security',(select relforcerowsecurity from pg_class where oid='public.profiles'::regclass),
 'acl',(select relacl::text from pg_class where oid='public.profiles'::regclass),
 'authenticated_select',has_table_privilege('authenticated','public.profiles','SELECT'),
 'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by policyname),'[]'::jsonb) from pg_policies p where schemaname='public' and tablename='profiles'),
 'helpers',(select jsonb_agg(jsonb_build_object('signature',s.signature,'installed',p.oid is not null,'owner',pg_get_userbyid(p.proowner),'acl',p.proacl::text,'definer',p.prosecdef,'config',p.proconfig,'authenticated_execute',case when p.oid is null then null else has_function_privilege('authenticated',p.oid,'EXECUTE') end) order by s.signature)
  from(values('auth.uid()'),('auth.role()'),('public.auris_can_access_company(uuid)'),('public.user_access_allowed(text,text)')) s(signature)
  left join pg_proc p on p.oid=to_regprocedure(s.signature))
) as action_legal_existing_profile_access;
rollback;
