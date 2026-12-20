# Architecture Decisions — AI Freebies River

Canonical architecture details also live in `docs/freebies/adr/0001-architecture.md`, `docs/freebies/reference-architecture.md`, `docs/freebies/data-contract.md`, `docs/freebies/threat-model.md`, and `docs/freebies/design-system.md`. This document summarizes the binding decisions, rationale, rejected alternatives, and non-negotiable constraints.

---

## 1. Core Architectural Decisions

### D-1: Static-First Delivery via Last-Known-Good (LKG) Snapshot
- **Decision:** Prerender all `/freebies/**` HTML pages and public JSON/RSS artifacts at build time (`scripts/build-site.cjs`) from a committed `data/freebies/catalog.snapshot.json`.
- **Rationale:** Zero per-visitor DB reads, CDN cacheability on Cloudflare Pages, deterministic builds, full no-JS usability, and zero paid runtime compute.
- **Rejected Alternative:** Dynamic SSR querying D1/Turso per page load — rejected due to latency, free-tier D1 read-unit exhaustion risk under traffic spikes, and failure-domain coupling.

### D-2: Two-Tier Data Pipeline ("Turso Remembers, D1 Publishes")
- **Decision:** Separate the private ingestion/refinery **Lake** (`river/lake/` using `@libsql/client` + `node:sqlite` for local tests) from the public **Catalog** (`river/publish/` using Cloudflare D1 / `node:sqlite` D1-compatible adapter).
- **Rationale:** Matches proven VA Freelance Hub separation while avoiding VAFH's blocked publisher; prevents unverified/quarantined/raw upstream payloads from ever leaking into the public site.
- **Non-Negotiable Constraint:** Only `river/publish/gateway.ts` (`publishResources()`) may write to `catalog_resources`, enforced by SQL `BEFORE INSERT`/`BEFORE UPDATE` receipt triggers and static contract tests.

### D-3: Single Eligibility Predicate (`river/shared/eligibility.cjs`)
- **Decision:** Freeze `isPublicEligible(resource, now)` in `river/shared/eligibility.cjs` and invoke it in BOTH `export-snapshot` (M2b) AND the static build (`src/freebies/data.cjs`, M4) + AI Lab Stack Matcher (`L4`, M5, 13-class allowlist parity).
- **Rationale:** Withdrawn and expired records are excluded from public discovery. A qualified trial is discoverable through explicit catalog opt-in. The catalog index checks its version against the HTML build and retains the prerendered first page if the index is unavailable.

### D-4: Honest Unknowns & Anti-Slop Editorial Integrity
- **Decision:** Unknown metadata MUST remain `null` and render as `"Unknown"` — never fabricated or defaulted to optimistic strings (`"Free"`, `"Global"`, `"★4.9"`). Mockup decorative hype (`"5m ago"`, `"Hot"`, `"Trending"`, notification bell, `"OPEN SOURCE"` blanket claims, invented tools) is strictly prohibited.
- **Rationale:** Master Prompt v5–v8 credibility requirement for founders, engineers, and recruiters.

