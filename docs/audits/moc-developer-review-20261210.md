# Management of Change developer review

10 December 2026. Local implementation and automated regression evidence.

| Finding | Implemented behaviour |
| --- | --- |
| MOC-UX-01 | Unsaved requests hide and disable Delete. The delete handler returns before confirmation or transport when no persisted ID exists. Saved requests use the existing cancellation and subsequent deletion flow, with current workflow validation and an exact company/record/version condition. |
| MOC-UX-02 | New dedicated requests expose and save Draft only. Existing requests retain their recorded stage for content edits. The selector offers next transitions allowed by the selected company’s active Workflow Service. Approval, required-field, role and unavailable-configuration messages are displayed. Save and cancellation call `requireTransition`, so an `approval_required` decision cannot be treated as permission for a direct status update. Fresh reads and conditional writes reject concurrent changes while retaining entered content. |
| MOC-UX-03 | The primary View selector stays visible. Sorting, columns, board grouping and saved-view controls move into View options with a Board-mode explanation. Original controls and event handlers are retained. |
| MOC-UX-04 | The original fields move into Change details, Impact screening, Controls before implementation and Post-change verification. A section navigator and entered-information count accompany stage prerequisites. The complete field model and connected-record host remain intact. |

Legacy `action_tracker` records retain their original status during content edits. New legacy requests are blocked because that table cannot represent the dedicated Draft lifecycle faithfully. The interface explains that the dedicated register must be installed. Existing supported lifecycle values and the declared transition policy are preserved.

## Validation

`tests/moc_editor_workflow.test.cjs` executes the actual core functions, module registry, Workflow Service and form helper with fictional scoped transport. It covers Draft enforcement, unsaved deletion, approval-required transitions, role/field/configuration restrictions, permitted transitions, same-stage edits, legacy preservation, stale/company/access changes, cancellation/deletion, and preservation of fields and saved-view controls.

The new tests and existing MOC separation/record-workspace tests pass locally. No live records or SQL were changed.

## Server enforcement gate

Source inspection establishes the current boundary. The checked-in schema defines a lifecycle value constraint, company-scoped RLS and an update timestamp trigger. `20260927010000_people_onboarding_user_access.sql` adds restrictive module create/edit/delete checks and `guard_module_user_access('moc')`. Those controls enforce module access and accepted status values. No MOC-specific database transition or approval-decision guard was found in the checked-in migrations.

The frontend controls therefore do not establish server enforcement of stage progression. Before claiming the high-priority approval finding is closed, obtain deployed trigger/policy/function metadata and run isolated role tests for direct Draft-to-Approved, approval-required rejection/closure, cross-company requests and concurrent transitions. The product owner must confirm any server policy changes and the approved decision path. This implementation introduces no new authorisation policy or automatic approval.

Native-browser keyboard, responsive rendering, governed approval completion and deployed database behaviour remain acceptance gates.
