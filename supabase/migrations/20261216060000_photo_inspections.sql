-- Photo Inspection pilot. No projects, user access, templates or notifications
-- are enabled by installation. Files are written only by the authenticated API.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public;

create schema photo_pilot;
revoke all on schema photo_pilot from public, anon, authenticated, service_role;

do $storage$
begin
  -- Vanilla PostgreSQL CI has no Storage API. Refuse any pre-existing bucket:
  -- never change the visibility of an existing object or adopt unknown files.
  if to_regclass('storage.buckets') is null and to_regclass('storage.objects') is null then
    raise notice 'Storage absent. Database replay only.';
    return;
  end if;
  if not exists (select 1 from pg_class where oid=to_regclass('storage.objects') and relrowsecurity) then
    raise exception 'Storage object row security is required';
  end if;
  insert into storage.buckets (id,name,public) values ('photo-inspections','photo-inspections',false);
  execute $policy$create policy photo_inspection_service_only on storage.objects
    as restrictive for all to anon, authenticated
    using (bucket_id <> 'photo-inspections') with check (bucket_id <> 'photo-inspections')$policy$;
  if exists (select 1 from pg_class where oid=to_regclass('storage.buckets') and relrowsecurity) then
    execute $policy$create policy photo_inspection_bucket_guard on storage.buckets
      as restrictive for all to anon, authenticated
      using (id <> 'photo-inspections') with check (id <> 'photo-inspections')$policy$;
  end if;
end $storage$;

