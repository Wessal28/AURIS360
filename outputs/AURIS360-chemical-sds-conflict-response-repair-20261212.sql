-- Business snapshot conflicts must not request a serialization retry from PostgREST.
-- Prerequisite: the reviewed Chemical SDS atomic-save v1 installer/migration.
-- References: Supabase KB 77326b; PostgREST errors / custom PT HTTP status codes.
begin;
do $chemical_sds_conflict_response$
declare
  target regprocedure:=to_regprocedure('public.save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb)');
  previous record; candidate text; definition text; expected_hash constant text:='41edaad7c98de9aa20144169e070ed6f';
begin
  if target is null then raise exception 'Install the reviewed Chemical SDS atomic-save prerequisite before its conflict-response repair';end if;
  select p.prosrc,p.proacl,p.proowner,p.proconfig,p.prosecdef,p.proargnames,p.proretset,p.prorettype,p.prolang,
    md5(regexp_replace(p.prosrc,'\s+','','g')) body_hash,obj_description(p.oid,'pg_proc') marker
    into previous from pg_proc p where p.oid=target;
  if previous.prosecdef is distinct from false or previous.proretset is distinct from false
    or previous.prorettype<>'jsonb'::regtype or previous.prolang<>(select oid from pg_language where lanname='plpgsql')
    or previous.proargnames is distinct from array['p_company_id','p_chemical_id','p_id','p_expected_updated_at','p_expected_current_id','p_expected_product_updated_at','p_body']::text[]
    or regexp_replace(coalesce(array_to_string(previous.proconfig,','),''),'\s+','','g')<>'search_path=pg_catalog,public,pg_temp'
    or not has_function_privilege('authenticated',target,'EXECUTE') or has_function_privilege('anon',target,'EXECUTE') then
    raise exception 'Existing Chemical SDS RPC security/signature differs from the reviewed prerequisite; no function or permission was changed';
  end if;
  if not ((previous.body_hash='76d185c718a20c6012768f667b353017' and previous.marker='AURIS360 Chemical SDS atomic save v1')
    or (previous.body_hash=expected_hash and previous.marker='AURIS360 Chemical SDS atomic save v2; nonretrying PT409 business conflicts')) then
    raise exception 'Existing Chemical SDS RPC source differs from the exact reviewed v1/v2 body; no function was changed';
  end if;
  if previous.body_hash<>expected_hash then
    candidate:=replace(previous.prosrc,'errcode=''40001''','errcode=''PT409''');
    if (length(previous.prosrc)-length(candidate))<>0 or md5(regexp_replace(candidate,'\s+','','g'))<>expected_hash then
      raise exception 'The Chemical SDS conflict-response substitution did not match the exact reviewed eight-code change';
    end if;
    -- Reuse all existing CREATE OR REPLACE attributes. Ownership, ACL and independent guards remain untouched.
    definition:=pg_get_functiondef(target);
    if position(previous.prosrc in definition)=0 then raise exception 'The reviewed Chemical SDS function source could not be located';end if;
    execute replace(definition,previous.prosrc,candidate);
  end if;
  if not exists(select 1 from pg_proc p where p.oid=target and not p.prosecdef
    and p.proacl is not distinct from previous.proacl and p.proowner=previous.proowner
    and p.proconfig is not distinct from previous.proconfig
    and md5(regexp_replace(p.prosrc,'\s+','','g'))=expected_hash) then
    raise exception 'Chemical SDS conflict-response verification failed; the transaction was rolled back';
  end if;
end $chemical_sds_conflict_response$;
comment on function public.save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb)
  is 'AURIS360 Chemical SDS atomic save v2; nonretrying PT409 business conflicts';
notify pgrst,'reload schema';
commit;
