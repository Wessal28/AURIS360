# PTW-01 — consistent people selection

The permit, work-order, training-plan and pre-start team selectors now share a searchable checkbox control. The original native multiple-select nodes, option values, selected state and input/change events remain authoritative. Search affects visibility only. Selected-person Remove buttons, ordinary checkbox activation, keyboard Space/Tab and normal touch controls require no modifier key. Existing saved/manual options remain intact; the permit's additional-name text field is untouched. Locking the native select or an option disables its corresponding controls.

The enhancer observes source option rebuilding, source locks and form opening. It does not fetch people, widen the company scope, create attendance, change collectors, alter linked risk checks or call a save/API function. If the enhancement is not loaded, the existing native selector is retained as a fallback.

The permit type cards contained explicit `ti-circle-dot` markup and a literal `?` for electrical isolation. Those are confirmed source placeholders, not evidence that a font failed. The selector now supplies small local SVG symbols with its existing visible labels and adds keyboard button semantics; it does not depend on the remote icon font for these symbols. The broader font/CDN audit remains unverified. Existing click routes and type/configuration values are unchanged.

The surrounding New Permit command is hidden only while the permit form is actually displayed; the form's existing save, cancellation, gating and approval actions remain available.

Focused behavioral tests cover original control identity/events, source values, saved/manual options, filtering, label text safety, disabled states, option rebuilding, normal Remove activation/focus, programmatic selection, permit context and keyboard type selection. `tests/fixtures/expanded-people-selector.html` is a fictional no-write visual preview.

Native Chrome desktop checks in the fictional fixture verified search retaining prior selections, mouse checkbox activation and keyboard Space toggling with visible focus. Pending acceptance: touch/screen-reader/200% zoom checks and isolated staging journeys that compare saved team/participant values, manual additions, linked RA gates and approvals against known fixtures. No live records or permissions were changed for this work.