create table photo_pilot.projects (
  site_id uuid primary key references public.sites(id),
  company_id uuid not null references public.companies(id),
  enabled boolean not null default false,
  ai_enabled boolean not null default false,
  max_files integer not null default 12 check (max_files between 1 and 30),
  max_mb integer not null default 10 check (max_mb between 1 and 20),
  unique (company_id,site_id)
);
create table photo_pilot.templates (
  company_id uuid not null references public.companies(id),
  site_id uuid,
  foreign key(company_id,site_id) references photo_pilot.projects(company_id,site_id),
  approved_by uuid not null references public.profiles(id),
  approved_at timestamptz not null default now(),
  spec jsonb not null check (jsonb_typeof(spec)='object' and spec ?& array['name','version','paper','form_ref','matrix_version','thresholds']
    and spec->>'paper' in ('A3','A4') and (spec->>'score_rule' is null or spec->>'score_rule'='mean_applicable')
    and jsonb_typeof(spec->'thresholds')='array' and jsonb_array_length(spec->'thresholds')=4
    and 1<(spec#>>'{thresholds,0}')::int and (spec#>>'{thresholds,0}')::int<(spec#>>'{thresholds,1}')::int
    and (spec#>>'{thresholds,1}')::int<(spec#>>'{thresholds,2}')::int and (spec#>>'{thresholds,2}')::int<(spec#>>'{thresholds,3}')::int
    and (spec#>>'{thresholds,3}')::int<=25),
  unique nulls not distinct(company_id,site_id)
);
-- A member is bound to a specific existing site grant; a revoked grant
-- does not spring back to life if a different grant is made later.
create table photo_pilot.members (
  site_id uuid not null references photo_pilot.projects(site_id),
  user_id uuid not null references public.profiles(id),
  access_id uuid not null,
  can_edit boolean not null default false,
  can_issue boolean not null default false,
  can_receive boolean not null default false,
  can_own boolean not null default false,
  owner_channel text not null default 'in_app' check(owner_channel in ('in_app','email','whatsapp')),
  verified_email text,
  verified_whatsapp text,
  primary key (site_id,user_id)
);
create table photo_pilot.inspections (
  id uuid primary key,
  site_id uuid not null,
  company_id uuid not null,
  foreign key(company_id,site_id) references photo_pilot.projects(company_id,site_id),
  author_id uuid not null,
  reference text not null unique,
  version integer not null default 0,
  revision integer not null default 0,
  issued_version integer,
  created_at timestamptz not null default now()
);
create table photo_pilot.versions (
  inspection_id uuid not null references photo_pilot.inspections,
  version integer not null,
  body jsonb not null,
  actor uuid not null,
  saved_at timestamptz not null default now(),
  primary key(inspection_id,version)
);
create table photo_pilot.photos (
  id uuid primary key,
  inspection_id uuid not null references photo_pilot.inspections,
  path text not null unique,
  original_path text not null unique,
  uploader uuid not null,
  uploaded_at timestamptz not null default now(),
  unique (inspection_id,id)
);
create table photo_pilot.jobs (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null,
  photo_id uuid not null,
  foreign key (inspection_id,photo_id) references photo_pilot.photos(inspection_id,id),
  note text, actor uuid not null, model text not null, prompt_version text not null,
  state text not null default 'queued' check (state in ('queued','running','complete','failed')),
  attempt int not null default 0,
  reason text,
  suggestions jsonb not null default '[]',
  queued_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz, finished_at timestamptz
);
create unique index photo_job_active on photo_pilot.jobs(photo_id) where state in ('queued','running');
create index photo_job_source on photo_pilot.jobs(inspection_id,queued_at);
create table photo_pilot.previews (
  id uuid primary key,
  inspection_id uuid not null,
  version integer not null,
  foreign key (inspection_id,version) references photo_pilot.versions,
  actor uuid not null,
  path text not null unique,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  retired_at timestamptz,
  removed_at timestamptz
);
create unique index photo_preview_active on photo_pilot.previews(inspection_id,version,actor) where retired_at is null;
create table photo_pilot.revisions (
  id uuid primary key references photo_pilot.previews,
  inspection_id uuid not null references photo_pilot.inspections,
  revision integer not null,
  version integer not null,
  issuer_id uuid not null,
  issued_at timestamptz not null default now(),
  unique (inspection_id,revision),
  unique (inspection_id,version)
);
create table photo_pilot.tasks (
  inspection_id uuid not null references photo_pilot.inspections,
  task_id uuid not null,
  finding_id uuid not null,
  action_id uuid not null unique references public.action_tracker(id),
  owner_id uuid not null,
  primary key(inspection_id,task_id)
);
create table photo_pilot.revision_tasks (
  revision_id uuid references photo_pilot.revisions,
  action_id uuid references photo_pilot.tasks(action_id),
  primary key(revision_id,action_id)
);
create table photo_pilot.deliveries (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references photo_pilot.revisions,
  user_id uuid not null,
  scope text not null check (scope in ('action','report')),
  channel text not null check (channel in ('in_app','email','whatsapp')),
  state text not null check(state in ('queued','sending','sent','delivered','failed','unknown')),
  attempt int not null default 0,
  deferred_count int not null default 0 check(deferred_count between 0 and attempt),
  deliver_after timestamptz not null default now(),
  provider_ref text, reason text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (revision_id,user_id,channel)
);
create index photo_delivery_queue on photo_pilot.deliveries(channel,state,deliver_after,created_at);
create table photo_pilot.attempts (
  delivery_id uuid not null references photo_pilot.deliveries,
  attempt int not null,
  state text not null,
  channel text not null,
  provider_ref text,
  reason text,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(delivery_id,attempt),
  unique(channel,provider_ref)
);

-- Access rules parallel user_access_allowed for explicit, server-authenticated
-- actors and prospective recipients. The API also evaluates the JWT directly.
create function photo_pilot.permitted(p public.profiles, module text, op text)
returns boolean language sql stable set search_path=pg_catalog as $$
  select coalesce(p.role='sephs_admin' or not exists (
    select 1 from unnest(array[split_part(module,'.',1),module]) k
    where p.permissions->'access_v1'->k->>'view'='false' or p.permissions->'access_v1'->k->>op='false'
  ),false)
$$;
create view photo_pilot.access as
select c.id company_id, s.id site_id, p.id user_id, coalesce(nullif(btrim(p.full_name),''),'Unnamed user') as name,
  s.name project, coalesce(nullif(s.timezone,''),'UTC') as zone, g.enabled, g.ai_enabled, g.max_files, g.max_mb,
  g.enabled and a.access_level='read_write' and m.can_edit and p.role in ('admin','sephs_admin','hse_manager','hse_officer','site_manager','manager','auditor','inspector','supervisor')
    and photo_pilot.permitted(p,'inspection.custom','edit') as can_edit,
  photo_pilot.permitted(p,'inspection.custom','create') as can_create,
  m.can_issue and a.access_level='read_write' and p.role in ('admin','sephs_admin','hse_manager','hse_officer','site_manager','manager')
    and photo_pilot.permitted(p,'inspection.custom','view') as can_archive,
  g.enabled and a.access_level='read_write' and m.can_issue and p.role in ('admin','sephs_admin','hse_manager','hse_officer','site_manager','manager')
    and photo_pilot.permitted(p,'inspection.custom','edit') and photo_pilot.permitted(p,'inspection.custom','approve') as can_issue,
  p.role in ('admin','sephs_admin','hse_manager','hse_officer','site_manager','manager','executive','auditor','inspector','supervisor') and m.can_receive and photo_pilot.permitted(p,'inspection.custom','view') as can_receive,
  p.role in ('admin','sephs_admin','hse_manager','hse_officer','site_manager','manager','executive','auditor','supervisor') and m.can_own and photo_pilot.permitted(p,'actions','view') and photo_pilot.permitted(p,'actions','edit') and a.access_level='read_write'
    and (c.module_access is null or 'actions'=any(c.module_access)) as can_own,
  p.role in ('admin','sephs_admin','hse_manager','hse_officer','site_manager','manager','executive','auditor','supervisor')
    and photo_pilot.permitted(p,'actions','view') and (c.module_access is null or 'actions'=any(c.module_access)) as can_view_actions,
  p.role in ('admin','sephs_admin','hse_manager','hse_officer','site_manager','manager','executive','auditor','supervisor')
    and photo_pilot.permitted(p,'actions','create') and (c.module_access is null or 'actions'=any(c.module_access)) as can_assign,
  case when m.verified_email=coalesce(nullif(p.real_email,''),case when not p.synthetic_email then p.email end)
    and m.verified_email ~ '^[^[:space:];,<>@]+@[^[:space:];,<>@]+$'
    and coalesce(n.email_enabled,true) and coalesce(ns.email_enabled,true) and coalesce(ns.notify_on_audit,true)
    then m.verified_email end as email,
  case when m.verified_whatsapp=p.whatsapp_phone and m.verified_whatsapp ~ '^\+?[1-9][0-9]{6,14}$'
    and p.whatsapp_opted_in_at is not null and (p.whatsapp_opted_out_at is null or p.whatsapp_opted_out_at<p.whatsapp_opted_in_at)
    and p.preferred_notification_channel='whatsapp' and coalesce(n.whatsapp_enabled,true)
    and w.enabled and w.phone_number_id ~ '^[0-9]+$' then m.verified_whatsapp end as whatsapp,
  case when p.preferred_notification_channel=m.owner_channel then m.owner_channel else 'in_app' end as owner_channel,
  w.phone_number_id,
  coalesce(pr.spec,co.spec,'{"name":"AURIS 360","version":"1","form_ref":"AURIS-PI","matrix_version":"1","thresholds":[5,10,15,20],"paper":"A4","score_rule":null}'::jsonb) as template
from photo_pilot.projects g
join public.companies c on c.id=g.company_id and c.active and (c.module_access is null or 'inspection'=any(c.module_access))
join public.sites s on s.id=g.site_id and s.company_id=c.id and s.active and s.status='active'
join photo_pilot.members m on m.site_id=s.id
join public.profiles p on p.id=m.user_id and p.status='active' and (p.company_id=c.id or p.role='sephs_admin')
join public.user_site_access a on a.id=m.access_id and a.user_id=p.id and a.company_id=c.id and a.site_id=s.id and a.access_level in ('read_write','read_only')
left join public.notification_settings ns on ns.company_id=c.id
left join public.notification_user_preferences n on n.company_id=c.id and n.profile_id=p.id
left join public.whatsapp_channel_settings w on w.company_id=c.id
left join photo_pilot.templates pr on pr.company_id=c.id and pr.site_id=s.id
left join photo_pilot.templates co on co.company_id=c.id and co.site_id is null;

set local search_path=pg_catalog,photo_pilot;
create function photo_pilot.action_held(id_in uuid) returns boolean
language sql stable security definer set search_path=pg_catalog,photo_pilot as $$
  select exists(select 1 from tasks t join inspections i on i.id=t.inspection_id
    join access a on a.site_id=i.site_id and a.company_id=i.company_id and a.user_id=auth.uid()
    where t.action_id=id_in and a.can_view_actions and (a.can_issue or (t.owner_id=a.user_id and a.can_own)
      or (a.can_receive and exists(select 1 from revision_tasks rt join deliveries d on d.revision_id=rt.revision_id
          where rt.action_id=t.action_id and d.user_id=a.user_id and d.scope='report'))))
$$;
-- Narrow only rows created by this workflow. Do not grant any new MAP rights.
do $preflight$
begin
 if exists(select 1 from public.action_tracker where source_module='inspection' and action_no like 'photo:%') then
   raise exception 'Photo action prefix already in use; confirm previous records before installation';
 end if;
 if not (select relrowsecurity from pg_class where oid='public.action_tracker'::regclass) then
   raise exception 'Existing MAP row security is required';
 end if;
end $preflight$;
create policy photo_project_action on public.action_tracker as restrictive for all to authenticated
  using (source_module is distinct from 'inspection' or coalesce(action_no,'') not like 'photo:%' or photo_pilot.action_held(id))
  with check (source_module is distinct from 'inspection' or coalesce(action_no,'') not like 'photo:%' or photo_pilot.action_held(id));

create function photo_pilot.keep_assignment() returns trigger
language plpgsql security definer set search_path=pg_catalog,photo_pilot as $$
begin
  if old.source_module='inspection' and old.action_no like 'photo:%' then
    if (new.id,new.company_id,new.site_id,new.source_module,new.source_type,new.source_id,new.source_ref,new.action_no,
        new.assigned_to_id,new.assigned_to_name,new.responsible)
       is distinct from (old.id,old.company_id,old.site_id,old.source_module,old.source_type,old.source_id,old.source_ref,
        old.action_no,old.assigned_to_id,old.assigned_to_name,old.responsible) then
      raise exception 'The issued task and owner must stay linked to the original photo finding' using errcode='PT409';
    end if;
  elsif new.source_module='inspection' and new.action_no like 'photo:%' then
    raise exception 'Existing actions cannot be converted to photo tasks' using errcode='PT409';
  end if;
  return new;
end $$;
create trigger keep_photo_assignment before update on public.action_tracker
for each row when ((old.source_module='inspection' and old.action_no like 'photo:%')
                or (new.source_module='inspection' and new.action_no like 'photo:%')) execute function photo_pilot.keep_assignment();

create function photo_pilot.photo_list(i uuid,b jsonb) returns jsonb
language sql stable set search_path=pg_catalog,photo_pilot as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'path',p.path) order by ord),'[]')
  from jsonb_array_elements(b->'photos') with ordinality x(item,ord)
  join photos p on p.inspection_id=i and p.id=(item->>'id')::uuid
$$;
create function photo_pilot.job_list(i uuid,b jsonb) returns jsonb
language sql stable set search_path=pg_catalog,photo_pilot as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',j.id,'photo_id',j.photo_id,'state',j.state,'reason',j.reason,
    'suggestions',j.suggestions) order by j.queued_at desc),'[]')
  from jobs j where j.inspection_id=i and b->'photos' @> jsonb_build_array(jsonb_build_object('id',j.photo_id))
