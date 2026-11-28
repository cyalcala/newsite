# River operator runbook

## Controlled refresh

Run ingest, refine, publish and export in order using the same isolated lake and catalog. Stop the sequence when a command returns a failure. Export to a review directory first. The website continues serving the committed snapshot while discovery or publication is unavailable. See [setup](setup.md) for local and credentialed commands.

- Add or correct records in `content/freebies/` with their official evidence. Refresh source leases only after checking current terms and authority.
- Run `npm run river:state -- --local` to inspect candidate states, source health, cursors and catalog version. The snapshot also records candidate history totals and confirmed publication receipts.
- Use `npm run river:publish -- --local --dry-run` before an operational change. The gateway checks candidate qualification, current source authority, identity, evidence, and suppression before sending a public write.
- Compare the export with the last committed snapshot, then build and validate the site. Review the two JSON files together so HTML and the version/index endpoints move as one static release.

## Pause, withdraw and recover

- **Pause.** Set `RIVER_PUBLISH_ENABLED=false` for the invoking process. Keep the previous static build serving. Resume only after examining source state and the staged changes.
- **Correct or withdraw.** Edit the curated evidence or explicitly mark the resource withdrawn. Retaining the record gives refinement a change to evaluate and a known slug for a tombstone. To apply a source authority change to all prior candidates, run `npm run river:refine -- --local --reset-cursor` before publish. An explicit withdrawal enters the suppression ledger, which prevents silent resurrection.
- **Recover a failed or interrupted batch.** Preserve publication intents and receipts. Rerun the gateway with the same databases. It queries receipts for sent/uncertain intents, confirms committed rows and requeues missing receipts. A concurrent gateway run uses the same publication lease. Inspect the resulting version before rebuilding.
- **Recover the bundle.** Check out the previous approved snapshot and build in a separate workspace. Validate it before any owner-approved deployment. In Pages, restore the last approved deployment if available. Preserve evidence files and report the revision restored.
- **Source outage.** Keep the last reviewed build and follow the upstream provider’s retry schedule. Report delayed refresh and recheck the upstream evidence. Do not change access, license or success timestamps without a corresponding confirmed observation or publication.

Use the protected credentials and isolated Freebies databases for any owner-approved production steps. Leave VA Freelance Hub and its databases outside this runbook.
