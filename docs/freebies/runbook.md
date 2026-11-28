# AI Freebies River — Operations Runbook (Deliverable D7)

**Status:** Operational Reference (Local verified; Remote provisioning owner-gated)  
**Scope:** Ingestion (`river/cli.ts ingest`), Refinement (`refine`), Publication Gateway (`publish`), Snapshot Export (`export-snapshot`), and Incident Response.

---

## 1. Normal Pipeline Cadence

1. **Ingest:** `npm run river:ingest -- --local` (or configured `TURSO_DATABASE_URL`) reads `content/freebies/sources.registry.json` + `content/freebies/resources/*.json`, optionally polls `GitHubAdapter` when `--github` and `GITHUB_TOKEN` are set.
2. **Refine:** `npm run river:refine -- --local` runs `replayRefinery()`, re-classifying candidates, applying the 100-point rubric, quarantining unsafe entries, and staging `lake_publication_intents`.
3. **Publish:** `npm run river:publish -- --local` reconciles any prior `uncertain` intents, executes `publishResources()` inside an atomic batch with `catalog_receipts`, and enforces `catalog_suppressions`.
4. **Export Snapshot:** `npm run river:export -- --local` validates `catalog.snapshot.json` and `version.json` against `docs/freebies/schemas/*.schema.json` and `river/shared/eligibility.cjs`, writing atomically only when valid.
5. **Rebuild & Validate Static Site:** `npm run build && npm run validate && npm test`.

---

## 2. Emergency Procedures

### Pause Publication Immediately
- Set `RIVER_PUBLISH_ENABLED=false` in the Worker / CI environment, **or** call `setCatalogPaused(catalogDb, GATEWAY_AUTHORITY, true)` to set `catalog_meta.paused = 1`.
- Static `/freebies/` pages continue serving the committed Last-Known-Good (LKG) snapshot with zero visitor downtime.

### Recover From Uncertain Intents (Partial Batch / Network Timeout)
- Do **not** manually delete `lake_publication_intents` or `catalog_receipts`.
- Run `npm run river:publish -- --local` (or scheduled gateway run): `reconcileUncertainIntents()` queries `catalog_receipts` in `<=90`-param chunks, confirms intents that actually committed, and requeues missing ones to `staged`.

### Withdraw / Takedown a Resource
1. Update the resource status or remove/suppress it in `content/freebies/resources/` (or record `withdraw` intent).
2. Re-run `refine` -> `publish` -> `export-snapshot` -> `npm run build && npm run validate`.
3. The gateway inserts `catalog_suppressions` so the withdrawn `stable_id` cannot be silently resurrected on future runs, and `/freebies/r/<slug>/` renders an honest `noindex` tombstone page.

### Rollback Static Deployment
- If a bad snapshot ever reached `build/freebies/`, restore the previous `data/freebies/catalog.snapshot.json` + `data/freebies/version.json` from git, run `npm run build && npm run validate`, and redeploy `build/`.