$$;

-- Verify source relationships even for unfinished drafts. A newly attached
-- file must be explicitly selected; deleted/retired files cannot reappear.
create function photo_pilot.validate_links(i inspections,b jsonb,cap integer) returns void
language plpgsql stable set search_path=pg_catalog,photo_pilot as $$
declare r jsonb;
begin
  if not coalesce(jsonb_typeof(b)='object' and jsonb_typeof(b->'photos')='array' and jsonb_typeof(b->'findings')='array'
    and jsonb_array_length(b->'photos')<=cap and jsonb_array_length(b->'findings')<=100
    and jsonb_array_length(coalesce(b->'recipients','[]'))<=25 and octet_length(b::text)<=2000000,false) then
    raise exception 'Invalid inspection size or draft' using errcode='PT400';
  end if;
  if (select count(distinct (p->>'id')::uuid) from jsonb_array_elements(b->'photos') p)<>jsonb_array_length(b->'photos')
    or jsonb_array_length(photo_list(i.id,b))<>jsonb_array_length(b->'photos')
    or exists(select 1 from jsonb_array_elements(b->'findings') f,jsonb_array_elements_text(f->'photo_ids') ref(id)
       where not b->'photos' @> jsonb_build_array(jsonb_build_object('id',ref.id)))
    or (select count(distinct (f->>'id')::uuid) from jsonb_array_elements(b->'findings') f)<>jsonb_array_length(b->'findings')
    or exists(select 1 from jsonb_array_elements(b->'findings') f,jsonb_array_elements(f->'actions') a
       group by (a->>'id')::uuid having count(*)>1 or (a->>'id')::uuid is null) then
    raise exception 'Invalid evidence, finding or action link' using errcode='PT400';
  end if;
  if exists(select 1 from jsonb_array_elements(b->'findings') f,jsonb_array_elements(f->'actions') a
    where nullif(a->>'owner_id','') is not null and not exists(select 1 from access m where m.site_id=i.site_id
      and m.can_own and m.user_id=(a->>'owner_id')::uuid)) then
    raise exception 'Choose a current project action owner' using errcode='PT403';
  end if;
  for r in select value from jsonb_array_elements(b->'reviews') loop
    if not exists(select 1 from jobs j, jsonb_array_elements(j.suggestions) s
      where j.inspection_id=i.id and j.state='complete' and s->>'id'=r->>'suggestion_id'
      and b->'photos' @> jsonb_build_array(jsonb_build_object('id',j.photo_id))
      and (r->>'disposition'='dismissed' or (r->>'disposition' in ('accepted','edited','merged') and
        exists(select 1 from jsonb_array_elements(b->'findings') f where f->>'id'=r->>'finding_id'
        and f->'photo_ids' @> jsonb_build_array(j.photo_id))))) then
      raise exception 'Suggestion is not linked to this evidence' using errcode='PT400';
    end if;
  end loop;
  for r in select value from jsonb_array_elements(b->'recipients') loop
    if not exists(select 1 from access x where x.site_id=i.site_id and x.can_receive and x.user_id=(r->>'user_id')::uuid
      and jsonb_typeof(r->'channels')='array' and r->'channels' <@ '["email","whatsapp"]'::jsonb
      and (not (r->'channels' ? 'email') or x.email is not null)
      and (not (r->'channels' ? 'whatsapp') or x.whatsapp is not null)) then
      raise exception 'Choose an eligible report recipient and channel' using errcode='PT403';
    end if;
  end loop;
end $$;


