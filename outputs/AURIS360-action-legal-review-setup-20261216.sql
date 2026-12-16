-- Exact remediation identity. Installation does not edit existing business rows.
-- auris360: allow-data-migration
-- The only installation DML registers missing canonical endpoint configuration.
begin;

do $prerequisites$
declare missing text[];
begin
 select array_agg(signature order by signature) into missing from (values
  ('auth.uid()'),('public.auris_can_access_company(uuid)'),
  ('public.user_access_allowed(text,text)'),
  ('public.legal_assurance_actor(uuid,boolean)'),
  ('public.create_record_relationship(uuid,text,text,text,text,text,text,text,text,text,text,text,jsonb,boolean)'),
  ('public.relationship_endpoint_exists(uuid,text,text,text)'),
  ('public.relationship_endpoint_state(uuid,text,text,text)')
 ) s(signature) where to_regprocedure(signature) is null;
 if missing is not null then raise exception 'Legal remediation requires the existing authenticated relationship helpers: %',array_to_string(missing,', ');end if;
 if exists(select 1 from (values
  ('compliance_gaps','requirement_id'),('compliance_gaps','assessment_id'),('compliance_gaps','action_id'),
  ('legal_assurance_history','snapshot'),('record_relationships','endpoint_a'),
  ('relationship_module_registry','enabled')
 ) s(tab,col) where not exists(select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=s.tab and c.column_name=s.col)) then
  raise exception 'Install and verify the existing Legal assurance and record relationship migrations before remediation identity';
 end if;
 if not exists(select 1 from pg_index where indexrelid=to_regclass('public.record_relationships_canonical_unique') and indisunique and indisvalid) then
  raise exception 'The canonical active relationship uniqueness control is required';
 end if;
 if exists(select 1 from public.relationship_module_registry where (module_key,table_name) in (('legal','compliance_gaps'),('action','action_tracker')) and (id_column<>'id' or not enabled)) then
  raise exception 'The configured Legal gap or Action relationship endpoint requires administrator review';
 end if;
 if exists(select 1 from pg_class where oid in('public.compliance_gaps'::regclass,'public.legal_requirements'::regclass,'public.action_tracker'::regclass,'public.legal_assurance_history'::regclass,'public.record_relationships'::regclass) and not relrowsecurity) then
  raise exception 'Existing Legal, Action and relationship row-security controls must be enabled';
 end if;
end $prerequisites$;

-- A repeat may restore only this exact reviewed private guard and invoker RPC.
-- Unknown bodies, ownership or grants are retained by aborting the transaction.
do $existing_controls$
declare expected record;p pg_proc%rowtype;
begin
 for expected in select * from(values
  ('public.guard_legal_gap_identity_history()','687498dfde6247dfafd0b821b53d6998',true,'trigger'),
  ('public.save_legal_gap(uuid,timestamp with time zone,jsonb,text,uuid)','53db8832bd17011ff653e91807fc5785',false,'jsonb')
 ) s(signature,body_md5,definer,result_type) loop
  select * into p from pg_proc where oid=to_regprocedure(expected.signature);
  if found and (md5(replace(p.prosrc,E'\r\n',E'\n')) is distinct from expected.body_md5 or p.prosecdef is distinct from expected.definer
    or pg_get_function_result(p.oid) is distinct from expected.result_type
    or p.provolatile<>'v' or p.proowner<>current_user::regrole
    or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
    or has_function_privilege('anon',p.oid,'EXECUTE')
    or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from (not expected.definer)
    or exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where a.privilege_type='EXECUTE' and a.grantee<>p.proowner and (expected.definer or a.grantee<>'authenticated'::regrole or a.is_grantable))) then
   raise exception 'Existing function % differs from the reviewed Legal remediation control',expected.signature;
  end if;
 end loop;
 if exists(select 1 from pg_trigger where tgrelid='public.compliance_gaps'::regclass and tgname='legal_gap_identity_history'
  and (tgfoid is distinct from to_regprocedure('public.guard_legal_gap_identity_history()') or tgenabled<>'O' or tgtype<>21 or tgnargs<>0 or tgisinternal)) then
  raise exception 'Existing Legal gap identity/history trigger requires review';
 end if;
end $existing_controls$;

-- Missing endpoint registrations only. Retain existing names, timestamps and configuration.
insert into public.relationship_module_registry(module_key,table_name,id_column,ref_column,display_label)
values('legal','compliance_gaps','id','gap_ref','Compliance gap'),
      ('action','action_tracker','id','action_ref','Master Action')
on conflict(module_key,table_name) do nothing;

