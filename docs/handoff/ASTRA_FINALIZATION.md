# Astra Finalization — River Next & River Tools (`feat/river-next`, PR #5, Refs #2)

## Release candidate update

December 12, 2026. The previous tables below describe the December 8 checkpoint. The authoritative browser, Lighthouse, audit and theorem results for the merge candidate are attached to [PR #5](https://github.com/cyalcala/newsite/pull/5/checks). PR #3 is its ancestor. The owner authorized a single merge of #5 into main after verification. Production and unattended publication require a separate decision.

- The Firefox accessibility crash was reproduced in the Gecko accessibility tree while axe examined the Compass section labelled by its child heading. Using the same accessible name directly on the section fixed both Firefox projects. All axe assertions remain in place. A separate delayed-data check demonstrated a lost filter selection. Compass now preserves an early selection while restoring query defaults.
- Passport checks the UTF-8 length of the serialized export including file encoding before reading any binary data. An exact-limit export succeeds. A one-byte-over batch fails before reading its first binary payload.
- The previous hosted run skipped the optional independent PDF test. The checker now detects Poppler via pdfinfo -v. CI ensures a checker is available. The local candidate passed 522/522 tests with zero skips, 8/8 offline Jev checks, lint, the 612-page build and validation of ten schemas with 277 active resources. Independent PDF parsing covered eight generated files. Desktop and mobile Firefox passed all eight focused Compass and Passport cases without a retry.
- TLC reproduced 917 safety states, 438 liveness states and the expected negative control. The 50 Lean declarations and their proofs are unchanged. The prior [Lean job](https://github.com/cyalcala/newsite/actions/runs/47978612858/job/147182160569) checked all 50. The final hosted run also checks each theorem and its axioms.
- The remaining backlog includes testing on physical budget phones and retaining historical snapshots for per-field Signal differences. To roll back a merge commit, create a review branch from main, run git revert -m 1 with the merge SHA, rebuild and run the release gates before merging the revert.


Date: **2026-12-08**  
Branch: `feat/river-next` (targets `main` directly; includes all PR #3 commits on top of `34af74d`, River Tools commits `bf675bd`..`87df8ce`, plus Astra reconciliation fixes, browser coverage, performance optimizations, and formal verification)  
PR: Draft [PR #5](https://github.com/cyalcala/newsite/pull/5) (`Refs #2`, base: `main`)

---

## 1. Scope & Summary of Finalized Platform

Scope is frozen at **233 local tools**, **14 executable workflows**, and **277 verified catalog resources** (catalog v17), covering River Flow, Canvas, Passport, Compass, Signal, and Pocket under `/freebies/` while preserving every protected portfolio route and the entire River Digital Paradise illustrated universe:

- **Engine & Contracts (`src/freebies/tools/engine/`):**
  - `core.mjs` & `compose.mjs`: typed capability contracts (`none`, `text`, `file`, `image`, `pdf`, `audio`, covariant `T[]`), plain-JSON composition algebra (`tool`, `seq`, `each`, `all`, `branch`, `repeat`, `verify`) with default budgets (400 steps, 512 MiB, 300 s), and **233 local tools** generated from contract modules (`ops/*.mjs`), plus `/freebies/tools/manifest.json` for agents.
- **UI & Workbenches (`src/freebies/tools/public/`, `/freebies/tools/`):**
  - `/freebies/tools/`: start box (file-signature & paste detection), filterable tool index, command palette, and opt-in **Pocket** offline service worker (`sw.js`, `offline-cache.json`).
  - `/freebies/tools/<slug>/`: generated workbench page per tool.
  - `/freebies/tools/workflows/`: **14 executable workflows** and a type-checked workflow builder.
  - `/freebies/tools/canvas/`: **Canvas** IndexedDB local tray (512 MiB cap, 1-hour cross-page handoff expiry) and **Passport** export/import (`passport.mjs`, `app.mjs`) with fail-closed SHA-256 verification, bounded payload sizes, prototype-key rejection, and unknown-tool warnings.
  - `/freebies/flow/`: PR #3 photo-submission workflow (unchanged behavior; Firefox module-worker compatibility fixed).
- **Discovery & Transparency (`/freebies/compass/`, `/freebies/signal/`):**
  - **Compass** (`compass-score.mjs`, `/freebies/data/compass.json`): transparent weighted ranking of the 277-resource v17 catalog where `unknown = 0` so missing evidence never inflates score.
  - **Signal** (`/freebies/signal/`, `/freebies/data/signal.json`): verification freshness, unknown commercial rights, free-terms tracking, and withdrawals, explicitly stating the v17 single-snapshot limitation on field-level historical diffs.

---

## 2. Astra Audit Findings & Root-Cause Fixes Applied

1. **Firefox Compass accessibility crash (RESOLVED):**
   - *Root cause:* On `/freebies/compass/`, `<section class="rt-paper" aria-labelledby="rt-compass-ask">` crashed Firefox's Gecko content process (`frame.evaluate: Page crashed`) whenever live filter updates mutated `#rt-compass-list` while assistive tech / Playwright `getByLabel` + Axe ran.
   - *Fix:* Switched the dynamic section attribute in `src/freebies/tools/compass.cjs` to `aria-label="What do you need?"` (keeping `<h2 id="rt-compass-ask">What do you need?</h2>` and preserving the exact same `region` landmark accessible name with 0 Axe violations and zero crashes on Firefox desktop + mobile).
2. **Firefox `/freebies/flow/` module worker failure (RESOLVED):**
   - *Root cause:* `src/freebies/flow/engine/contracts.mjs` used `import manifest from './capabilities.json' with { type: 'json' }`, which Firefox module workers reject with `NS_ERROR_CORRUPTED_CONTENT` (`The local worker could not start`).
   - *Fix:* Added synchronous ES module mirror `src/freebies/flow/engine/capabilities.mjs` imported by `contracts.mjs`, automatically cached in `build/freebies/flow/offline-cache.json`, with a drift-guard unit test in `tests/unit/flow/photo-engine.test.mjs` asserting deep equality with published `capabilities.json`. All 38 active `river-flow.spec.mjs` tests now pass across all 6 browsers.
3. **Early file-selection hydration races on mobile/WebKit (RESOLVED):**
   - *Root cause:* Selecting a file on `#rt-input-file` or `#rt-pass-import` before `app.mjs` finished async manifest/init binding dropped the file on slow devices / WebKit mobile.
   - *Fix:* Flushed already-selected `files` on bind in `initToolPage()` and `initPassport()` (`src/freebies/tools/public/app.mjs`).
4. **Expanded opaque-box E2E coverage for browser-only runtimes & fail-closed security:**
   - Added 3 tests to `tests/e2e/river-tools.spec.mjs` covering `window-audio` (`audio-file-info` decoding synthetic PCM WAV in real browser WebAudio with zero upload), `worker-canvas` (`crop-image-to-aspect-ratio` verified by `sharp` for exact 900×900 dimensions and EXIF stripping), malformed-image error recovery, and fail-closed Passport import rejecting tampered SHA-256 files while importing verified files.
5. **Mobile Lighthouse CLS & TBT optimization (RESOLVED):**
   - Replaced `hidden` toggles on above-the-fold hydrated buttons (`[data-palette]`, `[data-fav]`) with space-reserving `.rt-js-only { visibility: hidden; }` (`page.cjs`, `tools.css`, `app.mjs`), reducing CLS from `0.0464` → `0.0001` on `/freebies/tools/`, `0.0669` → `0.0001` on `/freebies/tools/resize-image/`, and `0.0866` → `0.0370` on `/freebies/tools/canvas/`.
   - Added `content-visibility: auto; contain-intrinsic-size: auto 420px;` to `.rt-category` (`tools.css`), cutting `/freebies/tools/` mobile TBT from `356 ms` → `96 ms` and lifting mobile Lighthouse performance from `0.90` → `0.98`.
   - Added `/freebies/tools/` and `/freebies/compass/` to `lighthouserc.cjs` so CI permanently guards the new surfaces.
6. **Static security & secret audit (CLEAN):**
   - `npm audit --omit=dev`: **0 vulnerabilities** (`pdf-lib@1.17.1` MIT vendored for client PDF ops has 0 advisories; 8 dev-only advisories belong solely to pre-existing `@lhci/cli` and `wrangler` transitive devDependencies, not shipped to `build/`).
   - Sink scan across `src/freebies/tools/` and `src/freebies/flow/`: zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, or `judge.cjs` imports; all dynamic `RegExp` patterns escape user input with `escapeRe()`; zero secrets in `src/`, `river/`, `scripts/`, `docs/`, `tests/`, or `build/`.

---

## 3. Full Reconciled Verification Matrix

| Check | Exact Command | Status | Observed Result |
| --- | --- | --- | --- |
| Build & static validation | `npm run build && npm run validate && git checkout -- docs/overhaul/qa/static-validation.json` | `PASS` | 612 static pages; `ok: true`, `schemasChecked: 10`, `activeResources: 277`, `reviewOverdue: []`, `issues: []`; incidental QA file reverted |
| Production dependency audit | `npm audit --omit=dev` | `PASS` | `found 0 vulnerabilities` |
| CSS lint | `npm run lint:css` | `PASS` | 0 violations (`stylelint "src/freebies/**/*.css" --allow-empty-input`) |
| Unit, contract & integration tests (incl. `qpdf`/`pdfinfo`) | `npm test` | `PASS` | **521 passed, 0 failed, 0 skipped** (includes independent `qpdf`/`pdfinfo` PDF validation and `capabilities.mjs === capabilities.json` parity test) |
| Jev offline regression tests | `npm run test:jev:offline` | `PASS` | **8/8 passed** (zero live API calls) |
| Protected baseline & visual preservation | `node --test tests/unit/freebies/visual-preservation.test.cjs` | `PASS` | **2/2 passed**; 218/218 assets SHA-256 exact; 374/375 routes SHA-256 exact + `/freebies/` exact modulo 2 additive River Flow links |
| Lean 4.36.0 core-only proofs | `LEAN=~/.local/lean/lean-4.36.0-linux/bin/lean formal/check-lean-core.sh` | `PASS` | **13/13** core-only theorems checked (`Compose.lean` 9, `Compass.lean` 4) |
| Lean 4.36.0 + Mathlib full proof suite | `RIVER_MATHLIB_PROJECT=/tmp/river-mathlib bash formal/check-lean.sh` (Mathlib `fc4f59e5...` official cache) | `PASS` | **50/50 theorems checked** (`Compass` 4, `Compose` 9, `Discovery` 6, `Eligibility` 17, `Rank` 14), zero `sorry`/`admit`, standard axioms only |
| TLA+ / TLC model checking | `bash formal/check-tla.sh` (TLC `tla2tools.jar` v1.8.0) | `PASS` | `MC_RiverPublish.cfg`: 917 distinct states (0 errors); `MC_RiverPublish_Live.cfg`: 438 distinct states (0 errors); `MC_RiverPublish_NoTrigger.cfg`: expected `NoResurrection` counterexample reproduced |
| Playwright E2E — Chromium (desktop + mobile) | `npx playwright test --project=chromium-desktop --project=chromium-mobile --workers=2 --retries=0` | `PASS` | **317 passed, 1 skipped** (desktop-only `Ctrl+K` on mobile), **0 failed** across all 18 specs |
| Playwright E2E — Firefox (desktop + mobile) | `npx playwright test --project=firefox-desktop --project=firefox-mobile --workers=2 --retries=0` | `PASS` | **312 passed, 6 skipped** (Chromium-only SW + mobile keyboard), **0 failed** across all 18 specs |
| Playwright E2E — WebKit (desktop) | `npx playwright test --project=webkit-desktop --workers=2 --retries=0` | `PASS` | **156 passed, 3 skipped** (Chromium-only SW), **0 failed** across all 18 specs |
| Playwright E2E — WebKit (mobile) | `npx playwright test --project=webkit-mobile --workers=2 --retries=0` | `PASS` | **155 passed, 4 skipped** (Chromium-only SW + mobile keyboard), **0 failed** across all 18 specs |
| Mobile Lighthouse CI budgets (10 routes × 3 runs) | `npm run lighthouse` (`lighthouserc.cjs`, `STATIC_COMPRESS=1`) | `PASS` | **30/30 runs, 0 assertion failures**; all 10 routes Perf `0.96–1.00`, A11y `1.00`, BP `1.00`, SEO `1.00`, LCP `914–2429 ms`, CLS `0–0.0768` |
| Additional River Tools Lighthouse spot-check | `lhci autorun` on `/freebies/tools/resize-image/`, `/freebies/tools/workflows/`, `/freebies/tools/canvas/`, `/freebies/signal/` | `PASS` | All 4 routes Perf `0.99–1.00`, A11y `1.00`, BP `1.00`, SEO `1.00`, LCP `914–921 ms`, CLS `0.0001–0.0680` |
| Jev live OpenRouter test | `npm run test:jev` | `NOT RUN` | Prohibited by zero-paid-runtime / no-billable-calls constraint |
| Field Core Web Vitals & physical budget Android testing | Real visitor telemetry / physical handset | `NOT RUN` | Requires post-approval live deployment and physical device access (lab proxies only in this environment) |
| Production deployment & unattended publication | Cloudflare Pages / scoped Worker deploy | `NOT RUN` | Explicitly gated on separate owner review and approval |

### Mobile Lighthouse Median Results (`npm run lighthouse`, 10 routes × 3 runs, Brotli)

| Route | Perf | A11y | BP | SEO | LCP | TBT | CLS | Transfer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/freebies/` | 0.98 | 1.00 | 1.00 | 1.00 | 2204 ms | 71 ms | 0.0089 | 207,512 B |
| `/freebies/catalog/` | 0.97 | 1.00 | 1.00 | 1.00 | 2036 ms | 129 ms | 0 | 129,064 B |
| `/freebies/compass/` | 0.96 | 1.00 | 1.00 | 1.00 | 923 ms | 221 ms | 0.0001 | 272,551 B |
| `/freebies/flow/` | 0.99 | 1.00 | 1.00 | 1.00 | 2135 ms | 21 ms | 0.0005 | 204,135 B |
| `/freebies/kits/filipino-starter-path/` | 1.00 | 1.00 | 1.00 | 1.00 | 914 ms | 17 ms | 0.0144 | 203,922 B |
| `/freebies/lab/` | 0.99 | 1.00 | 1.00 | 1.00 | 962 ms | 10 ms | 0.0768 | 189,552 B |
| `/freebies/library/` | 0.98 | 1.00 | 1.00 | 1.00 | 2429 ms | 28 ms | 0.0001 | 240,067 B |
| `/freebies/r/elements-of-ai/` | 0.99 | 1.00 | 1.00 | 1.00 | 1957 ms | 29 ms | 0.0004 | 167,943 B |
| `/freebies/tools/` | 0.98 | 1.00 | 1.00 | 1.00 | 2271 ms | 96 ms | 0.0001 | 248,735 B |
| `/work/ai-freebies-river/` | 1.00 | 1.00 | 1.00 | 1.00 | 920 ms | 12 ms | 0.0006 | 230,366 B |

---

## 4. Known Limitations, Licenses & Rollback

- **Stated limitations (honest, non-blocking for PR #5):**
  - `/freebies/signal/` compares snapshots attached to change-log entries; catalog v17 stores current resource copies across entries, so field-level historical diffs are 0 until per-version snapshot archiving is added to the publication gateway.
  - Long-term expansion targets from Issue #2 (600+ native tools, 2,000+ resources, 500+ prompts, 300+ templates, 100+ workflows) remain roadmap targets; this PR ships 233 verified local tools, 14 workflows, and 277 verified catalog resources.
  - 10 of 12 `worker-canvas` tools and 2 of 3 `window-audio` tools are contract-verified, while representative end-to-end browser tests verify `image.resize`, `image.crop-aspect`, `image.to-pdf` (via workflow), `pdf.merge`, and `audio.info` across Chromium, Firefox, and WebKit.
- **Dependencies & licenses:** Only added devDependency is `pdf-lib@1.17.1` (MIT, vendored to `build/freebies/tools/engine/vendor/pdf-lib.mjs` with `LICENSE.md`). Design council references are read-only advisory summaries (MIT × 5, Apache-2.0 × 2; pinned in `docs/freebies/river-next/design-council.md`). Zero paid runtime dependencies.
- **Rollback:** Before merge, close Draft PR #5 (and Draft PR #3). After merge, revert the merge commit on `main`, run `npm run build && npm run validate`, and redeploy the prior approved Worker/Pages version (recorded in `docs/handoff/DEPLOYMENT_STATUS.md`).

---

## 5. Remaining Owner-Gated Actions

1. **Owner review & GitHub Actions confirmation:** Review Draft PR #5 (`feat/river-next` → `main`), updated screenshots in `docs/freebies/river-next/screenshots/`, and green CI jobs on PR #5 (`verify`, `browser` × 3, `lighthouse`, `lean`).
2. **Merge PR #5** (and close superseded Draft PR #3) once satisfied.
3. **Production deploy:** Run the owner-approved release procedure (`docs/freebies/setup.md`) only after explicit approval; unattended cron publication remains disabled.
