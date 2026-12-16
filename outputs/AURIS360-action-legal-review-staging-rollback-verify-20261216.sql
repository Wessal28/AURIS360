-- STAGING ONLY. Run the complete reviewed batch after both reviewed setup batches.
-- Uses one existing active administrator in the exact dedicated test company.
-- No Auth user, profile, permission, SQL grant, helper, worker or scheduler changes.
-- All synthetic business work is rolled back. No live delivery is requested.
begin;
set local transaction isolation level read committed;
set local lock_timeout='5s';
set local statement_timeout='30s';
set local row_security=on;
do $legal_staging_rollback$
declare
 owner_role text:=current_user;tenants uuid[];actors uuid[];tenant uuid;actor public.profiles;
 req_id uuid:='ad160026-1216-4000-8000-000000000101';test_assessment_id uuid:='ad160026-1216-4000-8000-000000000201';
 gap_id uuid:='ad160026-1216-4000-8000-000000000301';secondary_id uuid:='ad160026-1216-4000-8000-000000000401';
 req jsonb;assessment jsonb;worksheet jsonb;body jsonb;saved jsonb;changed jsonb;linked jsonb;again jsonb;secondary jsonb;
 approved_gap uuid;approved_action uuid;action_id uuid;action_count bigint;history_count bigint;before_snapshot jsonb;after_snapshot jsonb;denied boolean;
