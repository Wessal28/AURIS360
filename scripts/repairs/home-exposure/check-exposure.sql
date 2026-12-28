-- Read-only catalog check for Home and Executive Dashboard. No business records read.
with wanted(source,cols) as (values
 ('hse_exposure_periods',array['id','company_id','reporting_year','reporting_month','exposure_hours','source_reference','verified_by','verified_at']),
 ('hse_rate_targets',array['id','company_id','reporting_year','ltifr_target','trir_target','approval_reference','approved_by','approved_at'])
), prereqs as (
 select coalesce(bool_and(coalesce(p.prorettype=expected::regtype and has_function_privilege('authenticated',p.oid,'EXECUTE'),false)),false)
 and (select count(*)=2 from pg_attribute where attrelid in (to_regclass('public.companies'),to_regclass('public.profiles')) and attname='id' and atttypid='uuid'::regtype and not attisdropped) as helpers_ready
 from (values ('auth.uid()','uuid'),('public.auth_company_id()','uuid'),('public.current_user_role()','text'),('public.is_sephs_admin()','boolean')) r(signature,expected)
 left join pg_proc p on p.oid=to_regprocedure(signature)
)
select source,c.oid is not null installed,helpers_ready,c.relrowsecurity rls,
 has_table_privilege('authenticated',c.oid,'SELECT') auth_read,
 has_table_privilege('authenticated',c.oid,'INSERT') and has_table_privilege('authenticated',c.oid,'UPDATE') auth_save,
 (select count(*) from pg_policy where polrelid=c.oid) policies,
 array(select n from unnest(cols) n where not exists(select 1 from pg_attribute where attrelid=c.oid and attname=n and attnum>0 and not attisdropped)) missing_columns,
 has_table_privilege('anon',c.oid,'SELECT') anon_grant,
 (select jsonb_agg(jsonb_build_array(policyname,cmd,roles,qual,with_check) order by policyname) from pg_policies where schemaname='public' and tablename=source) policy_details
from wanted cross join prereqs left join pg_class c on c.oid=to_regclass('public.'||source)
order by source;
