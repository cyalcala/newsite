# Snapshot regeneration (history-preserving)

`data/freebies/catalog.snapshot.json` is produced by the River pipeline, but the local lake (`.river-local/`, gitignored) is not persistent. A plain `river:export` from a fresh lake would reset `first_published_at`, `rank`, `content_version` and change history for every earlier record, and would restart `catalog_version` low enough that returning visitors never see the update banner.

## Procedure

1. Edit curated records under `content/freebies/resources/` (and `sources.registry.json` for new hosts).
2. Commit or stage nothing else; run `node scripts/regenerate-snapshot.cjs [baseRef]` (default `HEAD`). It:
   - runs `river:ingest` and `river:refine` against fresh temporary SQLite databases, preserving `.river-local` and the weekly intake reservation history;
   - seeds `catalog_meta.catalog_version` to the base snapshot's version, so the new version is strictly higher;
   - repeats `river:publish -- --local` until it reports `no_changes` (one run publishes at most 250 intents);
   - runs `river:export -- --local`;
   - runs `node scripts/merge-snapshot-history.cjs baseRef`, which keeps unchanged records byte-identical from the base snapshot, bumps `content_version`/`updated_at` for changed ones (keeping `first_published_at` and `rank`), and prepends `published`/`updated` entries to `changes`.
3. `npm run build && npm run validate && npm run lint:css && npm test`.
4. `git checkout -- docs/overhaul/qa/static-validation.json build/freebies/og` — OG PNG bytes change on every build and are not data-dependent diffs worth committing.

The catalog version can advance by more than one per run (one per publish batch). A persistent lake or D1 catalog would make the merge step unnecessary.

## Note on `license.commercial_use`

The schema enum is `allowed | restricted | noncommercial_only | unknown` and has no `mixed` value. Sources whose licence differs per item (Freesound CC0/BY/BY-NC, Mixkit free/restricted video) are recorded as `unknown` with `license.content` explaining that the per-item licence decides.

An existing resource whose curated record explicitly transitions to `withdrawn` stays reachable at its original detail URL after a fresh rebuild. The merge preserves existing unavailable entries, records the transition once and drops the unavailable marker if the stable ID later becomes active again. Missing editorial files or temporarily blocked sources do not create new withdrawal claims.
