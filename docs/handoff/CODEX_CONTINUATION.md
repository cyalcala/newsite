# Codex Continuation Guide — Resuming AI Freebies River

This guide enables Codex Cloud (or any independent coding agent) to resume from branch `feat/freebies-river` using **only the repository**, without prior conversation history, Teamwork state (`.agents/`), or local untracked files.

---

## 0. First-Run Orientation (Do Not Redesign or Repeat Done Work)

1. Read `AGENTS.md`, `docs/handoff/PROJECT_STATE.md`, `docs/handoff/REMAINING_WORK.md`, `docs/handoff/VERIFICATION_STATUS.md`, and `docs/handoff/ARCHITECTURE_DECISIONS.md`.
2. Check git state and confirm baseline checks pass:
   ```sh
   git status -sb
   npm ci --ignore-scripts   # if node_modules is absent
   npm run build && npm run validate && npm run lint:css && npm test
   ```
3. **Already Complete — Do NOT redo:**
   - M1 Foundation (`docs/freebies/schemas/*.schema.json`, `river/shared/eligibility.cjs`, `scripts/build-site.cjs`, `scripts/validate-freebies.cjs`, `.github/workflows/freebies-ci.yml`).
   - M3 Content Catalog (`content/freebies/**`: 27 verified sources, 162 verified resources, 6 kits incl. Filipino Starter Path, 3 tracks, journeys, synonyms, templates).
   - M2a Lake/Adapters/Refinery (`river/adapters/**`, `river/lake/**`, `river/refine/**`, `river/migrations/lake/**`).
   - M4 `/freebies` Frontend & Digital Paradise Art (`src/freebies/**`, `assets/freebies/**`).
   - E2E Suite Structure (`TEST_INFRA.md`, `playwright.config.mjs`, 12 spec files in `tests/e2e/`).

---

## 1. Step-by-Step Execution Order

### Step 1: Fix the 3 Known M5 AI Lab Defects
1. Open `src/freebies/lab/tools/template-validator.js` (`parseQuantifierAt` & `isPotentiallyUnsafeRegex`):
   - Reject sequential ambiguous/unbounded quantifiers at the same level (e.g., `.*.*=.*`, `.*.*.*=.*`, `a*a*a*a*a*b`).
   - Treat variable-count quantifiers (`+`, `*`, `?`, `{m,}`, `{m,n}` with `n > m && n >= 2`) as variable quantifiers on stack frames so nested forms like `((a{1,4}){1,4}){1,4}$`, `(a{1,4})+$`, and `^(a{0,2})*$` are rejected while fixed-count groups like `^(?:[a-z]{2}-){1,3}[0-9]{2}$` stay valid.
2. Open `src/freebies/lab/pages.cjs` (around line 799 in L6 Budget Planner):
   - Add `tabindex="0" role="region" aria-label="Editable budget assumptions table"` to `<div class="lab-table-wrap">`.
3. Add unit regression tests in `tests/unit/lab/template-validator.test.cjs` and `tests/unit/lab/pages-and-csp.test.cjs`.
4. Verify:
   ```sh
   npm run build && npm run validate && npm run lint:css && npm test
   ```

### Step 2: Implement M2b (Publication Gateway, D1 Catalog, CLI, Worker Cron, Ops Docs)
Read `docs/freebies/data-contract.md`, `docs/freebies/threat-model.md`, and `river/lake/repository.ts` first to match exact types and SQLite/D1 conventions:
1. Create `river/migrations/catalog/0001_initial_catalog.sql`:
   - D1-compatible SQLite SQL (single-quoted strings, parenthesized `CASE`, no forbidden pragmas).
   - Tables: `catalog_sources`, `catalog_receipts` (append-only `BEFORE UPDATE`/`BEFORE DELETE` `RAISE(ABORT)` triggers), `catalog_resources` (`BEFORE INSERT`/`BEFORE UPDATE` receipt-required `RAISE(ABORT)` triggers + composite indexes on `(status, updated_at)` and `(status, resource_type, updated_at)`), `catalog_suppressions`, `catalog_meta CHECK(id=1)`, `catalog_snapshot CHECK(id=1)`.
