# AI Freebies River — Cost & Free-Tier Budget Model (Deliverable D5)

**Objective:** Operate AI Freebies River at **$0/month** on Cloudflare + Turso + GitHub free tiers with zero per-visitor database reads and conservative hard caps.

---

## 1. Local Benchmarked Measurements vs Modeled Production Budgets

| Metric | Local Measured Baseline | Modeled Production Ceiling | Free-Tier Allowance (Reference) |
|---|---|---|---|
| **Static Site Build (`npm run build`)** | 43 pages, `< 2 s` locally | ~2–5 s per rebuild | GitHub Actions / CF Pages free builds (500/mo) |
| **Per-Visitor DB Reads (`/freebies/*`)** | **0** (all static HTML + JSON) | **0** | Cloudflare D1: 5M rows read/day free |
| **Gateway D1 Writes per Run** | ~3 SQL statements per changed intent + 1 `catalog_meta` write | Hard cap `<= 5,000` writes/run (`DEFAULT_MAX_DAILY_WRITES`) | Cloudflare D1: 100k rows written/day free |
| **Lake Fetch Payload Cap** | `65,536` bytes/fetch (`RIVER_FETCH_MAX_BYTES`), 30-day TTL prune | `< 20 MB` total lake storage | Turso Starter: 5–9 GB storage, 500M+ row reads/mo |
| **GitHub API Calls** | 0 without `--github`; bounded pagination with ETag/`304` | `<= 60` req/run (`sources.registry.json` `rate_budget`) | GitHub REST authenticated: 5,000 req/hr |
| **External Paid AI / Image APIs** | **$0** (0 runtime/build LLM calls; local SVG + `sharp`) | **$0** | N/A (prohibited by architecture) |

---

## 2. Hard Quota Guardrails

1. `gateway.ts` refuses batches exceeding `maxDailyWrites` (`5,000` default) before executing `catalogDb.batch()`.
2. `catalog-db.ts` enforces `<= 100` bound parameters per SQL statement and chunks `reconcileUncertainIntents()` at `<= 90` parameters.
3. `curated.ts` and `github.ts` respect `rate_budget.requests_per_run` and `ETag` conditional requests (`304 Not Modified`).
4. Client freshness polling (`src/freebies/river.js`) polls tiny `/freebies/data/version.json` (`~125` bytes) every `60–120 s` only while `document.visibilityState === 'visible'`.
