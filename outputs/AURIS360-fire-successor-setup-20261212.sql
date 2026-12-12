-- FC-01: restore only successor/site links and their existing same-company reference guard.
-- Preserve records, IDs, ACLs, RLS policies and unrelated module/section guards.
begin;
set local lock_timeout='10s';
do $fire_reference_prerequisites$
declare item record;actual oid;existing regprocedure:=to_regprocedure('public.fire_reference_scope()');body_hash text;guard record;
begin
  for item in select * from (values ('fire_certificates'),('fire_equipment')) expected(table_name) loop
    if not exists(select 1 from pg_class where oid=to_regclass('public.'||item.table_name) and relkind in ('r','p') and relrowsecurity) then
      raise exception 'Existing Fire table public.% with reviewed RLS is required; no access policy was changed',item.table_name;
    end if;
  end loop;
  if to_regclass('public.sites') is null then raise exception 'Existing public.sites is required for Fire site links';end if;
  for item in select * from (values ('fire_certificates','id'),('fire_certificates','company_id'),
    ('fire_equipment','id'),('fire_equipment','company_id'),('sites','id'),('sites','company_id')) expected(table_name,column_name) loop
    select atttypid into actual from pg_attribute where attrelid=to_regclass('public.'||item.table_name)
      and attname=item.column_name and attnum>0 and not attisdropped;
    if actual is distinct from 'uuid'::regtype::oid then raise exception 'Existing Fire prerequisite %.% must be UUID',item.table_name,item.column_name;end if;
  end loop;
  for item in select * from (values ('fire_certificates','supersedes_certificate_id'),('fire_certificates','site_id'),('fire_equipment','site_id')) expected(table_name,column_name) loop
    select atttypid into actual from pg_attribute where attrelid=to_regclass('public.'||item.table_name)
      and attname=item.column_name and attnum>0 and not attisdropped;
    if actual is not null and actual<>'uuid'::regtype::oid then raise exception 'Existing Fire column %.% has an incompatible type; no cast or data repair was attempted',item.table_name,item.column_name;end if;
  end loop;
  if existing is not null then
    select p.*,md5(regexp_replace(p.prosrc,'\s+','','g')) source_hash into guard from pg_proc p where p.oid=existing;
    if guard.source_hash not in ('0cd6ab614430f58ac7078eaa95d37410','3c43dffd749d1a64830bff5702c72f7d')
      or guard.prosecdef is distinct from false or guard.prorettype<>'trigger'::regtype or guard.pronargs<>0
      or guard.prolang<>(select oid from pg_language where lanname='plpgsql')
      or regexp_replace(coalesce(array_to_string(guard.proconfig,','),''),'\s+','','g')<>'search_path=public,pg_temp' then
      raise exception 'Existing Fire reference helper differs from the reviewed original/corrected guard; no function was replaced';
    end if;
  end if;
end $fire_reference_prerequisites$;

alter table public.fire_certificates
  add column if not exists supersedes_certificate_id uuid references public.fire_certificates(id),
  add column if not exists site_id uuid references public.sites(id);
alter table public.fire_equipment add column if not exists site_id uuid references public.sites(id);

do $fire_reference_foreign_keys$
declare item record;source_column smallint;target_column smallint;source_table regclass;target_table regclass;
begin
  for item in select * from (values ('fire_certificates','supersedes_certificate_id','fire_certificates'),
    ('fire_certificates','site_id','sites'),('fire_equipment','site_id','sites')) expected(table_name,column_name,target_name) loop
    source_table:=to_regclass('public.'||item.table_name);target_table:=to_regclass('public.'||item.target_name);
    select attnum into source_column from pg_attribute where attrelid=source_table and attname=item.column_name and attnum>0 and not attisdropped;
    select attnum into target_column from pg_attribute where attrelid=target_table and attname='id' and attnum>0 and not attisdropped;
    if not exists(select 1 from pg_constraint c where c.conrelid=source_table and c.contype='f' and c.conkey=array[source_column]
      and c.confrelid=target_table and c.confkey=array[target_column] and c.confdeltype='a' and c.confupdtype='a'
      and not c.condeferrable and c.convalidated)
      or exists(select 1 from pg_constraint c where c.conrelid=source_table and c.contype='f' and source_column=any(c.conkey)
        and (c.conkey is distinct from array[source_column] or c.confrelid<>target_table or c.confkey is distinct from array[target_column]
          or c.confdeltype<>'a' or c.confupdtype<>'a' or c.condeferrable or not c.convalidated)) then
      raise exception 'Existing Fire foreign key %.% differs from its reviewed reference; no relationship was rewritten',item.table_name,item.column_name;
    end if;
  end loop;
end $fire_reference_foreign_keys$;

do $fire_reference_function$
declare existing regprocedure:=to_regprocedure('public.fire_reference_scope()');source_hash text;
begin
  select md5(regexp_replace(prosrc,'\s+','','g')) into source_hash from pg_proc where oid=existing;
  if existing is null or source_hash='0cd6ab614430f58ac7078eaa95d37410' then
    -- Qualifying the relation as previous_certificate avoids the trigger OLD pseudo-record ambiguity.
    -- CREATE OR REPLACE preserves owner and ACL when correcting the exact reviewed original body.
    execute $definition$create or replace function public.fire_reference_scope() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if tg_table_name='fire_certificates' then
    if new.supersedes_certificate_id=new.id then raise exception 'A certificate cannot replace itself'; end if;
    if new.supersedes_certificate_id is not null and not exists
      (select 1 from public.fire_certificates previous_certificate where previous_certificate.id=new.supersedes_certificate_id and previous_certificate.company_id=new.company_id) then
      raise exception 'Previous certificate must belong to the same company';
    end if;
  end if;
  if new.site_id is not null and not exists
    (select 1 from public.sites s where s.id=new.site_id and s.company_id=new.company_id) then
    raise exception 'Site or area must belong to the same company';
  end if;
  return new;
end $$;$definition$;
  end if;
end $fire_reference_function$;

do $fire_reference_triggers$
declare item record;existing record;
begin
  for item in select * from (values
    ('fire_certificates','fire_certificate_reference_scope','create trigger fire_certificate_reference_scope before insert or update of supersedes_certificate_id,site_id,company_id on public.fire_certificates for each row execute function public.fire_reference_scope()'),
    ('fire_equipment','fire_equipment_reference_scope','create trigger fire_equipment_reference_scope before insert or update of site_id,company_id on public.fire_equipment for each row execute function public.fire_reference_scope()')
  ) expected(table_name,trigger_name,definition) loop
    select t.*,pg_get_triggerdef(t.oid) definition into existing from pg_trigger t
      where t.tgrelid=to_regclass('public.'||item.table_name) and t.tgname=item.trigger_name and not t.tgisinternal;
    if not found then execute item.definition;
    elsif lower(regexp_replace(replace(existing.definition,'public.',''),'\s+','','g')) is distinct from
      lower(regexp_replace(replace(item.definition,'public.',''),'\s+','','g')) or existing.tgenabled not in ('O','A') then
      raise exception 'Existing Fire trigger % differs or is disabled; no trigger was overwritten',item.trigger_name;
    end if;
  end loop;
end $fire_reference_triggers$;
notify pgrst,'reload schema';
commit;
