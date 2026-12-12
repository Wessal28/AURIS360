-- READ ONLY activity check for the previously submitted original5564 inventory.
-- No query bodies, backend identifiers, usernames, addresses or other queries.
with matching as(
 select state,wait_event_type,wait_event,
  greatest(0,extract(epoch from clock_timestamp()-query_start)::bigint) query_age_seconds
 from pg_stat_activity
 where datname=current_database() and pid<>pg_backend_pid()
  and position('-- READ ONLY Audits & Inspections prerequisite/preservation inventory.' in query)>0
  and position('query_to_xml(format($count_and_hash$' in query)>0
  and position('as audits_inspections_review_prerequisite_inventory' in query)>0
  and position('pg_stat_activity' in query)=0
)
select jsonb_build_object(
 'active_matching_queries',(select count(*) from matching where state='active'),
 'matching_sessions',(select coalesce(jsonb_agg(jsonb_build_object('state',state,'wait_type',wait_event_type,'wait',wait_event,'query_age_seconds',query_age_seconds) order by query_age_seconds desc),'[]'::jsonb) from matching),
 'scope','Only the distinctive original5564 Audits preflight; this check and all other queries are excluded.',
 'limitation','No match describes visible matching sessions only; it does not establish that all database work is idle.'
) as audits_preflight_activity;
