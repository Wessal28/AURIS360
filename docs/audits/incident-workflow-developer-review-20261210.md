# Incident workflow clarity — developer review, 10 December 2026

Implements INC-03, INC-04 and the incident-reporting observations in sections 21/29 of the supplied working brief. Section 28 adds RA/BBS screenshot evidence rather than a separate incident rule. This note records source and local test coverage, not live workflow certification.

## Preserved workflow and data contract

Reporting keeps the existing emergency instruction visible: emergency response must not wait for form completion. Essential incident type, time, location, narrative and immediate action stay in the native form. Optional evidence, people/context and specialist triage appear in labelled native disclosures. The enhancer moves the original cards and controls; it does not replace their inputs, values, listeners, custom-field validation or evidence queues. Existing role-based hidden cards remain hidden, including simple-reporter specialist controls. Opening a disclosure and navigating a phase does not save, submit or discard entered data.

The `events.immediate_danger` contract is a non-null boolean. A new record therefore explicitly confirms its displayed immediate-danger, emergency-help and time answers before its first draft save or submission, rather than inventing a new stored unknown value. For authorised specialist forms, the confirmation also distinguishes actual severity, potential severity and regulatory selection. Simple reporters are not asked to provide specialist decisions; their existing null severity/reportability triage semantics remain. No additional specialist field is required before urgent essential reporting. Existing records preserve their stored answers and existing editing gates. A company, account or report change during confirmation stops the write.

Existing draft failure/retry handling, record identity, submitted-report protection, emergency escalation confirmation, minimum essential validation, serious-incident investigation confirmation and post-submission triage creation remain. The explicit confirmation is an interaction check, not an independent clinical/regulatory approval. No database policy, status enum, legal deadline, notification or permission contract was changed.

## Investigation phase mapping

| Phase | Existing destinations |
| --- | --- |
| Plan | Overview; Plan & Team (`ws1`) |
| Gather evidence | People & Injury; Evidence & Scene; Timeline; Interviews (`ws2`) |
| Analyse | Analysis & Causes (`rca`); Recorded assessment (`ws3`); Findings & Recommendations |
| Act | Actions (`ca`); Regulatory |
| Review | Reviews & Sign-off; Recorded sign-off (`sign`); History |

All twelve upgraded destinations remain directly accessible. The legacy assessment and sign-off panels are also directly accessible instead of being hidden behind the upgraded navigation. The original native panels, method controls, evidence editor, custody/history content, action identity and review/sign-off gates remain. Calls from existing AI/navigation controls use the same phase router. A case/status/context strip identifies the saved case or new investigation and gives navigation guidance; it does not assert that an approval gate is passed. Existing completeness checks remain in Overview.

## Readable labels and reports

`AurisIncidentReports.displayLabel` uses the existing `IMS_TYPE_CFG`, `IMS_STAT` and `IMS_SEV` dictionaries when available, with a readable legacy fallback. Incident detail, investigation detail, structured report status/severity values and the shared type/status display helpers reuse it. Actual and potential severity stay separate. The same saved HTML receipt is used for viewing and printing. Stored enums, API payloads and machine-oriented CSV exports are unchanged.

## Verification and remaining work

Local tests execute the actual enhancers on native control nodes, repeatedly open disclosures and navigate every phase, retain unsaved input identity/values/listeners, and confirm that no panel is dropped. Report tests verify readable codes, legacy fallback, escaping, immutable source records, exact scoped reads and view/print equivalence. Existing tests cover draft rejection/retry, failed submission, lazy module activation, clinical-free report access checks, configuration, action synchronisation and investigation save recovery.

A responsible HSE investigator must still assess the phase organisation and disclosure defaults on controlled staging records. Keyboard focus, touch use and responsive rendering require browser evidence. Evidence access/custody, role-based editing, custom required fields, saved drafts, submit/retry, review, action closure, report delivery and API authorisation must be tested under the relevant roles before release. No live records were saved, submitted, approved or changed during this work.
