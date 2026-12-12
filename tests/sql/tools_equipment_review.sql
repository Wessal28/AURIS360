-- Disposable local/CI fixtures only. Never apply this compatibility setup to a live project.
begin;
set local lock_timeout='10s';
set local statement_timeout='30s';

create or replace function auth.uid() returns uuid language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
grant usage on schema public,auth to authenticated;
grant select on public.profiles to authenticated;
grant select on public.action_tracker to authenticated;
grant select,insert,update,delete on public.tools_register,public.tool_inspections,public.equipment_assurance_profiles,public.equipment_assurance_records,public.equipment_movements,public.equipment_maintenance_events,public.equipment_defects to authenticated;
insert into auth.users(id) values('fd719999-2612-4712-8712-000000000001');
insert into public.companies(id,name) values('fd719999-2612-4712-8712-000000000010','AURIS360 Staging Test');
insert into public.profiles(id,company_id,full_name,role,status) values('fd719999-2612-4712-8712-000000000001','fd719999-2612-4712-8712-000000000010','Fictional dedicated Tools CI administrator','admin','active');
do $tools_staging_rollback$
declare
 owner_role text:=current_user;tenants uuid[];actors uuid[];tenant uuid;actor uuid;required record;denied boolean;
 issue_row public.equipment_movements;return_row public.equipment_movements;failure public.tool_inspections;release_clock timestamptz;review_clock timestamptz;
 before_tool jsonb;before_count bigint;affected bigint;saved uuid;
 equipment constant uuid:='fd710000-2612-4712-8712-000000000001';
 late_equipment constant uuid:='fd710000-2612-4712-8712-000000000002';
 issue_id constant uuid:='fd710000-2612-4712-8712-000000000101';
 return_id constant uuid:='fd710000-2612-4712-8712-000000000102';
 late_issue constant uuid:='fd710000-2612-4712-8712-000000000103';
 late_return constant uuid:='fd710000-2612-4712-8712-000000000104';
 failure_id constant uuid:='fd710000-2612-4712-8712-000000000201';
 pass_id constant uuid:='fd710000-2612-4712-8712-000000000202';
 second_failure constant uuid:='fd710000-2612-4712-8712-000000000203';
 signed_id constant uuid:='fd710000-2612-4712-8712-000000000204';
 maintenance_id constant uuid:='fd710000-2612-4712-8712-000000000301';
 assurance_id constant uuid:='fd710000-2612-4712-8712-000000000401';
 passed constant jsonb:='[{"item":"Fictional check","result":"pass","note":"Recorded alias retained"},{"item":"Fictional attachment","result":"na","note":""}]';
 failed constant jsonb:='[{"item":"Fictional check","result":"fail","note":"Fictional failed item"}]';