2. Create `river/publish/`:
   - `catalog-db.ts` (dual `node:sqlite` local D1-strict adapter enforcing no explicit `BEGIN`/`COMMIT` and `<=100` bound params + Cloudflare `D1Database` runtime adapter).
   - `migrator.ts`
   - `gateway.ts` (`publishResources()` — single writer, fail-closed authority check before any logging/I/O, `--dry-run`, atomic batch, chunked `uncertain` reconciliation `<=90` params, pause/resume/rollback/LKG).
   - `snapshot-export.ts` (exports `catalog.snapshot.json` + `version.json` only after confirmed commit + schema validation + `river/shared/eligibility.cjs`; supports `--out-dir`; retains LKG on failure).
3. Create `river/cli.ts` matching `package.json` `river:*` scripts (`ingest`, `refine`, `publish`, `state`, `export-snapshot` with `--local`, `--dry-run`, `--json`, `--out-dir`).
4. Create `river/worker/index.ts` and `river/worker/wrangler.toml` (placeholder IDs only, `workers_dev = false`, constant-time secret check, `redirect: 'manual'`, `AbortSignal.timeout`).
5. Create `docs/freebies/runbook.md`, `docs/freebies/budget.md`, and `docs/freebies/setup.md`.
6. Create `tests/contract/river/*.test.mts` and `tests/integration/river/*.test.mts` covering Q1–Q13 failure-injection fixtures, static non-bypass check, `EXPLAIN QUERY PLAN`, and `wrangler d1 --local` execution.
7. Verify `npm test`, `npm run build`, `npm run validate`, and CLI dry-run/temp-dir smoke test. Commit and push.

### Step 3: Execute M6 (Real Snapshot Integration, `/work/ai-freebies-river/`, Sharing & Build)
1. Run the River pipeline over `content/freebies/` into a local lake/catalog DB and export the real `data/freebies/catalog.snapshot.json` and `data/freebies/version.json` (expect `>=100` active resources from the 162 verified records in `content/freebies/resources/`).
2. Add `/work/ai-freebies-river/` via `casePage()` in `src/pages.cjs`, add Work index card and footer entry links in `src/pages.cjs` / `scripts/build-site.cjs` (preserving byte-identity of all untouched portfolio pages).
3. Generate QR closing slide (`qrcode` + `jsqr` round-trip test) and write `docs/freebies/benchmark.md`, `docs/freebies/role-evidence.md`, and `docs/freebies/sharing/`.
4. Run `npm run build && npm run validate && npm test` and commit updated `data/freebies/`, `src/pages.cjs`, `scripts/build-site.cjs`, `docs/freebies/`, and regenerated `build/`.

### Step 4: Execute M7 (E2E Tiers 1–4, Tier-5 Hardening, Quality Wave & PR)
1. Run full E2E suite against the populated `build/`:
   ```sh
   PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npm run test:e2e
   ```
   Fix any issues surfaced across Chromium, Firefox, and WebKit (desktop + mobile) and `@axe-core/playwright`.
2. Write `TEST_READY.md`.
3. Run final audit commands:
   ```sh
   npm audit --omit=dev
   npm run lint:css
   npx impeccable detect src/freebies/ build/freebies/ --json
   npm run lighthouse
   npm run test:jev:offline
   ```
4. Document results in `docs/freebies/evidence/`, `docs/freebies/final-review.md`, and `docs/freebies/NEXT_STEPS.md`.
5. Update `docs/handoff/*.md`, commit cleanly, push `feat/freebies-river`, and open a Pull Request against `main` using `gh pr create` (**stop before merge or live deploy**).
