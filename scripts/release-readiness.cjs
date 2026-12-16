const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const testFiles = [
  'tests/administration_review.test.cjs',
  'tests/bbs_review_choices.test.cjs',
  'tests/developer_review_data_display.test.cjs',
  'tests/developer_review_forms.test.cjs',
  'tests/equipment_review.test.cjs',
  'tests/explicit_safety_observations.test.cjs',
  'tests/incident_workflow_clarity.test.cjs',
  'tests/moc_editor_workflow.test.cjs',
  'tests/ohealth_profile_safety.test.cjs',
  'tests/safetyos_input_availability.test.cjs',
  'tests/work_gantt.test.cjs',
  'tests/work_gantt_integration.test.cjs',
  'tests/work_schedule_viewer_race.test.cjs',
  'tests/work_schedule_workspace.test.cjs',
  'tests/work_schedule_review_toolbar.test.cjs',
  'tests/work_schedule_save_safety.test.cjs',
  'tests/work_schedule_surface_actions.test.cjs',
  'tests/work_schedule_lazy_navigation.test.cjs',
  'tests/work_schedule_record_return_contract.test.cjs',
  'tests/work_schedule_style_csp_contract.test.cjs',
  'tests/form_draft.test.cjs',
  'tests/kpi_editor_drafts.test.cjs',
  'tests/record_edit_session.test.cjs',
  'tests/action_editor_workflow.test.cjs',
  'tests/inspection_forms_behavior.test.cjs',
  'tests/inspection_follow_up_behavior.test.cjs',
  'tests/index_inline_syntax.test.cjs',
  'tests/deployment_environment_isolation_contract.test.cjs',
  'tests/offline_asset_manifest_contract.test.cjs',
  'tests/cross_module_integration_contract.test.cjs',
  'tests/company_approval_navigation.test.cjs',
  'tests/settings_reliability.test.cjs',
  'tests/auth_session_stability_contract.test.cjs',
  'tests/startup_load_guard.test.cjs',
  'tests/workspace_startup_recovery.test.cjs',
  'tests/dashboard_startup_stability_contract.test.cjs',
  'tests/meeting_action_links.test.cjs',
  'tests/meeting_action_status.test.cjs',
  'tests/meeting_action_print_status.test.cjs',
  'tests/meeting_action_ui.test.cjs',
  'tests/meeting_print_preview.test.cjs',
  'tests/meetings_rpc_readiness.test.cjs',
  'tests/meetings_rpc_installation.test.cjs',
  'tests/permit_followups.test.cjs',
  'tests/people_user_access.test.cjs',
  'tests/people_user_linking_api.test.cjs',
  'tests/people_user_linking_contract.test.cjs',
  'tests/people_user_linking_ui.test.cjs',
  'tests/meeting_save_recovery.test.cjs',
  'tests/incident_draft_save_recovery.test.cjs',
  'tests/investigation_save_recovery.test.cjs',
  'tests/document_record_edit.test.cjs',
  'tests/incident_safety_communication.test.cjs',
  'tests/incident_record_reports.test.cjs',
  'tests/incident_lazy_entry.test.cjs',
  'tests/inspection_print_reports.test.cjs',
  'tests/training_record_windows.test.cjs',
  'tests/navigation_trail.test.cjs',
  'tests/incident_responsive_filters.test.cjs',
  'tests/safety_engagement_scope.test.cjs',
  'tests/people_multiselect.test.cjs',
  'tests/source_recovery.test.cjs',
  'tests/exposure_source_recovery.test.cjs',
  'tests/fire_source_recovery.test.cjs',
  'tests/fire_review_status.test.cjs',
  'tests/fire_review_workspace.test.cjs',
  'tests/ppe_review_status.test.cjs',
  'tests/ppe_review_workspace.test.cjs',
  'tests/ppe_review_records_lifecycle.test.cjs',
  'tests/ppe_review_execution.test.cjs',
  'tests/ppe_review_followup_context.test.cjs',
  'tests/ppe_review_loader.test.cjs',
  'tests/ppe_staging_runner.test.cjs',
  'tests/fire_review_layout_workflow.test.cjs',
  'tests/fire_staging_runner.test.cjs',
  'tests/noise_source_recovery.test.cjs',
  'tests/expanded_audit_workspace.test.cjs',
  'tests/document_viewer_context.test.cjs',
  'tests/expanded_source_setup_repair.test.cjs',
  'tests/bbs_guided_workspace.test.cjs',
  'tests/site_map_workspace.test.cjs',
  'tests/risk_compact_workspace.test.cjs',
  'tests/risk_library_category_matrix.test.cjs',
  'tests/risk_dashboard_context.test.cjs',
  'tests/risk_status_actions.test.cjs',
  'tests/risk_archive_actions.test.cjs',
  'tests/risk_command_client.test.cjs',
  'tests/risk_review_command.test.cjs',
  'tests/jsa_view_edit_events.test.cjs',
  'tests/source_action_sync.test.cjs',
  'tests/investigation_action_sync.test.cjs',
  'tests/header_report_integration.test.cjs',
  'tests/action_print_reports.test.cjs',
  'tests/chemical_print_reports.test.cjs',
  'tests/tools_print_reports.test.cjs',
  'tests/tools_records.test.cjs',
  'tests/tools_review_model.test.cjs',
  'tests/tools_review_execution.test.cjs',
  'tests/tools_review_staging.test.cjs',
  'tests/tools_review_preservation.test.cjs',
  'tests/audits_review_staging.test.cjs',
  'tests/audits_review_preservation.test.cjs',
  'tests/audits_action_concurrency_target.test.cjs',
  'tests/audit_records.test.cjs',
  'tests/audit_review_execution.test.cjs',
  'tests/audit_work_return_focus.test.cjs',
  'tests/audit_work_cold_entry.test.cjs',
  'tests/inspection_report_pagination.test.cjs',
  'tests/fleet_print_reports.test.cjs',
  'tests/fleet_monthly_save.test.cjs',
  'tests/fleet_records.test.cjs',
  'tests/fleet_review_model.test.cjs',
  'tests/fleet_review_core_execution.test.cjs',
  'tests/fleet_review_fixture_privacy.test.cjs',
  'tests/fleet_review_staging.test.cjs',
  'tests/fleet_esg_entry.test.cjs',
  'tests/hse_design_requirements_5_contract.test.cjs',
  'tests/tool_inspection_record_lifecycle_contract.test.cjs',
  'tests/asset_report_integration.test.cjs',
  'tests/chemical_row_controls.test.cjs',
  'tests/legal_assessment_viewer.test.cjs',
  'tests/module_report_preview.test.cjs',
  'tests/module_print_catalogue.test.cjs',
  'tests/operational_print_catalogue.test.cjs',
  'tests/specialist_print_catalogue.test.cjs',
  'tests/governance_print_catalogue.test.cjs',
  'tests/platform_print_catalogue.test.cjs',
  'tests/remaining_print_extraction.test.cjs',
  'tests/remaining_print_integration.test.cjs',
  'tests/print_catalogue_schema.test.cjs',
  'tests/legal_assurance.test.cjs',
  'tests/legal_review_workspace.test.cjs',
  'tests/legal_gap_concurrency_target.test.cjs',
  'tests/action_review_navigation.test.cjs',
  'tests/legal_register_schema_compatibility.test.cjs',
  'tests/controlled_rollout_contract.test.cjs',
  'tests/controlled_rollback_contract.test.cjs',
  'tests/live_gate_verification_contract.test.cjs',
  'tests/core_control_role_matrix_contract.test.cjs',
  'tests/core_control_workflow_contract.test.cjs',
  'tests/core_control_resilience_contract.test.cjs',
  'tests/mobile_offline_acceptance_contract.test.cjs',
  'tests/audit_contract.test.cjs',
  'tests/moc_separation_contract.test.cjs',
  'tests/person_identity_contract.test.cjs',
  'tests/kpi_configuration_persistence.test.cjs',
  'tests/kpi_configuration_preview.test.cjs',
  'tests/kpi_preview_integration.test.cjs',
  'tests/kpi_reporting_consistency.test.cjs',
  'tests/kpi_csv_safety.test.cjs',
  'tests/kpi_print_text_safety.test.cjs',
  'tests/kpi_config_editor_recovery.test.cjs',
  'tests/kpi_source_refresh_behaviour.test.cjs',
  'tests/kpi_display_clarity.test.cjs',
  'tests/kpi_dashboard_reporting.test.cjs',
  'tests/kpi_year_comparison.test.cjs',
  'tests/kpi_priority_comparison_refresh.test.cjs',
  'tests/kpi_period_cutoff.test.cjs',
  'tests/kpi_navigation.test.cjs',
  'tests/kpi_monthly_navigation.test.cjs',
  'tests/kpi_monthly_table_visibility.test.cjs',
  'tests/kpi_action_form.test.cjs',
  'tests/kpi_monthly_save_outcome.test.cjs',
  'tests/kpi_entry_accessibility.test.cjs',
  'tests/kpi_clear_entry_safety.test.cjs',
  'tests/kpi_objective_save_reliability.test.cjs',
  'tests/kpi_indicator_identity.test.cjs',
  'tests/kpi_editor_extraction.test.cjs',
  'tests/kpi_archive_safety.test.cjs',
  'tests/kpi_editor_focus.test.cjs',
  'tests/kpi_objective_colour.test.cjs',
  'tests/kpi_indicator_navigation.test.cjs',
  'tests/toolbox_save_recovery.test.cjs',
  'tests/person_identity_reconciliation_contract.test.cjs',
  'tests/location_identity_contract.test.cjs',
  'tests/verified_operational_references_contract.test.cjs',
  'tests/pending_notifications_security_contract.test.cjs',
  'tests/migration_baseline_contract.test.cjs',
  'tests/migration_replay_contract.test.cjs',
  'tests/staging_acceptance_gate_contract.test.cjs',
  'tests/production_smoke_gate_contract.test.cjs'
  ,'tests/deployed_lazy_asset.test.cjs'
  ,'tests/command_centre_contract.test.cjs'
  ,'tests/view_engine_contract.test.cjs'
  ,'tests/record_workspace_contract.test.cjs'
  ,'tests/record_workspace_interaction.test.cjs'
  ,'tests/action_record_workspace.test.cjs'
  ,'tests/view_engine_interaction.test.cjs'
  ,'tests/action_list_workspace.test.cjs'
  ,'tests/risk_list_workspace.test.cjs'
  ,'tests/incident_list_workspace.test.cjs'
  ,'tests/tools_list_workspace.test.cjs'
  ,'tests/audit_list_workspace.test.cjs'
  ,'tests/contractor_list_workspace.test.cjs'
  ,'tests/fleet_list_workspace.test.cjs'
  ,'tests/atex_list_workspace.test.cjs'
  ,'tests/fire_list_workspace.test.cjs'
  ,'tests/chemical_list_workspace.test.cjs'
  ,'tests/legal_list_workspace.test.cjs'
  ,'tests/ppe_list_workspace.test.cjs'
  ,'tests/ohealth_list_workspace.test.cjs'
  ,'tests/emergency_list_workspace.test.cjs'
  ,'tests/esg_list_workspace.test.cjs'
  ,'tests/noise_list_workspace.test.cjs'
  ,'tests/meetings_list_workspace.test.cjs'
  ,'tests/training_plan_list_workspace.test.cjs'
  ,'tests/training_print_reports.test.cjs'
  ,'tests/app_launcher_icon_contract.test.cjs'
  ,'tests/moc_list_workspace.test.cjs'
  ,'tests/moc_record_workspace.test.cjs'
  ,'tests/permit_list_workspace.test.cjs'
  ,'tests/permit_record_workspace.test.cjs'
  ,'tests/toolbox_list_workspace.test.cjs'
  ,'tests/toolbox_record_workspace.test.cjs'
  ,'tests/reporting_engine_contract.test.cjs'
  ,'tests/dashboard_designer_contract.test.cjs'
  ,'tests/automation_engine_contract.test.cjs'
  ,'tests/integration_engine_contract.test.cjs'
  ,'tests/governed_import_contract.test.cjs'
  ,'tests/governed_reconciliation_contract.test.cjs'
  ,'tests/governed_import_mapping_contract.test.cjs'
  ,'tests/scheduled_exchange_contract.test.cjs'
  ,'tests/master_data_contract.test.cjs'
  ,'tests/application_lifecycle_contract.test.cjs'
];

