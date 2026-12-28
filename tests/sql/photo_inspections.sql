-- Local PostgreSQL replay only. No credentials, real records or external IO.
begin;
create or replace function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema public,auth to authenticated,service_role;
grant select on public.profiles to authenticated;
grant select,insert,update,delete on public.action_tracker to authenticated;
-- Existing inspection status trigger is an invoker and consults audit_findings.
grant select,update on public.audit_findings to authenticated;

do $tests$
declare
 company uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); site uuid:=gen_random_uuid(); foreign_site uuid:=gen_random_uuid();
 writer uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid(); recipient uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid();
 foreign_user uuid:=gen_random_uuid(); i uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); t uuid:=gen_random_uuid();
 pic uuid:=gen_random_uuid(); report uuid:=gen_random_uuid(); report2 uuid:=gen_random_uuid(); suggestion uuid:=gen_random_uuid();
 base text:=company||'/'||i||'/'; src text:=base||gen_random_uuid(); pdf text:=base||report||'.pdf';
 req jsonb:=jsonb_build_object('id',i,'site_id',site);
 draft jsonb:='{"location":"Trial area","date":"2026-01-02","photos":[],"findings":[],"reviews":[],"recipients":[]}';
 q jsonb; snap jsonb; response jsonb; job jsonb; delivery jsonb; map_id uuid; n int; exposed int;
