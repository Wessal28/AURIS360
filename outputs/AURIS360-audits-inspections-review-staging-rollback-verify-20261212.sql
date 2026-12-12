-- STAGING ONLY. Run the ENTIRE reviewed batch in the approved staging project.
-- Uses exactly one existing eligible manager in the dedicated test company.
-- No Auth/profile/permission/SQL grant mutation, no delivery worker/scheduler call.
-- A second verified dedicated identity was not supplied: full positive review is local/CI proof.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $audits_staging_rollback$
declare owner_role text:=current_user;tenants uuid[];actors uuid[];tenant uuid;actor public.profiles%rowtype;child public.inspections%rowtype;
 denied boolean;key_name text;result jsonb;queued_count integer;fixture_count bigint;old_action_status text;
begin
 select array_agg(id order by id) into tenants from public.companies where name='AURIS360 Staging Test';
 if cardinality(tenants) is distinct from 1 then raise exception 'Exactly one dedicated AURIS360 Staging Test company is required';end if;tenant:=tenants[1];
 select array_agg(id order by id) into actors from public.profiles where company_id=tenant and status='active' and role in('admin','sephs_admin');
 if cardinality(actors) is distinct from 1 then raise exception 'Exactly one existing dedicated administrator with current manager authority is required; no profile was changed';end if;
 select * into actor from public.profiles where id=actors[1] and company_id=tenant and status='active';
 if nullif(btrim(actor.full_name),'') is null then raise exception 'Existing manager name is required';end if;
 if exists(select 1 from public.inspections where id in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102')) or exists(select 1 from public.inspections where recurrence_origin_id in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102'))
  or exists(select 1 from public.audit_findings where id in('fd840000-2612-4842-8842-000000000201','fd840000-2612-4842-8842-000000000202')) or exists(select 1 from public.action_tracker where source_id in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102'))
  or exists(select 1 from public.notification_settings where company_id=tenant) or exists(select 1 from public.inspection_escalation_policy where company_id=tenant)
  or exists(select 1 from public.inspection_reviewer_grants where company_id=tenant) then raise exception 'Fixture identity or dedicated configuration already exists; no existing record was modified';end if;
 if has_function_privilege('authenticated','public.process_inspection_due_reminders(date,integer)','EXECUTE')
  or has_function_privilege('anon','public.process_inspection_due_reminders(date,integer)','EXECUTE')
  or not has_function_privilege('service_role','public.process_inspection_due_reminders(date,integer)','EXECUTE') then raise exception 'Reminder producer rights are not service-only';end if;
 perform set_config('request.jwt.claim.sub',actor.id::text,true);perform set_config('request.jwt.claim.role','authenticated',true);perform set_config('request.jwt.claims',jsonb_build_object('sub',actor.id,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if current_user<>'authenticated' or auth.uid() is distinct from actor.id then raise exception 'Existing authenticated identity was not established';end if;
 if not public.user_access_allowed('inspection','view') or not public.user_access_allowed('inspection','create') or not public.user_access_allowed('inspection','edit')
  or not public.user_access_allowed('actions','create') or not public.user_access_allowed('actions','edit') then raise exception 'Existing module permissions are insufficient; no permission was changed';end if;
 insert into public.inspection_escalation_policy(company_id,enabled) values(tenant,false);
 if not exists(select 1 from public.inspection_escalation_policy where company_id=tenant and not enabled and due_soon_days=7 and level_1_overdue_days=1 and level_2_overdue_days=7 and level_3_overdue_days=21) then raise exception 'Tenant policy defaults/persistence did not match';end if;
 insert into public.inspection_escalation_policy(company_id,enabled) values(tenant,false) on conflict(company_id) do update set enabled=excluded.enabled;
 denied:=false;begin update public.inspection_escalation_policy set level_2_overdue_days=level_1_overdue_days where company_id=tenant;exception when check_violation then denied:=true;end;
 if not denied then raise exception 'Invalid reminder thresholds were accepted';end if;
 insert into public.inspections(id,company_id,site,inspection_date,planned_date,inspection_type,status,inspector,reference_no,items,created_by)
 values('fd840000-2612-4842-8842-000000000101',tenant,'Fictional rollback reminder site','2001-01-01','2001-01-01','workplace','open',actor.full_name,'   ','[{"category":"Fictional","item":"Fictional check","guidance":"Retain guidance","result":"good","observation":"Fictional source note"}]',actor.id),
 ('fd840000-2612-4842-8842-000000000102',tenant,'Fictional rollback review site','2027-01-31',null,'workplace','open',actor.full_name,null,
 '[{"category":"Fictional category","item":"Fictional check","guidance":"Retain guidance","result":"good","observation":"Previous answer note"},{"category":"Fictional category","item":"Not applicable","guidance":"Retain N/A guidance","result":"na","observation":"Previous N/A note"}]',actor.id);
 update public.inspections set recurrence_interval='monthly',score_good=1,score_insuf=0,photos='[{"url":"https://example.invalid/old-evidence.jpg","type":"photo","file_name":"Fictional evidence"}]',voice_notes='[{"url":"https://example.invalid/old-voice.ogg"}]',sign_inspector='Fictional inspector',sign_date='2027-01-31' where id='fd840000-2612-4842-8842-000000000102' and company_id=tenant;
 perform public.set_inspection_reviewer_grant(actor.id,true);
 denied:=false;begin perform public.submit_inspection_for_review('fd840000-2612-4842-8842-000000000101',actor.id);exception when raise_exception then denied:=true;end;
 if not denied or(select review_status from public.inspections where id='fd840000-2612-4842-8842-000000000101')<>'draft' then raise exception 'Self-review was accepted or mutated the source';end if;
 -- A second independently verified dedicated identity was not supplied. Positive review/rework/recurrence is covered by local and portable CI fixtures, not claimed by this live batch.
 insert into public.audit_findings(id,company_id,inspection_id,finding_ref,finding_type,description,status,created_by)
 values('fd840000-2612-4842-8842-000000000201',tenant,'fd840000-2612-4842-8842-000000000101','F001','minor_nc','Fictional unresolved finding','open',actor.id),('fd840000-2612-4842-8842-000000000202',tenant,'fd840000-2612-4842-8842-000000000101','F002','positive','Fictional retained accepted positive','accepted',actor.id);
 update public.audit_findings set description='Fictional ordinary metadata edit',updated_at=clock_timestamp() where id='fd840000-2612-4842-8842-000000000202' and company_id=tenant;
 denied:=false;begin update public.audit_findings set status='closed',verification_evidence='Attempt',verified_by=actor.full_name,closed_date=current_date where id='fd840000-2612-4842-8842-000000000202' and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Accepted positive finding was closable';end if;
 denied:=false;begin update public.audit_findings set status='closed' where id='fd840000-2612-4842-8842-000000000201' and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Evidence-free finding closure was accepted';end if;
 insert into public.action_tracker(id,company_id,source_module,source_type,source_id,action_no,description,status,created_by)
 values('fd840000-2612-4842-8842-000000000301',tenant,'inspection','inspection','fd840000-2612-4842-8842-000000000101','finding:1','Fictional corrective action','open',actor.id);
 update public.audit_findings set linked_action_id='fd840000-2612-4842-8842-000000000301' where id='fd840000-2612-4842-8842-000000000201' and company_id=tenant;
 for key_name in select unnest(array['finding:1','inspection:1','inspection:insufficient']) loop
  if key_name<>'finding:1' then insert into public.action_tracker(company_id,source_module,source_type,source_id,action_no,description,status,created_by) values(tenant,'inspection','inspection','fd840000-2612-4842-8842-000000000101',key_name,'Fictional exact-key action','open',actor.id);end if;
  denied:=false;begin insert into public.action_tracker(company_id,source_module,source_type,source_id,action_no,description,status,created_by) values(tenant,'inspection','inspection','fd840000-2612-4842-8842-000000000101',key_name,'Denied repeated action','open',actor.id);exception when sqlstate 'PT409' then denied:=true;end;
  if not denied or(select count(*) from public.action_tracker where company_id=tenant and source_id='fd840000-2612-4842-8842-000000000101' and source_module='inspection' and action_no=key_name)<>1 then raise exception 'Exact Audits key duplicated';end if;
 end loop;
 denied:=false;begin update public.action_tracker set source_id='fd840000-2612-4842-8842-000000000102' where id='fd840000-2612-4842-8842-000000000301' and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Action source retarget was accepted';end if;
 denied:=false;begin update public.audit_findings set status='closed',verification_evidence='Fictional evidence',verified_by=actor.full_name,closed_date=current_date where id='fd840000-2612-4842-8842-000000000201' and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Finding closed before its exact Action reached verification';end if;
 update public.action_tracker set status='pending_verification' where id='fd840000-2612-4842-8842-000000000301' and company_id=tenant;
 if(select status from public.audit_findings where id='fd840000-2612-4842-8842-000000000201')<>'awaiting_verification' then raise exception 'Exact linked Action did not project the waiting state';end if;
 update public.audit_findings set status='closed',verification_evidence='Fictional verified evidence',verified_by=actor.full_name,closed_date=current_date where id='fd840000-2612-4842-8842-000000000201' and company_id=tenant;
 if(select status from public.action_tracker where id='fd840000-2612-4842-8842-000000000301')<>'pending_verification' then raise exception 'Finding closure independently decided the Action';end if;
 denied:=false;begin perform public.process_inspection_due_reminders('2001-01-01',1);exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Authenticated caller could invoke the service producer';end if;
 execute format('set local role %I',owner_role);
 -- No producer may touch any other real source. Abort instead of changing or
 -- disabling an existing record, setting, recipient, worker or schedule.
 if exists(select 1 from public.inspections i left join public.notification_settings n on n.company_id=i.company_id left join public.inspection_escalation_policy p on p.company_id=i.company_id
  where i.id not in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102') and i.recurrence_origin_id is distinct from 'fd840000-2612-4842-8842-000000000102'::uuid and i.status in('open','in_progress') and i.planned_date is not null and i.planned_date<=date '2001-01-22'+7
   and(i.company_id=tenant or(n.id is not null and coalesce(n.email_enabled,true) and coalesce(n.notify_on_audit,true) and coalesce(p.enabled,true)))) then
  raise exception 'Another eligible reminder source exists; no producer was run';end if;
 if public.notification_best_email(array[actor.real_email,actor.email]) is null then raise exception 'The existing dedicated actor has no usable recipient address; no profile was changed';end if;
 if exists(select 1 from public.profiles p where p.company_id=tenant and p.id<>actor.id and public.notification_best_email(array[p.real_email,p.email]) is not null
  and(p.role in('supervisor','site_manager','manager','hse_manager','executive','admin','sephs_admin') or regexp_replace(lower(coalesce(p.full_name,'')),'[^a-z0-9]+','','g')=regexp_replace(lower(actor.full_name),'[^a-z0-9]+','','g'))) then
  raise exception 'Another unverified recipient would be included; no producer was run';end if;
 insert into public.notification_settings(id,company_id,email_enabled,notify_on_audit) values('fd840000-2612-4842-8842-000000000401',tenant,true,true);
 result:=public.process_inspection_due_reminders('2001-01-01',1);
 if(result->>'reminders_queued')::integer<>0 then raise exception 'Disabled policy queued a reminder';end if;
 execute 'set local role authenticated';update public.inspection_escalation_policy set enabled=true where company_id=tenant;execute format('set local role %I',owner_role);
 foreach key_name in array array['2001-01-01','2001-01-02','2001-01-08','2001-01-22'] loop
  result:=public.process_inspection_due_reminders(key_name::date,1);queued_count:=(result->>'reminders_queued')::integer;
  if queued_count<1 then raise exception 'Enabled fixture reminder stage did not queue its existing actor';end if;
  result:=public.process_inspection_due_reminders(key_name::date,1);if(result->>'reminders_queued')::integer<>0 then raise exception 'Reminder retry duplicated a recipient/stage';end if;
 end loop;
 if exists(select 1 from public.notification_queue where related_id='fd840000-2612-4842-8842-000000000101' and(company_id is distinct from tenant or related_module is distinct from 'inspection' or related_table is distinct from 'inspections' or related_ref is distinct from 'fd840000-2612-4842-8842-000000000101' or recipient_profile_id is null or idempotency_key is null))
  or(select reference_no from public.inspections where id='fd840000-2612-4842-8842-000000000101') is distinct from '   ' then raise exception 'Reminder relationship/fallback changed its source record or tuple';end if;
 perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claim.role','anon',true);perform set_config('request.jwt.claims','{"role":"anon"}',true);execute 'set local role anon';
 denied:=false;begin perform public.process_inspection_due_reminders('2001-01-01',1);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Anonymous producer call was not denied';end if;
 execute format('set local role %I',owner_role);
end $audits_staging_rollback$;
rollback;
select jsonb_build_object('status','rollback_verified','auth_profile_permission_or_sql_grant_changes',false,
 'independent_review','not_exercised_no_explicit_second_dedicated_identity',
 'remaining',jsonb_build_object(
 'inspections',(select count(*) from public.inspections where id in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102') or recurrence_origin_id in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102')),
 'findings',(select count(*) from public.audit_findings where id in('fd840000-2612-4842-8842-000000000201','fd840000-2612-4842-8842-000000000202')),
 'actions',(select count(*) from public.action_tracker where source_id in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102')),
 'notification_settings',(select count(*) from public.notification_settings where id='fd840000-2612-4842-8842-000000000401'),
 'queue',(select count(*) from public.notification_queue where related_id in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102')),
 'notification_events',(select count(*) from public.notification_events where related_id in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102')),
 'user_notifications',(select count(*) from public.user_notifications where related_id in('fd840000-2612-4842-8842-000000000101','fd840000-2612-4842-8842-000000000102'))),
 'assertions',jsonb_build_array('existing manager claims and tenant policy defaults/upsert/order validation','independent self-review denial','finding evidence/type/state and accepted-positive metadata preservation','all three supported Action keys are idempotent with immutable source','linked Action progress separate from finding verification/closure','disabled policy and per-recipient/stage reminder retry/source fallback','authenticated and anonymous producer denial; no delivery worker or scheduler call')) as audits_inspections_review_staging_rollback_verification;