function run(label, command, args) {
  const startedAt = new Date();
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8' });
  const output = [result.stdout, result.stderr].filter(Boolean).join('').trim();
  if (output) process.stdout.write(`${output}\n`);
  return {
    label,
    passed: result.status === 0,
    exit_code: result.status,
    duration_ms: new Date() - startedAt
  };
}

const results = [
  run('Offline manifest freshness', process.execPath, ['scripts/generate-sw-manifest.cjs', '--check']),
  run('Ordered migration baseline', process.execPath, ['scripts/validate-migrations.cjs']),
  run('Performance and accessibility budgets', process.execPath, ['scripts/verify-platform-quality.cjs']),
  run('Automated release contracts', process.execPath, ['--test', ...testFiles])
];
const passed = results.every((result) => result.passed);
const evidence = {
  generated_at: new Date().toISOString(),
  automated_status: passed ? 'passed' : 'failed',
  checks: results,
  manual_release_gates: {
    database: 'pending_environment_evidence',
    data_safety: 'pending_environment_evidence',
    security: 'pending_environment_evidence',
    navigation: 'pending_environment_evidence',
    resilience: 'pending_environment_evidence',
    workflow: 'pending_environment_evidence',
    mobile_offline: 'pending_environment_evidence',
    rollback: 'pending_environment_evidence'
  }
};

const reportIndex = process.argv.indexOf('--report');
if (reportIndex !== -1) {
  const requestedPath = process.argv[reportIndex + 1];
  if (!requestedPath) throw new Error('--report requires a file path');
  const reportPath = path.resolve(root, requestedPath);
  if (!reportPath.startsWith(root + path.sep)) throw new Error('Report path must stay inside the repository');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`Release evidence written to ${path.relative(root, reportPath)}`);
}

console.log(`Release readiness: automated checks ${evidence.automated_status.toUpperCase()}; environment gates remain manual.`);
process.exitCode = passed ? 0 : 1;
