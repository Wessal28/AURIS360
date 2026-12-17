-- Run only after signed staging acceptance, backup receipt, and successful
-- authenticator enrollment + sign-in for EVERY active privileged account.
-- This changes access policy only. It does not update/delete business records.
begin;
do $activation$
declare missing integer; relation record; existing_guard record; current_hook text; authenticator_id oid; current_database_id oid; authenticated_id oid;
begin
  if current_setting('auris.security_activation_confirm',true) is distinct from 'VERIFIED MFA RECOVERY AND STAGING' then
    raise exception 'Explicit staging, owner enrollment and recovery acceptance is required';
  end if;
  if to_regclass('auth.mfa_factors') is null then raise exception 'Supabase MFA is unavailable'; end if;
  if to_regprocedure('public.user_access_preflight()') is null then raise exception 'Existing module access preflight must be installed before MFA activation'; end if;
  select count(*) into missing from public.profiles p where p.role in ('admin','sephs_admin') and coalesce(p.status,'active')='active'
    and not exists(select 1 from auth.mfa_factors f where f.user_id=p.id and f.status='verified');
  if missing>0 then raise exception '% active privileged accounts must enroll before activation',missing; end if;
  select oid into authenticator_id from pg_roles where rolname='authenticator';
  select oid into authenticated_id from pg_roles where rolname='authenticated';
  select oid into current_database_id from pg_database where datname=current_database();
  if authenticator_id is null or authenticated_id is null then raise exception 'Required PostgREST roles are unavailable'; end if;
  current_hook:=current_setting('pgrst.db_pre_request',true);
  if coalesce(current_hook,'') not in ('','public.user_access_preflight','public.auris_security_pre_request') then raise exception 'Preserve and integrate the existing PostgREST request hook before activation'; end if;
  if coalesce(current_setting('pgrst.db_pre_config',true),'')<>'' then raise exception 'Review the existing PostgREST pre-config function before MFA activation'; end if;
  -- Database defaults and ALTER ROLE ... IN DATABASE settings are separate from
  -- pg_roles.rolconfig and can override a global role setting. Refuse an
  -- unfamiliar hook at any relevant scope, even when currently shadowed.
  if exists (
    select 1 from pg_db_role_setting s cross join lateral unnest(s.setconfig) setting(config)
    where s.setdatabase in (0,current_database_id) and s.setrole in (0,authenticator_id)
      and split_part(setting.config,'=',1)='pgrst.db_pre_request'
      and substr(setting.config,length('pgrst.db_pre_request=')+1) not in ('','public.user_access_preflight','public.auris_security_pre_request')
  ) then raise exception 'Preserve and integrate the existing PostgREST request hook before activation'; end if;
  if exists (
    select 1 from pg_db_role_setting s cross join lateral unnest(s.setconfig) setting(config)
    where s.setdatabase in (0,current_database_id) and s.setrole in (0,authenticator_id)
      and split_part(setting.config,'=',1)='pgrst.db_pre_config'
      and substr(setting.config,length('pgrst.db_pre_config=')+1)<>''
  ) then raise exception 'Review the existing PostgREST pre-config function before MFA activation'; end if;
  for relation in select c.oid,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity and c.relname<>'auris_account_security_policy' loop
    select p.polpermissive,p.polcmd,p.polroles,pg_get_expr(p.polqual,p.polrelid) as qualification,pg_get_expr(p.polwithcheck,p.polrelid) as check_expression
      into existing_guard from pg_policy p where p.polrelid=relation.oid and p.polname='auris_mfa_guard';
    if found then
      if existing_guard.polpermissive or existing_guard.polcmd<>'*' or existing_guard.polroles<>array[authenticated_id]
        or coalesce(existing_guard.qualification,'') !~ '^\( SELECT (public\.)?auris_mfa_satisfied\(\) AS auris_mfa_satisfied\)$'
        or coalesce(existing_guard.check_expression,'') !~ '^\( SELECT (public\.)?auris_mfa_satisfied\(\) AS auris_mfa_satisfied\)$' then
        raise exception 'Existing MFA guard on % has an unreviewed definition',relation.relname;
      end if;
    else
      execute format('create policy auris_mfa_guard on public.%I as restrictive for all to authenticated using ((select public.auris_mfa_satisfied())) with check ((select public.auris_mfa_satisfied()))',relation.relname);
    end if;
  end loop;
  -- Install only for this database. Do not change another database's hook or
  -- overwrite a preexisting hook with an unreviewed implementation.
  execute format('alter role authenticator in database %I set pgrst.db_pre_request=%L',current_database(),'public.auris_security_pre_request');
end;
$activation$;
insert into public.auris_account_security_policy(id,privileged_mfa_required,activated_at) values(true,true,now())
  on conflict(id) do update set privileged_mfa_required=true,activated_at=excluded.activated_at;
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
