# Verification Status — Measured Evidence & Known Failures

**Last Measured:** 2026-11-28T06:15Z on branch `feat/freebies-river` (working tree at commit `d2a62cb` + uncommitted M2a, M4, M5, E2E files).

---

## 1. Passing Checks (Measured Directly)

| Check | Exact Command | Result (2026-11-28T06:15Z) | Notes |
|---|---|---|---|
| **Static Site Build** | `npm run build` | **PASS** (exit 0) — Built 43 static pages (`12` portfolio + `/freebies/` routes + `/freebies/lab/` routes + `version.json`, `catalog.json`, `feed.xml`, OG PNGs) | Built against current M1 empty `data/freebies/catalog.snapshot.json` (`0` resources). |
| **Static & Freebies Validation** | `npm run validate` | **PASS** (exit 0) — `validate-site.cjs` + `validate-freebies.cjs` 0 errors | Rewrites `docs/overhaul/qa/static-validation.json` (revert incidental churn before non-M6 commits). |
| **Freebies CSS Lint** | `npm run lint:css` | **PASS** (exit 0) — Stylelint 18.1.0, 0 errors/warnings across `src/freebies/**/*.css` | Scoped strictly to `src/freebies/**/*.css`. |
| **Unit, Contract & Integration Tests** | `npm test` (`node scripts/run-tests.cjs`) | **PASS** — **100 / 100** subtests pass (`0` fail, `0` skip) | Covers `tests/contract/m1-foundation.test.cjs`, `tests/unit/content/*.test.cjs`, `tests/unit/freebies/*.test.cjs`, `tests/unit/lab/*.test.cjs` (incl. tests 1–80), `tests/unit/river/*.test.mts`, `tests/integration/river/lake-adapters-refine.test.mts`. |
| **Jev Offline Tests** | `npm run test:jev:offline` | **PASS** — **8 / 8** pass (`0` fail) | Zero API calls; verifies OpenRouter fail-closed transport. |
| **Playwright Discovery** | `npx playwright test --list` | **PASS** — **774 tests in 12 files** across 6 browser projects (`chromium/firefox/webkit` desktop & mobile) | Confirms test suite parses cleanly with zero syntax errors. |

---

## 2. Known Failures & Open Verification Gaps

### 2.1 M5 AI Lab Iteration 2 Defects (Reproduced by Challengers, Unfixed in Working Tree)
1. **ReDoS bypass via sequential unbounded quantifiers (`L3`):**
   - **File:** `src/freebies/lab/tools/template-validator.js` (`isPotentiallyUnsafeRegex`)
   - **Evidence (`.agents/teamwork/sub_orch_m5_lab_gen2/challenger1_iter2_handoff.md`):**
     - Pattern `.*.*=.*` against `'a'.repeat(1000) + '!'` was NOT blocked (`1063.73 ms`); `'a'.repeat(5000) + '!'` took `186316.929 ms`.
     - Pattern `a*a*a*a*a*b` against `'a'.repeat(40) + '!'` took `234.07 ms`.
2. **ReDoS bypass via variable bounded quantifiers `{m,n}` (`n < 5`) / `?` inside quantified groups (`L3`):**
   - **File:** `src/freebies/lab/tools/template-validator.js` (`parseQuantifierAt` & `isPotentiallyUnsafeRegex`)
   - **Evidence:**
     - `((a{1,4}){1,4}){1,4}$` against `'a'.repeat(22) + '!'` took `21723.86 ms`.
     - `(a{1,4})+$` against `'a'.repeat(26) + '!'` took `5830.69 ms`.
     - `^(a{0,2})*$` against `'a'.repeat(26) + '!'` was NOT blocked (`61.77 ms`).
3. **WCAG 2.1 AA `scrollable-region-focusable` on `L6` empty/reset table:**
   - **File:** `src/freebies/lab/pages.cjs` (`.lab-table-wrap` around line 799)
   - **Evidence (`.agents/teamwork/sub_orch_m5_lab_gen2/challenger2_iter2_handoff.md`):**
     - Clicking `Reset` or deleting all rows on `/freebies/lab/budget-planner/` at `320x720`, `390x844`, and `768x1024` causes `@axe-core/playwright` inside `.lab-shell` to fail with `scrollable-region-focusable` (serious) because `.lab-table-wrap` overflows horizontally without `tabindex="0"`.

### 2.2 Verification Waves Interrupted by Quota (Needs Final Verification / Commit)
- **M3 Iter 2 (`d2a62cb`):** Unit tests pass inside `npm test`; Iter 2 verification wave (checking canonical M5 lab slugs and bidirectional kit/track links) was mid-run when quota exhausted.
- **M2a (`river/`):** 29/29 M2a tests pass inside `npm test`; M2a Verification Wave 2 was mid-run.
- **M4 (`src/freebies/`, `assets/freebies/`):** Iter 2 worker fixed all 8 Iter 1 defects (`build`, `validate`, `lint:css`, `npm test` pass); M4 Iter 2 verification wave was mid-run.
- **E2E-M2:** Cycle 6 surgical fixes completed (`9/9` live smoke pass on Chromium for `ai-lab`/portfolio/CSP); Cycle 6 verification wave + full `npm run test:e2e` against a **populated** catalog (post-M6) has not run yet.

### 2.3 Unrun Final Gates (Blocked Until M2b + M6)
- `npm run test:e2e` full run against populated `build/` (requires M6 real snapshot + `/work/ai-freebies-river/`).
- `npx impeccable detect src/freebies/ build/freebies/ --json`
- `npm run lighthouse` (`@lhci/cli` mobile perf >= 90, a11y >= 95)
- `npm audit --omit=dev` (expected 0 vulns; verify before PR)
- `wrangler d1 migrations apply --local` & `wrangler d1 execute --local` integration test (to be built in M2b)

---

## 3. Exact Reproduction Commands

```sh
# 1. Core build, validation, CSS lint, unit/integration suite
npm run build
npm run validate
npm run lint:css
npm test
npm run test:jev:offline

# 2. Check clean working tree vs incidental static-validation churn
git checkout -- docs/overhaul/qa/static-validation.json

# 3. Run Playwright E2E suite (after M6 populates build/ and adds /work/ai-freebies-river/)
# Note: Use flock if another process may touch build/
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npm run test:e2e

# 4. Run single E2E spec on Chromium during M5/M6 iteration
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npx playwright test tests/e2e/ai-lab.spec.mjs --project=chromium-desktop

# 5. Security & quality audits (M7)
npm audit --omit=dev
npx impeccable detect src/freebies/ build/freebies/ --json
npm run lighthouse
```