do $install_gap_guard$ begin
if to_regprocedure('public.guard_legal_gap_identity_history()') is null then execute $reviewed_guard$
create function public.guard_legal_gap_identity_history() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $function$
declare actor uuid:=auth.uid();identity_changed boolean;
begin
 if tg_op='UPDATE' and (new.id,new.company_id) is distinct from (old.id,old.company_id) then
  raise exception 'A compliance gap retains its saved identity and company' using errcode='23514';
 end if;
 if tg_op='INSERT' then identity_changed:=true;
 else identity_changed:=(new.requirement_id,new.assessment_id,new.action_id) is distinct from (old.requirement_id,old.assessment_id,old.action_id);end if;
 if identity_changed then
  if actor is not null then perform public.legal_assurance_actor(new.company_id);end if;
  if actor is not null and new.requirement_id is not null and (tg_op='INSERT' or new.requirement_id is distinct from old.requirement_id)
    and not coalesce(public.user_access_allowed('legal.register','view'),false) then
   raise exception 'Permission to view the linked obligation is required' using errcode='42501';
  end if;
  if actor is not null and new.action_id is not null and (tg_op='INSERT' or new.action_id is distinct from old.action_id)
    and not coalesce(public.user_access_allowed('actions','view'),false) then
   raise exception 'Permission to view the linked Action is required' using errcode='42501';
  end if;
  if tg_op='UPDATE' then
   if old.action_id is not null and new.action_id is distinct from old.action_id then
    raise exception 'The primary saved remediation link is retained. Add another relationship instead' using errcode='23514';
   end if;
   if new.assessment_id is distinct from old.assessment_id then
    raise exception 'The originating compliance assessment is retained' using errcode='23514';
   end if;
   if new.requirement_id is distinct from old.requirement_id and
      (old.assessment_id is not null or old.action_id is not null or exists(
       select 1 from public.record_relationships r where r.company_id=old.company_id and r.status<>'archived' and
       ((r.source_module='legal' and r.source_table='compliance_gaps' and r.source_id=old.id::text) or
        (r.target_module='legal' and r.target_table='compliance_gaps' and r.target_id=old.id::text)))) then
    raise exception 'A linked or assessed gap retains its precise obligation' using errcode='23514';
   end if;
  end if;
  if new.requirement_id is not null and not exists(select 1 from public.legal_requirements q where q.id=new.requirement_id and q.company_id=new.company_id) then
   raise exception 'The obligation is unavailable in this company' using errcode='23503';
  end if;
  if new.assessment_id is not null and not exists(select 1 from public.compliance_assessments a where a.id=new.assessment_id and a.company_id=new.company_id) then
   raise exception 'The originating assessment is unavailable in this company' using errcode='23503';
  end if;
  if new.action_id is not null and not exists(select 1 from public.action_tracker a where a.id=new.action_id and a.company_id=new.company_id) then
   raise exception 'The linked Action is unavailable in this company' using errcode='23503';
  end if;
 end if;
 -- The existing history is append-only to callers. This private trigger adds
 -- snapshots without granting clients new write privileges or changing decisions.
 if actor is not null and (tg_op='INSERT' or to_jsonb(new) is distinct from to_jsonb(old)) then
  if tg_op='UPDATE' then
   insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot)
   values(old.company_id,'compliance_gaps',old.id::text,'before_gap_update',actor,to_jsonb(old));
  end if;
  insert into public.legal_assurance_history(company_id,entity_table,record_id,command,actor_id,snapshot)
  values(new.company_id,'compliance_gaps',new.id::text,case when tg_op='INSERT' then 'gap_created' else 'gap_updated' end,actor,to_jsonb(new));
 end if;
 return new;
end $function$;
$reviewed_guard$;end if;
end $install_gap_guard$;
revoke all on function public.guard_legal_gap_identity_history() from public,anon,authenticated,service_role;
do $install_gap_trigger$ begin
if not exists(select 1 from pg_trigger where tgrelid='public.compliance_gaps'::regclass and tgname='legal_gap_identity_history') then
 create trigger legal_gap_identity_history after insert or update on public.compliance_gaps
  for each row execute function public.guard_legal_gap_identity_history();
end if;end $install_gap_trigger$;