begin
 select array_agg(id order by id) into tenants from public.companies where name='AURIS360 Staging Test';
 if cardinality(tenants) is distinct from 1 then raise exception 'Exactly one dedicated AURIS360 Staging Test company is required';end if;tenant:=tenants[1];
 select array_agg(id order by id) into actors from public.profiles where company_id=tenant and status='active' and role in('admin','sephs_admin');
 if cardinality(actors) is distinct from 1 then raise exception 'Exactly one existing active dedicated administrator is required; no profile was changed';end if;
 select * into actor from public.profiles where id=actors[1] and company_id=tenant and status='active';
 if nullif(btrim(actor.full_name),'') is null then raise exception 'The existing administrator needs a saved name';end if;
 if exists(select 1 from public.legal_requirements where id=req_id)
  or exists(select 1 from public.compliance_assessments where id=test_assessment_id)
  or exists(select 1 from public.compliance_gaps where id=gap_id or requirement_id=req_id or assessment_id=test_assessment_id)
  or exists(select 1 from public.action_tracker where id=secondary_id or source_id in(req_id,gap_id))
  or exists(select 1 from public.legal_compliance_records where requirement_id=req_id::text)
  or exists(select 1 from public.legal_assurance_history where record_id in(req_id::text,test_assessment_id::text,gap_id::text,secondary_id::text))
  or exists(select 1 from public.record_relationships where source_id in(req_id::text,test_assessment_id::text,gap_id::text,secondary_id::text) or target_id in(req_id::text,test_assessment_id::text,gap_id::text,secondary_id::text)) then
  raise exception 'A fixture identity or source already exists; no existing record was changed';
 end if;
 if not exists(select 1 from pg_class where oid='public.compliance_gaps'::regclass and relrowsecurity)
  or (select prosecdef from pg_proc where oid='public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid)'::regprocedure)
  or has_function_privilege('anon','public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid)','EXECUTE')
  or has_function_privilege('service_role','public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid)','EXECUTE')
  or has_function_privilege('authenticated','public.guard_legal_gap_identity_history()','EXECUTE') then
  raise exception 'Caller row security or private remediation execution boundaries differ from the reviewed setup';
 end if;
 perform set_config('request.jwt.claim.sub',actor.id::text,true);
 perform set_config('request.jwt.claim.role','authenticated',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor.id,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if current_user<>'authenticated' or auth.uid() is distinct from actor.id then raise exception 'The existing authenticated identity was not established';end if;
 if not public.auris_can_access_company(tenant) or not public.user_access_allowed('legal','view') or not public.user_access_allowed('legal','create') or not public.user_access_allowed('legal','edit')
  or not public.user_access_allowed('legal.register','view') or not public.user_access_allowed('legal.gaps','view') or not public.user_access_allowed('legal.gaps','create') or not public.user_access_allowed('legal.gaps','edit')
  or not public.user_access_allowed('actions','view') or not public.user_access_allowed('actions','create') or not public.user_access_allowed('actions','edit') then
  raise exception 'Existing Legal/Action permissions are insufficient; no permission was changed';
 end if;

 req:=public.save_legal_requirement(req_id,null,jsonb_build_object('company_id',tenant,'legislation','Fictional rollback internal duty','requirement','Fictional test duty','title','Fictional rollback requirement'),
  '{"source_classification":"internal","official_source_url":"Controlled fictional rollback policy TEST-261216","applicability_decision":"applicable"}');
 req:=public.verify_legal_source(req_id,(req->>'updated_at')::timestamptz,'Fictional rollback source verification');
 worksheet:=jsonb_build_array(jsonb_build_object('requirement_id',req_id,'baseline_updated_at',req->>'updated_at','status','partial','controls','Fictional existing control','recommendation','Fictional rollback remediation','responsible',actor.full_name,'target_date','2027-01-31'));
 assessment:=public.save_legal_assessment(test_assessment_id,null,jsonb_build_object('company_id',tenant,'title','Fictional rollback baseline','assessment_date','2026-12-16','status','draft'),worksheet);
 assessment:=public.save_legal_assessment(test_assessment_id,1,jsonb_build_object('company_id',tenant,'status','submitted'),worksheet);
 assessment:=public.save_legal_assessment(test_assessment_id,2,jsonb_build_object('company_id',tenant),worksheet,'approve','Fictional rollback approval');
 approved_gap:=(assessment->'remediation'->0->>'gap_id')::uuid;approved_action:=(assessment->'remediation'->0->>'action_id')::uuid;
 if not exists(select 1 from public.compliance_gaps g join public.action_tracker a on a.id=g.action_id and a.company_id=g.company_id where g.id=approved_gap and g.company_id=tenant and g.requirement_id=req_id and g.assessment_id=test_assessment_id and a.id=approved_action and a.source_id=req_id) then
  raise exception 'Approved assessment primary identity was not retained';end if;
 select count(*) into action_count from public.action_tracker where company_id=tenant;
 again:=public.save_legal_gap(approved_gap,null,jsonb_build_object('company_id',tenant),'create_action');
 if again->>'replayed'<>'true' or (again->'action'->>'id')::uuid<>approved_action or(select count(*) from public.action_tracker where company_id=tenant)<>action_count then raise exception 'Existing approved remediation duplicated';end if;

 body:=jsonb_build_object('company_id',tenant,'requirement_id',req_id,'legislation','Fictional rollback internal duty','section','Test section','gap_description','Fictional manual rollback gap','gap_type','training','risk_level','high','action_required','Fictional corrective work','responsible_person',actor.full_name,'target_date','2027-02-01','action_ref','Legacy reference retained TEST-261216','status','open');
 saved:=public.save_legal_gap(gap_id,null,body);
 select count(*) into history_count from public.legal_assurance_history where company_id=tenant;
 again:=public.save_legal_gap(gap_id,null,body);
 if again->>'replayed'<>'true' or again->'gap' is distinct from saved->'gap' or(select count(*) from public.legal_assurance_history where company_id=tenant)<>history_count then raise exception 'Identical save retry changed history';end if;
 changed:=public.save_legal_gap(gap_id,(saved->'gap'->>'updated_at')::timestamptz,body||'{"closure_notes":"Fictional saved draft note"}');
 denied:=false;begin perform public.save_legal_gap(gap_id,(saved->'gap'->>'updated_at')::timestamptz,body||'{"gap_description":"Stale overwrite attempt"}');exception when sqlstate 'PT409' then denied:=true;end;
 if not denied or(select gap_description from public.compliance_gaps where id=gap_id)<>'Fictional manual rollback gap' then raise exception 'Stale save changed the saved source';end if;
 linked:=public.save_legal_gap(gap_id,(changed->'gap'->>'updated_at')::timestamptz,jsonb_build_object('company_id',tenant),'create_action');
 again:=public.save_legal_gap(gap_id,(changed->'gap'->>'updated_at')::timestamptz,jsonb_build_object('company_id',tenant),'create_action');
 action_id:=(linked->'action'->>'id')::uuid;
 if linked->>'replayed'<>'false' or again->>'replayed'<>'true' or(again->'action'->>'id')::uuid<>action_id or(select count(*) from public.action_tracker where company_id=tenant)<>action_count+1 then raise exception 'Create retry duplicated an Action';end if;
 if linked->'gap'->>'action_ref'<>'Legacy reference retained TEST-261216' or(linked->'action'->>'source_id')::uuid<>gap_id then raise exception 'Legacy reference or exact gap identity changed';end if;
 if(select count(*) from public.record_relationships_bidirectional where company_id=tenant and record_module='legal' and record_table='compliance_gaps' and record_id=gap_id::text and related_module='action' and related_table='action_tracker' and related_id=action_id::text)<>1
  or(select count(*) from public.record_relationships_bidirectional where company_id=tenant and record_module='action' and record_table='action_tracker' and record_id=action_id::text and related_module='legal' and related_table='compliance_gaps' and related_id=gap_id::text)<>1 then raise exception 'Exact bidirectional remediation link absent or duplicated';end if;
 insert into public.action_tracker(id,company_id,title,description,status,source_module,source_type,created_by)
 values(secondary_id,tenant,'Fictional rollback secondary Action','Fictional independent secondary work','open','manual','manual',actor.id);
 secondary:=public.save_legal_gap(gap_id,(linked->'gap'->>'updated_at')::timestamptz,jsonb_build_object('company_id',tenant),'link_action',secondary_id);
 again:=public.save_legal_gap(gap_id,null,jsonb_build_object('company_id',tenant),'link_action',secondary_id);
 if again->>'replayed'<>'true' or secondary->'relationship'->>'id'<>again->'relationship'->>'id' or(again->'gap'->>'action_id')::uuid<>action_id then raise exception 'Secondary link duplicated or primary changed';end if;
 denied:=false;begin update public.compliance_gaps set action_id=null where id=gap_id and company_id=tenant;exception when check_violation then denied:=true;end;
 if not denied then raise exception 'Primary Action identity was clearable';end if;
 denied:=false;begin update public.compliance_gaps set requirement_id=null where id=gap_id and company_id=tenant;exception when check_violation then denied:=true;end;
 if not denied then raise exception 'Linked obligation identity was clearable';end if;

 select jsonb_build_object('requirement',(select to_jsonb(r) from public.legal_requirements r where r.id=req_id),'assessment',(select to_jsonb(a) from public.compliance_assessments a where a.id=test_assessment_id),'gaps',(select jsonb_agg(to_jsonb(g) order by id) from public.compliance_gaps g where g.requirement_id=req_id),'history',(select jsonb_agg(to_jsonb(h) order by id) from public.legal_assurance_history h where company_id=tenant)) into before_snapshot;
 update public.action_tracker set status='in_progress' where id=action_id and company_id=tenant;
 update public.action_tracker set status='pending_verification',progress_pct=100,evidence='Fictional rollback completion evidence',verification_status='pending' where id=action_id and company_id=tenant;
 update public.action_tracker set status='in_progress',verification_status='failed',verified_by=actor.full_name,verified_date=current_date,verification_notes='Fictional rollback return for rework' where id=action_id and company_id=tenant;
 select jsonb_build_object('requirement',(select to_jsonb(r) from public.legal_requirements r where r.id=req_id),'assessment',(select to_jsonb(a) from public.compliance_assessments a where a.id=test_assessment_id),'gaps',(select jsonb_agg(to_jsonb(g) order by id) from public.compliance_gaps g where g.requirement_id=req_id),'history',(select jsonb_agg(to_jsonb(h) order by id) from public.legal_assurance_history h where company_id=tenant)) into after_snapshot;
 if before_snapshot is distinct from after_snapshot then raise exception 'Action rework changed assessment, source status, gap or Legal history';end if;
 denied:=false;begin update public.action_tracker set status='closed' where id=action_id and company_id=tenant;exception when raise_exception then if sqlerrm not like 'Submit the action for closure%' then raise;end if;denied:=true;end;
 if not denied then raise exception 'The independent Action closure guard was bypassed';end if;
 execute format('set local role %I',owner_role);
end $legal_staging_rollback$;
rollback;
select jsonb_build_object('status','rollback_verified','auth_profile_permission_or_sql_grant_changes',false,'worker_or_scheduler_called',false,
 'restricted_roles','not_exercised_no_verified_existing_restricted_identity; covered by disposable local/CI claims fixtures',
 'independent_transactions','not_exercised_by_this_single_session_batch; separate isolated PostgreSQL concurrency proof required',
 'remaining',jsonb_build_object(
  'requirements',(select count(*) from public.legal_requirements where id='ad160026-1216-4000-8000-000000000101'),
  'assessments',(select count(*) from public.compliance_assessments where id='ad160026-1216-4000-8000-000000000201'),
  'gaps',(select count(*) from public.compliance_gaps where id='ad160026-1216-4000-8000-000000000301' or requirement_id='ad160026-1216-4000-8000-000000000101' or assessment_id='ad160026-1216-4000-8000-000000000201'),
  'actions',(select count(*) from public.action_tracker where id='ad160026-1216-4000-8000-000000000401' or source_id in('ad160026-1216-4000-8000-000000000101','ad160026-1216-4000-8000-000000000301')),
  'records',(select count(*) from public.legal_compliance_records where requirement_id='ad160026-1216-4000-8000-000000000101'),
  'history',(select count(*) from public.legal_assurance_history where record_id in('ad160026-1216-4000-8000-000000000101','ad160026-1216-4000-8000-000000000201','ad160026-1216-4000-8000-000000000301','ad160026-1216-4000-8000-000000000401')),
  'relationships',(select count(*) from public.record_relationships where source_id in('ad160026-1216-4000-8000-000000000101','ad160026-1216-4000-8000-000000000201','ad160026-1216-4000-8000-000000000301','ad160026-1216-4000-8000-000000000401') or target_id in('ad160026-1216-4000-8000-000000000101','ad160026-1216-4000-8000-000000000201','ad160026-1216-4000-8000-000000000301','ad160026-1216-4000-8000-000000000401'))),
 'assertions',jsonb_build_array('existing dedicated administrator claims with unchanged Auth and permissions','canonical source verification and submitted/approved worksheet retains primary remediation','stable gap replay, stale conflict, exact create and secondary link retries','exact forward/reverse graph with retained legacy text and immutable primary/obligation IDs','Action failed-verification return leaves all Legal records and history byte-equivalent','independent Action closure guard retained; complete rollback with zero fixture residue')) as action_legal_review_staging_rollback_verification;
