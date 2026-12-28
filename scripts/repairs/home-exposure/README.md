# Restore the verified exposure sources

The Home warning means the exposure request failed. It does not establish whether data is missing or access failed. Check each environment independently. An existing environment with these sources must never be reset.

1. Run [check-exposure.sql](check-exposure.sql) in a fresh query. This checks database metadata only. If both rows have `installed = false` and `helpers_ready = true`, use the installer below. If either relation exists, inspect the returned permissions, policies, columns and the failed request instead. If all checks already pass, investigate API availability before making any database change.
2. For a confirmed missing pair only, run [install-exposure.sql](install-exposure.sql) in full. It installs the two definitions from migration 20261012010000 and restricts grants to authenticated read, insert and update under row security. No destructive rollback is needed on a preflight failure. A second installation is refused.
3. Expect two receipts with three policies per table and all four permission and row security checks true. Rerun the check and verify no missing columns, no anonymous read and authenticated access on both sources.
4. Refresh the live Home page with the correct company selected. Confirm the exposure warning clears and that Executive Dashboard can read periods and targets. Empty or incomplete coverage must leave rates unavailable. Never enter synthetic hours or targets in a customer account.

Run `node --test tests/home_exposure_recovery.test.cjs` locally for the isolated recovery and dashboard checks. This repair is separate from the Photo Inspection migration and can be used independently.