begin
 select array_agg(id order by id) into tenants from public.companies where name='AURIS360 Staging Test';
 if cardinality(tenants) is distinct from 1 then raise exception 'Exactly one dedicated AURIS360 Staging Test tenant is required';end if;tenant:=tenants[1];
 select array_agg(id order by id) into actors from public.profiles where company_id=tenant and status='active' and role in('sephs_admin','company_admin','admin','hse_manager','hse_officer','manager','site_manager','supervisor');
 if cardinality(actors) is distinct from 1 then raise exception 'Exactly one existing active eligible Tools staging manager is required; no profile was changed';end if;actor:=actors[1];
 if exists(select 1 from public.tools_register where id in(equipment,late_equipment))
  or exists(select 1 from public.tool_inspections where id in(failure_id,pass_id,second_failure,signed_id))
  or exists(select 1 from public.equipment_movements where id in(issue_id,return_id,late_issue,late_return))
  or exists(select 1 from public.equipment_maintenance_events where id=maintenance_id)
  or exists(select 1 from public.equipment_assurance_records where id=assurance_id)
  or to_regprocedure('public.tools_review_late_parent_261212()') is not null
  or exists(select 1 from pg_trigger where tgrelid='public.equipment_movements'::regclass and tgname='zz_tools_review_late_parent_261212') then raise exception 'A Tools fixture identity already exists; no existing row or helper was touched';end if;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claim.role','authenticated',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if current_user<>'authenticated' or auth.uid() is distinct from actor or auth.role() is distinct from 'authenticated' then raise exception 'Existing authenticated Supabase identity could not be established';end if;
 for required in select * from(values('view'),('create'),('edit'),('delete')) permissions(action) loop
  if not coalesce(public.user_access_allowed('tools',required.action),false) then raise exception 'Existing manager lacks required Tools access; no permission was changed';end if;
 end loop;
 insert into public.tools_register(id,company_id,name,category,is_vehicle,status,location,created_by,notes) values
 (equipment,tenant,'Fictional rollback-only Tools asset','hand_tool',false,'active','Fictional controlled store',actor,'No real equipment decision'),
 (late_equipment,tenant,'Fictional rollback-only late-failure asset','hand_tool',false,'active','Fictional controlled store',actor,'No real equipment decision');
 insert into public.equipment_assurance_profiles(company_id,equipment_id,acceptance_status,acceptance_authority,acceptance_date,created_by)
  values(tenant,equipment,'accepted','Fictional recorded acceptance authority',current_date,actor),(tenant,late_equipment,'conditional','Fictional recorded acceptance authority',current_date,actor);
 insert into public.equipment_movements(id,company_id,equipment_id,movement_type,holder_name,task_reference,condition_out,expected_return_at,eligibility_verified,eligibility_evidence_reference,status,created_by)
  values(issue_id,tenant,equipment,'issue','Fictional rollback holder','Fictional rollback task','good',clock_timestamp()+interval '1 day',true,'Fictional user/task eligibility reference','open',actor) returning * into issue_row;
 if issue_row.id is distinct from issue_id or issue_row.company_id is distinct from tenant or issue_row.equipment_id is distinct from equipment or issue_row.issued_at is null then raise exception 'Exact issue representation was not confirmed';end if;
 denied:=false;begin insert into public.equipment_movements(company_id,equipment_id,movement_type,holder_name,task_reference,condition_out,expected_return_at,eligibility_verified,eligibility_evidence_reference,status)
  values(tenant,equipment,'issue','Fictional duplicate','Fictional task','good',clock_timestamp()+interval '1 day',true,'Fictional evidence','open');exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Duplicate physical issue was accepted';end if;
 insert into public.equipment_movements(id,company_id,equipment_id,movement_type,linked_movement_id,holder_name,task_reference,condition_in,defect_noted,location_to,status,returned_at,created_by)
  values(return_id,tenant,equipment,'return',issue_id,issue_row.holder_name,issue_row.task_reference,'damaged',false,'Fictional controlled store','returned','2000-01-01',actor) returning * into return_row;
 if return_row.defect_noted is distinct from true or return_row.returned_at is null
  or not exists(select 1 from public.equipment_movements where id=issue_id and company_id=tenant and equipment_id=equipment and status='returned' and returned_at=return_row.returned_at)
  or(select status from public.tools_register where id=equipment and company_id=tenant) is distinct from 'out_of_service' then raise exception 'Damaged return did not atomically close exact parent and restrict equipment';end if;
 update public.equipment_movements set status='returned',returned_at='2000-01-01' where id=issue_id and company_id=tenant;
 if(select returned_at from public.equipment_movements where id=issue_id) is distinct from return_row.returned_at then raise exception 'Legacy secondary issue PATCH changed server return time';end if;
 if exists(select 1 from public.equipment_defects where company_id=tenant and equipment_id=equipment)
  or exists(select 1 from public.action_tracker where company_id=tenant and source_id in(return_id,issue_id)) then raise exception 'Server duplicated client-owned defect or MAP follow-up';end if;
 denied:=false;begin delete from public.equipment_movements where id=return_id and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Required damaged-return history could be deleted';end if;
 insert into public.equipment_maintenance_events(id,company_id,equipment_id,reference,problem_description,status,completed_date,work_performed,release_status,created_by)
  values(maintenance_id,tenant,equipment,'QA-TOOLS-ROLLBACK-261212','Fictional maintenance only','completed',current_date,'Fictional completed maintenance','pending',actor);
 if(select status from public.tools_register where id=equipment) is distinct from 'under_maintenance'
  or(select tools_released_at from public.equipment_maintenance_events where id=maintenance_id) is not null then raise exception 'Completion incorrectly established release/activation';end if;
 denied:=false;begin update public.tools_register set status='active' where id=equipment and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Outstanding maintenance did not independently block activation';end if;
 perform pg_sleep(0.005);
 update public.equipment_maintenance_events set release_status='released',post_work_test_reference='Fictional post-work test',evidence_reference='Fictional evidence',release_authority='Fictional release authority',release_date=current_date,tools_released_at='2100-01-01'
  where id=maintenance_id and company_id=tenant;
 select tools_released_at into release_clock from public.equipment_maintenance_events where id=maintenance_id and company_id=tenant;
 if release_clock is null or release_clock>clock_timestamp() then raise exception 'Actual release clock was not server derived';end if;
 update public.tools_register set status='active' where id=equipment and company_id=tenant;
 insert into public.tool_inspections(id,company_id,tool_id,inspection_type,inspection_date,overall_result,checklist_results,defects_found,created_by)
  values(failure_id,tenant,equipment,'periodic',current_date,'fail',failed,'Fictional failed item',actor) returning * into failure;
 if failure.tools_failure_requires_release is distinct from true or failure.tools_failure_recorded_at is null
  or(select status from public.tools_register where id=equipment) is distinct from 'out_of_service' then raise exception 'Failure history and lifecycle restriction were not atomic';end if;
 insert into public.tool_inspections(id,company_id,tool_id,inspection_type,inspection_date,overall_result,checklist_results,created_by)
  values(pass_id,tenant,equipment,'periodic',current_date,'pass',passed,actor);
 if(select checklist_results from public.tool_inspections where id=pass_id) is distinct from passed then raise exception 'Explicit N/A or historical pass alias was coerced';end if;
 update public.tool_inspections set status='archived',notes='Fictional archive retains failure',updated_at='2100-01-01' where id=failure_id and company_id=tenant;
 update public.equipment_maintenance_events set notes='Metadata is not release',updated_at='2100-01-01',tools_released_at='2100-01-01' where id=maintenance_id and company_id=tenant;
 if(select tools_released_at from public.equipment_maintenance_events where id=maintenance_id) is distinct from release_clock then raise exception 'Metadata advanced release authority';end if;
 denied:=false;begin update public.tools_register set status='active' where id=equipment and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Newer pass/archive or metadata cleared an unreleased failure';end if;
 denied:=false;begin update public.tools_register set is_vehicle=true,category='vehicle' where id=equipment and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Classification discarded required Tools history';end if;
 denied:=false;begin delete from public.tool_inspections where id=failure_id and company_id=tenant;get diagnostics affected=row_count;denied:=affected=0;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Failed history was destructible through the archived-delete path';end if;
 denied:=false;begin delete from public.tools_register where id=equipment and company_id=tenant;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Parent deletion bypassed required history';end if;
 update public.equipment_maintenance_events set release_status='pending' where id=maintenance_id and company_id=tenant;
 perform pg_sleep(0.005);update public.equipment_maintenance_events set release_status='released' where id=maintenance_id and company_id=tenant;
 update public.tools_register set status='active' where id=equipment and company_id=tenant;
 update public.tool_inspections set overall_result='pass',checklist_results=passed where id=failure_id and company_id=tenant;
 if not exists(select 1 from public.tool_inspections where id=failure_id and tools_failure_requires_release=true and tools_failure_recorded_at=failure.tools_failure_recorded_at) then raise exception 'Pass correction erased sticky failure history';end if;
 insert into public.tool_inspections(id,company_id,tool_id,inspection_type,inspection_date,overall_result,checklist_results,defects_found,created_by)
  values(second_failure,tenant,equipment,'pre_use',current_date,'fail',failed,'Fictional second failure',actor);
 perform pg_sleep(0.005);
 insert into public.equipment_assurance_records(id,company_id,equipment_id,record_type,reference,result,evidence_reference,validation_status,validated_by,release_status,release_authority,release_date,out_of_tolerance,impact_review,created_by)
  values(assurance_id,tenant,equipment,'return_to_service','QA-TOOLS-RTS-261212','conditional','Fictional RTS evidence','validated','Fictional declared competent reviewer','released','Fictional release authority',current_date,true,'Fictional impact review',actor);
 update public.tools_register set status='active' where id=equipment and company_id=tenant;
 select tools_released_at into release_clock from public.equipment_assurance_records where id=assurance_id;
 perform pg_sleep(0.005);update public.equipment_assurance_records set as_found='Explicitly amended fictional evidence' where id=assurance_id and company_id=tenant;
 select validated_at into review_clock from public.equipment_assurance_records where id=assurance_id;
 if review_clock<=release_clock or(select tools_released_at from public.equipment_assurance_records where id=assurance_id) is distinct from release_clock then raise exception 'Re-review did not retain separate release authority';end if;
 denied:=false;begin insert into public.equipment_movements(company_id,equipment_id,movement_type,holder_name,task_reference,condition_out,expected_return_at,eligibility_verified,eligibility_evidence_reference,status)
  values(tenant,equipment,'issue','Fictional holder','Fictional task','good',clock_timestamp()+interval '1 day',true,'Fictional eligibility','open');exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Obsolete RTS release authorised newly reviewed evidence';end if;
 update public.equipment_assurance_records set release_status='pending' where id=assurance_id and company_id=tenant;
 perform pg_sleep(0.005);update public.equipment_assurance_records set release_status='released' where id=assurance_id and company_id=tenant;
 insert into public.tool_inspections(id,company_id,tool_id,inspection_type,inspection_date,overall_result,checklist_results,signed_off,status,created_by)
  values(signed_id,tenant,equipment,'periodic',current_date,'pass',passed,true,'archived',actor);
 denied:=false;begin delete from public.tool_inspections where id=signed_id and company_id=tenant;get diagnostics affected=row_count;denied:=affected=0;exception when sqlstate '22023' then denied:=true;end;
 if not denied then raise exception 'Signed inspection history could be destroyed';end if;
 insert into public.equipment_movements(id,company_id,equipment_id,movement_type,holder_name,task_reference,condition_out,expected_return_at,eligibility_verified,eligibility_evidence_reference,status,created_by)
  values(late_issue,tenant,late_equipment,'issue','Fictional holder','Fictional task','good',clock_timestamp()+interval '1 day',true,'Fictional eligibility','open',actor);
 select to_jsonb(t) into before_tool from public.tools_register t where id=late_equipment and company_id=tenant;
 select count(*) into before_count from public.equipment_movements where equipment_id=late_equipment and company_id=tenant;
 execute format('set local role %I',owner_role);
 execute $late_function$create function public.tools_review_late_parent_261212() returns trigger language plpgsql as $$begin if old.id='fd710000-2612-4712-8712-000000000103'::uuid and new.status='returned' then return null;end if;return new;end$$;$late_function$;
 execute $late_trigger$create trigger zz_tools_review_late_parent_261212 before update on public.equipment_movements for each row when(old.id='fd710000-2612-4712-8712-000000000103'::uuid) execute function public.tools_review_late_parent_261212()$late_trigger$;
 execute 'set local role authenticated';denied:=false;
 begin insert into public.equipment_movements(id,company_id,equipment_id,movement_type,linked_movement_id,condition_in,location_to,status)
  values(late_return,tenant,late_equipment,'return',late_issue,'incomplete','Fictional controlled store','returned');exception when sqlstate 'PT409' then denied:=true;end;
 if not denied or(select count(*) from public.equipment_movements where equipment_id=late_equipment and company_id=tenant) is distinct from before_count
  or(select to_jsonb(t) from public.tools_register t where id=late_equipment and company_id=tenant) is distinct from before_tool
  or(select status from public.equipment_movements where id=late_issue) is distinct from 'open' then raise exception 'Late parent failure left partial return/restriction/history';end if;
 execute format('set local role %I',owner_role);drop trigger zz_tools_review_late_parent_261212 on public.equipment_movements;drop function public.tools_review_late_parent_261212();
 perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claim.role','anon',true);perform set_config('request.jwt.claims','{"role":"anon"}',true);execute 'set local role anon';denied:=false;
 begin insert into public.tool_inspections(company_id,tool_id,inspection_date,overall_result,checklist_results) values(tenant,equipment,current_date,'pass',passed);exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Anonymous inspection mutation was not denied';end if;
