-- Read-only inspection for INT-01 and ADM-01. Run in the intended environment.
-- No application configuration, records, entitlements or permissions are changed.
begin read only;

with expected(area, relation_name) as (values
 ('Integrations', 'public.integrations'),
 ('Integrations', 'public.integration_sync_log'),
 ('API and webhooks', 'public.integration_connections'),
 ('API and webhooks', 'public.integration_deliveries'),
 ('Imports', 'public.data_import_batches'),
 ('Imports', 'public.import_mapping_profiles'),
 ('Scheduled exchange', 'public.data_exchange_schedules'),
 ('Scheduled exchange', 'public.data_exchange_runs'),
 ('Application lifecycle', 'public.company_application_releases'),
 ('Application lifecycle', 'public.application_upgrade_runs'),
 ('Application lifecycle', 'public.application_migration_status'),
 ('Application lifecycle', 'public.application_health_events')
)
select area, relation_name, to_regclass(relation_name) is not null as relation_present,
 case when to_regclass(relation_name) is not null
   then has_table_privilege('authenticated', to_regclass(relation_name), 'SELECT')
 end as authenticated_select_grant,
 c.relrowsecurity as row_security_enabled
from expected left join pg_class c on c.oid=to_regclass(relation_name)
order by area, relation_name;

select n.nspname as schema_name, p.proname as routine_name,
 pg_get_function_identity_arguments(p.oid) as arguments,
 has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute_grant
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in (
 'save_integration_connection', 'set_integration_connection_status',
 'save_import_mapping_profile', 'save_data_exchange_schedule',
 'begin_application_upgrade', 'finish_application_upgrade',
 'rollback_application_release', 'user_access_preflight'
)
order by p.proname, arguments;

commit;
