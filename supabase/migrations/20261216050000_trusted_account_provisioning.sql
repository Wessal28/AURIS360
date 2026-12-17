-- Public Auth signup creates an identity only. Workspace membership and roles
-- are provisioned by the authorised server administration flow, which validates
-- the administrator and tenant before its service-only People/account RPC.
-- No profile/Auth rows, existing accounts, trigger bindings or ACLs are changed.
begin;
do $known_handler$
declare installed record; body_sha256 text;
begin
  select p.*,l.lanname into installed from pg_proc p join pg_language l on l.oid=p.prolang
    where p.oid=to_regprocedure('public.handle_new_user()');
  if not found then raise exception 'The reviewed existing signup handler is required';end if;
  body_sha256:=encode(sha256(convert_to(regexp_replace(installed.prosrc,E'\r\n?',E'\n','g'),'UTF8')),'hex');
  if installed.prorettype<>'pg_catalog.trigger'::regtype or installed.proretset or installed.lanname<>'plpgsql'
    or body_sha256 not in (
      '0a92eefb607a68f1236dd575369bf0af46293316346b55cbc48abd77973d4282',
      '9f6330ca68f2223600d859080e1f57c101c8834aa31ebfd4ca2c0384bc162a0b') then
    raise exception 'Existing signup handler differs from the reviewed released or hardened body';
  end if;
end;
$known_handler$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security invoker set search_path=pg_catalog as $function$
begin
  -- Workspace membership is created only by the authorised server administration flow.
  return new;
end;
$function$;
-- CREATE OR REPLACE retains the existing owner and ACL. Deliberately do not
-- install, remove or rebind any auth.users trigger: staging currently has none.
notify pgrst,'reload schema';
commit;
