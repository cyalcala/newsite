# AI Freebies River — Reference Architecture (Deliverable D1)

**Document Status:** Phase-A Frozen Baseline  
**Date:** 2026-11-28  
**Companion ADR:** [0001-architecture.md](./adr/0001-architecture.md)

---

## 1. Inspected Repositories, SHAs & Verified Evidence

| Subject | Inspected Revision / URL | Evidence Paths & Verification Notes |
|---|---|---|
| Target repo (`cyalcala/newsite`) | `main` @ `3ec9986e43b80999ac520d8481777a68b988eaac` (clean; feature branch `feat/freebies-river`) | `scripts/build-site.cjs`, `scripts/validate-site.cjs`, `src/pages.cjs`, `src/site.css`, `src/fonts.css`, `src/site.js`, `src/contact.cjs`, `package.json`. No `wrangler.toml`, `functions/`, or CSP present at baseline. |
| Reference repo (`cyalcala/va-freelance-hub`) | `main` @ `4a4c6a3aab344ea7782934086c859512b998b2cb` (zero drift from indexed snapshot) | Read-only shallow clone inspection only; zero writes, zero script execution, zero DB access. |
| VAFH fence commit | `6307bae84037` (2026-10-08: `"fix(lake): fail closed on unchecked raw publication"`) | `scripts/lake/sync-to-d1.ts:26-34,372` (`RawLakePublicationBlockedError` / `RAW_LAKE_PUBLICATION_BLOCKED`), `scripts/gcp/run-lake-publish.ts`. |
| VAFH study-map paths verified | `docs/bootloaders/CURRENT.md` (1155 lines; note: root `CURRENT.md` does NOT exist), `packages/db/migrations/` (0000–0068; `apps/web/migrations/` is a stale 2-file copy) | `docs/bootloaders/2026-09-26-LAKE-MAINTAINER-BOOTLOADER.md`, `docs/DATA_LAKE_OPERATIONS.md`, `docs/FEDERATED_ACQUISITION_MATRIX.md`, `packages/scraper/publication-gateway.ts` (868 lines), `apps/web/src/lib/publish-opportunities.ts`, `scripts/lake/{init-lake,client,lake-shared,replay-refinery,lake-state-check}.ts`, `workers/freshness-cron/src/index.ts`. |
| VAFH public destination | `https://remotejobs-ph.pages.dev/` | Verified HTTP `200` (`0` redirects, `76167` bytes, title `"VA & Freelance Hub — Remote Jobs & VA Opportunities"`) on `2026-11-28T02:23:25Z`. |
| Protected boundary (`Hypercore`) | Not inspected | Zero cloning, reading, copying, or exposure. |

---

## 2. Reconciled VAFH Architecture: Current vs Historical vs Blocked

| VAFH Path | Evidence | Status & Lesson for River |
|---|---|---|
| Legacy Next.js + Turso OLTP (`apps/web-nextjs-backup/`) | `README.md:26-27`, bootloader `:13` | **Retired.** Quarantined backup path; not applicable to River. |
| CF Worker (`workers/freshness-cron/`) → Astro API → `publication-gateway.ts` → D1 → Pages | `README.md:103-112`, `workers/freshness-cron/wrangler.toml:15,18`, `remotejobs-ph.pages.dev` HTTP 200 | **Documented current path** (production ingestion throughput unverified, `docs/bootloaders/CURRENT.md:42`). River adopts the gateway/cron hygiene concepts independently. |
| Turso Lake → GCP Cloud Run → `sync-to-d1.ts` → D1 | `scripts/lake/sync-to-d1.ts:372`, `scripts/gcp/run-lake-publish.ts:68`, `docs/DATA_LAKE_OPERATIONS.md` | **Blocked fail-closed** since commit `6307bae8` (`RAW_LAKE_PUBLICATION_BLOCKED`). `DATA_LAKE_OPERATIONS.md` (2026-10-03) is stale against the code. River never uses GCP Cloud Run or string-built SQL files. |
| Owner cost incident | `docs/bootloaders/CURRENT.md:3-20` ($520 SSM charge) | **Cost boundary.** River introduces zero paid services, zero GCP Cloud Run, and enforces conservative free-tier stop thresholds. |

