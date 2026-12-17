-- TEST FIXTURE ONLY. Exact original update/delete-only boundary function.
-- Used to verify the reviewed 27 -> 31 trigger-event upgrade.
create or replace function public.guard_profile_administration_boundary()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,auth as $function$
declare actor public.profiles; actor_id uuid:=auth.uid(); changed_field text;
begin
  -- Auth service callbacks and reviewed internal provision/link operations do
  -- not carry a user subject. The server API explicitly authenticates its actor
  -- before using the service role. Neither route is exposed to browser callers.
  if auth.role()='service_role' or actor_id is null then
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  if auth.role() is distinct from 'authenticated' then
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