do $install_gap_rpc$ begin
if to_regprocedure('public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid)') is null then execute $reviewed_rpc$
create function public.save_legal_gap(
 p_id uuid,p_expected timestamptz,p_body jsonb,p_command text default 'save',p_action_id uuid default null
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $function$
declare
 company uuid;actor uuid:=auth.uid();actor_role text;prior public.compliance_gaps;r public.compliance_gaps;
 act public.action_tracker;rel public.record_relationships;is_new boolean;replayed boolean:=false;
 fields text[]:=array['company_id','requirement_id','legislation','section','gap_description','gap_type','risk_level','action_required','responsible_person','target_date','completion_date','action_ref','status','closure_notes'];
 old_values jsonb;new_values jsonb;
begin
 if jsonb_typeof(p_body) is distinct from 'object' or p_id is null or p_command is null or p_command not in ('save','create_action','link_action') then
  raise exception 'Select a saved gap identity and a supported remediation command' using errcode='22023';
 end if;
 company:=nullif(p_body->>'company_id','')::uuid;
 if actor is null or company is null or not coalesce(public.auris_can_access_company(company),false)
    or not coalesce(public.user_access_allowed('legal','view'),false)
    or not coalesce(public.user_access_allowed('legal.gaps','view'),false) then
  raise exception 'Legal Compliance access is required for this company' using errcode='42501';
 end if;
 select role into actor_role from public.profiles where id=actor;
 if actor_role is null or actor_role not in('admin','sephs_admin','hse_manager','hse_officer','manager','site_manager','supervisor','compliance_manager','legal_reviewer','document_controller') then
  raise exception 'Legal Compliance editor authority is required' using errcode='42501';
 end if;
 if current_setting('transaction_isolation')<>'read committed' then
  raise exception 'Reopen the gap in a fresh transaction before retrying' using errcode='PT409';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('legal-gap:'||company::text||':'||p_id::text,0));
 select * into prior from public.compliance_gaps where id=p_id and company_id=company for update;
 is_new:=prior.id is null;
 if not coalesce(public.user_access_allowed('legal',case when is_new then 'create' else 'edit' end),false)
    or not coalesce(public.user_access_allowed('legal.gaps',case when is_new then 'create' else 'edit' end),false) then
  raise exception 'Permission to save this compliance gap is required' using errcode='42501';
 end if;
 if p_command='save' then
  if p_action_id is not null or (p_body-fields)<>'{}'::jsonb then
   raise exception 'Use the explicit remediation command for saved Action links' using errcode='22023';
  end if;
  if is_new then
   if p_expected is not null then raise exception 'Gap unavailable or changed. Reopen before saving' using errcode='PT409';end if;
   prior.id:=p_id;prior.company_id:=company;prior.created_by:=actor;prior.created_at:=clock_timestamp();
   prior.gap_ref:='GAP-'||upper(substr(replace(p_id::text,'-',''),1,12));
   prior.status:='open';prior.gap_type:='missing_control';prior.risk_level:='medium';
  end if;
  r:=jsonb_populate_record(prior,p_body-'company_id');
  if nullif(btrim(r.legislation),'') is null or nullif(btrim(r.gap_description),'') is null then
   raise exception 'Enter the legislation and gap description' using errcode='22023';
  end if;
  if (is_new or r.status is distinct from prior.status) and (r.status is null or r.status not in ('open','in_progress','closed','accepted_risk')) or
     (is_new or r.risk_level is distinct from prior.risk_level) and (r.risk_level is null or r.risk_level not in ('low','medium','high','critical')) or
     (is_new or r.gap_type is distinct from prior.gap_type) and (r.gap_type is null or r.gap_type not in ('missing_control','inadequate_control','documentation','training','monitoring','reporting','other')) then
   raise exception 'Select a supported gap status, risk and type' using errcode='22023';
  end if;
  select coalesce(jsonb_object_agg(k,to_jsonb(prior)->k),'{}') into old_values from unnest(fields) k;
  select coalesce(jsonb_object_agg(k,to_jsonb(r)->k),'{}') into new_values from unnest(fields) k;
  if not is_new and old_values=new_values then
   return jsonb_build_object('gap',to_jsonb(prior),'action',null,'relationship',null,'replayed',true);
  end if;
  if not is_new and (p_expected is null or prior.updated_at is distinct from p_expected) then
   raise exception 'Gap changed or a previous save completed. Reopen before saving' using errcode='PT409';
  end if;
  if r.requirement_id is not null and not exists(select 1 from public.legal_requirements q where q.id=r.requirement_id and q.company_id=company) then
   raise exception 'The obligation is unavailable in this company' using errcode='42501';
  end if;
  r.updated_at:=clock_timestamp();
  if is_new then
   begin insert into public.compliance_gaps select (r).* returning * into r;
   exception when unique_violation then raise exception 'Gap identity unavailable. Reopen before saving' using errcode='PT409';end;
  else
   update public.compliance_gaps set requirement_id=r.requirement_id,legislation=r.legislation,section=r.section,
    gap_description=r.gap_description,gap_type=r.gap_type,risk_level=r.risk_level,action_required=r.action_required,
    responsible_person=r.responsible_person,target_date=r.target_date,completion_date=r.completion_date,
    action_ref=r.action_ref,status=r.status,closure_notes=r.closure_notes,updated_at=r.updated_at
   where id=p_id and company_id=company returning * into r;
  end if;
  return jsonb_build_object('gap',to_jsonb(r),'action',null,'relationship',null,'replayed',false);
 end if;
 if is_new or p_body-'company_id'<>'{}'::jsonb then
  raise exception 'Save the gap edits before changing its remediation links' using errcode='22023';
 end if;
 if not coalesce(public.user_access_allowed('actions','view'),false) then
  raise exception 'Permission to view the linked Action is required' using errcode='42501';
 end if;
 if p_command='create_action' then
  if p_action_id is not null then raise exception 'Use Link existing Action for a selected Action identity' using errcode='22023';end if;
  if not coalesce(public.user_access_allowed('actions','create'),false) then
   raise exception 'Permission to create a Master Action is required' using errcode='42501';
  end if;
  if prior.action_id is not null then
   select * into act from public.action_tracker where id=prior.action_id and company_id=company;
   if not found then raise exception 'The existing linked Action is unavailable. Its relationship is retained' using errcode='42501';end if;
   return jsonb_build_object('gap',to_jsonb(prior),'action',to_jsonb(act),'relationship',null,'replayed',true);
  end if;
 else
  if p_action_id is null then raise exception 'Select an exact saved Action' using errcode='22023';end if;
  select * into act from public.action_tracker where id=p_action_id and company_id=company;
  if not found then raise exception 'The selected Action is unavailable in this company' using errcode='42501';end if;
  select * into rel from public.record_relationships q where q.company_id=company and q.relationship_type='addresses_gap' and q.status<>'archived'
   and q.endpoint_a=least('legal:compliance_gaps:'||p_id::text,'action:action_tracker:'||act.id::text)
   and q.endpoint_b=greatest('legal:compliance_gaps:'||p_id::text,'action:action_tracker:'||act.id::text);
  if rel.id is not null or prior.action_id=act.id then
   return jsonb_build_object('gap',to_jsonb(prior),'action',to_jsonb(act),'relationship',case when rel.id is null then null else to_jsonb(rel) end,'replayed',true);
  end if;
 end if;
 if p_expected is null or prior.updated_at is distinct from p_expected then
  raise exception 'Gap changed. Reopen it before creating or linking an Action' using errcode='PT409';
 end if;
 if p_command='create_action' then
  act.id:=gen_random_uuid();
  insert into public.action_tracker(id,company_id,title,description,priority,status,action_type,source_module,source_type,source_id,source_ref,action_ref,responsible,assigned_to_name,target_date,created_by,requires_verification,verification_status)
  values(act.id,company,'Close compliance gap: '||left(prior.gap_description,80),coalesce(nullif(btrim(prior.action_required),''),prior.gap_description),coalesce(prior.risk_level,'medium'),'open','corrective','legal','legal',prior.id,prior.gap_ref,'MAP-GAP-'||upper(substr(replace(act.id::text,'-',''),1,12)),prior.responsible_person,prior.responsible_person,prior.target_date,actor,true,'pending') returning * into act;
 end if;
 select * into rel from public.create_record_relationship(company,'legal','compliance_gaps',prior.id::text,prior.gap_ref,'action','action_tracker',act.id::text,act.action_ref,'addresses_gap',null,null,'{}'::jsonb,false);
 if rel.id is null or rel.company_id is distinct from company or rel.status<>'active' then
  raise exception 'The saved remediation relationship could not be confirmed' using errcode='23503';
 end if;
 if prior.action_id is null then
  update public.compliance_gaps set action_id=act.id,updated_at=clock_timestamp()
   where id=prior.id and company_id=company returning * into prior;
 end if;
 return jsonb_build_object('gap',to_jsonb(prior),'action',to_jsonb(act),'relationship',to_jsonb(rel),'replayed',false);
end $function$;
$reviewed_rpc$;end if;
end $install_gap_rpc$;
revoke all on function public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid) from public,anon,service_role;
grant execute on function public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;

-- Receipt only; the transaction above performs no existing business-row edits.
select 'Legal gap remediation identity installed. Existing records retained. API schema reload requested.' as result,
 p.oid::regprocedure::text as signature,p.proargnames as named_arguments,
 not p.prosecdef as caller_row_security_retained,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_access,
 not has_function_privilege('anon',p.oid,'EXECUTE') as anonymous_access_blocked,
 exists(select 1 from pg_trigger t where t.tgrelid='public.compliance_gaps'::regclass and t.tgname='legal_gap_identity_history' and t.tgfoid='public.guard_legal_gap_identity_history()'::regprocedure and t.tgenabled='O') as identity_history_guard_enabled,
 not has_function_privilege('authenticated','public.guard_legal_gap_identity_history()','EXECUTE') as history_guard_private,
 (select count(*)=2 from public.relationship_module_registry where (module_key,table_name) in(('legal','compliance_gaps'),('action','action_tracker')) and enabled and id_column='id') as canonical_endpoints_registered
from pg_proc p where p.oid='public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid)'::regprocedure;
