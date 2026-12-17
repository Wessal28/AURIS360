-- Additive profile privilege boundary. Existing row policies and business rows
-- remain unchanged. Account administration already uses the server-only API;
-- this trigger closes direct authenticated PATCH/DELETE and definer-RPC bypasses.
begin;

do $preflight$
declare binding record; existing_function record;
begin
  if to_regclass('public.profiles') is null or to_regprocedure('public.user_access_allowed(text,text)') is null then
    raise exception 'Existing profile and user access controls are required';
  end if;
  select p.* into existing_function from pg_proc p where p.oid=to_regprocedure('public.guard_profile_administration_boundary()');
  if found and (not existing_function.prosecdef or existing_function.prorettype<>'pg_catalog.trigger'::regtype
    or existing_function.proconfig is distinct from array['search_path=pg_catalog, public, auth']::text[]
    or encode(sha256(convert_to(regexp_replace(existing_function.prosrc,E'\r\n?',E'\n','g'),'UTF8')),'hex') not in (
      'e45d9c609631bfb578a65ead8d52e8b0974aa64ba94c39f4f35ce76a0a97805e',
      '15cd0ac1c8c74f4f292605cc7202acf82c0c923b6e041c883b36725778998ec6')) then
    raise exception 'Existing profile administration function has an unreviewed definition';
  end if;
  select p.tgfoid,p.tgtype,p.tgenabled,p.tgnargs,p.tgqual into binding from pg_trigger p
    where p.tgrelid='public.profiles'::regclass and p.tgname='profile_00_administration_boundary' and not p.tgisinternal;
  if found and (binding.tgfoid is distinct from to_regprocedure('public.guard_profile_administration_boundary()')
    or binding.tgtype not in (27,31) or binding.tgenabled<>'O' or binding.tgnargs<>0 or binding.tgqual is not null) then
    raise exception 'Existing profile administration trigger has an unreviewed binding';
  end if;
end;
$preflight$;

create or replace function public.guard_profile_administration_boundary()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,auth as $function$
declare actor public.profiles; actor_id uuid:=auth.uid(); changed_field text;
  jwt_role text:=nullif(auth.role(),''); sql_role text:=coalesce(nullif(current_setting('role',true),''),'none'); browser_request boolean;
begin
  -- A missing JWT subject is not an internal identity. PostgREST still runs
  -- anonymous/authenticated calls under an API role, including definer RPCs.
  browser_request:=coalesce(jwt_role in ('anon','authenticated'),false) or sql_role in ('anon','authenticated');
  if not browser_request and (
    jwt_role='service_role' or sql_role='service_role' or
    (actor_id is null and jwt_role is null and sql_role in ('none','postgres','supabase_admin','supabase_auth_admin')
      and session_user in ('postgres','supabase_admin','supabase_auth_admin'))
  ) then
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  if tg_op='INSERT' then
    raise exception 'Profiles must be provisioned by the authorised server administration flow' using errcode='42501';
  end if;
  if jwt_role is distinct from 'authenticated' and sql_role<>'authenticated' then
    raise exception 'Authenticated account administration required' using errcode='42501';
  end if;
  select * into actor from public.profiles p where p.id=actor_id;
  if not found or actor.status is distinct from 'active' then
    raise exception 'An active account is required' using errcode='42501';
  end if;
  if tg_op='DELETE' then
    raise exception 'Account deletion must use the authorised server administration flow' using errcode='42501';
  end if;
  if new.id is distinct from old.id then
    raise exception 'Account identity cannot be changed' using errcode='42501';
  end if;
  if old.id=actor_id then
    -- Notification contact fields, name/avatar and the existing own-password
    -- completion flag remain personal updates. Login email, privileges and the
    -- People identity must use their reviewed administration/Auth workflows.
    foreach changed_field in array array['role','company_id','status','permissions','person_id','email','synthetic_email','invited_by'] loop
      if to_jsonb(new)->changed_field is distinct from to_jsonb(old)->changed_field then
        raise exception 'Your account privileges and login identity cannot be changed directly' using errcode='42501';
      end if;
    end loop;
    return new;
  end if;
  if old.role='sephs_admin' or new.role='sephs_admin' then
    raise exception 'Platform administrator accounts are protected' using errcode='42501';
  end if;
  foreach changed_field in array array['role','company_id','status','email','phone','mobile_phone','permissions','person_id','synthetic_email','must_change_password','invited_by'] loop
    if to_jsonb(new)->changed_field is distinct from to_jsonb(old)->changed_field then
      raise exception 'Account security changes must use the authorised server administration flow' using errcode='42501';
    end if;
  end loop;
  if actor.role not in ('admin','sephs_admin') or not public.user_access_allowed('users','edit')
    or old.company_id is null or new.company_id is null
    or (actor.role<>'sephs_admin' and (actor.company_id is null or actor.company_id is distinct from old.company_id or actor.company_id is distinct from new.company_id)) then
    raise exception 'An authorised administrator within the account company is required' using errcode='42501';
  end if;
  return new;
end;
$function$;
revoke all on function public.guard_profile_administration_boundary() from public,anon,authenticated;

do $installation$
declare binding record;
begin
  select t.* into binding from pg_trigger t where t.tgrelid='public.profiles'::regclass and t.tgname='profile_00_administration_boundary' and not t.tgisinternal;
  if found and binding.tgtype=27 then
    -- Only the exact reviewed old binding reaches this atomic event upgrade.
    drop trigger profile_00_administration_boundary on public.profiles;
    create trigger profile_00_administration_boundary before insert or update or delete on public.profiles
      for each row execute function public.guard_profile_administration_boundary();
  elsif not found then
    create trigger profile_00_administration_boundary before insert or update or delete on public.profiles
      for each row execute function public.guard_profile_administration_boundary();
  end if;
end;
$installation$;
commit;
