-- Read-only metadata receipt. Run independently in staging and production.
-- No business records, users, grants, policies or configurations are changed/read.
select jsonb_build_object(
  'database',current_database(),
  'checked_at',now(),
  'tables',(select jsonb_agg(jsonb_build_object('name',c.relname,'rls_enabled',c.relrowsecurity,'force_rls',c.relforcerowsecurity,
    'authenticated_select',has_table_privilege('authenticated',c.oid,'SELECT'),'anonymous_select',has_table_privilege('anon',c.oid,'SELECT')) order by c.relname)
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and c.relname like 'engagement\_%' escape '\'),
  'policies',(select jsonb_agg(jsonb_build_object('table',tablename,'name',policyname,'roles',roles,'command',cmd,'using',qual,'with_check',with_check) order by tablename,policyname)
    from pg_policies where schemaname='public' and tablename like 'engagement\_%' escape '\')
) as safety_engagement_scope_setup;
