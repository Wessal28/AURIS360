-- OWNER ONLY. Review the exposure consequence before running.
-- Restores each bucket's pre-migration public flag. Does not remove RLS, objects,
-- records or their references. A signed-URL client remains compatible.
-- Replace the reason with the actual incident/change reference.
begin;
select public.set_private_storage_cutover(false,jsonb_build_object('reason','REPLACE_WITH_APPROVED_ROLLBACK_REASON'));
commit;
