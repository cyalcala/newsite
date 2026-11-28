# Remaining Work (Prioritized Critical Path)

Tasks are ordered strictly by dependency and production-readiness priority.

---

## P0 — Stabilize, Fix M5 Defects, Verify & Commit Existing Working-Tree Milestones

### P0.1 Fix 3 Concrete M5 AI Lab Defects (Challenger Iter 2 Findings)
- **Why it remains:** M5 Iteration 2 Reviewers 1/2 approved and Auditor returned `CLEAN`, but Challengers 1 & 2 found 2 ReDoS bypasses in `L3` and 1 mobile/tablet axe accessibility failure in `L6`.
- **Exact files:**
  - `src/freebies/lab/tools/template-validator.js` (`parseQuantifierAt` & `isPotentiallyUnsafeRegex`, lines ~203–361)
  - `src/freebies/lab/pages.cjs` (`.lab-table-wrap` in L6 Budget Planner, line ~799)
  - `tests/unit/lab/template-validator.test.cjs` and `tests/unit/lab/pages-and-csp.test.cjs`
- **Known failures & exact fix approach:**
  1. **L3 Sequential unbounded quantifiers ReDoS (`.*.*=.*`, `a*a*a*a*a*b`):** Track consecutive/multi-occurrence ambiguous/unbounded quantifiers (`.*`, `.+`, `\s*`, `[\s\S]*`, or `>=3` sequential variable quantifiers at the same group/top level) and reject them in `isPotentiallyUnsafeRegex()`.
  2. **L3 Bounded variable quantifiers inside quantified groups (`((a{1,4}){1,4}){1,4}$`, `(a{1,4})+$`, `^(a{0,2})*$`):** Distinguish variable-count quantifiers (`+`, `*`, `?`, `{m,}`, `{m,n}` where `n > m && n >= 2`) from fixed-count quantifiers (`{k}`, `{k,k}`), and track `hasVariableQuantifier` across stack frames so any quantified outer group (`+`, `*`, `{m,}`, `{m,n}` with `n > m && n >= 2`) containing an inner variable quantifier is rejected while preserving `^(?:[a-z]{2}-){1,3}[0-9]{2}$`.
  3. **L6 `.lab-table-wrap` `scrollable-region-focusable` on empty/reset table (`320x720`, `390x844`, `768x1024`):** Add `tabindex="0" role="region" aria-label="Editable budget assumptions table"` to `<div class="lab-table-wrap">` in `src/freebies/lab/pages.cjs`.
- **Reproduce & verify:**
  - `npm run build && npm run validate && npm run lint:css && npm test`
  - Playwright + `@axe-core/playwright` check on `/freebies/lab/budget-planner/` after clicking `Reset` at `390x844`.
- **Definition of done:** All ReDoS probes reject in `<5ms`, valid regex fixtures still pass, L6 reset table yields 0 serious/critical axe violations, M5 unit tests include regression cases for all 3 fixes.

### P0.2 Verify & Commit Uncommitted M2a, M4, M5, and E2E Checkpoints
- **Why it remains:** Work from M2a, M4, M5, and E2E exists in the working tree on `feat/freebies-river` and passes `npm test` (`100/100`), `build`, `validate`, and `lint:css`, but has not been committed in clean milestone commits.
- **Affected paths:**
  - M2a: `river/{package.json,adapters/**,lake/**,migrations/lake/**,refine/**,shared/{config,hash,redact,types}.ts}`, `tests/{unit,integration}/river/**`, `tests/fixtures/m2/**`
  - M4: `src/freebies/{assets,data,escape,pages,river.css,river.js,og/**,templates/**}`, `assets/freebies/**`, `tests/unit/freebies/**`, `tests/fixtures/m4/**`
  - M5: `src/freebies/lab/**`, `tests/unit/lab/**`, `tests/fixtures/m5/**`
  - E2E: `TEST_INFRA.md`, `playwright.config.mjs`, `tests/e2e/**`
  - Note: Do NOT commit `build/` until M6/M7 (keep `build/` clean/untracked or deferred per `docs/freebies/ownership.md`, or commit only after M6 real snapshot).
- **Definition of done:** Clean milestone commits pushed to `origin/feat/freebies-river`; `npm run build && npm run validate && npm run lint:css && npm test` green.

---

## P1 — M2b: Publication Gateway, D1 Catalog, CLI, Worker Cron & Ops Docs

