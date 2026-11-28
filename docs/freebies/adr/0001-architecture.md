# ADR 0001: AI Freebies River Architecture (`cyrusalcala.com/freebies`)

- **Status:** Accepted (Phase A frozen baseline)
- **Date:** 2026-11-28
- **Target Repository:** `cyalcala/newsite` (`main` @ `3ec9986e43b80999ac520d8481777a68b988eaac`, feature branch `feat/freebies-river`)
- **Read-Only Reference:** `cyalcala/va-freelance-hub` (`main` @ `4a4c6a3aab344ea7782934086c859512b998b2cb`, fence commit `6307bae84037`)

---

## 1. Context

AI Freebies River (`https://cyrusalcala.com/freebies`) is an ongoing, free, evidence-backed AI resource discovery platform and living portfolio experience integrated into Cyrus Alcala's existing static website (`cyalcala/newsite`).

Baseline facts observed in `cyalcala/newsite` at `3ec9986e43b80999ac520d8481777a68b988eaac`:
- Node.js (`>=20`, tested on `v22.23.5`) CommonJS static site generator (`scripts/build-site.cjs`, `src/pages.cjs`, `scripts/validate-site.cjs`).
- Deployed to Cloudflare Pages (`cyrusalcala`, live at `https://cyrusalcala.com`) from `build/`.
- No `wrangler.toml`, `functions/`, D1/KV/R2 bindings, or CSP headers currently exist.
- Media assets (`build/use-01..10.{mp4,webp}`, posters, fonts, PDFs) live in tracked `build/` and `scripts/build-site.cjs` never cleans `build/`.
- No Cloudflare, Turso, or OpenRouter credentials exist in the local build/CI environment; live provisioning and deployment require explicit owner approval.

Architectural reference study of `cyalcala/va-freelance-hub` (`4a4c6a3aab344ea7782934086c859512b998b2cb`) confirmed:
- VAFH's legacy Turso→D1 writer (`scripts/lake/sync-to-d1.ts:372`) is intentionally fenced fail-closed (`RAW_LAKE_PUBLICATION_BLOCKED`, commit `6307bae84037`, 2026-10-08) due to hard-coded authority, non-atomic SQL files, wall-clock retry keys, and reactivation bugs.
- VAFH's D1 `publication-gateway.ts` and append-only ledger/uncertainty migrations (`0041`, `0056`, `0057`) provide sound gateway concepts when paired with single-batch atomic D1 commits and content-derived idempotency keys.

---

## 2. Decisions

1. **Static-First Serving with Committed Last-Known-Good Snapshot:**
   - The River build reads only `data/freebies/catalog.snapshot.json` (committed in git) and never queries Turso or D1 during static HTML generation.
   - `river export-snapshot` writes `data/freebies/catalog.snapshot.json` and `data/freebies/version.json` only after a confirmed D1 commit and JSON Schema validation; on failure, the prior snapshot remains intact.
   - Client search, filtering, bookmarks, and AI Lab tools run deterministically in the browser over static `/freebies/data/catalog.json` and `/freebies/data/version.json` with zero per-visitor database reads.

2. **Backward-Compatible CommonJS SSG Integration (`layout: 'river'`):**
   - `src/freebies/pages.cjs` feeds `/freebies/*` pages into `src/pages.cjs` so `scripts/validate-site.cjs` validates H1 count, `<main id="main">`, local links, and fragments automatically.
   - `scripts/build-site.cjs` supports optional page fields (`layout: 'river'`, `css`, `js`, `ogImage`, `titleSuffix`, `jsonLd`, `robots`, `headExtra`, `includeSiteCss`, `bodyClass`) whose defaults keep all 12 existing portfolio routes 100% byte-identical.
   - The build cleans **only** `build/freebies` before regenerating `/freebies/*` so withdrawn/expired pages never linger while `build/` portfolio media remain untouched.

3. **Separate River-Only Lake (libSQL) and Catalog (D1) with Atomic Batch Receipts:**
   - **Lake ("Turso remembers"):** `@libsql/client` (`file:` locally, HTTPS in production) stores bounded fetches, source cursors, stable candidates, sightings, decisions, publication intents, leases, and runs.
   - **Catalog ("D1 publishes"):** Separate River-only D1 database and bindings (never shared with VAFH's `DB`).
   - A single `publishResources()` module writes the `catalog_receipts` row and version-guarded `catalog_resources` upsert in the **same atomic Worker-binding `db.batch()`**, backed by a D1 `BEFORE INSERT/UPDATE` abort trigger requiring a matching receipt.
   - Idempotency keys are content-derived (`sha256(stable_id|content_version|action|policy_version)`), never wall-clock tick keys. Uncertain commits are reconciled by chunked receipt lookup (`<=90` params) before new publishes.

4. **Shared Eligibility Predicate (`river/shared/eligibility.cjs`):**
   - A single fail-closed predicate (`isPublicEligible`, `isDefaultCatalogVisible`, `isSafePublicHttpsUrl`) governs `export-snapshot`, `validate-freebies.cjs`, UI rendering, `catalog.json`, `feed.xml`, and `sitemap.xml`.

5. **Scoped `/freebies/*` Security Headers and CSP:**
   - Existing `/*` headers remain untouched so portfolio inline styles and `/resume/` continue working.
   - `/freebies/*` adds strict `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`, `Permissions-Policy`, `style-src 'self' 'unsafe-inline'` (compatibility with shared footer/inquiry dialog), and Google Forms `connect-src`/`form-action`/`frame-src`, plus short TTLs on `version.json` and `feed.xml`.

6. **Zero Mandatory Runtime AI and Zero Jev Dependency:**
   - Discovery, classification, ranking, search, and AI Lab tools are 100% deterministic with zero LLM or vector-DB calls.
   - Project-local Jev (`scripts/judge.cjs`) remains strictly advisory and is never imported by `river/` or `src/freebies/`.

7. **Pipeline Implementation Runtime (`Node 22`):**
   - `river/` uses Node 22 native TypeScript type stripping (`node river/cli.ts ...`) alongside CommonJS shared contracts (`river/shared/eligibility.cjs`), requiring zero transpilation build steps and zero Bun migration.

8. **Local-First Verification & Owner Gate:**
   - Full pipeline and failure fixtures (Q1–Q13) run offline via `@libsql/client` `file:` DB, `node:sqlite`, and `wrangler d1 --local`.
   - Live Turso/D1 provisioning, Worker cron activation, and production Cloudflare Pages deployment remain gated on owner credentials and explicit approval.

---

## 3. Consequences

- **Positive:** Zero per-visitor DB quota burn; portfolio pages remain byte-identical and isolated from `/freebies/*` CSS/JS/CSP; withdrawn items cannot resurrect or linger in `build/freebies/`; CI runs deterministically offline with zero secrets.
- **Trade-offs:** Static snapshots refresh on rebuild/export cadence rather than instant live DB writes; optional Pages Functions (if added later for dynamic search) must be fenced via `_routes.json` to `/freebies/api/*` so portfolio routes never consume Worker invocations.
- **Rejected Alternatives:**
  - Next.js / Astro / Bun rewrite (unnecessary churn, breaks repo SSG simplicity).
  - GCP Cloud Run publisher (adds billing surface and cross-cloud complexity).
  - Direct string-built SQL via `wrangler d1 execute --remote --file` (non-atomic, unsafe, root cause of VAFH's fence).
  - Runtime AI triage/enrichment (adds cost, latency, and non-determinism).