create function photo_pilot.prior_periods(i inspections,m access,b jsonb) returns jsonb
language sql stable set search_path=pg_catalog,photo_pilot as $$
  with prior as (
    select distinct on (r.inspection_id) v.snapshot->'body' x,v.snapshot#>>'{template,score_rule}' as rule,
           r.issued_at,r.id
    from revisions r join previews v on v.id=r.id join inspections h on h.id=r.inspection_id
    where h.company_id=i.company_id and h.site_id=i.site_id and h.id<>i.id and r.revision=h.revision
      and ((r.issuer_id=m.user_id and m.can_archive) or (m.can_receive and exists(
        select 1 from deliveries d where d.revision_id=r.id and d.user_id=m.user_id and d.scope='report')))
    order by r.inspection_id,r.revision desc
  ), ratings as (
    select distinct on(x->>'date') x->>'date' day_key, (select round(avg(value::numeric)*2,1)
      from jsonb_each_text(x->'ratings') where value in ('1','3','5')) score
    from prior
    where rule='mean_applicable' and m.template->>'score_rule'=rule and x->>'date'<coalesce(nullif(b->>'period_start',''),b->>'date')
      and (select count(*) from jsonb_each_text(x->'ratings') where value in ('1','3','5','N/A'))=9
    order by x->>'date' desc, issued_at desc,id limit 2
  ), talks as (
    select distinct on(x->>'period_end',x->>'period_start') (x->>'period_start')||' to '||(x->>'period_end') as period,
      (x#>>'{metrics,toolbox_talks}')::numeric as n
    from prior where jsonb_typeof(x#>'{metrics,toolbox_talks}')='number'
      and nullif(x->>'period_start','') is not null
      and nullif(x->>'period_end','')<coalesce(nullif(b->>'period_start',''),b->>'date')
    order by x->>'period_end' desc,x->>'period_start' desc,issued_at desc,id limit 2
  )
  select jsonb_build_object('ratings',coalesce((select jsonb_object_agg(day_key,score) from ratings where score is not null),'{}'),
    'toolbox_talks',coalesce((select jsonb_object_agg(period,n) from talks),'{}'))
$$;

-- Lock existing task states before freezing/rechecking the snapshot. An
-- issued stable task may be revised only through the existing MAP editor.
create function photo_pilot.freeze(i inspections,m access,b jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,photo_pilot as $$
declare f jsonb; a jsonb; owner_name text; risk integer; band text; row_data public.action_tracker;
  task_rows jsonb; approved jsonb:='[]'; task_link tasks; selected jsonb:='[]'; today date;
begin
  perform validate_links(i,b,m.max_files);
  if nullif(btrim(b->>'location'),'') is null or (b->>'date')::date is null or coalesce(jsonb_array_length(b->'recipients'),0)<1 then
    raise exception 'A date, location and report recipients are required' using errcode='PT400';
  end if;
  today:=(now() at time zone m.zone)::date;
  for f in select value from jsonb_array_elements(b->'findings') where value->'confirmed'='true'::jsonb loop
    if not coalesce((f->>'likelihood')::int between 1 and 5 and (f->>'severity')::int between 1 and 5
       and length(btrim(f->>'observation'))>0 and length(btrim(f->>'hazard'))>0 and length(btrim(f->>'category'))>0
       and jsonb_array_length(f->'actions')<=20,false) then
      raise exception 'Confirm the finding and its risk inputs' using errcode='PT400';
    end if;
    risk:=(f->>'likelihood')::int*(f->>'severity')::int;
    select (array['Very low','Low','Medium','High','Very high'])[1+count(*)::integer] into band
      from jsonb_array_elements_text(m.template->'thresholds') t where risk>=t::int;
    task_rows:='[]';
    for a in select value from jsonb_array_elements(f->'actions') loop
      if not m.can_assign or nullif(btrim(a->>'description'),'') is null or nullif(a->>'due_date','')::date is null then
        raise exception 'Action assignment permission, description and due date are required' using errcode='PT400';
      end if;
      select x.name into owner_name from access x where x.site_id=i.site_id and x.can_own and x.user_id=(a->>'owner_id')::uuid;
      if not found then raise exception 'Action owner is unavailable' using errcode='PT403'; end if;
      select * into task_link from tasks t where t.inspection_id=i.id and t.task_id=(a->>'id')::uuid;
      row_data:=null;
      if found then
        select * into row_data from public.action_tracker where id=task_link.action_id and company_id=i.company_id
          and source_id=i.id and assigned_to_id=task_link.owner_id for update;
        if not found or task_link.finding_id<>(f->>'id')::uuid or task_link.owner_id<>(a->>'owner_id')::uuid
          or row_data.description is distinct from a->>'description' or row_data.target_date is distinct from (a->>'due_date')::date then
          raise exception 'An issued task changed. Check the current Master Action Plan record first' using errcode='PT409';
        end if;
      end if;
      task_rows:=task_rows||jsonb_build_array(a||jsonb_build_object('owner_name',owner_name,'status',coalesce(row_data.status,'open'),
        'completion_date',coalesce(row_data.completed_date,row_data.completion_date)));
    end loop;
    approved:=approved||jsonb_build_array(f||jsonb_build_object('risk',risk,'band',band,'actions',task_rows));
  end loop;
  -- Only the evidence bound to confirmed findings is copied to the PDF renderer.
  select coalesce(jsonb_agg(x.item order by x.ord),'[]') into selected
  from jsonb_array_elements(b->'photos') with ordinality x(item,ord)
  where exists(select 1 from jsonb_array_elements(approved) el where el->'photo_ids' ? (item->>'id'));
  return jsonb_build_object('reference',i.reference,'project',m.project,'revision',i.revision+1,'issuer',m.name,
    'submitted_date',today,'trends',prior_periods(i,m,b),'template',m.template,'body',(b-'reviews'-'recipients')||jsonb_build_object('findings',approved,'photos',selected));
end $$;

create function photo_pilot.publish(i inspections,m access,b jsonb,v previews,enabled_owner_channels jsonb) returns void
language plpgsql set search_path=pg_catalog,photo_pilot as $$
declare f jsonb; a jsonb; task uuid; assigned uuid; r jsonb;
begin
  insert into revisions(id,inspection_id,revision,version,issuer_id) values(v.id,i.id,i.revision+1,i.version,m.user_id);
  for f in select value from jsonb_array_elements(v.snapshot#>'{body,findings}') loop
    for a in select value from jsonb_array_elements(f->'actions') loop
      task:=(a->>'id')::uuid;
      select t.action_id into assigned from tasks t where t.inspection_id=i.id and t.task_id=task;
      if not found then
        assigned:=gen_random_uuid();
        -- Use the exact profile ID, not the legacy responsible-name email
        -- route which includes action contents and resolves names globally.
        insert into public.action_tracker(id,company_id,site_id,source_module,source_type,source_id,source_ref,action_no,
          action_ref,title,description,assigned_to_id,assigned_to_name,assigned_date,assigned_by,target_date,due_date,
          status,requires_verification,created_by)
        values(assigned,i.company_id,i.site_id,'inspection','inspection',i.id,i.reference,'photo:'||task,
          'MAP-PI-'||upper(substr(assigned::text,1,8)),left(a->>'description',180),a->>'description',
          (a->>'owner_id')::uuid,a->>'owner_name',(v.snapshot->>'submitted_date')::date,m.name,(a->>'due_date')::date,
          (a->>'due_date')::date,'open',true,m.user_id);
        insert into tasks(inspection_id,task_id,finding_id,action_id,owner_id)
          values(i.id,task,(f->>'id')::uuid,assigned,(a->>'owner_id')::uuid);
      end if;
      insert into revision_tasks(revision_id,action_id) values(v.id,assigned);
    end loop;
  end loop;
  for r in select value from jsonb_array_elements(b->'recipients') loop
    insert into deliveries(revision_id,user_id,scope,channel,state)
      values(v.id,(r->>'user_id')::uuid,'report','in_app','delivered');
    insert into deliveries(revision_id,user_id,scope,channel,state)
      select v.id,(r->>'user_id')::uuid,'report',value,'queued' from jsonb_array_elements_text(r->'channels');
  end loop;
  insert into deliveries(revision_id,user_id,scope,channel,state)
    select distinct v.id,t.owner_id,'action','in_app','delivered' from revision_tasks rt join tasks t using(action_id)
    where rt.revision_id=v.id on conflict (revision_id,user_id,channel) do nothing;
  -- Never send an additional action notice to a selected report recipient.
  insert into deliveries(revision_id,user_id,scope,channel,state)
    select d.revision_id,d.user_id,'action',x.owner_channel,'queued'
    from deliveries d join access x on x.user_id=d.user_id and x.site_id=i.site_id
    where d.revision_id=v.id and d.scope='action' and d.channel='in_app'
      and jsonb_typeof(enabled_owner_channels)='array' and enabled_owner_channels ? x.owner_channel
      and ((x.owner_channel='email' and x.email is not null) or (x.owner_channel='whatsapp' and x.whatsapp is not null));
  update inspections set revision=i.revision+1,issued_version=i.version where id=i.id;
end $$;

create function photo_pilot.live_actions(rev uuid) returns jsonb
language sql stable set search_path=pg_catalog,photo_pilot as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'description',a.description,'status',a.status,'finding_id',t.finding_id,
      'inspection_id',t.inspection_id,'completion_date',coalesce(a.completed_date,a.completion_date)) order by t.task_id),'[]')
    from revision_tasks rt join tasks t using(action_id) join public.action_tracker a on a.id=t.action_id
    where rt.revision_id=rev
$$;

create function photo_pilot.read_authorized(reader_id uuid,company uuid,op text,args jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog,photo_pilot as $$
declare result jsonb;
begin
  if op='projects' then
    return jsonb_build_object('projects',(
      select coalesce(jsonb_agg(jsonb_build_object('site_id',m.site_id,'name',m.project,'can_edit',m.can_edit,'can_create',m.can_create,
        'can_issue',m.can_issue,'template',m.template,'ai_enabled',m.ai_enabled,'max_mb',m.max_mb,'max_files',m.max_files,
        'people',(select coalesce(jsonb_agg(jsonb_build_object('id',x.user_id,'name',x.name,'email_ok',x.email is not null,
           'whatsapp_ok',x.whatsapp is not null,'owner_channel',
           case when (x.owner_channel='email' and x.email is not null) or (x.owner_channel='whatsapp' and x.whatsapp is not null)
             then x.owner_channel else 'in_app' end,'can_receive',x.can_receive,'can_own',x.can_own and m.can_assign) order by x.name,x.user_id),'[]')
           from access x where x.site_id=m.site_id and (x.can_receive or (x.can_own and m.can_assign))))
        order by m.project,m.site_id),'[]')
      from access m where m.company_id=company and m.user_id=reader_id and m.can_edit));
  elsif op='list' then
    return jsonb_build_object(
      'drafts',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'site_id',i.site_id,'location',b.body->>'location',
           'date',b.body->>'date','version',i.version,'revision',i.revision,'issued_version',i.issued_version) order by b.saved_at desc),'[]')
         from inspections i join versions b on b.inspection_id=i.id and b.version=i.version
         join access m on m.site_id=i.site_id and m.user_id=reader_id where i.company_id=company and m.can_edit
           and (i.author_id=reader_id or m.can_issue)),
      'reports',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'inspection_id',i.id,'reference',i.reference,
           'project',v.snapshot->>'project','revision',r.revision,'issued_at',r.issued_at,'issuer',v.snapshot->>'issuer')
           order by r.issued_at desc),'[]')
         from revisions r join inspections i on i.id=r.inspection_id join previews v on v.id=r.id
         join access m on m.site_id=i.site_id and m.user_id=reader_id where i.company_id=company
         and ((r.issuer_id=reader_id and m.can_archive) or (m.can_receive and exists(
           select 1 from deliveries d where d.revision_id=r.id and d.user_id=reader_id and d.scope='report')))),
      'actions',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'inspection_id',i.id,'finding_id',t.finding_id,
           'description',a.description,'status',a.status) order by a.target_date,a.id),'[]')
         from tasks t join inspections i on i.id=t.inspection_id join public.action_tracker a on a.id=t.action_id
         join access m on m.site_id=i.site_id and m.user_id=reader_id where i.company_id=company and m.can_own and t.owner_id=reader_id));
  elsif op='report' then
    select jsonb_build_object('id',r.id,'path',v.path,'reference',i.reference,'revision',r.revision,'inspection_id',i.id,
       'deliveries',case when r.issuer_id=reader_id then (select jsonb_agg(jsonb_build_object('id',d.id,'name',p.full_name,
        'channel',d.channel,'scope',d.scope,'state',d.state) order by p.full_name,d.channel)
        from deliveries d left join public.profiles p on p.id=d.user_id where d.revision_id=r.id) else '[]'::jsonb end,
       'actions',case when m.can_view_actions then live_actions(r.id) else '[]'::jsonb end) into result
    from revisions r join inspections i on i.id=r.inspection_id join previews v on v.id=r.id
    join access m on m.site_id=i.site_id and m.user_id=reader_id where i.company_id=company and r.id=(args->>'id')::uuid
      and ((r.issuer_id=reader_id and m.can_archive) or (m.can_receive and exists(
        select 1 from deliveries d where d.revision_id=r.id and d.user_id=reader_id and d.scope='report')));
  elsif op='action' then
    select jsonb_build_object('id',a.id,'inspection_id',i.id,'finding_id',t.finding_id,'description',a.description,
      'status',a.status,'reference',i.reference,'observation',f->>'observation',
      'photos',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'path',p.path) order by x.ord),'[]')
         from jsonb_array_elements_text(f->'photo_ids') with ordinality x(ref,ord)
         join photos p on p.id=x.ref::uuid and p.inspection_id=i.id)) into result
    from tasks t join inspections i on i.id=t.inspection_id join public.action_tracker a on a.id=t.action_id
    join revision_tasks rt on rt.action_id=a.id join revisions r on r.id=rt.revision_id join previews v on v.id=r.id
    join access m on m.site_id=i.site_id and m.user_id=reader_id cross join jsonb_array_elements(v.snapshot#>'{body,findings}') f
    where i.company_id=company and a.id=(args->>'id')::uuid and (f->>'id')::uuid=t.finding_id and m.can_view_actions
      and ((t.owner_id=reader_id and m.can_own) or m.can_issue or (m.can_receive and exists(
        select 1 from deliveries d where d.revision_id=r.id and d.user_id=reader_id and d.scope='report')))
    order by r.revision desc limit 1;
  end if;
  if result is null then raise exception 'Record unavailable' using errcode='PT403'; end if;
  return result;
end $$;

create function photo_pilot.worker(op text,args jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,photo_pilot as $$
declare j jobs; d deliveries; u access; dst text; a attempts; state_out text:=args->>'state';
  provider text:=nullif(args->>'provider_ref',''); garbage_list jsonb; orphaned jsonb; retire_ids uuid[]; defer_until timestamptz;
begin
  if op='claim_job' then
    -- Reclaim a dead worker at most once. A late completion must match
    -- the current attempt and can never modify the underlying draft.
    loop
      select * into j from jobs where state='queued' or (state='running' and claimed_at<now()-interval '5 minutes')
        order by queued_at limit 1 for update skip locked;
      if not found then return null; end if;
      if j.attempt>=2 or not exists(select 1 from inspections i join access m on m.site_id=i.site_id and m.user_id=j.actor
          join versions b on b.inspection_id=i.id and b.version=i.version
          where i.id=j.inspection_id and m.can_edit and m.ai_enabled and (i.author_id=j.actor or m.can_issue)
            and b.body->'photos' @> jsonb_build_array(jsonb_build_object('id',j.photo_id))) then
        update jobs set state='failed',reason='Analysis unavailable. Review manually.',finished_at=now() where id=j.id;
      else
        update jobs set state='running',attempt=attempt+1,claimed_at=now() where id=j.id returning * into j;
        return jsonb_build_object('id',j.id,'attempt',j.attempt,'photo_id',j.photo_id,'note',j.note,
          'model',j.model,'prompt_version',j.prompt_version,'path',(select path from photos where id=j.photo_id));
      end if;
    end loop;
  elsif op='finish_job' then
    select * into j from jobs where id=(args->>'id')::uuid and state='running' and attempt=(args->>'attempt')::int for update;
    if not found then return '{}'::jsonb; end if;
    if not coalesce(state_out in ('complete','failed')
         and jsonb_array_length(coalesce(args->'suggestions','[]'))<=50,false)
       or exists(select 1 from jsonb_array_elements(args->'suggestions') s where (s->>'photo_id')::uuid is distinct from j.photo_id
         or (s->>'id')::uuid is null) then
      raise exception 'Invalid photo job result' using errcode='PT400';
    end if;
    update jobs set state=state_out,reason=left(args->>'reason',250),finished_at=now(),
      suggestions=case when state_out='complete' then coalesce(args->'suggestions','[]') else '[]' end where id=j.id;
  elsif op='claim_delivery' then
    -- Never send a second message on an ambiguous provider timeout.
    with stranded as (
      update deliveries set state='unknown',updated_at=now() where state='sending' and updated_at<now()-interval '15 minutes'
      returning id,attempt)
    update attempts x set state='unknown',updated_at=now() from stranded s where x.delivery_id=s.id and x.attempt=s.attempt;
    loop
      select * into d from deliveries where channel=args->>'channel' and channel in ('email','whatsapp') and state='queued'
        and deliver_after<=now() order by deliver_after,created_at limit 1 for update skip locked;
      if not found then return null; end if;
      select m.* into u from access m join inspections i on i.site_id=m.site_id
        join revisions r on r.inspection_id=i.id where r.id=d.revision_id and m.user_id=d.user_id and m.enabled
          and ((d.scope='report' and m.can_receive) or (d.scope='action' and m.can_own and m.owner_channel=d.channel));
      dst:=case when d.channel='email' then u.email else u.whatsapp end;
      if dst is null or d.attempt-d.deferred_count>=4 then
        update deliveries set state='failed',reason='Recipient or channel unavailable',updated_at=now() where id=d.id;
      else
        update deliveries set state='sending',attempt=attempt+1,updated_at=now() where id=d.id returning * into d;
        insert into attempts(delivery_id,attempt,state,channel) values(d.id,d.attempt,d.state,d.channel);
        return jsonb_build_object('id',d.id,'company_id',u.company_id,'user_id',d.user_id,'scope',d.scope,'channel',d.channel,
          'attempt',d.attempt,'address',dst,'phone_number_id',u.phone_number_id,'revision_id',d.revision_id);
      end if;
    end loop;
  elsif op='finish_delivery' then
    -- Keep claim numbers unique even for pre-send policy deferrals. A late
    -- worker cannot complete a newer claim and deferrals consume no retries.
    if state_out='deferred' then
      defer_until:=(args->>'deliver_after')::timestamptz;
      if defer_until is null or not isfinite(defer_until) or defer_until<=now() or provider is not null then
        raise exception 'Invalid delivery deferral' using errcode='PT400';
      end if;
      update deliveries set state='queued',deliver_after=defer_until,deferred_count=deferred_count+1,
        reason=left(args->>'reason',250),updated_at=now()
        where id=(args->>'id')::uuid and state='sending' and attempt=(args->>'attempt')::integer returning * into d;
      if found then
        update attempts set state='deferred',reason=d.reason,updated_at=now() where delivery_id=d.id and attempt=d.attempt;
      end if;
      return '{}'::jsonb;
    end if;
    if state_out not in ('failed','sent','unknown') then raise exception 'Invalid provider state' using errcode='PT400'; end if;
    update deliveries set state=state_out,provider_ref=provider,reason=left(args->>'reason',250),updated_at=now()
      where id=(args->>'id')::uuid and state in ('sending','unknown') and attempt=(args->>'attempt')::integer returning * into d;
    if found then
      update attempts set state=d.state,provider_ref=provider,reason=d.reason,updated_at=now()
        where delivery_id=d.id and attempt=d.attempt;
    end if;
  elsif op='delivery_event' then
    if state_out not in ('failed','delivered') then raise exception 'Invalid delivery event' using errcode='PT400'; end if;
    select * into a from attempts where provider_ref=provider and channel=args->>'channel';
    if found then
      update deliveries set state=state_out,updated_at=now() where id=a.delivery_id and attempt=a.attempt and state<>'delivered'
        and (state_out='delivered' or state in ('sent','unknown'));
      update attempts set state=state_out,updated_at=now() where delivery_id=a.delivery_id and attempt=a.attempt and state<>'delivered'
        and (state_out='delivered' or state in ('sent','unknown'));
    end if;
  elsif op='garbage' then
    -- Retire under row lock before deleting bytes through the Storage API.
    -- Issue also locks the preview. Check for publication AFTER any wait.
    select array_agg(q.id) into retire_ids from (
      select v.id from previews v where v.retired_at is null and v.created_at<now()-interval '24 hours'
        and not exists(select 1 from revisions r where r.id=v.id)
        order by v.created_at limit 20 for update skip locked
    ) q;
    update previews v set retired_at=now() where v.id=any(retire_ids) and v.retired_at is null
      and not exists(select 1 from revisions r where r.id=v.id);
    select coalesce(jsonb_agg(jsonb_build_object('path',x.path)),'[]') into garbage_list from (
      select path from previews v where retired_at is not null and removed_at is null
      and not exists(select 1 from revisions r where r.id=v.id) order by retired_at limit 20) x;
    if exists(select 1 from pg_attribute where attrelid=to_regclass('storage.objects') and attname='created_at') then
      execute $orphans$select coalesce(jsonb_agg(jsonb_build_object('path',x.name)),'[]')
      from (select name from storage.objects o where o.bucket_id='photo-inspections'
        and o.created_at<now()-interval '48 hours' and o.name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.pdf$'
        and not exists(select 1 from photo_pilot.previews v where v.path=o.name) limit 10) x$orphans$ into orphaned;
      garbage_list:=garbage_list||orphaned;
    end if;
    return garbage_list;
  elsif op='garbage_done' then
    update previews v set removed_at=now() where path=args->>'path' and retired_at is not null and removed_at is null
      and not exists(select 1 from revisions r where r.id=v.id);
  else raise exception 'Unknown worker command' using errcode='PT400';
  end if;
  return '{}'::jsonb;
end $$;

create function public.photo_inspection_command(p_actor uuid,p_company_id uuid,p_op text,p_args jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,photo_pilot as $$
declare
  iid uuid:=(p_args->>'id')::uuid; expected int:=(p_args->>'version')::int;
  photo_id_in uuid:=(p_args->>'photo_id')::uuid; preview_id_in uuid:=(p_args->>'preview_id')::uuid;
  i inspections; m access; v previews; delta jsonb; b jsonb; snapshot_now jsonb; result jsonb;
  base text; photo_note text; j jobs; issued uuid;
begin
  if p_actor is null and p_company_id is null then return worker(p_op,p_args); end if;
  if p_company_id is null or p_actor is null then raise exception 'Missing account scope' using errcode='PT403'; end if;
  if p_op in ('projects','list','report','action') then return read_authorized(p_actor,p_company_id,p_op,p_args); end if;
  if p_op='retry' then
    update deliveries d set state='queued',updated_at=now(),reason=null,provider_ref=null
    from revisions r join inspections x on x.id=r.inspection_id join access u on u.site_id=x.site_id
    where d.id=iid and d.revision_id=r.id and x.company_id=p_company_id and r.issuer_id=p_actor
      and u.user_id=p_actor and u.can_issue and d.state='failed' and d.attempt-d.deferred_count<4 and d.channel<>'in_app';
    if not found then raise exception 'Retry unavailable for this delivery' using errcode='PT409'; end if;
    return jsonb_build_object('state','queued');
  end if;
  -- Serialise the first draft and subsequent edits/publication on one ID.
  if p_op='save' and expected=0 then
    if not exists(select 1 from access x where x.company_id=p_company_id and x.user_id=p_actor and x.can_create and x.can_edit
      and x.site_id=(p_args->>'site_id')::uuid) then raise exception 'Cannot start an inspection' using errcode='PT403'; end if;
    insert into inspections (id,site_id,company_id,author_id,reference)
      values(iid,(p_args->>'site_id')::uuid,p_company_id,p_actor,'PI-'||upper(left(replace(iid::text,'-',''),16)))
      on conflict(id) do nothing;
  end if;
  select * into i from inspections where id=iid and company_id=p_company_id for update;
  if not found or (p_op='save' and i.site_id is distinct from (p_args->>'site_id')::uuid) then
    raise exception 'Inspection unavailable' using errcode='PT403';
  end if;
  if p_op='issue' then
    -- Freeze the site, pilot and user access inputs during the final check.
    perform 1 from projects where site_id=i.site_id for share;
    perform 1 from public.companies where id=i.company_id for share;
    perform 1 from public.sites where id=i.site_id for share;
    perform 1 from templates where company_id=i.company_id and (site_id=i.site_id or site_id is null) for share;
    perform 1 from members x join public.user_site_access z on z.id=x.access_id join public.profiles p on p.id=x.user_id
      where x.site_id=i.site_id order by x.user_id for share;
  end if;
  select * into m from access where site_id=i.site_id and user_id=p_actor and company_id=p_company_id;
  if not found or not m.can_edit or (i.author_id<>p_actor and not m.can_issue) then
    raise exception 'Inspection unavailable' using errcode='PT403';
  end if;
  select body into b from versions where inspection_id=i.id and version=i.version;
  base:=i.company_id::text||'/'||i.id::text||'/';
  if p_op='save' then
    delta:=p_args->'body';
    if i.version is distinct from expected then
      if expected is null or i.version<>expected+1 or delta is distinct from b or not exists(
        select 1 from versions where inspection_id=i.id and version=i.version and actor=p_actor) then
        raise exception 'Draft changed; reload before saving' using errcode='PT409';
      end if;
    elsif delta is distinct from b or b is null then
      perform validate_links(i,delta,m.max_files);
      insert into versions(inspection_id,version,body,actor) values(i.id,i.version+1,delta,p_actor);
      update inspections set version=version+1 where id=i.id returning * into i;
      b:=delta;
    end if;
  end if;
  if p_op in ('get','save') then
    return jsonb_build_object('id',i.id,'site_id',i.site_id,'version',i.version,'revision',i.revision,
      'issued_version',i.issued_version,'body',b,'photos',photo_list(i.id,b),'jobs',job_list(i.id,b));
  elsif p_op='jobs' then
    return jsonb_build_object('jobs',job_list(i.id,b));
  elsif p_op='attach' then
    if not coalesce(photo_id_in is not null and p_args->>'path' ~ ('^'||base||'[a-f0-9-]{36}\.jpg$')
      and p_args->>'original_path' ~ ('^'||left(p_args->>'path',-4)||'\.source\.(jpg|jpeg|png|webp)$'),false) then
      raise exception 'Invalid private photo location' using errcode='PT400';
    end if;
    if exists(select 1 from photos where id=photo_id_in) then
      if not exists(select 1 from photos where id=photo_id_in and inspection_id=i.id and uploader=p_actor
            and path=p_args->>'path' and original_path=p_args->>'original_path') then
        raise exception 'The selected photo has changed. Use a new photo ID' using errcode='PT409';
      end if;
      return jsonb_build_object('id',photo_id_in,'path',p_args->>'path');
    end if;
    if (select count(*) from photos p where p.inspection_id=i.id and p.uploaded_at>now()-interval '1 hour')>=m.max_files*5 then
      raise exception 'Upload limit reached' using errcode='PT429';
    end if;
    insert into photos(id,inspection_id,path,original_path,uploader)
      values(photo_id_in,i.id,p_args->>'path',p_args->>'original_path',p_actor);
    return jsonb_build_object('id',photo_id_in,'path',p_args->>'path');
  elsif p_op='analyse' then
    select elem->>'note' into photo_note from jsonb_array_elements(b->'photos') elem where (elem->>'id')::uuid=photo_id_in;
    if not found or not m.ai_enabled then raise exception 'Save this photo before analysis' using errcode='PT403'; end if;
    select * into j from jobs where photo_id=photo_id_in and state in ('queued','running');
    if not found then
      if (select count(*) from jobs where photo_id=photo_id_in and queued_at>now()-interval '1 hour')>=3 then
        raise exception 'Analysis retry limit reached. Continue manually' using errcode='PT429';
      end if;
      insert into jobs (inspection_id,photo_id,note,actor,model,prompt_version)
      values(i.id,photo_id_in,photo_note,p_actor,p_args->>'model',p_args->>'prompt_version') returning * into j;
    end if;
    return jsonb_build_object('id',j.id,'state',j.state);
  elsif p_op='issue' then
    if not m.can_issue then raise exception 'Approval not permitted' using errcode='PT403'; end if;
    select id into issued from revisions where inspection_id=i.id and version=expected and id=preview_id_in and issuer_id=p_actor;
    if found then return jsonb_build_object('id',issued); end if;
  elsif p_op not in ('prepare','snapshot') then
    raise exception 'Unknown inspection command' using errcode='PT400';
  end if;
  if i.version is distinct from expected or i.version=i.issued_version then
    raise exception 'Draft changed or already issued. Reload before continuing' using errcode='PT409';
  end if;
  select * into v from previews where inspection_id=i.id and version=i.version and actor=p_actor and retired_at is null for update;
  snapshot_now:=freeze(i,m,b);
  if p_op='issue' then
    if v.id is null or v.id is distinct from preview_id_in or (v.snapshot-'accidents') is distinct from snapshot_now then
      raise exception 'Preview expired. Review the latest version' using errcode='PT409';
    end if;
    perform publish(i,m,b,v,coalesce(p_args->'enabled_owner_channels','[]'::jsonb));
    return jsonb_build_object('id',v.id);
  end if;
  if v.id is not null and (v.snapshot-'accidents') is distinct from snapshot_now then
    update previews set retired_at=now() where id=v.id;
    v:=null;
  end if;
  if p_op='prepare' then
    if snapshot_now is distinct from ((p_args->'snapshot')-'accidents') then
      raise exception 'Preview changed. Refresh the preview' using errcode='PT409';
    end if;
    if v.id is null then
      if not coalesce(p_args->>'path' ~ ('^'||base||'[a-f0-9-]{36}\.pdf$'),false) then
        raise exception 'Invalid private report location' using errcode='PT400';
      end if;
      -- Only newly written files may be registered. A stale orphan that
      -- may already have been claimed by the sweeper is never adopted.
      if exists(select 1 from pg_attribute where attrelid=to_regclass('storage.objects') and attname='created_at') then
        if exists(select 1 from storage.objects o where o.bucket_id='photo-inspections' and o.name=p_args->>'path'
                  and o.created_at<now()-interval '24 hours') then
          raise exception 'Expired upload. Prepare a fresh preview' using errcode='PT409';
        end if;
      end if;
      insert into previews(id,inspection_id,version,actor,path,snapshot)
        values(preview_id_in,i.id,i.version,p_actor,p_args->>'path',p_args->'snapshot') returning * into v;
    end if;
    return jsonb_build_object('id',v.id,'path',v.path,'snapshot',v.snapshot);
  end if;
  return jsonb_build_object('site_id',i.site_id,'snapshot',snapshot_now,'photos',photo_list(i.id,snapshot_now->'body'),
    'preview',case when v.id is not null then jsonb_build_object('id',v.id,'path',v.path,'snapshot',v.snapshot) end);
end $$;

-- The private schema is owner-only. Policy references the function by OID;
-- no client receives USAGE on this schema, table rights or worker access.
do $lock$
declare rel regclass;
begin
  for rel in select oid::regclass from pg_class where relnamespace='photo_pilot'::regnamespace and relkind='r'
  loop execute format('alter table %s enable row level security',rel); end loop;
end $lock$;
revoke all on all tables in schema photo_pilot from public,anon,authenticated,service_role;
revoke all on all functions in schema photo_pilot from public,anon,authenticated,service_role;
grant execute on function photo_pilot.action_held(uuid) to authenticated;
revoke all on function public.photo_inspection_command(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.photo_inspection_command(uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
