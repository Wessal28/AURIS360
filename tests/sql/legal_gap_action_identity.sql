-- Fictional disposable PostgreSQL acceptance. Every fixture and compatibility grant rolls back.
begin;
set local row_security=on;
insert into auth.users(id) values
 ('ad160000-0000-4000-8000-000000000001'),('ad160000-0000-4000-8000-000000000002'),
 ('ad160000-0000-4000-8000-000000000003'),('ad160000-0000-4000-8000-000000000004'),('ad160000-0000-4000-8000-000000000005');
insert into public.companies(id,name) values
 ('ad160000-0000-4000-8000-000000000010','Fictional remediation A'),('ad160000-0000-4000-8000-000000000020','Fictional remediation B');
insert into public.profiles(id,company_id,full_name,role,status,permissions) values
 ('ad160000-0000-4000-8000-000000000001','ad160000-0000-4000-8000-000000000010','Fictional legal admin','admin','active','{}'),
 ('ad160000-0000-4000-8000-000000000002','ad160000-0000-4000-8000-000000000020','Foreign legal admin','admin','active','{}'),
 ('ad160000-0000-4000-8000-000000000003','ad160000-0000-4000-8000-000000000010','Read-only legal admin','admin','active','{"access_v1":{"legal":{"create":false,"edit":false}}}'),
 ('ad160000-0000-4000-8000-000000000004','ad160000-0000-4000-8000-000000000010','Action-restricted legal admin','admin','active','{"access_v1":{"actions":{"view":false,"create":false}}}'),
 ('ad160000-0000-4000-8000-000000000005','ad160000-0000-4000-8000-000000000010','Default employee','employee','active','{}');
create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create or replace function auth.role() returns text language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),
   case when current_setting('role',true) in ('anon','authenticated','service_role') then current_setting('role',true)
     when nullif(current_setting('request.jwt.claim.sub',true),'') is not null then 'authenticated' end)
$$;
grant usage on schema public,auth to authenticated;
grant select on public.profiles,public.legal_requirements,public.compliance_assessments,public.legal_assurance_history,public.relationship_module_registry,public.record_relationships_bidirectional to authenticated;
grant select,insert,update on public.compliance_gaps,public.action_tracker,public.record_relationships to authenticated;
insert into public.legal_requirements(id,company_id,legislation,requirement,status)
values('ad160000-0000-4000-8000-000000000120','ad160000-0000-4000-8000-000000000020','Fictional foreign obligation','Fictional foreign duty','not_assessed');
insert into public.action_tracker(id,company_id,title,description,status,source_module,source_type)
values('ad160000-0000-4000-8000-000000000310','ad160000-0000-4000-8000-000000000010','Fictional secondary Action','Secondary remediation remains independent','open','manual','manual'),
 ('ad160000-0000-4000-8000-000000000320','ad160000-0000-4000-8000-000000000020','Foreign Action','Foreign source remains private','open','manual','manual');
create function public.legal_gap_fixture_fail_link() returns trigger language plpgsql as $$begin
 if current_setting('legal.fixture_fail_gap_link',true)='yes' and new.relationship_type='addresses_gap' then raise exception 'Fictional relationship failure';end if;return new;
