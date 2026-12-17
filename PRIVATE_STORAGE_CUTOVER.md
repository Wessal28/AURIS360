# Documents and layouts: staged private Storage cutover

This change is prepared for staging. It has not changed production bucket flags,
objects, object paths or business records. **Do not mark privacy as activated
merely because this app or its migration was deployed.** Public bucket reads
bypass object RLS until the bucket is actually private.

## Compatibility and coverage

Existing stored `/object/public/documents/...` and `/object/public/layouts/...`
URLs remain stable object identifiers. The new client recognises those same
paths and obtains a signed URL using the signed-in caller's JWT. Nothing saves
the signed URL back to a record. There is no public-read fallback after refusal.
Default links expire in 120 seconds; video bindings use at most 15 minutes and
renew an expired playback source through the same authorised resolver.

The resolver checks selected company, user, role and current token before and
after every asynchronous operation. Storage RLS independently rejects foreign
company paths and inactive accounts; the guard also consults the MFA policy when
the account-security migration is present. A SEPHS admin can access an existing
company at the database layer and must select that company in the client.

Current client coverage:

| Surface | Handling |
| --- | --- |
| Documents, SDS, training attachments, safety alerts/bulletins, RA templates | Central `dcOpenViewer` signs first; private Office files download locally rather than disclose a signed link to Office Online. |
| Controlled PDF preview/download | Authorised signed fetch, existing PDF signature/hash checks retained. |
| Other controlled document previews/downloads | Signed before rendering/downloading. |
| Action and legal linked HTTPS evidence | Resolver before popup navigation; evidence bucket signing is unchanged. |
| Fire layout image | Explicit authorised image binding; saved original path and URL unchanged. |
| Site Map canvas/location dialog/retry | Deferred private image source and authorised binding; automatic hydration covers dynamic layouts. |
| Dynamic image/video/source/iframe references | Private-resource-only hydration signs legacy URLs, including loaded generated previews. Existing public logos are unchanged. |
| SDS history, approval evidence and report links | Delegated anchor action reauthorises at click time; requested downloads use local blob URLs. |
| Fire/Site Map and other shared print reports | HTML resources signed before writing the report; a failed private image prevents printing. |
| Generated Document Control HTML download | Private images are fetched with authorisation and embedded into the requested export, retaining offline readability. |

`MutationObserver` handles only matching private Storage resource attributes. It
does not treat DOM discovery as authorisation: every read still requires the
caller JWT and the Storage company/MFA guard. An old raw URL inserted by a legacy
renderer may make a failed public request before hydration; the private bucket
must deny that request. Fire and Site Map defer private image assignment.

## Required staging qualification

1. Retain a bucket/object inventory and current record counts. Deploy the fixed
   client and refresh old browser/PWA clients. Confirm the deployed helper and
   versioned Fire/Document Control assets load, then qualify authorized signed
   reads against the existing staging policies. Leave logos public if their
   content is approved for public branding.
2. Apply `20261216030000_private_document_layout_storage.sql` on staging only
   after the compatible client is qualified. It installs restrictive company
   guards immediately and snapshots old public flags, without changing visibility
   or moving objects. Existing permissive policies cannot bypass the new guard;
   unchanged public flags do not mean authorization behavior is unchanged.
   Preparation adds no permissive role, action or folder grant and removes the
   earlier draft's company-wide access policy if present. Existing authorized
   reads/writes must still satisfy their original permissive policies. Missing
   signed-read permissions require a separately reviewed grant and consumer
   qualification; do not add a blanket grant to make a test pass.
3. Run `scripts/verify-private-storage.sql`. Investigate every object without a
   recognised company prefix or with a malformed path. Do not rename/delete old
   objects as an automatic repair. Rootless legacy objects require an explicitly
   reviewed mapping before cutover.
4. In staging only, activate using `set_private_storage_cutover(true,evidence)`
   after recording the qualified build, reason and all required evidence flags.
   The function is database-owner-only and refuses incomplete evidence, missing
   restrictive RLS, absent snapshots or unrecognised/malformed object paths.
5. Prove unauthenticated old public URLs are denied. With a known company-A
   object path, prove company B cannot sign, read, overwrite or delete it. Repeat
   for inactive users and MFA-required sessions without AAL2. Test ordinary
   users and tenant admins; verify approved same-company operations still work.
6. Test every coverage row above, using existing old URLs and new uploads. Test
   PDF hash failures, print images, page reload, account/company switch during
   a load/upload, mobile/PWA, and video seek after the link expires.
7. Retain the results, actor roles, build ID, counts and exact activation plan
   for production review. Production activation is a separate explicit step.

The activation evidence flags are operator attestations and cannot by themselves
prove that HTTP or user-interface checks ran. Do not set
`all_consumers_qualified=true` until the full matrix has actually passed.

## Remaining qualification limits

- No live Supabase Storage or browser staging acceptance has been performed by
  this change. Local behaviour tests cover company denial, old permissive-policy
  intersection, inactive users, MFA, preserved paths and activation/rollback.
- Previously downloaded HTML/Word files, external bookmarks or integrations
  that load raw public URLs outside the updated app cannot be retrofitted. Their
  consumers must be regenerated, switched to authenticated access or explicitly
  qualified before the final flag is set. The old standalone `app.js` is not the
  active `index.html` runtime and is not a private-file-compatible fallback.
- This is company-level Storage isolation. Module/revision visibility still
  belongs to the authoritative record policies; company-wide object access is
  not a claim of per-document classification enforcement.
- Signed links are bearer links valid until expiry. Already downloaded bytes
  and links already signed cannot be remotely recalled by changing the UI.

## Rollback

Use `scripts/rollback-private-storage.sql` only after owner review. It restores
each bucket's recorded former public flag and preserves company RLS, paths,
objects and records. Restoring a formerly public bucket re-exposes its raw
public URLs, so it is an emergency compatibility rollback with that consequence.
The signed-URL client also works against private or public buckets; an app-only
rollback to an old raw-URL client requires the visibility decision separately.
