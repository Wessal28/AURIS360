-- Fictional, rollback-only meeting/MAP identity checks. No delivery worker runs.
begin;
grant usage on schema public,auth to authenticated;
grant select on public.profiles,public.people,public.map_activity_log to authenticated;
grant select,insert,update on public.hse_meetings,public.action_tracker to authenticated;
grant select,update on public.meeting_series to authenticated;
create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
-- Fixture caller identity follows request context; RESET ROLE plus a cleared
-- subject returns to the maintenance owner without impersonating a browser.
create or replace function auth.role() returns text language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),
   case when current_setting('role',true) in ('anon','authenticated','service_role') then current_setting('role',true)
     when nullif(current_setting('request.jwt.claim.sub',true),'') is not null then 'authenticated' end)
$$;

insert into auth.users(id) values
 ('d1290000-0000-4000-8000-000000000001'),('d1290000-0000-4000-8000-000000000002'),('d1290000-0000-4000-8000-000000000003');
insert into public.companies(id,name) values
 ('d1290000-0000-4000-8000-000000000010','Fictional meeting identity A'),('d1290000-0000-4000-8000-000000000020','Fictional meeting identity B');
insert into public.profiles(id,company_id,full_name,role,status) values
 ('d1290000-0000-4000-8000-000000000001','d1290000-0000-4000-8000-000000000010','Fictional identity reviewer','admin','active'),
 ('d1290000-0000-4000-8000-000000000002','d1290000-0000-4000-8000-000000000010','Fictional employee','employee','active'),
 ('d1290000-0000-4000-8000-000000000003','d1290000-0000-4000-8000-000000000020','Foreign reviewer','admin','active');
insert into public.people(id,company_id,first_name,last_name) values
 ('d1290000-0000-4000-8000-000000000030','d1290000-0000-4000-8000-000000000010','Fictional','Owner');
insert into public.hse_meetings(id,company_id,title,status,meeting_date,meeting_timezone) values
 ('d1290000-0000-4000-8000-000000000050','d1290000-0000-4000-8000-000000000010','Retained minutes','completed','2026-11-29T05:00:00Z','Asia/Dubai'),
 ('d1290000-0000-4000-8000-000000000051','d1290000-0000-4000-8000-000000000010','Another source meeting','draft','2026-11-29T05:00:00Z','Asia/Dubai');
insert into public.action_tracker(id,company_id,source_module,source_type,source_id,meeting_recommendation_key,title,description,responsible,assigned_to_name,target_date,status) values
 ('d1290000-0000-4000-8000-000000000060','d1290000-0000-4000-8000-000000000010','meeting','meeting','d1290000-0000-4000-8000-000000000050','d1290000-0000-4000-8000-000000000080','Retain action','Original action','Fictional Owner','Fictional Owner','2026-12-01','open'),
 ('d1290000-0000-4000-8000-000000000061','d1290000-0000-4000-8000-000000000010','meeting',null,'d1290000-0000-4000-8000-000000000050',null,'Legacy explicit','Legacy explicit','Fictional Owner','Fictional Owner','2026-12-01','open'),
 ('d1290000-0000-4000-8000-000000000062','d1290000-0000-4000-8000-000000000010','meeting','meeting','d1290000-0000-4000-8000-000000000051',null,'Wrong meeting','Wrong meeting',null,null,null,'open'),
 ('d1290000-0000-4000-8000-000000000063','d1290000-0000-4000-8000-000000000020','meeting','meeting','d1290000-0000-4000-8000-000000000050',null,'Foreign action','Foreign action',null,null,null,'open'),
 ('d1290000-0000-4000-8000-000000000064','d1290000-0000-4000-8000-000000000010','meeting','toolbox_talk','d1290000-0000-4000-8000-000000000050',null,'Wrong type','Wrong type',null,null,null,'open'),
 ('d1290000-0000-4000-8000-000000000065','d1290000-0000-4000-8000-000000000010','event','incident','d1290000-0000-4000-8000-000000000050',null,'Wrong module','Wrong module',null,null,null,'open'),
 ('d1290000-0000-4000-8000-000000000066','d1290000-0000-4000-8000-000000000010','meeting','meeting','d1290000-0000-4000-8000-000000000050','d1290000-0000-4000-8000-000000000086','Other keyed row','Other keyed row',null,null,null,'open'),
 ('d1290000-0000-4000-8000-000000000067','d1290000-0000-4000-8000-000000000010','meeting',null,'d1290000-0000-4000-8000-000000000050',null,'Ambiguous legacy','Ambiguous legacy','Fictional Owner','Fictional Owner','2026-12-01','open'),
 ('d1290000-0000-4000-8000-000000000068','d1290000-0000-4000-8000-000000000010','meeting','meeting','d1290000-0000-4000-8000-000000000050',null,'Ambiguous legacy','Ambiguous legacy','Fictional Owner','Fictional Owner','2026-12-01','open'),
 ('d1290000-0000-4000-8000-000000000069','d1290000-0000-4000-8000-000000000010','meeting',null,'d1290000-0000-4000-8000-000000000050',null,'Unique full match','Unique full match','Fictional Owner','Fictional Owner','2026-12-01','open'),
 ('d1290000-0000-4000-8000-000000000070','d1290000-0000-4000-8000-000000000010','meeting',null,'d1290000-0000-4000-8000-000000000050',null,'Different owner/date','Unique full match','Someone Else','Someone Else','2026-12-02','open'),
 ('d1290000-0000-4000-8000-000000000071','d1290000-0000-4000-8000-000000000010','meeting',null,'d1290000-0000-4000-8000-000000000050',null,'Keyed legacy candidate','Keyed legacy candidate','Fictional Owner','Fictional Owner','2026-12-01','open');