---

## 3. Reusable Patterns (P1–P17) & Rejected Patterns

### 3.1 Reusable Patterns Adapted to AI Resources (Concepts Only, Zero Code Copy)

| # | Pattern | VAFH Evidence | River Adaptation | Proof Obligation |
|---|---|---|---|---|
| P1 | Idempotent schema bootstrap | `init-lake.ts:9-314` | Numbered SQL migrations (`IF NOT EXISTS`); additive columns guarded by `PRAGMA table_info` (never swallow-all `try/catch`). | Running migrations twice yields identical schema hash; non-duplicate errors surface. |
| P2 | Fetch / candidate / sighting separation + indexes | `init-lake.ts:13-112,196-215` | `lake_fetches`, `lake_candidates`, `lake_sightings` with indexes on `(state, policy_version)`, `(source_id, last_seen_at)`, `(canonical_url_hash)`. | `EXPLAIN QUERY PLAN` verifies indexed access for scheduler and publisher queries. |
| P3 | Redaction-safe client & read-only retries | `client.ts:11-73` | Automatic retries for **reads only**; writes retry only via natural keys or post-reconcile. One `redact()` applied to every log/error path (fixes `client.ts:55`). | Simulated `ECONNRESET` post-commit creates zero duplicates; logged errors mask tokens. |
| P4 | Stable upstream identity | `lake-shared.ts:35-45` | `stable_id` from upstream ID (`github:repo:<id>`) or normalized canonical URL (`canonical_url_hash`), never title/company hashes. | Repo rename/transfer preserves `stable_id`; UTM/case variants merge. |
| P5 | Bounded payloads & honest hashes | `lake-shared.ts:62-86` | Minimal permitted metadata only (no README bodies). Separate `payload_sha256` (retained bytes), `upstream_body_sha256`, and `truncated` flag; UTF-8 + char bounds. | Truncated payload sets `truncated=1` with `payload_sha256 === sha256(retained)`; strict oversized rejected before I/O. |
| P6 | Atomic sighting increment | `lake-shared.ts:121-153` | Sighting INSERT + `sighting_count = sighting_count + 1` in one transaction/batch (eliminates lost-update race). | Two concurrent sightings increment `sighting_count` by 2. |
| P7 | Deterministic versioned replay | `replay-refinery.ts:27-132` | Pure `classify(candidate, policy_version)`, keyset cursor (`id > ?`) in `lake_cursors`, CAS update + `lake_decisions` event in one txn; provenance columns immutable. | Replay twice emits 0 new events on pass 2; traverses backlog > batch size. |
| P8 | Read-only state check with `null` on unknown | `lake-state-check.ts:36-84` | `river:state --json` reports all counters separately; DB errors yield `null` + error (never `.catch(() => 0)`). | Simulated table error reports `null`, not `0`. |
| P9 | Single guarded publication gateway | `publication-gateway.ts:263-534` | Single `publishResources()` gate + atomic D1 batch + DB trigger; returns `published \| blocked \| held \| UNKNOWN`. | Static CI grep confirms no other writer of `catalog_resources`; trigger blocks direct writes. |
| P10 | Same-batch append-only receipts | Migrations `0041`, `0056` | `catalog_receipts` (`UPDATE`/`DELETE` abort triggers, `UNIQUE(receipt_key)`) written in the **same `db.batch()`** as `catalog_resources`; `uncertain` tracked in lake intents. | Simulated crash after D1 commit reconciles via receipt with zero double publish. |
| P11 | Fail-closed authority fence | `sync-to-d1.ts:372`, gateway `:218-226` | Unknown, expired-lease, opted-out, or paused sources denied before any I/O; global `RIVER_PUBLISH_ENABLED` + per-source `kill_switch`. | Fence test verifies fail-closed refusal before client creation or logging. |
| P12 | Honest dry-run planner | `sync-to-d1.ts:475-479` | `--dry-run` plans diffs and receipt keys with zero DB writes and reports `published: 0 (dry-run)`. | DB state checksums identical before/after dry-run. |
| P13 | Held-source / zero-publish honesty | `sync-to-d1.ts:96-164` | Logs per-source held counts and warns when `0` published while `M` held; UI uses `last_success_at` honestly. | Unit tests cover supply-starved and held-cohort notices. |
| P14 | Freshness cron hygiene | `workers/freshness-cron/src/index.ts` | Scheduled slot math uses `event.scheduledTime`, `redirect: "manual"`, timeouts, constant-time secret compare, `workers_dev = false`. | Unit test verifies delayed execution slot math. |
| P15 | Static / single-row public serving | Migration `0054` | Static `catalog.snapshot.json` prerendered into `build/freebies/`; optional `catalog_meta` / `catalog_snapshot(id=1)` single-row read if Functions added. | Zero per-visitor D1 reads in static mode; <=1 row read on cache miss if API added. |
| P16 | Two-axis source registry + lease | Migrations `0036`, `0037` | Independent `collection_allowed` / `operational_state` and `publication_allowed` / `compliance_state` + 180-day `lease_expires_at` + opt-out memory. | Expired lease forces `held` at publication gate. |
| P17 | Fencing-token lease & overlap guard | GHA `concurrency`, `0057` | `lake_leases` CAS with fencing token & expiry; second overlapping run exits `lock_held`. | Concurrent publisher test yields 1 run + 1 clean `lock_held`. |

