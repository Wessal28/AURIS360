-- Read-only Chemical SDS atomic-save prerequisite inventory. No business rows are read.
-- Run independently in each authorised environment before selecting an installer.
with expected(table_name,columns) as (values
 ('chemical_register',array['id','company_id','product_name','sds_file_name','sds_revision_date','sds_file_url','sds_file_path','sds_file_mime','review_date','updated_at']::text[]),
 ('chemical_sds_versions',array['id','company_id','chemical_id','file_name','file_url','file_path','file_mime','revision_date','source_reference','language_code','jurisdiction','extraction_status','validation_status','reviewer_id','reviewer_name','validated_at','material_change','impact_summary','superseded_by','created_by','created_at','updated_at','emergency_summary','emergency_summary_reviewed_at','emergency_summary_reviewed_by']::text[]),
 ('chemical_use_approvals',array['id','company_id','chemical_id','status','sds_review_required','owner_person_id','site_id','ppe_item_id','risk_assessment_id','updated_at']::text[]),
 ('chemical_inventory_events',array['id','company_id','chemical_id','event_type','created_at']::text[]),
 ('profiles',array['id','company_id','role','status','full_name','permissions']::text[]),
 ('action_tracker',array['id','company_id','source_module','source_type','source_id','source_ref','title','description','target_date','priority','status','created_by','completion_date','updated_at']::text[])
), sources as (
 select e.table_name,c.oid,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text acl,
   array(select name from unnest(e.columns) name where not exists(select 1 from pg_attribute a
     where a.attrelid=c.oid and a.attname=name and a.attnum>0 and not a.attisdropped)) missing_columns
 from expected e left join pg_class c on c.oid=to_regclass('public.'||e.table_name)
), guard_names(signature) as (values
 ('public.chemical_use_link_guard()'),('public.chemical_sds_validation_guard()'),
 ('public.chemical_use_assurance_guard()'),('public.chemical_sds_change_impact()'),('public.chemical_sds_review_action()')
)
select jsonb_build_object(
 'check','Chemical SDS atomic-save metadata only','database',current_database(),'role',current_user,
 'sources',(select jsonb_agg(jsonb_build_object('table',s.table_name,'installed',s.oid is not null,
   'missing_columns',s.missing_columns,'rls',s.relrowsecurity,'force_rls',s.relforcerowsecurity,'acl',s.acl,
   'authenticated_select',case when s.oid is not null then has_table_privilege('authenticated',s.oid,'SELECT') else false end,
   'authenticated_insert',case when s.oid is not null then has_table_privilege('authenticated',s.oid,'INSERT') else false end,
   'authenticated_update',case when s.oid is not null then has_table_privilege('authenticated',s.oid,'UPDATE') else false end
 ) order by s.table_name) from sources s),
 'helpers',jsonb_build_object('auth_uid',to_regprocedure('auth.uid()') is not null,'auth_role',to_regprocedure('auth.role()') is not null,
   'company_access',to_regprocedure('public.auris_can_access_company(uuid)') is not null,
   'user_access',to_regprocedure('public.user_access_allowed(text,text)') is not null),
 'guards',(select jsonb_agg(jsonb_build_object('signature',g.signature,'installed',p.oid is not null,
   'security_definer',p.prosecdef,'body_md5',md5(regexp_replace(p.prosrc,'\s+','','g')),
   'definition',case when p.oid is not null then pg_get_functiondef(p.oid) else null end) order by g.signature)
   from guard_names g left join pg_proc p on p.oid=to_regprocedure(g.signature)),
 'triggers',coalesce((select jsonb_agg(jsonb_build_object('table',s.table_name,'name',t.tgname,'enabled',t.tgenabled,
   'definition',pg_get_triggerdef(t.oid)) order by s.table_name,t.tgname)
   from sources s join pg_trigger t on t.tgrelid=s.oid and not t.tgisinternal),'[]'::jsonb),
 'constraints',coalesce((select jsonb_agg(jsonb_build_object('table',s.table_name,'name',c.conname,'validated',c.convalidated,
   'definition',pg_get_constraintdef(c.oid)) order by s.table_name,c.conname)
   from sources s join pg_constraint c on c.conrelid=s.oid where s.table_name in ('chemical_sds_versions','chemical_use_approvals','action_tracker')),'[]'::jsonb),
 'indexes',coalesce((select jsonb_agg(jsonb_build_object('table',tablename,'name',indexname,'definition',indexdef) order by tablename,indexname)
   from pg_indexes where schemaname='public' and tablename='chemical_sds_versions'),'[]'::jsonb),
 'policies',coalesce((select jsonb_agg(jsonb_build_object('table',p.tablename,'name',p.policyname,'mode',p.permissive,
   'roles',p.roles,'command',p.cmd,'using',p.qual,'check',p.with_check) order by p.tablename,p.policyname)
   from pg_policies p where p.schemaname='public' and p.tablename in(select table_name from expected)),'[]'::jsonb),
 'rpc',jsonb_build_object('signature','public.save_chemical_sds_version(uuid,uuid,uuid,timestamp with time zone,uuid,timestamp with time zone,jsonb)',
   'installed',to_regprocedure('public.save_chemical_sds_version(uuid,uuid,uuid,timestamptz,uuid,timestamptz,jsonb)') is not null)
) as chemical_sds_atomic_prerequisites;