create function public.qa_meeting_identity_body(rec jsonb) returns jsonb language sql immutable as $$
 select jsonb_build_object('company_id','d1290000-0000-4000-8000-000000000010','title','Retained minutes',
 'meeting_type','management_review','meeting_date','2026-11-29T05:00:00Z','meeting_timezone','Asia/Dubai',
 'status','completed','minutes','Retained fictional discussion','recommendations',jsonb_build_array(rec))
$$;
create function public.qa_meeting_identity_snapshot() returns jsonb language sql stable as $$
 select jsonb_build_object(
 'minutes',(select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]') from public.hse_meetings x where company_id='d1290000-0000-4000-8000-000000000010'),
 'actions',(select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]') from public.action_tracker x where company_id='d1290000-0000-4000-8000-000000000010'),
 'history',(select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]') from public.map_activity_log x where company_id='d1290000-0000-4000-8000-000000000010'))
$$;
select set_config('request.jwt.claim.sub','d1290000-0000-4000-8000-000000000001',true);
set local role authenticated;

do $$
declare
 mid constant uuid:='d1290000-0000-4000-8000-000000000050';
 aid constant uuid:='d1290000-0000-4000-8000-000000000060';
 rec jsonb:='{"action_id":"d1290000-0000-4000-8000-000000000060","key":"d1290000-0000-4000-8000-000000000080","desc":"Edited action description","person_id":"d1290000-0000-4000-8000-000000000030","resp":"Fictional Owner","date":"2026-12-01","status":"closed"}';
 result jsonb; before_data jsonb; before_history jsonb; action_before jsonb; bad uuid; denied boolean; initial_count integer; original_version timestamptz;
begin
 select count(*) into initial_count from public.action_tracker;
 result:=public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec),null);
 original_version:=(result->'minutes'->>'updated_at')::timestamptz;
 if (result->'minutes'->'recommendations'->0->>'action_id')::uuid is distinct from aid
   or (select count(*) from public.action_tracker)<>initial_count
   or (select description from public.action_tracker where id=aid) is distinct from 'Edited action description'
   or (select status from public.action_tracker where id=aid) is distinct from 'open' then
   raise exception 'Explicit same-ID description edit changed action identity or implicitly approved recorded Closed';end if;

 -- Establish a real approved closure, then ensure source edits retain all
 -- evidence, actor/date/checklist fields and immutable closure history.
 update public.action_tracker set progress_pct=100,evidence='Fictional completion evidence',requires_verification=false,
   closure_notes='Fictional approved summary',closure_checklist=(select jsonb_object_agg(n::text,jsonb_build_object('confirmed',true)) from generate_series(1,6)n)
 where id=aid;
 update public.action_tracker set status='pending_closure' where id=aid;
 update public.action_tracker set status='closed' where id=aid;
 select to_jsonb(a)-array['description','title','source_ref','updated_at'] into action_before from public.action_tracker a where id=aid;
 select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]') into before_history from public.map_activity_log x where action_id=aid;
 rec:=(rec-'key')||'{"desc":"Edited again without replacing its stored key","status":"open"}';
 result:=public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec),(result->'minutes'->>'updated_at')::timestamptz);
 if result->'minutes'->'recommendations'->0->>'key' is distinct from 'd1290000-0000-4000-8000-000000000080'
   or (select to_jsonb(a)-array['description','title','source_ref','updated_at'] from public.action_tracker a where id=aid) is distinct from action_before
   or (select coalesce(jsonb_agg(to_jsonb(x) order by id),'[]') from public.map_activity_log x where action_id=aid) is distinct from before_history then
   raise exception 'Explicit-ID edit without incoming key altered existing key, approved closure or its audit history';end if;

 rec:=rec||'{"action_id":"d1290000-0000-4000-8000-000000000061","key":"d1290000-0000-4000-8000-000000000081","desc":"Edited legacy explicit description"}';
 result:=public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec),(result->'minutes'->>'updated_at')::timestamptz);
 if result->'minutes'->'recommendations'->0->>'action_id' is distinct from 'd1290000-0000-4000-8000-000000000061'
   or (select meeting_recommendation_key from public.action_tracker where id='d1290000-0000-4000-8000-000000000061') is distinct from 'd1290000-0000-4000-8000-000000000081'::uuid
   or (select count(*) from public.action_tracker)<>initial_count then
   raise exception 'Binding a confirmed NULL-key legacy action created a duplicate or replaced its identity';end if;

 -- An explicit invalid link must never fall back to the otherwise valid key.
 foreach bad in array array['d1290000-0000-4000-8000-000000000062','d1290000-0000-4000-8000-000000000063',
  'd1290000-0000-4000-8000-000000000064','d1290000-0000-4000-8000-000000000065','d1290000-0000-4000-8000-000000000099']::uuid[] loop
   before_data:=public.qa_meeting_identity_snapshot();denied:=false;
   begin perform public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec||jsonb_build_object('action_id',bad)),null);exception when others then denied:=true;end;
   if not denied or public.qa_meeting_identity_snapshot() is distinct from before_data then raise exception 'Invalid/foreign/wrong-source explicit ID fell back, duplicated or partially changed minutes/actions: %',bad;end if;
 end loop;
 foreach bad in array array['d1290000-0000-4000-8000-000000000086','d1290000-0000-4000-8000-000000000088']::uuid[] loop
   before_data:=public.qa_meeting_identity_snapshot();denied:=false;
   begin perform public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec||jsonb_build_object('key',bad)),null);exception when others then denied:=true;end;
   if not denied or public.qa_meeting_identity_snapshot() is distinct from before_data then raise exception 'Conflicting or reassigned recommendation key was accepted: %',bad;end if;
 end loop;

 -- Exact key lookup remains compatible with older clients omitting action_id.
 rec:=(rec-'action_id')||'{"key":"d1290000-0000-4000-8000-000000000080","desc":"Key-only retained identity","status":"closed"}';
 result:=public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec),null);
 if result->'minutes'->'recommendations'->0->>'action_id' is distinct from aid::text or (select count(*) from public.action_tracker)<>initial_count then
   raise exception 'Exact-key lookup failed to retain its action identity';end if;

 -- A supplied but unmatched key cannot silently claim an old text-only row.
 before_data:=public.qa_meeting_identity_snapshot();denied:=false;
 rec:=rec||'{"key":"d1290000-0000-4000-8000-000000000089","desc":"Keyed legacy candidate"}';
 begin perform public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec),null);exception when others then denied:=true;end;
 if not denied or public.qa_meeting_identity_snapshot() is distinct from before_data then raise exception 'Unmatched supplied key silently attached or duplicated an identifiable legacy action';end if;

 rec:=(rec-'key')||'{"desc":"Ambiguous legacy"}';before_data:=public.qa_meeting_identity_snapshot();denied:=false;
 begin perform public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec),null);exception when others then denied:=true;end;
 if not denied or public.qa_meeting_identity_snapshot() is distinct from before_data then raise exception 'Ambiguous legacy description/owner/date selected an arbitrary action';end if;

 rec:=rec||'{"desc":"Unique full match"}';
 result:=public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec),null);
 if result->'minutes'->'recommendations'->0->>'action_id' is distinct from 'd1290000-0000-4000-8000-000000000069'
   or (select count(*) from public.action_tracker)<>initial_count then raise exception 'Pure legacy matching did not require and preserve its unique full description/owner/date identity';end if;

 rec:=rec||'{"key":"d1290000-0000-4000-8000-000000000090","desc":"New fictional recommendation","status":"closed"}';
 result:=public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec),null);
 bad:=(result->'minutes'->'recommendations'->0->>'action_id')::uuid;
 if (select count(*) from public.action_tracker)<>initial_count+1 or not exists(select 1 from public.action_tracker where id=bad and status='open') then
   raise exception 'A genuinely new recorded-Closed recommendation did not create exactly one Open MAP follow-up';end if;
 result:=public.save_hse_minutes(mid,public.qa_meeting_identity_body(result->'minutes'->'recommendations'->0),null);
 if (select count(*) from public.action_tracker)<>initial_count+1 then raise exception 'Retry duplicated a confirmed new action';end if;

 before_data:=public.qa_meeting_identity_snapshot();denied:=false;
 begin perform public.save_hse_minutes(mid,public.qa_meeting_identity_body(rec),original_version);exception when others then denied:=true;end;
 if not denied or public.qa_meeting_identity_snapshot() is distinct from before_data then raise exception 'Stale version save changed minutes or action metadata';end if;
end$$;

-- Authenticated tenant/role checks remain active after the repair.
select set_config('request.jwt.claim.sub','d1290000-0000-4000-8000-000000000002',true);
do $$declare denied boolean:=false;begin
 begin perform public.save_hse_minutes('d1290000-0000-4000-8000-000000000050',public.qa_meeting_identity_body('{"desc":"Employee edit"}'),null);exception when others then denied:=true;end;
 if not denied then raise exception 'Employee edited manager-only minutes';end if;
end$$;
select set_config('request.jwt.claim.sub','d1290000-0000-4000-8000-000000000003',true);
do $$declare denied boolean:=false;begin
 begin perform public.save_hse_minutes('d1290000-0000-4000-8000-000000000050',public.qa_meeting_identity_body('{"desc":"Foreign edit"}'),null);exception when others then denied:=true;end;
 if not denied then raise exception 'Foreign-company manager edited minutes';end if;
end$$;
rollback;