end $$;
create trigger legal_gap_fixture_fail_link before insert on public.record_relationships for each row execute function public.legal_gap_fixture_fail_link();
select set_config('request.jwt.claim.sub','ad160000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $acceptance$
declare
 tenant uuid:='ad160000-0000-4000-8000-000000000010';gapid uuid:='ad160000-0000-4000-8000-000000000201';
 body jsonb;r jsonb;updated jsonb;linked jsonb;again jsonb;req jsonb;a jsonb;worksheet jsonb;
 before_history bigint;action_count bigint;before_snapshot jsonb;after_snapshot jsonb;gid uuid;aid uuid;
begin
 -- Existing approval workflow creates a primary Action using its saved requirement identity.
 req:=public.save_legal_requirement(null,null,jsonb_build_object('company_id',tenant,'legislation','Fictional duty policy','requirement','Fictional duty','title','Fictional requirement'),
  '{"source_classification":"internal","official_source_url":"Controlled fictional policy TEST-001","applicability_decision":"applicable"}');
 req:=public.verify_legal_source((req->>'id')::uuid,(req->>'updated_at')::timestamptz,'Fictional source reviewed');
 worksheet:=jsonb_build_array(jsonb_build_object('requirement_id',req->>'id','baseline_updated_at',req->>'updated_at','status','partial','controls','Existing fictional control','recommendation','Fictional remediation','responsible','Fictional owner','target_date','2027-01-31'));
 a:=public.save_legal_assessment(null,null,jsonb_build_object('company_id',tenant,'title','Fictional approved baseline','assessment_date','2026-12-16','status','draft'),worksheet);
 a:=public.save_legal_assessment((a->'assessment'->>'id')::uuid,1,jsonb_build_object('company_id',tenant,'status','submitted'),worksheet);
 a:=public.save_legal_assessment((a->'assessment'->>'id')::uuid,2,jsonb_build_object('company_id',tenant),worksheet,'approve','Fictional approval');
 gid:=(a->'remediation'->0->>'gap_id')::uuid;aid:=(a->'remediation'->0->>'action_id')::uuid;
 if not exists(select 1 from public.compliance_gaps g join public.action_tracker x on x.id=g.action_id and x.company_id=g.company_id where g.id=gid and g.requirement_id=(req->>'id')::uuid and x.id=aid and x.source_id=g.requirement_id) then
  raise exception 'Existing approved gap and Action identity was not retained';end if;
 select count(*) into action_count from public.action_tracker where company_id=tenant;
 r:=public.save_legal_gap(gid,null,jsonb_build_object('company_id',tenant),'create_action');
 if r->>'replayed'<>'true' or (r->'action'->>'id')::uuid<>aid or (select count(*) from public.action_tracker where company_id=tenant)<>action_count then
  raise exception 'Existing primary Action duplicated or changed';end if;
 raise notice 'PASS existing approved assessment primary remediation identity';

 body:=jsonb_build_object('company_id',tenant,'requirement_id',req->>'id','legislation','Fictional duty policy','section','Test section','gap_description','Fictional manual gap','gap_type','training','risk_level','high','action_required','Perform the fictional corrective work','responsible_person','Fictional owner','target_date','2027-02-01','action_ref','Legacy-Reference-007','status','open');
 r:=public.save_legal_gap(gapid,null,body);
 select count(*) into before_history from public.legal_assurance_history where company_id=tenant;
 again:=public.save_legal_gap(gapid,null,body);
 if again->>'replayed'<>'true' or again->'gap' is distinct from r->'gap' or (select count(*) from public.legal_assurance_history where company_id=tenant)<>before_history then raise exception 'Identical save retry was not a no-op';end if;
 updated:=public.save_legal_gap(gapid,(r->'gap'->>'updated_at')::timestamptz,body||'{"closure_notes":"Fictional draft note"}');
 begin perform public.save_legal_gap(gapid,(r->'gap'->>'updated_at')::timestamptz,body||'{"gap_description":"Stale overwrite"}');raise exception 'Stale gap update accepted';
 exception when sqlstate 'PT409' then null;end;
 if (select gap_description from public.compliance_gaps where id=gapid)<>'Fictional manual gap' then raise exception 'Failed update changed the saved gap';end if;
 raise notice 'PASS stable gap save, identical replay and stale changed-body conflict';

 -- A failed graph write must roll back the new Action, primary pointer and history together.
 select count(*) into before_history from public.legal_assurance_history where company_id=tenant;
 select count(*) into action_count from public.action_tracker where company_id=tenant;
 perform set_config('legal.fixture_fail_gap_link','yes',true);
 begin perform public.save_legal_gap(gapid,(updated->'gap'->>'updated_at')::timestamptz,jsonb_build_object('company_id',tenant),'create_action');raise exception 'Partial remediation commit accepted';
 exception when raise_exception then if sqlerrm<>'Fictional relationship failure' then raise;end if;end;
 perform set_config('legal.fixture_fail_gap_link','no',true);
 if (select count(*) from public.action_tracker where company_id=tenant)<>action_count or (select action_id from public.compliance_gaps where id=gapid) is not null or (select count(*) from public.legal_assurance_history where company_id=tenant)<>before_history then raise exception 'Failed relation left partial work';end if;
 linked:=public.save_legal_gap(gapid,(updated->'gap'->>'updated_at')::timestamptz,jsonb_build_object('company_id',tenant),'create_action');
 again:=public.save_legal_gap(gapid,(updated->'gap'->>'updated_at')::timestamptz,jsonb_build_object('company_id',tenant),'create_action');
 aid:=(linked->'action'->>'id')::uuid;
 if linked->>'replayed'<>'false' or again->>'replayed'<>'true' or (again->'action'->>'id')::uuid<>aid or (select count(*) from public.action_tracker where company_id=tenant)<>action_count+1 then raise exception 'Repeated create duplicated the Action';end if;
 if linked->'action'->>'source_id'<>gapid::text or linked->'gap'->>'action_ref'<>'Legacy-Reference-007' then raise exception 'Exact gap source or legacy reference lost';end if;
 if (select count(*) from public.record_relationships_bidirectional where company_id=tenant and record_module='legal' and record_table='compliance_gaps' and record_id=gapid::text and related_module='action' and related_table='action_tracker' and related_id=aid::text)<>1 then raise exception 'Canonical forward relationship absent or duplicated';end if;
 if (select count(*) from public.record_relationships_bidirectional where company_id=tenant and record_module='action' and record_table='action_tracker' and record_id=aid::text and related_module='legal' and related_table='compliance_gaps' and related_id=gapid::text)<>1 then raise exception 'Canonical reverse relationship absent or duplicated';end if;
 raise notice 'PASS atomic new Action, exact bidirectional graph, primary and legacy reference';

 r:=public.save_legal_gap(gapid,(linked->'gap'->>'updated_at')::timestamptz,jsonb_build_object('company_id',tenant),'link_action','ad160000-0000-4000-8000-000000000310');
 again:=public.save_legal_gap(gapid,null,jsonb_build_object('company_id',tenant),'link_action','ad160000-0000-4000-8000-000000000310');
 if again->>'replayed'<>'true' or r->'relationship'->>'id'<>again->'relationship'->>'id' or (r->'gap'->>'action_id')::uuid<>aid then raise exception 'Secondary relationship duplicated or primary replaced';end if;
 if (select count(*) from public.record_relationships_bidirectional where company_id=tenant and record_module='legal' and record_table='compliance_gaps' and record_id=gapid::text and related_module='action' and related_table='action_tracker')<>2 then raise exception 'Saved relationship list is not exact';end if;
 begin perform public.save_legal_gap(gapid,(linked->'gap'->>'updated_at')::timestamptz,jsonb_build_object('company_id',tenant),'link_action','ad160000-0000-4000-8000-000000000320');raise exception 'Foreign Action linked';exception when insufficient_privilege then null;end;
 begin update public.compliance_gaps set action_id='ad160000-0000-4000-8000-000000000320' where id=gapid;raise exception 'Primary link changed directly';exception when check_violation then null;end;
 begin update public.compliance_gaps set action_id=null where id=gapid;raise exception 'Primary link cleared directly';exception when check_violation then null;end;
 begin update public.compliance_gaps set requirement_id=null where id=gapid;raise exception 'Linked obligation removed';exception when check_violation then null;end;
 begin perform public.save_legal_gap('ad160000-0000-4000-8000-000000000202',null,body||'{"requirement_id":"ad160000-0000-4000-8000-000000000120"}');raise exception 'Foreign obligation linked';exception when insufficient_privilege then null;end;
 raise notice 'PASS exact secondary linking, replay and protected foreign/retargeted identity';

 select jsonb_build_object('requirement',(select to_jsonb(q) from public.legal_requirements q where q.id=(req->>'id')::uuid),'assessment',(select to_jsonb(q) from public.compliance_assessments q where q.id=(a->'assessment'->>'id')::uuid),'gap',(select to_jsonb(q) from public.compliance_gaps q where q.id=gapid),'history',(select jsonb_agg(to_jsonb(h) order by id) from public.legal_assurance_history h where company_id=tenant)) into before_snapshot;
 update public.action_tracker set status='in_progress' where id=aid and company_id=tenant;
 update public.action_tracker set status='pending_verification',progress_pct=100,evidence='Fictional completion evidence',verification_status='pending' where id=aid and company_id=tenant;
 update public.action_tracker set status='in_progress',verification_status='failed',verified_by='Fictional legal admin',verified_date=current_date,verification_notes='Fictional verification returned for rework' where id=aid and company_id=tenant;
 select jsonb_build_object('requirement',(select to_jsonb(q) from public.legal_requirements q where q.id=(req->>'id')::uuid),'assessment',(select to_jsonb(q) from public.compliance_assessments q where q.id=(a->'assessment'->>'id')::uuid),'gap',(select to_jsonb(q) from public.compliance_gaps q where q.id=gapid),'history',(select jsonb_agg(to_jsonb(h) order by id) from public.legal_assurance_history h where company_id=tenant)) into after_snapshot;
 if before_snapshot is distinct from after_snapshot then raise exception 'Action rework changed legal result or history';end if;
 begin update public.action_tracker set status='closed' where id=aid and company_id=tenant;raise exception 'Legal link bypassed Action closure';exception when raise_exception then if sqlerrm not like 'Submit the action for closure%' then raise;end if;end;
 raise notice 'PASS independent Action return-for-rework, retained assessment/history and closure guard';

 r:=public.save_legal_gap('ad160000-0000-4000-8000-000000000203',null,body);
 perform set_config('request.jwt.claim.sub','ad160000-0000-4000-8000-000000000003',true);
 begin perform public.save_legal_gap(gapid,null,body);raise exception 'Restricted legal caller saved gap';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','ad160000-0000-4000-8000-000000000004',true);
 begin perform public.save_legal_gap(gapid,null,jsonb_build_object('company_id',tenant),'create_action');raise exception 'Action-restricted caller reused primary';exception when insufficient_privilege then null;end;
 begin update public.compliance_gaps set action_id='ad160000-0000-4000-8000-000000000310' where id='ad160000-0000-4000-8000-000000000203';raise exception 'Action-restricted caller linked through direct PATCH';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','ad160000-0000-4000-8000-000000000005',true);
 begin perform public.save_legal_gap(gapid,null,body);raise exception 'Default employee replay bypassed Legal editor authority';exception when insufficient_privilege then null;end;
 begin update public.compliance_gaps set action_id='ad160000-0000-4000-8000-000000000310' where id='ad160000-0000-4000-8000-000000000203';raise exception 'Default employee assigned a primary identity directly';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','ad160000-0000-4000-8000-000000000002',true);
 begin perform public.save_legal_gap(gapid,null,body);raise exception 'Foreign tenant wrote gap';exception when insufficient_privilege then null;end;
 raise notice 'PASS current permission and tenant checks run before replay';
end $acceptance$;
reset role;
do $grants$ begin
 if (select prosecdef from pg_proc where oid='public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid)'::regprocedure) then raise exception 'RPC bypasses caller row security';end if;
 if has_function_privilege('anon','public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid)','EXECUTE') then raise exception 'Anonymous remediation execution granted';end if;
 if has_function_privilege('service_role','public.save_legal_gap(uuid,timestamptz,jsonb,text,uuid)','EXECUTE') then raise exception 'Service role inherited new caller-only remediation execution';end if;
 if has_function_privilege('authenticated','public.guard_legal_gap_identity_history()','EXECUTE') then raise exception 'Private history guard is callable';end if;
end $grants$;
select 'Legal gap identity acceptance passed; all fixture changes rolled back below.' as result;
rollback;