### D-5: Scoped Strict CSP & Security Defenses
- **Decision:** Apply strict `/freebies/*` headers in `build/_headers` (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`). Zero inline `<script>` tags (except `type="application/ld+json"`), zero `innerHTML` sinks, `http:`/`https:`-only URL validation + SSRF IP/DNS/redirect guards (`river/adapters/ssrf.ts`), ReDoS & prototype-pollution guards (`L3`), CSV formula neutralization (`L6`).
- **Rejected Alternative:** `unsafe-inline` scripts or client-side LLM calls.

### D-6: Digital Paradise Visual Direction & Scoped Unslop/Impeccable
- **Decision:** Original in-repo layered SVG/WebP/AVIF Digital Paradise hero art (`assets/freebies/` with `assets/freebies/provenance.md`), natural sky/water gradients limited to the hero, and quiet readable surfaces below governed by Unslop (CC-BY-4.0 attributed in `docs/freebies/audit-tools.md`) and deterministic `impeccable detect`.
- **Rejected Alternative:** Paid image generation APIs (fal/Replicate/OpenAI), unattributed stock scraping, or `impeccable` live/agent-apply modes.

### D-7: Jev 1.13 Remains Advisory Only
- **Decision:** `scripts/judge.cjs` is an optional developer/agent tool. Never import it into `river/` or `src/freebies/`, never block builds on it, and never call `npm run test:jev` in CI or automated verification.

---

## 2. Non-Negotiable Constraints

1. **Zero new paid services or recurring billing.**
2. **Existing portfolio pages (`/`, `/work/`, `/services/`, `/about/`, `/hire/`, `/lab/`, `/work/hvac-ad-crew/`, `/work/va-freelance-hub/`, `/work/techwriter-bot/`, `/work/cyrusalcala/`, `/work/video/`, `/404/`) remain byte-identical** except intentional M6 additions (`/work/ai-freebies-river/`, Work entry, footer link).
3. **Never commit secrets, `.env*`, `.agents/`, `node_modules/`, `test-results/`, or `playwright-report/`.**
4. **Honest shortfall allowed on resource counts** — never pad `content/freebies/resources/` with unverified or low-value links (currently 162 verified resources already curated).
5. **No automatic merge to `main`, no live Cloudflare deploy, and no billing/DNS changes without explicit owner approval.**


## Review-branch refinements

- Checked-in editorial records have no HTTP status and consume no upstream request budget. Actual GitHub fetches remain bounded by registry policy.
- Changed source observations re-enter refinement even when the original candidate sits behind the incremental cursor. Durable publication receipts retain the first-publication time and allow reconciliation after interrupted writes.
- The publication CLI uses either local SQLite or a Wrangler D1 binding. Remote bindings require explicit configuration and a separate flag. The Worker template remains a health entry point, with content refresh performed by an approved external runner.
- Keep the case study on the portfolio’s existing template. The River’s semantic footer offers methodology and source pathways without embedding the portfolio’s inquiry modal. Its methodology page links to the existing contact flow and optional case study.
- The owner approved a static-assets Worker for the first live snapshot because the existing studio uses a newer Pages bundle. The Worker serves the River and case study within four explicit route patterns. It has no ingestion bindings and shares no route with the existing studio. See the [deployment record](DEPLOYMENT_STATUS.md).

## AI Pocket Guide · November 28, 2026

The Pocket Guide is a companion to the existing Prompt Builder. HTML, six printable pages and the offline ZIP derive from one set of original editorial examples. Prompt preparation and private notes stay in the browser. Share URLs contain only the selected example ID. Running a prompt in an outside chat is optional.

## River Field Kit · November 28, 2026

The Field Kit uses separate web app manifests for the collection and its five tools, sharing a versioned service worker scoped to /freebies/toolkit/. It caches only an explicit list of public assets. Single-file HTML editions embed the illustration, scripts and styles. The brief uses suggested categories and editable source-linked lines, the message and study tools use structured input, and AI prompts are optional.

## Public source intelligence and practice files

The original publication rubric and single gateway remain authoritative. The library uses default-visible catalog records and builds an additional ten-factor evidence breakdown from the same snapshot. Its ranked JSON is a separate download, outside the landing page’s network path. Six original fixtures extend six existing kits. Provider comparisons live in the [dated research](../freebies/public-offer-research.md).

The weekly monitor in river/public-intake.ts reads one approved public index with two bounded HTTP requests including robots. A changed robots fingerprint, redirect, unexpected MIME, excessive body, expired authority, partial listing or exhausted budget stops collection. Atomic SQLite reservations enforce cadence after failed or concurrent attempts. Added and missing URLs prompt editorial review. Only the original gateway may publish a qualified record.

## M2–M5 decisions
- Declarative, eval-free rule engine shared by effort modes and collections; tri-state honesty enforced across `not` and `not_contains` so unknown/null never qualifies.
- Alternatives tradeoffs are derived strictly from catalog fields (`deriveTradeoffs`), never authored.
- Ranking weights externalised to `content/freebies/ranking.config.json` and validated with strict finite bounds in both `validate-freebies.cjs` and `river/refine/rank.ts`.
- Low-bandwidth Data-saver mode (`Save-Data` / `2g` auto-detect + persistent user toggle) hides decorative imagery and suppresses background `version.json` polling.
- Static JSON endpoints (`agent-index.json`, `licensing.json`, `catalog.json`, `effort.json`, `quick-wins.json`, `alternatives.json`, `ranking.json`) + `llms.txt` chosen over a live hosted MCP Worker server to protect Cloudflare free-tier compute/DB budgets.
- Two-tier licensing manifest separates third-party upstream licences from the approved licences for River-authored materials (`CC0-1.0` prompts, `CC-BY-4.0` guides, and `MIT` templates).

## Snapshot regeneration

Catalog regeneration uses temporary lake and catalog paths passed to the local River CLI. The weekly intake reservation database stays in the persistent `.river-local/public-intake/` directory.

## River Next · 2026-12-05

The workspace uses the existing static page builder, verified catalog and River styles. A dedicated worker processes selected photos locally. The build can reuse approved social-preview images when the SHA-256 of their complete source SVG matches. [Review ledger](../freebies/river-next/README.md) · [Issue #2](https://github.com/cyalcala/newsite/issues/2)

## River Tools Platform · 2026-12-07 (PR #5, Refs #2)

- **Client-only worker runtime + IndexedDB Canvas:** `src/freebies/tools/public/runtime.mjs` executes jobs in isolated Web Workers with explicit user triggers, timeouts, and cancellation. Canvas (`/freebies/tools/canvas/`) stores local tray items in IndexedDB capped at 512 MiB, with 1-hour expiry on cross-page handoff items. Tool contracts have zero network permission (`connect-src 'self'`).
- **Typed capability contracts & JSON composition algebra:** `engine/core.mjs` validates tool contracts at import time; `engine/compose.mjs` typechecks and executes plain-JSON pipelines (`tool`, `seq`, `each`, `all`, `branch`, `repeat`, `verify`) under a default budget of 400 steps, 512 MiB, and 300 s without `eval`.
- **Fail-closed Passport SHA-256 verification:** `public/passport.mjs` and `public/app.mjs` reject untrusted imports by dropping unknown keys, bounding payload sizes, rejecting prototype-pollution keys, re-verifying SHA-256 file hashes, and skipping unknown tools with a warning.
- **Compass transparent ranking:** `public/compass-score.mjs` computes a weighted mean over `[0, 1]` catalog-evidence factors where `unknown = 0` (missing evidence never inflates score) and must-have filters only remove items.
- **Signal ledger honesty:** `/freebies/signal/` reports freshness, unknown commercial rights, recorded free-terms changes, and withdrawals, and explicitly states the catalog v17 single-snapshot limitation rather than fabricating field-level historical diffs.
- **Opt-in Pocket offline SW & vendored PDF library:** `sw.js` / `offline-cache.json` are opt-in, versioned by build digest, cache only River's own files, and can be removed from `/freebies/tools/`. Client-side PDF operations vendor `pdf-lib` 1.17.1 (MIT) with zero paid runtime dependencies.
- **Core-only Lean 4 formal proofs:** `formal/lean/RiverMath/{Compose,Compass}.lean` prove 13 composition and Compass properties using core Lean 4 only (no Mathlib), verifiable via `formal/check-lean-core.sh`.

## Astra Finalization Refinements · 2026-12-08

- **Synchronous `capabilities.mjs` mirror for Firefox module workers:** `src/freebies/flow/engine/contracts.mjs` imports a synchronous ES module mirror (`capabilities.mjs`) rather than JSON import attributes (rejected by Firefox module workers with `NS_ERROR_CORRUPTED_CONTENT`) or top-level `await fetch` (which introduces a worker `onmessage` registration race). Parity with `/freebies/flow/engine/capabilities.json` is enforced by `tests/unit/flow/photo-engine.test.mjs`.
- **Dynamic Compass landmark stability in Gecko:** `src/freebies/tools/compass.cjs` labels the live filter/results `<section>` with `aria-label="What do you need?"` instead of `aria-labelledby` to prevent a Firefox/Gecko accessibility-tree crash when `#rt-compass-list` re-renders under active assistive tech, preserving the identical `region` accessible name.
- **Zero-CLS hydration & offscreen layout deferral:** Above-the-fold hydrated buttons (`[data-palette]`, `[data-fav]`) reserve layout space with `.rt-js-only { visibility: hidden; }` instead of toggling `hidden`, and `.rt-category` defers offscreen style/layout via `content-visibility: auto; contain-intrinsic-size: auto 420px;`. `/freebies/tools/` and `/freebies/compass/` are added to `lighthouserc.cjs` CI budgets.


## Release candidate · December 12, 2026

Restore Compass URL parameters through form defaults to preserve input entered before the ranking data arrives. Count the UTF-8 JSON envelope, escaped text and Base64 expansion against the shared 64 MiB Passport cap before reading binary payloads. Keep version 1 and explicit file inclusion.


## Candidate v19 Architectural Additions · December 20, 2026

- **Offer Evidence Layer & Dependency Graph (`src/freebies/offers.cjs`, `src/freebies/dependency-map.cjs`, `content/freebies/offers.json`):** Separates structured tri-state scoped claims (`verified / negated / unknown`), conflict suspension, credit-pool bottleneck arithmetic, and offer-to-workflow impact recomputation without weakening `river/shared/eligibility.cjs`.
- **Outcome Search Overlay (`src/freebies/tools/public/outcome-search.mjs`):** Preserves `compass-score.mjs` untouched (protecting existing Lean 4 proofs) while adding deterministic English/Taglish intent parsing, typo tolerance, strict hard-constraint enforcement, `"free forever"` honesty notice, Compare-up-to-3, separate unverified disclosure, and explicit abstention.
- **Partitioned Dossiers & Zero-Auto-Advance Returning Cursor:** Decision-ready dossiers emit per-slug JSON under `/freebies/data/dossiers/<slug>.json` (never fetched on `/freebies/`). `river.js` never auto-advances an existing `river_last_seen_v1` cursor on page load or failed fetch, requiring explicit `"Mark changes seen"` acknowledgement while surfacing Saved Tool Alerts.
- **Accountable Pipeline Ops (`river/ops/*`, `river/adapters/channels.ts`):** Separates `public_change` from `routine_recheck` channels, uses atomic review-queue persistence with optimistic revision concurrency, guards against HTTP 200 login/bot walls and unexplained mass drops, and keeps `.github/workflows/freebies-cadence.yml` in safe `draft_review` mode by default.
- **`_headers` Cache-Control Detach:** Reordered `/freebies/data/*.json` before `/freebies/data/version.json` with `! Cache-Control` in `scripts/build-site.cjs` to eliminate the duplicate `Cache-Control` header observed on live v15.
