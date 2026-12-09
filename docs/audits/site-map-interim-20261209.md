# Site Map interim implementation evidence

This is a source review and non-production automated check, not a completed live image diagnosis or visual acceptance.

## Findings

- `smRenderCanvas` creates positioned markers before its image has loaded. Its existing `error` handler only changes the plan-status text, leaving a clickable spatial canvas over the failed image. The existing positioning handlers can save coordinates against this unreliable canvas.
- The existing Retry handler appends a query parameter to every source, including embedded data URLs and signed URLs. That changes the source rather than retrying it intact. The automated fixture verifies byte-for-byte source preservation for both forms.
- Upload currently saves a public `layouts` object URL. The browser CSP allows HTTPS and embedded images. Neither establishes whether the particular live object exists, is public, has expired access, or returned a network error. No authorized live request trace or backend log was available in this implementation subtask, so the initial live failure remains undiagnosed.
- Table access continues through the existing company-filtered API and database policies. This change adds no storage requests, credentials, schema, policy or authorization changes.

## Implemented

The lazy Site Map workspace extension hides spatial overlays while an image is loading or unavailable. It keeps the locations list accessible, retains marker coordinates and associations, retries the original image source unchanged, and blocks position saves until the active image loads. Late events from an old plan cannot change the current plan state. Recovery does not ask the user to overwrite their image.

An explicit **Preview map-first layout** button moves the existing controls into a location-list/canvas/details workspace. **Current plan**, **Layers**, **Manage plans** and **Map summary** remain labelled controls. Original nodes, values, handlers, permissions and persistence are retained. **Use standard map layout** restores the original node positions. The prototype is session-only and does not become the default. High-risk layers retain their **initial risk** basis, and unpositioned locations remain listed.

## Evidence and remaining gates

`node --test tests/site_map_workspace.test.cjs tests/site_map_position_contract.test.cjs tests/site_map_style_csp_contract.test.cjs` passes 12 tests, covering transient image states, unchanged coordinates and child-plan association, unchanged retry URLs, stale image events, normal placement after load, existing child layout filtering and risk/attention matching.

Before broad rollout: reproduce the reported live request in an authorized staging environment; record status and storage/access cause without copying tokens; test an accessible and deliberately unavailable staging image after refresh; verify company and permission boundaries in staging; review the opt-in layout with the product owner at desktop, narrow widths and text zoom. No production image was uploaded, deleted or replaced for diagnosis.
