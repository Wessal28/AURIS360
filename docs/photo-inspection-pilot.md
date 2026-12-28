# Photo Inspection pilot

## Status

This is an opt-in workflow for one approved project. Installation creates no memberships or recipients. Keep customer access off until the deployment and acceptance steps below are complete. The Home dashboard repair is independent of this feature.

## Workflow

1. In **Audits & Inspections → Register → Photo Inspection**, select the project, date and location. Take a picture or choose JPEG, PNG or WebP files. The default limit is 12 files at 10 MB each. An offline tab retains edits in memory. Keep the tab open until a save is confirmed.
2. Save, then request optional analysis. Add findings manually at any time. Review visible observations and possible hazards separately. Accept, edit, merge or dismiss suggestions and choose individual actions. A retry cannot approve a finding. The inspector chooses the likelihood and severity and confirms each finding.
3. Set the owner and due date for each approved task. Select report recipients separately. Review the available channels and action-only access. Open the prepared PDF and verify it before sending. A changed version, approval context or source task requires another preview.
4. **My Work → Inspection reports** opens the issued version and current task statuses. **Assigned inspection actions** opens the specific finding and permitted evidence. Use Master Action Plan to update progress, submit evidence, verify and close. **Open originating record** returns to that finding. Revisions retain previous links. An existing task's assignment cannot be changed by editing a report.
5. The issuer can refresh delivery status and retry a failed channel. Treat an unknown outcome as requiring provider reconciliation. Reissuing a report is not a delivery retry.

## Staging setup

Follow [the database guide](photo-inspection-database.md) first. Check that the existing MAP workflow can update actions and that the inspection verification trigger has its normal access to audit findings. Use real staging accounts, existing site grants and authorised test destinations. Keep production data and secrets out of staging.

| Capability | Server configuration |
| --- | --- |
| API | Existing environment-specific `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_KEY`. Enable `AURIS_PHOTO_INSPECTIONS=true` after database setup. Set the company's project flag separately. |
| Worker | `CRON_SECRET` for the scheduled worker at `/api/process-photo-inspections`. The worker can process image jobs, queued notifications and expired preview cleanup. |
| Assisted review | Enable the project’s AI flag only with approved data handling. Set `OPENAI_API_KEY` and `PHOTO_VISION_MODEL` to an approved image-capable model supporting structured responses. Verify a resized image and note may be sent to the service. Manual entry works without them. |
| Notices | Set `APP_BASE_URL` to the approved HTTPS origin for that environment. Messages contain a sign-in link to My Work. No reports, observations, photographs or signed file URLs are attached. |
| Email | Use `RESEND_API_KEY` and `EMAIL_FROM` with `RESEND_WEBHOOK_SECRET` at `/api/resend-webhook`, or a TLS-enabled SMTP sender with `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_PORT` and `SMTP_SECURE`. SMTP acceptance alone does not confirm delivery. |
| WhatsApp | Configure the company's approved phone number and consent records, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` and `/api/whatsapp-webhook`. Configure approved `PHOTO_WHATSAPP_TEMPLATE` and separate `PHOTO_WHATSAPP_ACTION_TEMPLATE` names, each with one body variable for the application link. Set `PHOTO_WHATSAPP_LANGUAGE` and `WHATSAPP_GRAPH_VERSION` for this provider account. |

Existing account MFA checks apply. The API verifies the caller and module permissions before passing an explicit actor to the service-only RPC. Signed read URLs expire in five minutes. Refresh a report for a new link. Keep signed URLs and credentials out of logs.

## Release checks

- **Manual first.** Disable AI. Open an inspection on iOS and Android. Confirm camera and library access, orientation, failed upload and retry, offline edits, resume, multi-action assignment and the exact preview on issue. Use a synthetic staging project. Compare the preview and report bytes. Set the retention policy for originals, normalized files, pending uploads, versions and reviews before any customer pilot.
- **Assisted review.** Check empty, malformed and timed-out analysis. Confirm an old job cannot replace a manual edit. Review audit history for accepted, edited, merged and dismissed suggestions.
- **Recipients.** Use a report recipient, an action-only owner, an independent verifier and an unrelated account. Confirm access, revocation, cross-project denial, old versions, failed delivery retry, duplicate send and signed provider status updates. Confirm closure changes live details while issued PDFs remain frozen.
- **Template.** The standard AURIS template uses A4 landscape and leaves scoring unconfirmed. Confirm A3 versus A4 at actual size, form reference, version, artwork, roles, body-map design, labels and colours before production. The optional `mean_applicable` rule doubles the mean of applicable ratings, excludes N/A, and withholds scores for unassessed or entirely inapplicable topics. The sample threshold boundaries are 5, 10, 15 and 20. The PDF uses standard Latin fonts and rejects unsupported text before issue.
- **Reporting.** Confirm the period, comparison rules and eligible incident scope. The current site statistics are labelled manual. Accident distributions use authorised closed or resolved, named, internal injury records for the selected site and UTC period. Entities use verified child areas. Missing figures remain unavailable. Trends use eligible prior issued snapshots. Review disclosure of small counts before approving the recipient list.
- **Pause.** Switch off the project to stop new inspections and keep authorised report history. The environment switch stops the entire photo API, including history. Preserve all existing records, evidence and links.

## Reproducible checks

Run `node --test tests/photo_service.test.cjs tests/photo_inspection_ui.test.cjs tests/photo_report.test.cjs tests/photo_aggregates.test.cjs`, the full repository suite and the disposable PostgreSQL replay. Never execute the rollback fixtures on a live database. The browser checks with simulated services do not establish provider delivery, private Supabase Storage behaviour, physical camera compatibility or print approval.
