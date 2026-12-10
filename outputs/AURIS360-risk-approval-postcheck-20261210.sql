-- Read-only post-install / post-ROLLBACK counts. No document content is returned.
select jsonb_build_object(
 'risk_assessments',(select count(*) from public.risk_assessments),
 'jsa_records',(select count(*) from public.jsa_records),
 'ra_revisions',(select count(*) from public.ra_revisions),
 'operational_records',(select count(*) from public.risk_assessment_operational_records),
 'risk_approval_requests',(select count(*) from public.approval_requests where module_name='risk'),
 'risk_statuses',(select jsonb_object_agg(status,n) from (select coalesce(status,'(null)') status,count(*) n from public.risk_assessments group by status) s),
 'role_counts',(select jsonb_object_agg(role,n) from (select coalesce(role,'(null)') role,count(*) n from public.profiles group by role) p),
 'remaining_test_companies',(select count(*) from public.companies where name in('Fictional rollback risk acceptance A','Fictional rollback risk acceptance B')),
 'remaining_test_accounts',(select count(*) from auth.users where email like '%@risk-acceptance.invalid'),
 'remaining_test_policies',(select count(*) from pg_policy where polname like 'risk_qa_%'),
 'private_leases',(select count(*) from public.risk_workflow_leases),
 'workflow_bindings',(select count(*) from public.risk_workflow_authorisations),
 'workflow_audit',(select count(*) from public.risk_workflow_audit),
 'temporary_receipt_absent',to_regclass('pg_temp.risk_qa_receipt') is null,
 'current_user',current_user,
 'checked_at',clock_timestamp()
) as risk_staging_postcheck;
