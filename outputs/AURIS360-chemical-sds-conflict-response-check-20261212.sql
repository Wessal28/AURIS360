-- Read-only: run alongside the frozen five-table preservation check before/after the v2 repair.
with rpc as (
  select p.*,obj_description(p.oid,'pg_proc') marker,md5(regexp_replace(p.prosrc,'\s+','','g')) body_md5
  from pg_proc p where p.oid=to_regprocedure('public.save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb)')
)
select jsonb_build_object(
  'installed',exists(select 1 from rpc),
  'marker',(select marker from rpc),
  'body_md5',(select body_md5 from rpc),
  'reviewed_v2_body',coalesce((select body_md5='41edaad7c98de9aa20144169e070ed6f' from rpc),false),
  'business_serialization_codes',(select (length(prosrc)-length(replace(prosrc,'errcode=''40001''','')))/length('errcode=''40001''') from rpc),
  'nonretrying_conflict_codes',(select (length(prosrc)-length(replace(prosrc,'errcode=''PT409''','')))/length('errcode=''PT409''') from rpc),
  'argnames',(select to_jsonb(proargnames) from rpc),
  'security_invoker',coalesce((select not prosecdef from rpc),false),
  'authenticated_execute',coalesce((select has_function_privilege('authenticated',oid,'EXECUTE') from rpc),false),
  'anon_execute',coalesce((select has_function_privilege('anon',oid,'EXECUTE') from rpc),false),
  'owner',(select pg_get_userbyid(proowner) from rpc),
  'function_acl_md5',(select md5(coalesce(proacl::text,'')) from rpc),
  'settings',(select to_jsonb(proconfig) from rpc)
) as chemical_sds_conflict_response_check;