### 3.2 Rejected VAFH Patterns

- **Job-board domain rules** (`geoGate`, PH remote eligibility, Manila-day accounting, 100–150/day volume quotas, canary tick caps): wrong domain; River qualifies free AI access, license, source authority, and relevance without volume targets.
- **GCP Cloud Run publisher & GHA fallback fence**: prohibited extra cloud/billing surface; GHA cron observed 3–9h late.
- **Bun workspace migration**: `cyalcala/newsite` is Node `>=20` CommonJS with `npm`.
- **Mandatory runtime AI / Jev admission / Gemini-Groq cascade**: River operates deterministically offline/at runtime with zero LLM calls.
- **Unsafe raw SQL file writer (`sync-to-d1.ts`)**: non-atomic, string-escaped SQL with `ON CONFLICT ... is_active = 1` reactivation and wall-clock retry keys.
- **Wall-clock tick keys**: replaced by content-derived `sha256(stable_id|content_version|action|policy_version)`.
- **Green skips on missing credentials**: missing config emits explicit `skipped_not_configured` status, never silent `ok`.
- **Hard-coded/legacy authority fallbacks (`LEGACY_EXACT_SIX`)**: missing registry entry always denies.
- **Measurement-table sprawl (`0058–0068`) & dual hash algorithms (`cyrb53` vs `sha256`)**: standardized solely on SHA-256 via WebCrypto/Node `crypto`.
- **Cross-project API calls to `remotejobs-ph.pages.dev/api/*`**: strictly forbidden; only plain outbound hyperlinks exist.

---

## 4. River Resource State Machine

```
[fetched] ──parse/validate──▶ [observed] ──normalize+identity──▶ [candidate]
                                  │ (dup)                            │ classify(policy_vN)
                                  └─▶ sighting(+1) on existing ──────┤
                                                                     ▼
              ┌──────────────────┬───────────────────┬──────────────┬────────────┐
         [qualified]       [quarantined]          [held]       [rejected]
              │         (uncertain/conflicting  (evidence OK,  (paid-only/spam/
              │          critical claim,         source lacks   off-topic/unsafe)
              │          suspicious URL)         pub authority)
              ▼ publishResources() gate (single D1 writer)
         [published] ──new content_version──▶ [updated] (active, version+1)
              │──takedown / opt-out / owner──▶ [withdrawn] (+ catalog_suppressions; terminal)
              │──offer ended / link dead─────▶ [expired] (hidden; eligible only on new evidence)

replay(policy_vN+1) ──▶ transitions + append-only lake_decisions row (never overwrites provenance)
```

Invariants:
- `published`, `updated`, `withdrawn`, and `expired` are **catalog states** recorded only after confirmed D1 receipt.
- `held` (missing source publication authority) is distinct from `quarantined` (uncertain or suspicious resource evidence).
- `first_discovered_at`, `upstream_updated_at`, `last_verified_at`, and `first_published_at` are separate columns never overwritten by replay.

