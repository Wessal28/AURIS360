# Risk Assessment RA-03

10 December 2026. Source diagnosis and local behavioural regression evidence.

The JSA register placed the generated read-only action `g0118` on the table row and the runtime Edit action `r0065` on its nested button. Each document delegate could process the same click. `stopPropagation` in the runtime action could not cancel another listener already registered on the document, so editing also opened the parent row's read-only dialog.

The JSA register now has distinct native View and Edit buttons. The row has no delegated action. View uses the existing read-only dialog. Edit uses the existing builder and checks company, current edit access and controlled-record status. Each button has a meaningful accessible name. Closing the viewer restores its originating View button. Back restores the originating Edit button, including after the register rerenders.

`jsaCanLeave()` synchronously checks the current form snapshot and asks before discarding changed entries. Cancel keeps the form and its step inputs in place. The check never saves or changes records. The Risk Assessment router invokes the same check before switching module sections.

A follow-up integration check found that the shared Risk Assessment adapter hid the JSA builder before invoking its guarded router. The risk-specific adapter now checks before any visibility or view-state change. New RA, Libraries, the base list route and legacy register tabs check before hiding the builder or starting their next-stage work. Navigation regressions execute the actual shared layout, risk adapter, section-picker delegate and upgrade route wrappers: declining any of the six module destinations retains the selected JSA section and all changed inputs; confirming leaves without saving. Header New RA, Libraries, Refresh and direct list navigation receive the same cancellation checks.

The global `showPage` route now checks an active JSA builder after the destination permission check and before recording navigation, closing overlays, changing the active page or resolving its loader. The native sidebar's actual static document delegate is covered: cancellation retains the current page and changed JSA, confirmation leaves without saving, and denied destination access retains the editor without asking to discard. This is a risk-specific gate; shared permission logic is unchanged. Browser reload/tab-close protection is outside these module-navigation checks.

JSA work-order loading and list loading reject stale company, account, role and superseded-request responses. New JSAs expose Draft only. Content edits retain the recorded status and revision, with selected-company and expected-status conditions on updates. The source defines Draft, Active and Superseded values but supplies no JSA-specific approval-transition service. No new approval or server policy was introduced.

`tests/jsa_view_edit_events.test.cjs` executes the actual generated, runtime and static document delegates, in both generated/runtime registration orders. Fictional rows cover nested-icon and native keyboard click activation, one intended surface, focus return, cancelled unsaved navigation, role/scope denial, stale work-order data and preserved status/revision. Opening and navigation cases perform no business writes. Separate fictional transport tests exercise save guards.

The main `auris-risk-list-workspace.js` projects the risk-assessment register and does not render the separate JSA list, so it required no changes for this defect. Shared document delegates and the shared read-only modal were retained.

Native-browser keyboard/screen-reader behaviour and actual 320, 375, 768, 1024 and desktop layouts remain live acceptance checks. Deployed permissions, persistence and approval enforcement require isolated authorised backend tests.
