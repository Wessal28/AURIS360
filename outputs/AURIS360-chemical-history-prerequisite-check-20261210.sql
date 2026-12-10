-- CHEM-02 metadata only. Run independently in staging or production if authorised.
-- Reads no chemical, SDS, inventory, approval, employee or document records.
-- Does not install a schema, refresh a cache, grant access or alter a policy.
-- Catalog presence/grants do not establish the signed-in user's row access or HTTP availability.
begin read only;
with expected(table_name,columns) as (values
 ('chemical_use_approvals',array['id','company_id','chemical_id','reference','task_name','location_name','status','review_date','sds_review_required','created_at']::text[]),
 ('chemical_inventory_events',array['id','company_id','chemical_id','reference','event_type','event_date','quantity','unit','from_location','to_location','created_at']::text[]),
 ('chemical_sds_versions',array['id','company_id','chemical_id','file_name','file_url','revision_date','validation_status','material_change','emergency_summary_reviewed_at','created_at']::text[])
), sources as (
 select e.table_name,c.oid,c.relrowsecurity,c.relforcerowsecurity,
   array(select col from unnest(e.columns) col where not exists(
     select 1 from pg_attribute a where a.attrelid=c.oid and a.attname=col and a.attnum>0 and not a.attisdropped
   )) as missing_columns
 from expected e left join pg_class c on c.oid=to_regclass('public.'||e.table_name)
)
select jsonb_build_object(
 'check','Chemical related-history prerequisites; metadata only',
 'database',current_database(),'role',current_user,
 'sources',coalesce((select jsonb_agg(jsonb_build_object(
   'name','public.'||s.table_name,'installed',s.oid is not null,
   'missing_columns',s.missing_columns,'row_security',s.relrowsecurity,'force_row_security',s.relforcerowsecurity,
   'authenticated_select',case when s.oid is not null then has_table_privilege('authenticated',s.oid,'SELECT') else false end,
   'anonymous_select',case when s.oid is not null then has_table_privilege('anon',s.oid,'SELECT') else false end
 ) order by s.table_name) from sources s),'[]'::jsonb),
 'policies',coalesce((select jsonb_agg(jsonb_build_object('table',p.tablename,'name',p.policyname,
   'mode',p.permissive,'roles',p.roles,'command',p.cmd,'using',p.qual,'check',p.with_check) order by p.tablename,p.policyname)
   from pg_policies p where p.schemaname='public' and p.tablename in(select table_name from expected)),'[]'::jsonb),
 'triggers',coalesce((select jsonb_agg(jsonb_build_object('table',s.table_name,'name',t.tgname,'enabled',t.tgenabled,
   'definition',pg_get_triggerdef(t.oid)) order by s.table_name,t.tgname)
   from sources s join pg_trigger t on t.tgrelid=s.oid and not t.tgisinternal),'[]'::jsonb),
 'helpers',jsonb_build_object('company_access',to_regprocedure('public.auris_can_access_company(uuid)') is not null,
   'module_access',to_regprocedure('public.user_access_allowed(text,text)') is not null)
) as chemical_history_prerequisites;
commit;
