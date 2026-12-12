-- Read-only Tools reference helper/sequence metadata; no function call or nextval.
select jsonb_build_object(
 'helper',(select jsonb_build_object('signature',p.oid::regprocedure::text,'named_arguments',p.proargnames,'return_type',pg_get_function_result(p.oid),'security_definer',p.prosecdef,'settings',p.proconfig,'acl',p.proacl,'authenticated_access',has_function_privilege('authenticated',p.oid,'EXECUTE'),'anonymous_access',has_function_privilege('anon',p.oid,'EXECUTE'),'definition',pg_get_functiondef(p.oid)) from pg_proc p where p.oid=to_regprocedure('public.generate_tool_ref(text)')),
 'sequences',(select jsonb_agg(jsonb_build_object('name',v.name,'installed',to_regclass(v.name) is not null,'authenticated_usage',has_sequence_privilege('authenticated',to_regclass(v.name),'USAGE'),'anonymous_usage',has_sequence_privilege('anon',to_regclass(v.name),'USAGE'))) from(values('public.tool_ref_seq'),('public.vehicle_ref_seq'))v(name))
) as tools_reference_helper_metadata;