---

## 5. VAFH → River Responsibility Mapping

| VAFH Component | River Counterpart |
|---|---|
| `scripts/lake/init-lake.ts` | `river/lake/migrations/*.sql` + idempotent migrator (`PRAGMA table_info` checks) |
| `scripts/lake/client.ts` | `LakeDb` (`@libsql/client` + `node:sqlite` local adapter, read-only retries, global `redact()`) |
| `scripts/lake/lake-shared.ts` | `river/refine/` identity, bounded retained-byte hashing, transactional sighting increment |
| `scripts/lake/ingest-*.ts` | `river/adapters/github.ts` + `river/adapters/curated.ts` (rate budget, ETag, kill switch) |
| `scripts/lake/replay-refinery.ts` | `classify()` + keyset-cursor replay with CAS + `lake_decisions` audit log |
| `scripts/lake/lake-state-check.ts` | `river/cli.ts state` (`null` on unknown counters, cursor age, quota headroom) |
| `packages/scraper/publication-gateway.ts` | `river/publish/gateway.ts` (`publishResources()` + single-batch atomic D1 commit) |
| Migrations `0041`, `0056` | `catalog_receipts` (append-only, same batch) + `lake_publication_intents` (`uncertain`) + reconciler |
| Migrations `0036`, `0037` | `content/freebies/sources.registry.json` + `catalog_sources` (two-axis model + 180d lease + opt-out) |
| `scripts/lake/sync-to-d1.ts` | **Not ported** — replaced by `river/publish/` + `export-snapshot` |
| `workers/freshness-cron` | Separate River Worker Cron config (placeholders until owner provisions) |
| `apps/web` job board | Static `/freebies/*` generated from `data/freebies/catalog.snapshot.json` via `scripts/build-site.cjs` |

---

## 6. Turso ↔ D1 12-Step Publication & Reconciliation Sequence

Because Turso (libSQL) and Cloudflare D1 cannot share a distributed ACID transaction, River enforces a deterministic 12-step protocol:

