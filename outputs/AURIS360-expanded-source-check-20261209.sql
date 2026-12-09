-- Read-only setup evidence for CR-02, FIRE-01 and NOISE-01.
-- Run in staging first. This reads metadata only, not customer record contents.
with required(name,columns) as (values
 ('hse_exposure_periods',array['company_id','reporting_year','reporting_month','exposure_hours','source_reference','verified_by','verified_at']),
 ('hse_rate_targets',array['company_id','reporting_year','ltifr_target','trir_target','approval_reference','approved_by','approved_at']),
 ('fire_certificates',array['id','company_id','supersedes_certificate_id','created_at']),
 ('fire_inspections',array['company_id','certificate_id','inspection_date']),
 ('fire_equipment',array['company_id','certificate_id','next_service_date']),
 ('noise_mgmt_maps',array['company_id','id']),
 ('noise_mgmt_map_versions',array['company_id','id']),
 ('noise_mgmt_map_points',array['company_id','id']),
 ('noise_mgmt_map_layers',array['company_id','id']),
 ('noise_mgmt_map_surfaces',array['company_id','id']),
 ('noise_mgmt_map_reviews',array['company_id','id']),
 ('noise_mgmt_config_records',array['company_id','id']),
 ('noise_mgmt_assessment_profiles',array['company_id','id'])
), evidence as (
 select r.name,c.oid is not null as installed,c.relrowsecurity as row_security,
 case when c.oid is null then false else has_table_privilege('authenticated',c.oid,'SELECT') end as authenticated_select,
 array(select x from unnest(r.columns) x where not exists
   (select 1 from pg_attribute a where a.attrelid=c.oid and a.attname=x and a.attnum>0 and not a.attisdropped)) as missing_columns,
 (select coalesce(jsonb_agg(jsonb_build_object('name',p.policyname,'command',p.cmd,'roles',p.roles,'using',p.qual,'check',p.with_check) order by p.policyname),'[]'::jsonb)
   from pg_policies p where p.schemaname='public' and p.tablename=r.name) as policies
 from required r left join pg_class c on c.oid=to_regclass('public.'||r.name)
)
select jsonb_build_object(
 'result','Read-only source setup evidence. No records changed.',
 'relations',(select jsonb_agg(to_jsonb(e) order by e.name) from evidence e),
 'helpers',jsonb_build_object('auth_company_id',to_regprocedure('public.auth_company_id()') is not null,
   'is_sephs_admin',to_regprocedure('public.is_sephs_admin()') is not null),
 'limits','Metadata does not establish the failing HTTP response, live role access, or tenant isolation. Capture the authorised staging request status/code and compare with this evidence.'
) as source_setup_evidence;
