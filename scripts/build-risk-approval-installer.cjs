'use strict';
// Build the complete SQL Editor installer from the reviewed migration; no database connection.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const source='supabase/migrations/20261210010000_risk_assessment_approval_guard.sql';
const destination='outputs/AURIS360-risk-approval-repair-20261210.sql';
const receipt=`
-- Receipt follows the committed installation. It reads metadata, never document/customer contents.
select 'Risk approval commands and source/history guards installed. Existing records retained. API schema reload requested.' as result,
 p.oid::regprocedure::text as signature,p.proargnames as named_arguments,
 not p.prosecdef as caller_row_security_retained,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_access,
 not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('anon','public.risk_assessment_prepare(uuid,text,uuid,jsonb,text,jsonb,text)','EXECUTE') as anonymous_access_blocked,
 not has_table_privilege('authenticated','public.risk_workflow_leases','SELECT,INSERT,UPDATE,DELETE') as private_capability_access_blocked,
 (select count(*)=5 from pg_trigger where not tgisinternal and tgenabled='O' and ((tgrelid in('public.risk_assessments'::regclass,'public.jsa_records'::regclass) and tgname in('risk_workflow_guard','risk_workflow_finish')) or (tgrelid='public.ra_revisions'::regclass and tgname='risk_revision_history_guard'))) as source_and_history_guards_enabled,
 (select count(*)=2 from pg_trigger where not tgisinternal and tgenabled='O' and tgrelid in('public.approval_requests'::regclass,'public.approval_decisions'::regclass) and tgname='risk_bound_approval_guard') as bound_approval_evidence_guards_enabled,
 exists(select 1 from pg_trigger where not tgisinternal and tgenabled='O' and tgrelid='public.risk_assessment_operational_records'::regclass and tgname='risk_approved_basis_guard') as approved_child_basis_guard_enabled,
 (select bool_and(relrowsecurity) from pg_class where oid in('public.risk_assessments'::regclass,'public.jsa_records'::regclass,'public.ra_revisions'::regclass,'public.risk_assessment_operational_records'::regclass,'public.risk_workflow_leases'::regclass,'public.risk_workflow_authorisations'::regclass,'public.risk_workflow_audit'::regclass)) as row_security_retained,
 (select count(*)=16 from pg_policy where polrelid in('public.risk_assessments'::regclass,'public.jsa_records'::regclass,'public.ra_revisions'::regclass,'public.risk_assessment_operational_records'::regclass) and polname in('risk_current_user_view','risk_current_user_create','risk_current_user_edit','risk_current_user_delete') and not polpermissive) as current_user_action_policies_enabled
from pg_proc p where p.oid='public.risk_assessment_command(uuid,text,uuid,timestamptz,text,jsonb,text)'::regprocedure;
`;
const content='-- Complete AURIS360 Risk Assessment approval repair. Run in staging first, then verify with the separate rollback acceptance file.\n'+fs.readFileSync(path.join(root,source),'utf8').trimEnd()+'\n'+receipt;
fs.writeFileSync(path.join(root,destination),content,'utf8');
process.stdout.write(destination+'\n');