end $tools_staging_rollback$;
rollback;
select jsonb_build_object('status','rollback_verified','existing_profile_or_access_changes',false,
 'remaining',jsonb_build_object(
  'register',(select count(*) from public.tools_register where id in('fd710000-2612-4712-8712-000000000001','fd710000-2612-4712-8712-000000000002')),
  'inspections',(select count(*) from public.tool_inspections where tool_id in('fd710000-2612-4712-8712-000000000001','fd710000-2612-4712-8712-000000000002')),
  'movements',(select count(*) from public.equipment_movements where equipment_id in('fd710000-2612-4712-8712-000000000001','fd710000-2612-4712-8712-000000000002')),
  'profiles',(select count(*) from public.equipment_assurance_profiles where equipment_id in('fd710000-2612-4712-8712-000000000001','fd710000-2612-4712-8712-000000000002')),
  'assurance',(select count(*) from public.equipment_assurance_records where equipment_id in('fd710000-2612-4712-8712-000000000001','fd710000-2612-4712-8712-000000000002')),
  'maintenance',(select count(*) from public.equipment_maintenance_events where equipment_id in('fd710000-2612-4712-8712-000000000001','fd710000-2612-4712-8712-000000000002')),
  'defects',(select count(*) from public.equipment_defects where equipment_id in('fd710000-2612-4712-8712-000000000001','fd710000-2612-4712-8712-000000000002')),
  'actions',(select count(*) from public.action_tracker where source_id in('fd710000-2612-4712-8712-000000000101','fd710000-2612-4712-8712-000000000102','fd710000-2612-4712-8712-000000000201','fd710000-2612-4712-8712-000000000203')),
  'fleet_inspection_audit',(select count(*) from public.fleet_inspection_edit_audit where before_record->>'tool_id' in('fd710000-2612-4712-8712-000000000001','fd710000-2612-4712-8712-000000000002')),
  'fleet_service_audit',(select count(*) from public.fleet_service_schedule_audit where maintenance_event_id='fd710000-2612-4712-8712-000000000301')),
 'fixture_function_absent',to_regprocedure('public.tools_review_late_parent_261212()') is null,
 'fixture_trigger_absent',not exists(select 1 from pg_trigger where tgrelid='public.equipment_movements'::regclass and tgname='zz_tools_review_late_parent_261212'),
 'assertions',jsonb_build_array('authenticated exact issue/return and duplicate denial','atomic damaged-return parent/lifecycle and legacy-client no-op','completion separate from evidence-backed release','all-history failure/pass/archive/classification and deletion safety','explicit N/A/pass alias retention and sticky correction','RTS re-review separate from actual release decision','signed history, late PT409 rollback and anonymous denial')) as tools_equipment_review_staging_rollback_verification;