1. **Refine (Lake transaction):** Classify candidate, insert `lake_decisions`, update `lake_candidates.state`, and upsert `lake_publication_intents(state='staged')` in one atomic Lake batch.
2. **Acquire Lease:** CAS update on `lake_leases` with `fencing_token` and `expires_at`. If held by another active holder, record `lock_held` run and exit cleanly.
3. **Kill-Switch Pre-Check:** Check `RIVER_PUBLISH_ENABLED` and `catalog_meta.publish_paused`. If paused, record `paused` run and exit while the prior snapshot continues serving.
4. **Reconcile Prior Uncertain/Sent Intents First:** Query `SELECT receipt_key FROM catalog_receipts WHERE receipt_key IN (...)` in chunks of `<=90` bound parameters (respecting D1's 100-parameter bound). Found → mark lake intent `confirmed`; absent → return intent to `staged` for safe idempotent retry.
5. **Select Staged Batch:** Read staged intents by keyset (`ORDER BY staged_at, intent_key LIMIT N`) bounded by D1 per-invocation query limits.
6. **Pure Gate Validation:** Verify source authority (two-axis + unexpired lease + not opted-out/paused), `isPublicEligible(candidate, now)`, `policy_version`/`content_version` match, provenance URLs, and absence from `catalog_suppressions`. Failures transition intent to `blocked` and candidate to `held` or `quarantined`.
7. **Mark `sent` in Lake:** Record attempt before executing remote D1 write.
8. **Atomic D1 `db.batch([...])` via Worker Binding:**
   - `INSERT INTO catalog_receipts (...)` (strict, no `OR IGNORE`, so duplicate aborts batch safely)
   - `INSERT INTO catalog_resources (...) ON CONFLICT(stable_id) DO UPDATE ... WHERE excluded.content_version > catalog_resources.content_version` (guards against stale replay; `BEFORE INSERT/UPDATE` trigger verifies matching receipt)
   - On `withdraw`/`expire`: update `status` and insert `catalog_suppressions`
   - `UPDATE catalog_meta SET catalog_version = catalog_version + 1, generated_at = ?, last_success_at = ? WHERE id = 1`
9. **Handle Batch Outcome:**
   - Success → mark lake intent `confirmed` with new `catalog_version`.
   - `UNIQUE` violation on `receipt_key` → treat as already applied → `confirmed`.
   - Deterministic SQL/trigger error → mark `blocked` with redacted error.
   - Timeout / network / ambiguous ack → mark **`uncertain`** (never `failed`), resolved in Step 4 of next run.
10. **Crash-Recovery Guarantees:** Crash after D1 commit before lake ack leaves intent in `sent`; Step 4 finds the receipt and confirms with zero duplicate. Crash before D1 commit leaves no receipt; intent retries safely with identical `intent_key`.
11. **Snapshot Export & Cache Invalidation:** `river export-snapshot` validates exported JSON against `catalog.snapshot.schema.json` and `isPublicEligible()` before atomically replacing `data/freebies/catalog.snapshot.json` and `data/freebies/version.json`.
12. **Outcome Notice & `lake_runs`:** Emit structured counts (`published`, `updated`, `withdrawn`, `expired`, `held`, `blocked`, `uncertain`) and warn explicitly if `0` published while `M` remain held.

---

## 7. Modeled Quotas vs Measured Evidence

*All figures below are **modeled estimates** derived from published free-tier documentation; actual shared Cloudflare account usage with VAFH has **not** been measured because no Cloudflare/Turso credentials exist in this environment.*

| Resource | Modeled Free Allowance | Modeled River Usage | Proposed Stop Threshold |
|---|---|---|---|
| Turso (Lake) | 10M row writes/mo, 500M reads/mo, 5 GB | ~250–400 writes/hr (~0.2–0.3M/mo, ~3%); `lake_fetches` TTL keeps storage < 100 MB | Pause ingest at >= 70% monthly write allowance |
| Cloudflare D1 (shared account risk) | 100k writes/day, 5M reads/day, 50 queries/invocation | <= 50 changes/day (~400 row writes/day); 0 per-visitor reads in static mode | **Hard stop:** <= 5,000 writes/day & <= 250,000 reads/day (5% of free); measure VAFH baseline before live enablement |
| GitHub REST API | 5,000 req/h (PAT) / 1,000 req/h (Actions); 30/min search | Conditional ETag (`304`) scans + partitioned search windows | Back off at `x-ratelimit-remaining <= 10%` or `403`/`429` |

---

## 8. Isolation Plan & Offline Failure-Injection Matrix (Q1–Q13)

- **Namespace & Asset Isolation:** All River routes live under `/freebies/*`, CSS/JS in `/freebies/river.{css,js}`, snapshots in `data/freebies/`, content in `content/freebies/`, pipeline in `river/`. Existing 12 portfolio routes, media, contact form, and headers remain untouched. If Pages Functions are ever added, `build/_routes.json` fences execution strictly to `include: ["/freebies/api/*"]`.
- **Database & Project Isolation:** Dedicated `river-lake` libSQL DB and dedicated `river-catalog` D1 DB. Zero calls to VAFH APIs (`remotejobs-ph.pages.dev/api/*`); zero access to Hypercore.
- **Offline Verification Stack (Q1–Q13):** Executed locally via `@libsql/client` (`file:.river-local/lake.db` / `:memory:`), `node:sqlite` D1-compatible wrapper, `wrangler d1 --local`, fake clock, fault-injection DB proxy (`failBeforeCommit`, `failAfterCommit`, `timeout`, `quotaExceeded`, `unavailable`), and recorded GitHub HTTP mock fixtures covering Q1–Q13:
  - Q1 Duplicate sightings · Q2 Changed free access · Q3 Source withdrawal · Q4 Partial publication · Q5 Repeat after crash · Q6 Stale cache suppression · Q7 Source rate limit · Q8 Scheduler overlap · Q9 Unavailable Turso · Q10 Unavailable D1 · Q11 LKG recovery · Q12 Eligibility parity · Q13 Two incremental runs.
