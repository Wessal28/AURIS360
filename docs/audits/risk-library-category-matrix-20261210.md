# RA-01 / RA-02 — Hazard category and matrix example consistency

Implemented locally against the focused Risk Assessment review dated 10 December 2026. No live assessment, library item, template, matrix, approval or setting was saved. No schema, threshold, matrix definition or permission was introduced.

## RA-01 — Category mapping and roundtrip

The HIRA library insertion omitted `category`, and its category selector defaulted to the first option, Physical. The row renderer also did not select an existing row's category. Both paths are corrected.

New HIRA rows begin with **Choose category**. All ten existing supported categories are available, including Psychological. Library insertion maps only explicit category names and narrow spelling aliases: case/spacing, `_`/`-` word separators, a trailing hazard/hazards label, electric/electrical, chemicals/chemical, biologic/biohazard(s), ergonomics, organisational/organizational and psychological/psychosocial. Combined categories, unknown labels and activity descriptions such as Working at height or Housekeeping require an explicit classification; they are not guessed as Physical. An unmapped library label is shown beside the blank selector.

Existing assessments and imported actual rows retain their exact category strings, including noncanonical or custom values. Such values remain selected as labelled recorded/review options rather than being replaced silently. An assessor's edited category survives collection and matrix rerender. The focused editor continues to bind to `.ra-hcat`; no second category field or class was introduced.

The read-only assessment report and printable report now include the recorded category, escaped as text. Template JSON validation/export retains the source classification. CSV library import retains its original category; mapping occurs only when an example is inserted into a new assessment row. Server save/reload and audit-history acceptance remain untested; local tests verify actual client row collection and report/export serialization without database writes.

## RA-02 — Example scores and matrix provenance

Removed the library picker's hard-coded score bands. Picker and library register now calculate illustrative labels from the current selected/saved assessment matrix, or the explicitly named AURIS360 default matrix, using the same validated cells as assessment scoring. Their visible note distinguishes examples from site assessment and states that matrix approval is not established by this display. Missing/invalid factors or an invalid matrix show an unavailable example; the display no longer assumes factors of three.

Library insertion remains unassessed for both initial and residual factors. New company-template instances also clear all factor aliases consumed by the form, so an example stored as `severity` cannot reappear through a zero `rs` fallback. Original template definitions, exported examples, existing assessments and matrix-change rerenders are unchanged. New template instances resolve category aliases using the same explicit-choice behavior.

Printable risk badges and matrix cells use the existing `RL_CFG` colour for their label, rather than reclassifying a numeric product with unrelated thresholds. Tests cover the same product, 12, being High under the default matrix and Low under a fictional saved matrix. Scores and stored bands remain unchanged. Reports disclose a missing saved custom matrix snapshot rather than claiming that a historic company matrix was recorded.

## Display summaries and protected workflow boundary

Caller audit found `raSummariseRows` is used by the legacy list/count, read-only report and approval-workflow selection. It retains its existing aggregate score and routing behavior. A separate display adapter is used by list/count/view surfaces and the shared risk register. It preserves recorded labels first; a missing band is derived only from an explicit valid record matrix snapshot and matching integer factors/product. Explicit recorded `null` denotes the default; absent or invalid context remains **Band not recorded**. Conflicting possible derived bands remain unknown. The current editor matrix is not consulted. Score aggregation and stored records are not changed.

`raGetActiveApprovalWorkflow` deliberately continues to call the original aggregation function. Its legacy missing-band threshold fallback is a remaining approval-policy gate, requiring separate isolated workflow/role testing before any routing change. This task does not certify matrix-consistent approval routing for historic records missing stored bands. The dashboard's separate factor/heatmap presentation is owned by the focused workspace implementation, not this change.

Exported helpers: `AurisRiskLibrary.resolveHazardCategory`, `hazardCategoryOptions`, `hazardExample`, `unassessedTemplateRows`, `recordedSummaryBand` and `displaySummaryBand`. No new asset is required; release integration must refresh existing core/library/list asset versions and the service-worker manifest.

## Verification

The expanded Risk Assessment/template/form test set passed: 66 tests, zero failures. Tests exercise all supported category families, aliases, unknown/combined values, actual row renderer/collector, CSV import, unchanged actual records/template exports, new-template unassessed factors, every cell of default and fictional custom matrices, invalid/missing evidence, selected-matrix colours, record-snapshot independence, display-only aggregation and printable/read-only categories. JavaScript syntax checks passed. Platform budget check passed at 5,238,403 initial JavaScript bytes in the shared checkout at verification time.

Live saving, role/tenant enforcement, approval routing, real print pagination and touch/screen-reader acceptance remain outside this local verification. Existing data has not been reclassified or rescored.
