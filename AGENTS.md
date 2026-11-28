# Project workflow

This is a static Node/CommonJS site deployed from `build/` to Cloudflare Pages.
Read README.md before editing. Source templates: `src/pages.cjs`; styling: `src/site.css`;
browser enhancements: `src/site.js`. Build with `npm run build`, then `npm run validate`.
No `.ai/manifest.yaml` is currently present.

## AI Freebies River (`/freebies`) Architecture & Conventions

The `/freebies` subsystem extends the static portfolio on branch `feat/freebies-river` using a static-first, last-known-good snapshot architecture with zero per-visitor DB reads and zero paid runtime dependencies:

1. **Editorial truth (`content/freebies/`)** — verified `sources.registry.json`, `resources/*.json`, `kits/*.json`, `tracks/*.json`, `journeys.json`, `synonyms.json`.
2. **River ingestion & refinement (`river/`)** — Node 22 native TypeScript (`.ts` with `"type": "module"` in `river/package.json`):
   - `river/adapters/` (`curated.ts`, `github.ts`, `ssrf.ts`)
   - `river/lake/` (LibSQL / `node:sqlite` lake DB + migrations in `river/migrations/lake/`)
   - `river/refine/` (canonicalize, identity/dedup, classify/100-pt rubric, quarantine, rank/momentum, replay, revalidate, prompt-injection sanitize)
   - `river/shared/eligibility.cjs` — **single frozen source-of-truth eligibility predicate** (`isPublicEligible(resource, now)`) shared by snapshot export and SSG build.
   - `river/publish/` + `river/cli.ts` + `river/migrations/catalog/` + `river/worker/` (M2b remaining work: single fail-closed publication gateway -> D1/local adapter -> validated `data/freebies/catalog.snapshot.json` + `version.json`).
3. **Static site generation (`src/freebies/**`, `assets/freebies/**`)**:
   - `src/freebies/pages.cjs` wires all `/freebies/**` routes (including `src/freebies/lab/pages.cjs`) into `src/pages.cjs`.
   - `scripts/build-site.cjs` cleans only `build/freebies/` on rebuild and emits static HTML, `river.css`, `river.js`, `lab.css`, `lab.js`, OG PNGs (`sharp`), `/freebies/data/version.json`, `/freebies/data/catalog.json`, `/freebies/feed.xml`, `/freebies/sitemap.xml` integration, and scoped `_headers` CSP (`script-src 'self'`).
   - `scripts/validate-freebies.cjs` is chained into `npm run validate` alongside `scripts/validate-site.cjs`.
4. **Testing & QA (`tests/`)**:
   - `npm test` (`scripts/run-tests.cjs`) runs unit, contract, and integration tests (`tests/unit/**`, `tests/contract/**`, `tests/integration/**`).
   - `npm run lint:css` runs Stylelint scoped to `src/freebies/**/*.css`.
   - `npm run test:e2e` runs opaque-box Playwright + `@axe-core/playwright` (`tests/e2e/**`, `playwright.config.mjs`, `TEST_INFRA.md`).
   - `npm run build && npm run validate && npm run lint:css && npm test` must pass before committing checkpoints.

## Operational Constraints & Handoff Continuity

- **Non-regression:** Existing portfolio pages (`/`, `/work/`, `/services/`, `/about/`, `/hire/`, `/lab/`, `/work/*`, `/404/`) must remain byte-identical except intentional M6 additions (`/work/ai-freebies-river/`, Work page card, footer link).
- **Incidental QA churn:** `npm run validate` rewrites `docs/overhaul/qa/static-validation.json`; revert incidental changes (`git checkout -- docs/overhaul/qa/static-validation.json`) unless intentionally updating overhaul QA.
- **No fabricated data:** Unknown fields must render as `"Unknown"` / `null` (never guessed); never reproduce mockup fake ratings (`★4.9`), `"5m ago"`, `"Hot"`/`"Trending"`, or invented names.
- **Free-tier & security:** Zero paid runtime dependencies, zero secrets in repo/build/prompts, strict SSRF/XSS/ReDoS/prototype-pollution defenses.
- **Continuous Handoff Docs (`docs/handoff/`):** Maintain `PROJECT_STATE.md`, `REMAINING_WORK.md`, `VERIFICATION_STATUS.md`, `ARCHITECTURE_DECISIONS.md`, `CODEX_CONTINUATION.md`, `DEPLOYMENT_STATUS.md`, and `ORIGINAL_REQUIREMENTS.md` after every meaningful milestone or verification change.
- **Canonical Design & Contract Docs:** See `docs/freebies/` (`adr/0001-architecture.md`, `reference-architecture.md`, `data-contract.md`, `threat-model.md`, `source-policy.md`, `design-system.md`, `audit-tools.md`, `ownership.md`, `schemas/*.schema.json`) and `PROJECT.md`.

## Jev 1.13

Use the global Jev skill for meaningful bounded app/website decisions. For this
portfolio, `npm run judge -- --task evaluate --component "Name" --state "Observed properties"`
also exposes the existing project-specific design helpers. See `docs/jev-integration.md`.
Use actual project rules and measured evidence. Codex owns implementation, browser
inspection, and final judgment; Jev is advisory and must not block development.
Keep credentials out of prompts, source, output, and the static browser bundle.
Run `npm run test:jev:offline` after changing the adapter. `npm run test:jev` makes
small billable OpenRouter calls and verifies real authentication. Never import `scripts/judge.cjs`
into `river/` or `src/freebies/`, and never run `npm run test:jev` in CI.