- **Dependencies:** M2a committed (`river/lake/`, `river/adapters/`, `river/refine/`).
- **Exact files to create:**
  - `river/migrations/catalog/0001_initial_catalog.sql` — D1-compatible SQL (`catalog_sources`, append-only `catalog_receipts` with `UPDATE`/`DELETE` `RAISE(ABORT)` triggers, `catalog_resources` with `BEFORE INSERT`/`BEFORE UPDATE` receipt-required `RAISE(ABORT)` triggers + composite indexes `(status, updated_at)` and `(status, resource_type, updated_at)`, `catalog_suppressions`, `catalog_meta CHECK(id=1)`, `catalog_snapshot CHECK(id=1)`).
  - `river/publish/catalog-db.ts` — `CatalogDb` adapter supporting local `node:sqlite` (rejecting explicit `BEGIN`/`COMMIT` and enforcing `<=100` bound params per query to mirror D1 limits) AND Cloudflare D1 `D1Database` binding.
  - `river/publish/migrator.ts` — D1 catalog migration runner.
  - `river/publish/gateway.ts` — Single `publishResources()` authority module: fail-closed authority check first, no bypass path, `--dry-run` (zero DB writes), atomic batch inserting receipt + version-guarded upsert/suppression + `catalog_meta` version bump, chunked `uncertain` reconciliation (`<=90` bound params/chunk), pause/resume/rollback/LKG, honest held-supply notices.
  - `river/publish/snapshot-export.ts` — Writes `catalog.snapshot.json` + `version.json` ONLY after confirmed commit, validated against `docs/freebies/schemas/*.schema.json` and filtered via `river/shared/eligibility.cjs` (`--out-dir` support for isolated tests; preserves LKG file on any failure).
  - `river/cli.ts` — CLI wired to `package.json` (`ingest`, `refine`, `publish`, `state`, `export-snapshot`, `--json`, `--dry-run`, `--local`, `--out-dir`).
  - `river/worker/index.ts` & `river/worker/wrangler.toml` — Cron trigger handler (`event.scheduledTime`, `redirect: 'manual'`, `AbortSignal.timeout`, constant-time secret compare, `workers_dev = false`, placeholder IDs ONLY).
  - `docs/freebies/runbook.md` (D7), `docs/freebies/budget.md` (D5), `docs/freebies/setup.md` (D8).
  - `tests/contract/river/*.test.mts` (including static check proving zero direct writes to `catalog_resources` outside `gateway.ts`, schema compliance, eligibility parity).
  - `tests/integration/river/*.test.mts` (Q1–Q13 failure-injection matrix + real `wrangler d1 migrations apply --local` & `wrangler d1 execute --local` + `EXPLAIN QUERY PLAN` index proof + CLI smoke test).
- **Verify:**
  - `npm test` (including new M2b contract & integration tests)
  - `node river/cli.ts ingest --local && node river/cli.ts refine --local && node river/cli.ts publish --local --dry-run`
  - `npx wrangler d1 migrations apply ... --local` verification inside test suite
- **Definition of done:** All Q1–Q14 tests pass, local CLI dry-run and temp-dir export produce schema-valid snapshot, D5/D7/D8 docs complete, committed and pushed.

---

## P2 — M6: Real Pipeline Integration, Case Study (`/work/ai-freebies-river/`) & Sharing Pack

- **Dependencies:** M2b, M3, M4, M5 complete.
- **Exact files & steps:**
  1. Run River pipeline over `content/freebies/**` (`npm run river:ingest && npm run river:refine && npm run river:publish && npm run river:export`) to populate real `data/freebies/catalog.snapshot.json` and `data/freebies/version.json` (`resources.length >= 100`, real `changes[]`, `counts`, `last_success_at`).
  2. Update `src/pages.cjs` & `scripts/build-site.cjs`:
     - Add `/work/ai-freebies-river/` case study via `casePage()` covering architecture, evidence/provenance, role-to-evidence matrix (`N4`), honest operational metrics, and closing QR slide (`N5` generated with `qrcode`, decoded in test with `jsqr`).
     - Add `/work/` card and shared footer entry link to `/freebies/` and `/work/ai-freebies-river/` without breaking existing portfolio pages (`Q17`).
  3. Create M6 documentation: `docs/freebies/benchmark.md`, `docs/freebies/role-evidence.md`, `docs/freebies/sharing/`.
  4. Rebuild (`npm run build`), validate (`npm run validate`), test (`npm test`), and commit real `data/freebies/**`, `src/pages.cjs`, `scripts/build-site.cjs`, `docs/freebies/**`, and regenerated `build/**`.
- **Definition of done:** Populated `/freebies/` & `/work/ai-freebies-river/` built cleanly; `build/freebies/data/catalog.json` has `>=100` verified resources; QR round-trip test passes; existing portfolio pages match `Q17` non-regression rules.

---

## P3 — M7: Full E2E Gate (Tiers 1–4), Tier-5 Hardening, Quality Wave & PR

- **Dependencies:** M6 complete (`build/` populated).
- **Exact steps:**
  1. Run full Playwright suite across all projects (`npm run test:e2e`, wrapped in `flock /tmp/newsite-build.lock` if concurrent). Note: `tests/e2e/case-study-regression.spec.mjs` and populated-catalog tests in `tests/e2e/*.spec.mjs` require M6 `/work/ai-freebies-river/` and populated `catalog.json`. Fix any real bugs exposed.
  2. Write `TEST_READY.md` after 100% E2E pass.
  3. Run Tier-5 adversarial checks + QA audits:
     - `npx impeccable detect src/freebies/ build/freebies/ --json`
     - `npm run lighthouse` (mobile perf >= 90, a11y >= 95)
     - `npm audit --omit=dev` (0 vulnerabilities)
     - `npm run build && npm run validate && npm run lint:css && npm test`
  4. Produce `docs/freebies/evidence/`, `docs/freebies/final-review.md`, `docs/freebies/NEXT_STEPS.md`.
  5. Push `feat/freebies-river` and open a reviewable Pull Request to `main` via `gh pr create` (**do NOT merge or deploy live without owner approval**).
- **Definition of done:** 100% E2E pass across all configured browsers/viewports, 0 serious/critical axe violations, Lighthouse targets met, clean `git status`, PR open on GitHub.
