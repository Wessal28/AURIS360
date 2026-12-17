-- Additive account-security preparation. No business rows, identities, files,
-- existing policies, or password values are changed. Mandatory administrator
-- enrollment is activated separately after staging and owner enrollment.
begin;
create table if not exists public.auris_account_security_policy (
  id boolean primary key default true check (id),
  privileged_mfa_required boolean not null default false,
  activated_at timestamptz
);
alter table public.auris_account_security_policy enable row level security;
revoke all on public.auris_account_security_policy from public,anon,authenticated;
grant select,insert,update on public.auris_account_security_policy to service_role;

create or replace function public.auris_mfa_status()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,auth as $function$
declare actor uuid:=auth.uid(); actor_role text; active boolean; enrolled boolean:=false; mandatory boolean:=false;
begin
  if actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select p.role,coalesce(p.status,'active')='active' into actor_role,active from public.profiles p where p.id=actor;
  if not coalesce(active,false) then raise exception 'Active account required' using errcode='42501'; end if;
  if to_regclass('auth.mfa_factors') is not null then
    execute 'select exists(select 1 from auth.mfa_factors where user_id=$1 and status=''verified'')' into enrolled using actor;
  end if;
  select coalesce(p.privileged_mfa_required,false) into mandatory from public.auris_account_security_policy p where p.id;
  return jsonb_build_object('required',enrolled or (coalesce(mandatory,false) and actor_role in ('admin','sephs_admin')),
    'enrolled',enrolled,'privileged',actor_role in ('admin','sephs_admin'),'policy_installed',true);
end;
$function$;
revoke all on function public.auris_mfa_status() from public,anon;
grant execute on function public.auris_mfa_status() to authenticated,service_role;

create or replace function public.auris_mfa_satisfied()
returns boolean language plpgsql stable security definer set search_path=pg_catalog,public,auth as $function$
begin
  if auth.role()='service_role' then return true; end if;
  if auth.uid() is null then return false; end if;
  -- PostgREST supplies verified JWT claims. Reading the setting directly also
  -- keeps preparation compatible with the existing vanilla replay bootstrap,
  -- which deliberately does not invent an auth.jwt() helper.
  return not (public.auris_mfa_status()->>'required')::boolean
    or coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal','')='aal2';
end;
$function$;
revoke all on function public.auris_mfa_satisfied() from public,anon;
grant execute on function public.auris_mfa_satisfied() to authenticated,service_role;

-- Preparation only: do not add restrictive policies until the new sign-in UI
-- is deployed and verified. The activation script installs the policies and
-- the PostgREST request guard together, covering SECURITY DEFINER RPCs too.
create or replace function public.auris_security_pre_request()
returns void language plpgsql stable security definer set search_path=pg_catalog,public,auth as $function$
begin
  if auth.role() is distinct from 'authenticated' then return; end if;
  if current_setting('request.path',true)='/rpc/auris_mfa_status' then return; end if;
  if not coalesce(public.auris_mfa_satisfied(),false) then
    raise exception 'Two-step verification required' using errcode='42501';
  end if;
  -- Preserve the repository's existing module/section RPC guard. The status
  -- endpoint above must remain outside its recursive routine-source scanner.
  -- Activation requires this predecessor; preparation remains additive on the
  -- minimal replay bootstrap where the predecessor may not yet be installed.
  if to_regprocedure('public.user_access_preflight()') is not null then
    perform public.user_access_preflight();
  end if;
end;
$function$;
revoke all on function public.auris_security_pre_request() from public,anon;
-- PostgREST calls this hook before anonymous requests as well. Anonymous callers
-- must be able to execute its no-op branch; this grants no table/RPC access.
grant execute on function public.auris_security_pre_request() to anon,authenticated,service_role;
commit;
