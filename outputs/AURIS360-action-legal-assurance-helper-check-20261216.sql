-- Additional read-only prerequisite detail for the missing Legal assurance setup.
select jsonb_build_object(
 'routines',(select jsonb_agg(jsonb_build_object('signature',s.signature,'installed',p.oid is not null,
  'definition',case when p.oid is null then null else pg_get_functiondef(p.oid) end,
  'owner',pg_get_userbyid(p.proowner),'acl',p.proacl::text,'definer',p.prosecdef,'config',p.proconfig,
  'authenticated_execute',case when p.oid is null then null else has_function_privilege('authenticated',p.oid,'EXECUTE') end,
  'anonymous_execute',case when p.oid is null then null else has_function_privilege('anon',p.oid,'EXECUTE') end) order by s.signature)
  from(values('public.save_legal_evidence(text,integer,jsonb,text,text)'),('public.save_legal_change(uuid,integer,jsonb,text,text)'),
   ('public.save_legal_requirement(uuid,timestamp with time zone,jsonb,jsonb,boolean)'),
   ('public.verify_legal_source(uuid,timestamp with time zone,text)'),('public.guard_module_user_access()')) s(signature)
  left join pg_proc p on p.oid=to_regprocedure(s.signature)),
 'profile_controls',(select jsonb_agg(jsonb_build_object('name',tgname,'enabled',tgenabled,'definition',pg_get_triggerdef(oid)) order by tgname)
  from pg_trigger where tgrelid='public.profiles'::regclass and not tgisinternal)
) as action_legal_assurance_helper_inventory;
