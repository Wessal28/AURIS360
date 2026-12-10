-- STAGING ACCEPTANCE ONLY. Run after installing AURIS360-risk-approval-repair-20261210.sql.
-- Every company, account, source record, policy and test policy below is fictional and rolled back.
-- No passwords, sign-in, messages, queue commits, HTTP calls or existing-record changes are performed.
-- Keep the final ROLLBACK. Any assertion error also leaves this transaction uncommitted: run ROLLBACK.
begin;
set local statement_timeout='90s';
set local lock_timeout='5s';
select set_config('request.jwt.claim.sub','',true);
create temporary table risk_qa_receipt(result jsonb) on commit drop;
create function pg_temp.risk_qa_assert(ok boolean,message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Risk staging assertion failed: %',message;end if;end$$;
create function pg_temp.risk_qa_denied(statement text) returns void language plpgsql as $$
begin
 begin execute statement;exception when sqlstate '42501' or sqlstate '40001' or sqlstate '22023' then return;end;
 raise exception 'Risk staging assertion failed: expected access, conflict or validation denial';
end$$;
do $qa$
#variable_conflict use_column
declare
 ca uuid:=gen_random_uuid();cb uuid:=gen_random_uuid();admin_id uuid:=gen_random_uuid();employee_id uuid:=gen_random_uuid();site_id uuid:=gen_random_uuid();foreign_id uuid:=gen_random_uuid();person_id uuid:=gen_random_uuid();
 legacy_id uuid:=gen_random_uuid();legacy_active_id uuid:=gen_random_uuid();legacy_proof_id text:=gen_random_uuid()::text;route_id uuid:=gen_random_uuid();policy_id uuid;record_value jsonb;pending_value jsonb;result_value jsonb;old_value jsonb;jsa_value jsonb;body_value jsonb;matrix_value jsonb;rows_value jsonb;governance_value jsonb;policy_value jsonb;checks text[]:='{}';stamp timestamptz;source_id uuid;audit_count integer;policy_name text;proof_id text;profile_id text;finding_id text;
begin
 perform pg_temp.risk_qa_assert(current_user not in('authenticated','anon'),'run this isolated acceptance file through the staging SQL Editor owner account');
 perform pg_temp.risk_qa_assert(to_regprocedure('public.risk_assessment_command(uuid,text,uuid,timestamptz,text,jsonb,text)') is not null,'install the command first');
 insert into public.companies(id,name) values(ca,'Fictional rollback risk acceptance A'),(cb,'Fictional rollback risk acceptance B');
 insert into auth.users(id,aud,role,email,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 select actor,'authenticated','authenticated',actor::text||'@risk-acceptance.invalid','{}'::jsonb,jsonb_build_object('full_name','Fictional rollback actor','role',role_value,'company_id',company_value),clock_timestamp(),clock_timestamp()
 from(values(admin_id,'admin',ca),(employee_id,'employee',ca),(site_id,'site_manager',ca),(foreign_id,'admin',cb)) actors(actor,role_value,company_value);
 insert into public.people(id,company_id,first_name,last_name,email,status) values(person_id,ca,'Fictional','Named Reviewer',site_id::text||'@risk-acceptance.invalid','active');
 insert into public.profiles(id,company_id,full_name,email,role,status,person_id,preferred_notification_channel)
 select actor,company_value,'Fictional rollback '||role_value,actor::text||'@risk-acceptance.invalid',role_value,'active',case when actor=site_id then person_id else null end,'in_app'
 from(values(admin_id,'admin',ca),(employee_id,'employee',ca),(site_id,'site_manager',ca),(foreign_id,'admin',cb)) actors(actor,role_value,company_value)
 on conflict(id) do update set company_id=excluded.company_id,full_name=excluded.full_name,email=excluded.email,role=excluded.role,status='active',person_id=excluded.person_id,preferred_notification_channel='in_app';
 insert into public.risk_assessments(id,company_id,title,status,updated_at) values(legacy_id,ca,'Fictional legacy NULL timestamp','draft',null);
 insert into public.risk_assessments(id,company_id,title,status) values(legacy_active_id,ca,'Fictional historic Active assessment','active');
 insert into public.risk_assessment_operational_records(id,company_id,risk_assessment_id,record_type,title,status,payload) values(legacy_proof_id,ca,legacy_active_id::text,'control_verification','Fictional legacy proof','effective','{"evidence_ref":"FICTIONAL-LEGACY-PROOF"}');
 matrix_value:='{"version":1,"kind":"matrix","name":"Fictional test matrix, not an operational standard","cells":[["Low","Low","Low","Low","Low"],["Low","Low","Low","Low","Low"],["Low","Low","Low","Low","Low"],["Low","Low","Low","Low","Low"],["Low","Low","Low","Low","Low"]]}'::jsonb;
 rows_value:='[{"category":"Chemical","hazard":"Fictional exposure","harm":"Fictional harm","controls":"Fictional existing control","rs":2,"rop":2,"rr":4,"rl":"Low","res_s":2,"res_p":2,"res_rr":4,"res_rl":"Low"}]'::jsonb;
 governance_value:='{"operating_condition":"normal","tolerability":"accept","rating_rationale":"Synthetic acceptance data only"}'::jsonb;
 body_value:=jsonb_build_object('title','Fictional rollback assessment','activity','Synthetic task','assessed_by','Fictional assessor','ra_date','2026-12-10','assessment_date','2026-12-10','review_date','2027-12-10','ra_type_v2','hira','rows',rows_value,'baseline_rows',rows_value,'risk_matrix_snapshot',matrix_value,'_governance',governance_value);
 perform set_config('request.jwt.claim.sub',admin_id::text,true);execute 'set local role authenticated';
 perform pg_temp.risk_qa_denied(format('insert into public.risk_assessments(company_id,title,status) values(%L,%L,''active'')',ca,'Fictional bypass'));
 perform pg_temp.risk_qa_denied('select * from public.risk_workflow_leases');
 record_value:=public.risk_assessment_command(ca,'risk_assessments',legacy_id,null,'save','{"title":"Fictional NULL stamp repaired"}'::jsonb,'Acceptance NULL CAS')->'record';
 perform pg_temp.risk_qa_assert(record_value->>'updated_at' is not null,'NULL timestamp is stamped on its first permitted edit');
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,null,''save'',''{}'','''')',ca,legacy_id));
 result_value:=public.risk_assessment_command(ca,'risk_assessments',null,null,'save',body_value||'{"status":"active","approved_by":"Forged actor"}'::jsonb,'Fictional creation');record_value:=result_value->'record';source_id:=(record_value->>'id')::uuid;
 perform pg_temp.risk_qa_assert(record_value->>'status'='draft' and record_value->>'created_by'=admin_id::text and record_value->>'approved_by' is null,'new Draft, creator attribution and protected approval fields');
 perform pg_temp.risk_qa_denied(format('update public.risk_assessments set status=''active'' where id=%L',source_id));
 insert into public.risk_assessment_operational_records(company_id,risk_assessment_id,record_type,title,status,owner_name,performed_at,payload,created_by) values(ca,source_id::text,'control_verification','Fictional captured proof','effective','Fictional verifier',clock_timestamp(),'{"evidence_ref":"FICTIONAL-CAPTURED-PROOF"}',admin_id) returning id into proof_id;
 checks:=array_append(checks,'Direct activation/protected fields/private capability and NULL-safe CAS');
 result_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'submit',jsonb_build_object('_governance',governance_value),'Synthetic submission');pending_value:=result_value->'record';
 perform pg_temp.risk_qa_assert(pending_value->>'status'='pending_review' and result_value->'approval_request'->>'status'='pending','submission binds a real pending request');
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(pending_value->>'updated_at')::timestamptz,'approve','{}','Synthetic approval')->'record';
 perform pg_temp.risk_qa_assert(record_value->>'status'='active' and record_value->>'approved_by'='Fictional rollback admin','server attributes approval');
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,%L::timestamptz,''approve'',''{}'','''')',ca,source_id,pending_value->>'updated_at'));
 perform pg_temp.risk_qa_denied(format('update public.risk_assessments set title=''Fictional changed approved scope'' where id=%L',source_id));
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,%L::timestamptz,''save'',''{"title":"Changed approved facts"}'','''')',ca,source_id,record_value->>'updated_at'));
 select id into profile_id from public.risk_assessment_operational_records where company_id=ca and risk_assessment_id=source_id::text and record_type='assessment_profile' and status='current';
 perform pg_temp.risk_qa_assert(exists(select 1 from public.risk_workflow_authorisations b cross join lateral jsonb_array_elements(b.context_json->'verifications') v where b.company_id=ca and b.source_id=(record_value->>'id')::uuid and b.status='approved' and v.value->>'id'=proof_id),'approved binding non-vacuously captured this proof');
 perform pg_temp.risk_qa_denied(format('update public.risk_assessment_operational_records set payload=''{"tolerability":"stop_escalate"}'' where id=%L',profile_id));
 perform pg_temp.risk_qa_denied(format('delete from public.risk_assessment_operational_records where id=%L',profile_id));
 perform pg_temp.risk_qa_denied(format('insert into public.risk_assessment_operational_records(company_id,risk_assessment_id,record_type,title,status,payload) values(%L,%L,''assessment_profile'',''Fictional replacement profile'',''draft'',''{}'')',ca,source_id::text));
 perform pg_temp.risk_qa_denied(format('update public.risk_assessment_operational_records set record_type=''communication'',risk_assessment_id=%L where id=%L',legacy_id::text,profile_id));
 perform pg_temp.risk_qa_denied(format('update public.risk_assessment_operational_records set owner_name=''Altered captured verifier'' where id=%L',proof_id));
 perform pg_temp.risk_qa_denied(format('delete from public.risk_assessment_operational_records where id=%L',proof_id));
 perform pg_temp.risk_qa_denied(format('update public.risk_assessment_operational_records set risk_assessment_id=%L where id=%L',legacy_id::text,proof_id));
 insert into public.risk_assessment_operational_records(company_id,risk_assessment_id,record_type,title,status,payload,created_by) values(ca,source_id::text,'control_verification','Fictional appended finding','ineffective','{"evidence_ref":"FICTIONAL-NEW-FINDING"}',admin_id) returning id into finding_id;
 perform pg_temp.risk_qa_denied(format('update public.risk_assessment_operational_records set title=''Changed appended finding'' where id=%L',finding_id));
 insert into public.risk_assessment_operational_records(company_id,risk_assessment_id,record_type,title,status,payload,created_by) values(ca,source_id::text,'communication','Fictional allowed communication','draft','{}',admin_id),(ca,source_id::text,'acknowledgement','Fictional allowed acknowledgement','draft','{}',admin_id);
 perform pg_temp.risk_qa_denied(format('update public.risk_assessment_operational_records set payload=''{}'' where id=%L',legacy_proof_id));
 checks:=array_append(checks,'Active current/legacy profiles and proof identities are protected; new findings are append-only while communications and acknowledgements remain allowed');
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'release','{}','Synthetic controlled correction')->'record';
 perform pg_temp.risk_qa_assert(record_value->>'status'='draft' and (record_value->>'revision')::integer=2 and record_value->>'approved_at' is null and record_value->>'sign_approver' is null,'release clears current approval metadata');
 perform pg_temp.risk_qa_assert(exists(select 1 from public.ra_revisions where ra_id=source_id and snapshot->>'status'='active'),'release preserves exact old approved snapshot');
 perform pg_temp.risk_qa_denied(format('delete from public.ra_revisions where ra_id=%L',source_id));
 update public.risk_assessment_operational_records set payload=governance_value||'{"rating_rationale":"Fictional controlled correction after release"}'::jsonb where id=profile_id;
 update public.risk_assessment_operational_records set payload='{"evidence_ref":"FICTIONAL-REVIEWED-CORRECTION"}'::jsonb where id=proof_id;
 perform pg_temp.risk_qa_assert(exists(select 1 from public.risk_assessment_operational_records where id=proof_id and payload->>'evidence_ref'='FICTIONAL-REVIEWED-CORRECTION'),'explicit release enables child fact correction');
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'save','{"title":"Fictional correction after release"}','Synthetic fact edit')->'record';
 checks:=array_append(checks,'Bound submit/approve, stale decision, approved facts lock, controlled release and immutable revision');
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'submit',jsonb_build_object('_governance',governance_value),'Synthetic rejection case')->'record';
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'reject','{}','Synthetic correction required')->'record';
 perform pg_temp.risk_qa_assert(record_value->>'status'='rejected','administrator can reject without an activation proof');
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'revise','{}','Synthetic new revision')->'record';
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'archive','{}','Synthetic archive')->'record';
 perform pg_temp.risk_qa_assert(record_value->>'status'='archived','existing allowed archive path');
 checks:=array_append(checks,'Reject, revise and archive preserve their defined paths');
 jsa_value:=public.risk_assessment_command(ca,'jsa_records',null,null,'save','{"title":"Fictional JSA","reviewed_by":"Planned reviewer","approved_by":"Planned approver"}','Synthetic JSA')->'record';
 perform pg_temp.risk_qa_assert(jsa_value->>'status'='draft' and jsa_value->>'approved_by'='Planned approver','JSA planned names are factual Draft fields');
 perform pg_temp.risk_qa_denied(format('update public.jsa_records set status=''active'' where id=%L',jsa_value->>'id'));
 checks:=array_append(checks,'JSA factual Draft names cannot grant activation');
 perform set_config('request.jwt.claim.sub',employee_id::text,true);
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',null,null,''save'',%L::jsonb,'''')',ca,body_value));
 perform set_config('request.jwt.claim.sub',foreign_id::text,true);
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,%L::timestamptz,''save'',''{}'','''')',ca,source_id,record_value->>'updated_at'));
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 checks:=array_append(checks,'Employee and foreign-company actors cannot mutate this source');
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);
 update public.profiles set status='inactive' where id=admin_id;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);execute 'set local role authenticated';
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',null,null,''save'',%L::jsonb,'''')',ca,body_value));
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);
 update public.profiles set status='active',permissions='{"access_v1":{"risk":{"view":false,"create":false,"edit":false,"delete":false}}}'::jsonb where id=admin_id;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);execute 'set local role authenticated';
 perform pg_temp.risk_qa_assert(not exists(select 1 from public.risk_assessments where company_id=ca),'per-user module view denial applies even on older installations');
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',null,null,''save'',%L::jsonb,'''')',ca,body_value));
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);update public.profiles set permissions='{}'::jsonb where id=admin_id;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);execute 'set local role authenticated';
 checks:=array_append(checks,'Inactive and per-user module access denials remain authoritative');
 -- Publish an isolated two-stage route and prove every currently required role/field/stage.
 policy_value:='{"moduleKey":"risk","transitions":[["draft","pending_review"],["pending_review","active"],["pending_approval","active"],["pending_review","rejected"],["pending_approval","rejected"],["active","review"]],"approvalTransitions":[["pending_review","active"],["pending_approval","active"]],"rules":[{"from":"draft","to":"pending_review","roles":["admin"],"requiredFields":["scope"]},{"from":"pending_review","to":"active","approvalStages":[{"role":"site_manager","required":true},{"role":"admin","required":true}]},{"from":"pending_approval","to":"active","roles":["admin"]}]}'::jsonb;
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);
 insert into public.workflow_policy_versions(company_id,module_key,version,status,policy) values(ca,'risk',1,'published',policy_value) returning id into policy_id;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);execute 'set local role authenticated';
 record_value:=public.risk_assessment_command(ca,'risk_assessments',null,null,'save',body_value,'Synthetic staged assessment')->'record';source_id:=(record_value->>'id')::uuid;
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,%L::timestamptz,''submit'',%L::jsonb,'''')',ca,source_id,record_value->>'updated_at',jsonb_build_object('_governance',governance_value)));
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'save','{"scope":"Fictional reviewed scope"}','Synthetic required field')->'record';
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'submit',jsonb_build_object('_governance',governance_value),'Synthetic staged submission')->'record';
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,%L::timestamptz,''approve'',''{}'','''')',ca,source_id,record_value->>'updated_at'));
 perform set_config('request.jwt.claim.sub',site_id::text,true);
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'approve','{}','Synthetic first stage')->'record';perform pg_temp.risk_qa_assert(record_value->>'status'='pending_approval','first required reviewer cannot activate');
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,%L::timestamptz,''approve'',''{}'','''')',ca,source_id,record_value->>'updated_at'));
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'approve','{}','Synthetic final stage')->'record';perform pg_temp.risk_qa_assert(record_value->>'status'='active','final required reviewer activates');
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'request_review',jsonb_build_object('_review_event',jsonb_build_object('title','Fictional review trigger','payload',jsonb_build_object('reason','Synthetic change only'),'idempotency_key','fixture-'||source_id)),'Synthetic review trigger')->'record';
 perform pg_temp.risk_qa_assert(record_value->>'status'='review' and exists(select 1 from public.risk_assessment_operational_records where company_id=ca and risk_assessment_id=source_id::text and record_type='review_event'),'review trigger and event are atomic');
 update public.risk_assessment_operational_records set payload=payload||'{"rating_rationale":"Fictional correction after review request"}'::jsonb where company_id=ca and risk_assessment_id=source_id::text and record_type='assessment_profile';
 perform pg_temp.risk_qa_assert(exists(select 1 from public.risk_assessment_operational_records where company_id=ca and risk_assessment_id=source_id::text and record_type='assessment_profile' and payload->>'rating_rationale'='Fictional correction after review request'),'explicit review enables child basis correction');
 checks:=array_append(checks,'Published required fields/current roles/two required stages and atomic review trigger');
 -- Named route is a People identity linked through profiles.person_id, never a profile-ID guess.
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);
 update public.workflow_policy_versions set status='archived' where id=policy_id;
 insert into public.approval_workflows(id,company_id,module_name,workflow_name,applies_to,is_active) values(route_id,ca,'risk','Fictional named reviewer','all',true);
 insert into public.approval_workflow_steps(workflow_id,step_no,approver_person_id,required,notify_channels) values(route_id,1,person_id,true,array['in_app']);
 perform set_config('request.jwt.claim.sub',admin_id::text,true);execute 'set local role authenticated';
 record_value:=public.risk_assessment_command(ca,'risk_assessments',null,null,'save',body_value,'Synthetic named route')->'record';source_id:=(record_value->>'id')::uuid;
 record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'submit',jsonb_build_object('_governance',governance_value),'Synthetic named submission')->'record';
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,%L::timestamptz,''approve'',''{}'','''')',ca,source_id,record_value->>'updated_at'));
 perform set_config('request.jwt.claim.sub',site_id::text,true);record_value:=public.risk_assessment_command(ca,'risk_assessments',source_id,(record_value->>'updated_at')::timestamptz,'approve','{}','Synthetic named decision')->'record';perform pg_temp.risk_qa_assert(record_value->>'status'='active','People-linked current actor can decide');
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 checks:=array_append(checks,'Named People reviewer uses profiles.person_id');
 -- Prove invoker RLS remains authoritative, including visibility of full audit/binding snapshots.
 perform pg_temp.risk_qa_assert(exists(select 1 from public.risk_workflow_authorisations where source_id=(record_value->>'id')::uuid) and exists(select 1 from public.risk_workflow_audit where source_id=(record_value->>'id')::uuid),'non-vacuous fixture binding/audit before restrictive SELECT');
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);policy_name:='risk_qa_select_'||replace(ca::text,'-','');
 execute format('create policy %I on public.risk_assessments as restrictive for select to authenticated using(id<>%L::uuid)',policy_name,source_id);
 perform set_config('request.jwt.claim.sub',admin_id::text,true);execute 'set local role authenticated';
 perform pg_temp.risk_qa_assert(not exists(select 1 from public.risk_assessments where id=source_id) and not exists(select 1 from public.risk_workflow_authorisations where source_id=(record_value->>'id')::uuid) and not exists(select 1 from public.risk_workflow_audit where source_id=(record_value->>'id')::uuid),'custom source SELECT also hides bound context and full audit snapshots');
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,%L::timestamptz,''save'',''{}'','''')',ca,source_id,record_value->>'updated_at'));
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);execute format('drop policy %I on public.risk_assessments',policy_name);
 perform set_config('request.jwt.claim.sub',admin_id::text,true);execute 'set local role authenticated';
 record_value:=public.risk_assessment_command(ca,'risk_assessments',null,null,'save',body_value,'Synthetic UPDATE RLS fixture')->'record';source_id:=(record_value->>'id')::uuid;
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);policy_name:='risk_qa_update_'||replace(ca::text,'-','');
 execute format('create policy %I on public.risk_assessments as restrictive for update to authenticated using(id<>%L::uuid) with check(id<>%L::uuid)',policy_name,source_id,source_id);
 perform set_config('request.jwt.claim.sub',admin_id::text,true);execute 'set local role authenticated';
 perform pg_temp.risk_qa_denied(format('select public.risk_assessment_command(%L,''risk_assessments'',%L,%L::timestamptz,''save'',''{"title":"Forbidden by source RLS"}'','''')',ca,source_id,record_value->>'updated_at'));
 perform pg_temp.risk_qa_assert((select title='Fictional rollback assessment' from public.risk_assessments where id=source_id),'failed RLS update does not partially mutate source');
 execute 'reset role';perform set_config('request.jwt.claim.sub','',true);execute format('drop policy %I on public.risk_assessments',policy_name);
 checks:=array_append(checks,'Restrictive source SELECT/UPDATE RLS, snapshot privacy and failed-write rollback');
 select count(*) into audit_count from public.risk_workflow_audit where company_id=ca;
 perform pg_temp.risk_qa_assert(audit_count>15 and not exists(select 1 from public.risk_workflow_leases where company_id in(ca,cb)),'canonical audit exists and private source-write capabilities are consumed');
 insert into risk_qa_receipt values(jsonb_build_object('result','PASS: real staging commands exercised with fictional records; transaction will be rolled back','checks',to_jsonb(checks),'authenticated_execution',true,'source_rls_retained',true,'audited_fixture_commands',audit_count,'fixture_accounts_have_no_passwords',true,'committed_record_changes',0));
end
$qa$;
select result as staging_risk_approval_acceptance from risk_qa_receipt;
rollback;