begin
 if has_function_privilege('authenticated','public.photo_inspection_command(uuid,uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('anon','public.photo_inspection_command(uuid,uuid,text,jsonb)','EXECUTE')
    or not has_function_privilege('service_role','public.photo_inspection_command(uuid,uuid,text,jsonb)','EXECUTE')
    or has_schema_privilege('authenticated','photo_pilot','USAGE')
    or exists(select 1 from pg_class where relnamespace='photo_pilot'::regnamespace and relkind='r'
       and (not relrowsecurity or has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE'))) then
    raise exception 'Private data exposed'; end if;
 insert into public.companies(id,name) values(company,'Fixture pilot'),(other,'Other tenant');
 insert into auth.users(id) select unnest(array[writer,owner_id,recipient,stranger,foreign_user]);
 insert into public.profiles(id,company_id,full_name,email,role) values
 (writer,company,'Issuer','issuer@example.invalid','admin'),(owner_id,company,'Owner','owner@example.invalid','supervisor'),
 (recipient,company,'Report user','report@example.invalid','manager'),(stranger,company,'Other project','outside@example.invalid','admin'),
 (foreign_user,other,'Other tenant','other@example.invalid','admin');
 insert into public.sites(id,company_id,name) values(site,company,'Pilot site'),(foreign_site,company,'Other site');
 insert into public.user_site_access(company_id,site_id,user_id)
    select company,case when x=stranger then foreign_site else site end,x from unnest(array[writer,owner_id,recipient,stranger]) x;
 insert into photo_pilot.projects(site_id,company_id,ai_enabled) values(site,company,true),(foreign_site,company,true);
 insert into photo_pilot.members(site_id,user_id,access_id,can_edit,can_issue,can_receive,can_own,verified_email)
    select a.site_id,a.user_id,a.id,a.user_id in (writer,stranger),a.user_id in (writer,stranger),a.user_id=recipient,a.user_id=owner_id,
      case when a.user_id=recipient then 'report@example.invalid' end from public.user_site_access a where a.company_id=company;
 update public.profiles set preferred_notification_channel='email' where id=owner_id;
 update photo_pilot.members set owner_channel='email',verified_email='owner@example.invalid' where user_id=owner_id;
 if public.photo_inspection_command(writer,company,'projects','{}')->'projects'<>'[]'::jsonb then raise exception 'Pilot default'; end if;
 update photo_pilot.projects set enabled=true where company_id=company;
 set local role service_role;
 response:=public.photo_inspection_command(writer,company,'projects','{}');
 if jsonb_array_length(response->'projects')<>1 or jsonb_array_length(response#>'{projects,0,people}')<>2 then
    raise exception 'Project eligibility failed %',response; end if;
 begin
   perform public.photo_inspection_command(stranger,company,'save',req||jsonb_build_object('version',0,'body',draft));
   raise exception 'Wrong project accepted';
 exception when sqlstate 'PT403' then null; end;
 q:=req||jsonb_build_object('version',0,'body',draft);
 response:=public.photo_inspection_command(writer,company,'save',q);
 if response->>'version'<>'1' or public.photo_inspection_command(writer,company,'save',q)<>response then
   raise exception 'Draft replay error'; end if;
 begin
   perform public.photo_inspection_command(writer,company,'save',jsonb_set(q,'{body,location}','"Changed"'));
   raise exception 'Stale draft saved';
 exception when sqlstate 'PT409' then null; end;
 begin
   perform public.photo_inspection_command(writer,company,'attach',req||jsonb_build_object('photo_id',pic,'path','other.jpg','original_path','other.source.jpg'));
   raise exception 'Wrong private path accepted';
 exception when sqlstate 'PT400' then null; end;
 q:=req||jsonb_build_object('photo_id',pic,'path',src||'.jpg','original_path',src||'.source.jpg');
 response:=public.photo_inspection_command(writer,company,'attach',q);
 if response->>'id'<>pic::text or response<>public.photo_inspection_command(writer,company,'attach',q) then
   raise exception 'Photo retry was not idempotent'; end if;
 begin
   perform public.photo_inspection_command(writer,company,'attach',q||jsonb_build_object('original_path',src||'.source.webp'));
   raise exception 'Photo changed during retry';
 exception when sqlstate 'PT409' then null; end;
 draft:=draft||jsonb_build_object('photos',jsonb_build_array(jsonb_build_object('id',pic,'note','Trial image')));
 q:=req||jsonb_build_object('version',1,'body',draft);
 perform public.photo_inspection_command(writer,company,'save',q);
 q:=req||jsonb_build_object('photo_id',pic,'model','fixture','prompt_version','1');
 job:=public.photo_inspection_command(writer,company,'analyse',q);
 if public.photo_inspection_command(writer,company,'analyse',q)<>job then raise exception 'Duplicate job'; end if;
 job:=public.photo_inspection_command(null,null,'claim_job','{}');
 if job->>'note'<>'Trial image' or public.photo_inspection_command(null,null,'claim_job','{}') is not null then raise exception 'Bad claim'; end if;
 perform public.photo_inspection_command(null,null,'finish_job',job||jsonb_build_object('state','complete',
   'suggestions',jsonb_build_array(jsonb_build_object('id',suggestion,'photo_id',pic,'observation','Draft only'))));
 perform public.photo_inspection_command(null,null,'finish_job',job||'{"state":"failed"}');
 if public.photo_inspection_command(writer,company,'get',req)#>>'{jobs,0,state}'<>'complete' then raise exception 'Late completion changed review'; end if;
 draft:=draft||jsonb_build_object('findings',jsonb_build_array(
    jsonb_build_object('id',f,'confirmed',true,'photo_ids',jsonb_build_array(pic),'observation','Reviewed text',
      'hazard','Potential hazard','category','Access','likelihood',3,'severity',5,
      'actions',jsonb_build_array(jsonb_build_object('id',t,'description','Resolve','owner_id',owner_id,'due_date','2026-01-10'))),
    jsonb_build_object('id',gen_random_uuid(),'confirmed',false,'photo_ids','[]'::jsonb,'actions','[]'::jsonb,'observation','Hidden draft')),
    'reviews',jsonb_build_array(jsonb_build_object('suggestion_id',suggestion,'disposition','edited','finding_id',f)),
    'recipients',jsonb_build_array(jsonb_build_object('user_id',recipient,'channels','["email"]'::jsonb)));
 q:=req||jsonb_build_object('version',2,'body',draft);
 begin
   perform public.photo_inspection_command(writer,company,'save',jsonb_set(q,'{body,recipients,0,user_id}',to_jsonb(stranger)));
   raise exception 'Recipient scope failed';
 exception when sqlstate 'PT403' then null; end;
 begin
   perform public.photo_inspection_command(writer,company,'save',jsonb_set(q,'{body,recipients,0,channels}','["whatsapp"]'));
   raise exception 'Unverified WhatsApp accepted';
 exception when sqlstate 'PT403' then null; end;
 perform public.photo_inspection_command(writer,company,'save',q);
 q:=req||jsonb_build_object('version',3,'preview_id',report,'path',pdf);
 response:=public.photo_inspection_command(writer,company,'snapshot',q);
 if response->>'site_id' is distinct from site::text then raise exception 'Preview site missing'; end if;
 snap:=response->'snapshot'||'{"accidents":{"total":1}}'::jsonb;
 if jsonb_array_length(snap#>'{body,findings}')<>1 or snap#>>'{body,findings,0,risk}'<>'15' or
    snap#>>'{body,findings,0,band}'<>'High' or snap::text like '%Hidden draft%' or snap::text like '%Draft only%' then
   raise exception 'Invalid frozen finding %',snap; end if;
 begin
   perform public.photo_inspection_command(writer,company,'prepare',q||jsonb_build_object('snapshot',jsonb_set(snap,'{body,location}','"Tamper"')));
   raise exception 'Tampered preview accepted';
 exception when sqlstate 'PT409' then null; end;
 q:=q||jsonb_build_object('snapshot',snap);
 response:=public.photo_inspection_command(writer,company,'prepare',q);
 if response->>'path'<>pdf or public.photo_inspection_command(writer,company,'prepare',q||jsonb_build_object('preview_id',report2))<>response then
   raise exception 'Preview replay failed'; end if;
 reset role;
 if exists(select 1 from photo_pilot.deliveries) or exists(select 1 from public.action_tracker where company_id=company) then
   raise exception 'Premature issue'; end if;
 update public.user_site_access set access_level='read_only' where user_id=owner_id;
 begin
   perform public.photo_inspection_command(writer,company,'issue',q);
   raise exception 'Revoked assignment was issued';
 exception when sqlstate 'PT403' then null; end;
 update public.user_site_access set access_level='read_write' where user_id=owner_id;
 set local role service_role;
 response:=public.photo_inspection_command(writer,company,'issue',q);
 if response->>'id'<>report::text or public.photo_inspection_command(writer,company,'issue',q)<>response then raise exception 'Duplicate issue'; end if;
 begin
   perform public.photo_inspection_command(owner_id,company,'report',response);
   raise exception 'Task-only access escalated';
 exception when sqlstate 'PT403' then null; end;
 begin
   perform public.photo_inspection_command(foreign_user,other,'report',response);
   raise exception 'Foreign tenant read report';
 exception when sqlstate 'PT403' then null; end;
 if public.photo_inspection_command(recipient,company,'report',response)->>'path'<>pdf or
    public.photo_inspection_command(recipient,company,'report',response)->'deliveries'<>'[]'::jsonb then raise exception 'Report access failed'; end if;
 map_id:=(public.photo_inspection_command(owner_id,company,'list','{}')#>>'{actions,0,id}')::uuid;
 if map_id is null or public.photo_inspection_command(owner_id,company,'action',jsonb_build_object('id',map_id))#>>'{photos,0,path}'<>src||'.jpg' then
    raise exception 'Exact action evidence missing'; end if;
 delivery:=public.photo_inspection_command(null,null,'claim_delivery','{"channel":"email"}');
 if delivery->>'address'<>'report@example.invalid' or public.photo_inspection_command(null,null,'claim_delivery','{"channel":"email"}') is not null then
    raise exception 'Incorrect delivery claim'; end if;
 for n in 1..4 loop
   if delivery is null or (delivery->>'attempt')::int<>n then raise exception 'Invalid policy claim'; end if;
   perform public.photo_inspection_command(null,null,'finish_delivery',delivery||jsonb_build_object(
      'state','deferred','deliver_after',now()+interval '1 hour','reason','Quiet hours'));
   if public.photo_inspection_command(null,null,'claim_delivery','{"channel":"email"}') is not null then
      raise exception 'Deferred notice claimed early'; end if;
   reset role;
   update photo_pilot.deliveries set deliver_after=now()-interval '1 second' where id=(delivery->>'id')::uuid;
   set local role service_role;
   q:=public.photo_inspection_command(null,null,'claim_delivery','{"channel":"email"}');
   perform public.photo_inspection_command(null,null,'finish_delivery',delivery||'{"state":"sent","provider_ref":"late"}');
   delivery:=q;
 end loop;
 if delivery is null then raise exception 'Deferral depleted delivery budget'; end if;
 perform public.photo_inspection_command(null,null,'finish_delivery',delivery||'{"state":"failed"}');
 perform public.photo_inspection_command(writer,company,'retry',delivery);
 delivery:=public.photo_inspection_command(null,null,'claim_delivery','{"channel":"email"}');
 if delivery->>'attempt' is distinct from '6' then raise exception 'Attempt replay failed'; end if;
 perform public.photo_inspection_command(null,null,'finish_delivery',delivery||'{"state":"sent","provider_ref":"fixture-event"}');
 perform public.photo_inspection_command(null,null,'delivery_event','{"channel":"email","provider_ref":"fixture-event","state":"delivered"}');
 perform public.photo_inspection_command(null,null,'delivery_event','{"channel":"email","provider_ref":"fixture-event","state":"failed"}');
 reset role;
 if (select count(*) from photo_pilot.deliveries where state='delivered')<>3 or (select count(*) from photo_pilot.attempts where state='deferred')<>4
   or (select count(*) from photo_pilot.attempts)<>6
   or exists(select 1 from public.notification_queue where company_id=company) then raise exception 'Delivery isolation failed'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',stranger::text,true);
 select count(*) into exposed from public.action_tracker where id=map_id;
 if exposed<>0 then raise exception 'Cross-project MAP exposure'; end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 update public.action_tracker set status='in_progress' where id=map_id;
 if not found then raise exception 'Owner cannot progress task'; end if;
 begin
   update public.action_tracker set assigned_to_id=stranger where id=map_id;
   raise exception 'Owner identity was mutable';
 exception when sqlstate 'PT409' then null; end;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);
 if public.photo_inspection_command(writer,company,'report',response)#>>'{actions,0,status}'<>'in_progress' then
   raise exception 'Live action not synchronized'; end if;
 perform public.photo_inspection_command(writer,company,'save',req||jsonb_build_object('version',3,'body',draft||'{"notes":"Revision"}'));
 q:=req||jsonb_build_object('version',4,'preview_id',report2,'path',base||report2||'.pdf');
 q:=q||public.photo_inspection_command(writer,company,'snapshot',q);
 perform public.photo_inspection_command(writer,company,'prepare',q);
 update photo_pilot.previews set created_at=now()-interval '3 days';
 delivery:=public.photo_inspection_command(null,null,'garbage','{}');
 if delivery is distinct from jsonb_build_array(jsonb_build_object('path',base||report2||'.pdf')) then
   raise exception 'Stale preview retirement incorrectly included issued report'; end if;
 perform public.photo_inspection_command(null,null,'garbage_done',delivery->0);
 if public.photo_inspection_command(null,null,'garbage','{}')<>'[]'::jsonb then
   raise exception 'Preview removal not acknowledged'; end if;
 begin
   perform public.photo_inspection_command(writer,company,'issue',q);
   raise exception 'Retired preview issued';
 exception when sqlstate 'PT409' then null; end;
 report2:=gen_random_uuid();
 q:=q||jsonb_build_object('preview_id',report2,'path',base||report2||'.pdf','enabled_owner_channels','["email"]'::jsonb);
 perform public.photo_inspection_command(writer,company,'prepare',q);
 perform public.photo_inspection_command(writer,company,'issue',q);
 if not exists(select 1 from photo_pilot.deliveries where revision_id=report2 and scope='action'
   and channel='email' and state='queued' and user_id=owner_id) then raise exception 'Opt-in owner notification absent'; end if;
 if (select count(*) from public.action_tracker where company_id=company)<>1 or (select count(*) from photo_pilot.revisions)<>2
    or (select snapshot from photo_pilot.previews where id=report)<>snap then raise exception 'Revision identity drift'; end if;
 -- Exercise authenticated MAP closure without calling any internal photo
 -- helper. Owner and reviewer have distinct profile and site grants.
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 update public.action_tracker set progress_pct=100,evidence='Fixture remediation evidence PI-TEST-1',
    status='pending_verification',verification_status='pending' where id=map_id and status='in_progress';
 if not found then raise exception 'Owner evidence submission failed'; end if;
 begin
   update public.action_tracker set status='closed' where id=map_id;
   raise exception 'Closed before verification';
 exception when raise_exception then
   if sqlerrm not like 'Submit the action for closure%' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',recipient::text,true);
 update public.action_tracker set verification_status='passed',verified_by='Report user',verified_date=current_date,
    status='pending_closure' where id=map_id and status='pending_verification' and requires_verification
    and evidence='Fixture remediation evidence PI-TEST-1';
 if not found then raise exception 'Review of owner evidence failed'; end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 begin
   update public.action_tracker set status='closed' where id=map_id;
   raise exception 'Unauthorized supervisor approved closure';
 exception when insufficient_privilege then
   if sqlerrm not like 'An authorised company reviewer%' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',recipient::text,true);
 update public.action_tracker set status='closed',closure_notes='Fixture reviewer confirmed all controls',
   closure_checklist=(select jsonb_object_agg(item::text,jsonb_build_object('confirmed',true)) from generate_series(1,6) item)
   where id=map_id and status='pending_closure' and verification_status='passed';
 if not found then raise exception 'Reviewer could not finalize MAP closure'; end if;
 update public.action_tracker set status='closed' where id=map_id;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);
 if not exists(select 1 from public.action_tracker where id=map_id and closure_approved_by='Report user'
     and completed_date=current_date and assigned_to_id=owner_id)
    or (select count(*) from public.map_activity_log where action_id=map_id and activity_type='Action closed'
         and performed_by='Report user')<>1 then raise exception 'MAP reviewer attribution or audit trail changed'; end if;
 if public.photo_inspection_command(owner_id,company,'action',jsonb_build_object('id',map_id))->>'status' is distinct from 'closed'
    or public.photo_inspection_command(writer,company,'report',response)#>>'{actions,0,status}' is distinct from 'closed'
    or public.photo_inspection_command(recipient,company,'report',jsonb_build_object('id',report2))
         #>>'{actions,0,completion_date}' is distinct from current_date::text then
   raise exception 'Current MAP closure did not reach owner and both live report views'; end if;
 if not exists(select 1 from photo_pilot.previews where id=report and snapshot=snap and path=pdf
      and snapshot#>>'{body,findings,0,actions,0,status}'='open')
    or not exists(select 1 from photo_pilot.previews where id=report2 and snapshot=q->'snapshot' and path=q->>'path'
      and snapshot#>>'{body,findings,0,actions,0,status}'='in_progress') then
    raise exception 'Historical report paths or snapshots changed after MAP closure'; end if;
 update photo_pilot.projects set enabled=false where site_id=site;
 if public.photo_inspection_command(recipient,company,'report',response)->>'path'<>pdf then raise exception 'Published history lost'; end if;
 delete from public.user_site_access where user_id=recipient;
 begin
   perform public.photo_inspection_command(recipient,company,'report',response);
   raise exception 'Access survived revocation';
 exception when sqlstate 'PT403' then null; end;
end $tests$;
select 'Photo inspection access, revision, delivery and authenticated MAP closure tests passed' as result;
rollback;
