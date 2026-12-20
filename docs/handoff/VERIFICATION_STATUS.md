# Verification status

These checks ran locally on November 28, 2026 with Node 22.23.5.

| Gate | Evidence |
| --- | --- |
| Build and static validation | 206 pages, 162 active resources, zero validation errors. |
| CSS lint | Passed. |
| Unit, contract and integration | 110 passed, zero skipped. |
| Jev | Eight offline checks passed, zero API calls. |
| TypeScript | River source passed TypeScript 5.9.3 with Node 22 types, without emitting files. |
| npm audits | Production and full trees report zero known advisories after the Wrangler update. |
| Catalog | Version 1 with 162 active entries on Node SQLite and Wrangler’s D1 binding. Two incremental repeats produced zero duplicate publications. |
| QR | The actual slide decodes to the canonical River URL at 1600 and 640 px. |
| Browser | 774/774 passed across Chromium, Firefox and WebKit desktop and mobile. A later targeted rerun passed 48/48 after the hosted-run fixes. |
| Hosted CI | All 774 Playwright cases passed in the final hosted run at `65629fa`. [GitHub Actions](https://github.com/cyalcala/newsite/actions/runs/46128716343). |
| Lighthouse | Six simulated mobile routes passed performance, accessibility and CLS thresholds. Catalog heading recheck scored 100 for accessibility. |
| Impeccable | 789 warnings and 169 advisories with exit 2. Four skipped headings resolved. [Rule counts and interpretation](../freebies/final-review.md). |
| Local provider preview | Wrangler Pages served the home, catalog endpoints, feed, QR asset and case study, and returned 404 for an unknown River route. |
| Production | The scoped Worker bundle passed local Chromium smoke at 1360 and 390 px. On the public domain, 22 endpoints returned 200 and the negative route returned the expected 404. Catalog size, cache/security headers, canonical redirect, QR bytes and two preserved studio assets were verified. Remote ingestion usage remains unmeasured. [Deployment record](DEPLOYMENT_STATUS.md). |

Evidence and reproducible instructions are in [the browser setup](../../TEST_READY.md), [the benchmark](../freebies/benchmark.md), [the sharing pack](../freebies/sharing/README.md), and [the audit summary](../freebies/final-review.md).

The later homepage layout revision passed 24 final affected tests across six browser profiles and a separate contrast recheck on the homepage. All three Lighthouse mobile runs scored 90 for performance and 100 for accessibility. The [release review](../freebies/final-review.md#reference-aligned-homepage-revision) distinguishes those results from the initial site audit.

## AI Pocket Guide · November 28, 2026

The 207-page build, static validation, CSS lint and all 110 repository tests passed. Local Playwright checks exercised all six cards and personalized prompt preparation at 360 and 1280 pixels in Chromium, Firefox and WebKit. Fragment links reopened the selected example. The six profiles had no horizontal overflow or page exceptions, and Axe reported zero WCAG A/AA findings on the sampled comparison view. Chromium also opened the extracted HTML offline and prepared a prompt. With JavaScript disabled the six examples remained readable.

The tagged PDF contains six pages. Text extraction found an example, a check and a follow-up on each page. The ZIP passed its integrity check. [Phone capture](../freebies/evidence/pocket-guide-mobile.webp) · [Desktop capture](../freebies/evidence/pocket-guide-desktop.webp). These are browser and file checks. The owner subsequently approved publication. Public HTTPS checks matched the approved guide, downloads and browser assets byte for byte. Feedback from actual visitors remains open.

## River Field Kit · November 28, 2026

The 213-page build, site and catalog validation, scoped stylesheet lint and 110 repository tests passed. Homepage and navigation checks passed on six desktop/mobile browser profiles. On the final build, 14 Field Kit browser scenarios passed. Four engine-specific offline lifecycle scenarios were skipped outside Chromium; editing and downloads ran in Chromium, Firefox and WebKit. An earlier WebKit poster export reported an image load error during overlapping builds; the final stable build passed the poster export in both WebKit profiles.

All six app entry pages passed Chrome installability checks and the sampled Axe WCAG A/AA checks. Chromium installed and launched the collection in a temporary desktop profile. All six downloaded HTML editions opened and exported on a disconnected browser without making network requests. Custom photo selection, app identities, attachment filenames, a 1080-pixel PNG, source citations and quote break-even arithmetic were checked. [Desktop](../freebies/evidence/field-kit-desktop.webp) · [Mobile](../freebies/evidence/field-kit-mobile.webp).

Production verification confirmed six separate native Chromium installations/launches from the public domain and a successful offline reload and calculation. Physical mobile home-screen installation remains untested.

## Public resource library

The [library verification record](../freebies/library-verification.md) covers 85 new publications, parity of all 162 prior records, the second no-change publish, six downloadable practice assets, the live two-request discovery check and ten-factor assessment output. See the dated record for browser, performance and live release outcomes.

All 794 applicable Playwright cases passed across the initial run and six unchanged single-worker reruns. The four Chromium-only service-worker skips are recorded individually in the test definition. The final v3 snapshot passed 30 additional cross-browser checks, all 117 repository tests and both static validators. Seven routes met the configured three-run Lighthouse gates, with median accessibility of 100 on each route. Production verification covered 30 paths and the bare-URL redirect. The fresh n8n installation successfully imported and ran the original example. Its [execution rows](../freebies/evidence/library-n8n.json) match the expected outcomes.

The hosted Firefox polling test exposed a response-disposal race in the simulation during teardown. The corrected test waits for the real response body and checks both version markers. The targeted 18-case repetition and all 117 repository tests passed. See the [library verification](../freebies/library-verification.md).

## M1 source ingestion · 29 November 2026

Node 22.23.5. `npm run build` built 311 pages. `npm run validate` and `npm run lint:css` passed. `npm test` passed 117 of 117 before the new test file and 124 of 124 with its seven checks. Static validation covers 259 active resources. Catalog v7 was produced with `river:ingest`, `river:refine`, `river:publish` (three runs because one run publishes at most 250) and `river:export` on a fresh local lake seeded at catalog version 3. Browser, Lighthouse and hosted CI runs were not repeated for this change.

## M1 review fixes · 29 November 2026

`npm run build` (311 pages), `npm run validate` (ok), `npm run lint:css` and `npm test` (125 of 125, including a new boilerplate-duplication test that fails when the ComfyUI hardware text is restored to two or more unrelated records) passed. Snapshot regenerated with `scripts/regenerate-snapshot.cjs HEAD`: 0 records added, 9 updated, catalog_version 7. commercial_use counts: allowed 124, restricted 17, noncommercial_only 24, unknown 94.

## M1 review round 3 · 29 November 2026

`npm run build && npm run validate && npm run lint:css && npm test` passed (130 tests, 0 fail) after the licence-cap fix, snapshot regeneration (`node scripts/regenerate-snapshot.cjs`), 30 commercial_use downgrades, 85 summary rewrites and 4 reclassifications. New tests in `tests/unit/content/m1-primary-sources.test.cjs`.

## M2 verification (2026-11-29)
`npm run build` -> 348 static pages; `npm run validate` -> ok, 10 schemas, 0 issues; `npm run lint:css` clean; `npm test` -> 156 pass / 0 fail.

## M2 Challenger fixes, M3–M5, Snapshot v11 & full Chromium E2E verification (2026-11-29)
Verified on Node `22.23.5` against the final build (`357` static pages, Snapshot `v11`, `262` active resources across `10` schemas):
- `node scripts/regenerate-snapshot.cjs` -> ingested 3 verified Requirement 6 primary sources (`fullstack-deep-learning`, `openai-developers`, `n8n-self-hosted-ai-starter-kit`), preserved prior history, published Snapshot `v11` (`262` active resources).
- `npm run build` -> `357` static pages, exit `0`.
- `npm run validate` -> `{ "ok": true, "schemasChecked": 10, "activeResources": 262, "issues": [] }`.
- `npm run lint:css` -> Stylelint clean (`0` errors, `0` warnings).
- `npm test` -> `164` passed, `0` failed, `0` skipped (covers M1–M4, `m2.test.cjs`, `rank-config.test.mts`, `m3.test.cjs`, `m4.test.cjs`, `content-validation.test.cjs`, River pipeline/SSRF/gateway/intake tests; verified on `detail.cjs` final build).
- `npm run test:jev:offline` -> `8` passed, `0` failed (zero live OpenRouter calls).
- Portfolio non-regression: `git diff --stat main` confirms `build/index.html`, `build/services/index.html`, `build/about/index.html`, `build/hire/index.html`, `build/404.html` differ only by the intentional 1-line M6 footer link (`site.css`, `site.js`, `build/lab/index.html` unchanged).
- Playwright + `@axe-core/playwright` using system `/usr/bin/google-chrome` (`158.0.8127.36`) across ALL `15` `tests/e2e/*.spec.mjs` specs (`chromium-desktop` `1280x800` & `chromium-mobile` `390x844`, `--workers=1`) on the final build:
  - `tests/e2e/{ai-lab,bookmarks-share,case-study-regression,catalog-search,field-kit,freshness-feeds,home-nav,journeys,kits-tracks,library,m2-m4-discovery,resource-detail,security-a11y-mobile,tier3-pairwise}.spec.mjs` -> `259/259` passed (`0` failures).
  - `tests/e2e/tier4-scenarios.spec.mjs` -> `24/24` passed (`0` failures).
  - Total final-build Chromium E2E: **`283/283` passed**.
- Not run locally: Firefox/WebKit Playwright projects (`~/.cache/ms-playwright` not installed in VM), `tsc` typecheck (`typescript` not installed locally), and Lighthouse CI.
## Dedicated environment continuation · catalog v13

- Node 22.23.5 built 357 pages. Static validation, Stylelint, 164 repository tests, eight offline Jev tests, and TypeScript 5.9.3 `--noEmit` against the River source passed.
- The v11 baseline passed all 272 cases collected for the two Chromium projects across 15 specs with packaged Chromium 158. All 32 affected discovery and catalog-freshness cases passed on v13. Playwright collects 816 cases across all six projects. The proxy denied access to Playwright's browser CDN, leaving Firefox and WebKit for an authorized runner.
- The v13 snapshot preserves 262 active resources, all existing history rows, and all 260 unedited records byte for byte. A separate regeneration test preserved the SHA-256 of a seeded weekly intake database.
- The local D1 emulator published all 262 resources across two batches and reported zero writes on the next publish. The scoped Worker dry run packaged 860 files. Local Wrangler served the new resource pages, the case study, the version and discovery endpoints, and the expected redirect and 404. Wrangler reported no Cloudflare authentication in this environment.
- Lighthouse CI passed performance, accessibility and layout-shift assertions on all six configured routes (18 runs). Median performance ranged from 93 to 99, median accessibility was 100 on each route, and median layout shift stayed at or below 0.076.

## Catalog v15 local and live verification · 29 November

164 repository checks, eight offline Jev checks, River TypeScript, static validation, CSS lint and 24 focused six-profile browser checks passed. All eight routes met the Lighthouse gates. Local D1 published 262 entries and repeated with zero writes. The scoped release matched 30 packaged public endpoints and independently checked the studio HTML, canonical redirect and River 404. [Evidence and verification boundaries](../freebies/antigravity-continuation.md).

## Direct resource access redesign

The final one-tap, keyboard filter and query-return journeys passed on six browser profiles. The search test used a known catalog entry and asserted that the primary publisher link appeared in the viewport. Manual capture inspection also covered 320 × 568, 390 × 844 and 1280 × 800. The production-like mobile performance and accessibility gates passed. See [direct access review](../freebies/direct-access-review.md).

## Catalog history navigation test

The [full browser run at `732fdb5`](https://github.com/cyalcala/newsite/actions/runs/46251972190) reported 823 passed, four skipped and one failure. Firefox mobile reported an aborted Bricolage Grotesque font request in the catalog search, filter and Back navigation case after its URL, search and scroll assertions had passed. The test now waits for the detail document and its fonts before going back and retains its strict console assertion. Local Node 22 checks passed, including build, static validation, CSS lint, 164 repository tests, eight offline Jev tests, and five repetitions each on desktop and mobile Chromium. The local proxy blocked the Playwright Firefox download. See [PR checks](https://github.com/cyalcala/newsite/pull/1/checks) for the full browser matrix on the fix.

The [first follow-up run](https://github.com/cyalcala/newsite/actions/runs/47237459704) failed with a generic job exit code. Its failing test was unavailable from the accessible check metadata. Playwright now emits GitHub annotations alongside the console and HTML reports so test failures can be read directly on the check.

The [annotated follow-up](https://github.com/cyalcala/newsite/actions/runs/47240209012) exceeded the 25-minute job limit. Pull requests and manual runs now verify Chromium, Firefox and WebKit in separate parallel jobs, with both desktop and mobile projects in each job. The build and repository verification job remains a separate check.

## Public discovery connectivity

The [manual discovery check](../freebies/setup.md#check-discovery-connectivity-on-github-actions) exercises River's HTTPS client from the hosted runner against GitHub public metadata and the McStumble robots endpoint. It checks source policy and response status and type, without opening local or remote databases. Save the run link when reviewing provider readiness. A passing result does not verify the scheduled index fetch or the isolated database rehearsal.


## Mathematics-first hardening (2026-12-04)

The RIVER-MATH-01..10 register, traceability matrix, Lean and TLA+ commands, LCP evidence and zero-cost audit are in [MATH_HANDOFF](../freebies/MATH_HANDOFF.md). The Lean suite has 37 machine-checked theorems. TLC checks the publication model, and its no-trigger model is a deliberate counterexample. `npm test` runs 220 tests. Production LCP in simulated mobile is 1.55–1.87 s.

## River Next · 2026-12-05

The River Next review records its baseline, original artwork hashes, comparative browser tasks and current gate outcomes in the linked evidence. Prior audits describe their own checkpoints. [Review ledger](../freebies/river-next/README.md) · [Issue #2](https://github.com/cyalcala/newsite/issues/2)

## River Tools & Finalization Gate · 2026-12-07

Verified on `feat/river-next` (PR #5, `Refs #2`) after `ai-lab.spec.mjs:494` and `freshness-feeds.spec.mjs:562` timeout fixes. Full ledger in [ASTRA_FINALIZATION.md](ASTRA_FINALIZATION.md).

| Check | Command | Status | Observed Result |
| --- | --- | --- | --- |
| Build & static validation | `npm run build && npm run validate && git checkout -- docs/overhaul/qa/static-validation.json` | `PASS` | `ok: true`, 10 schemas, 277 active resources, 0 issues |
| CSS lint | `npm run lint:css` | `PASS` | 0 violations |
| Unit, contract & integration | `npm test` | `PASS` | 520 passed, 0 failed, 0 skipped (with `qpdf` + `pdfinfo` installed) |
| Jev offline | `npm run test:jev:offline` | `PASS` | 8/8 passed |
| Protected baseline & visual preservation | `node --test tests/unit/freebies/visual-preservation.test.cjs` + `docs/freebies/river-next/protected-baseline.json` | `PASS` | 218/218 assets SHA-256 exact; 374/375 routes SHA-256 exact + `/freebies/` exact modulo 2 additive River Flow links (2/2 tests) |
| Lean 4.36.0 core-only proofs | `LEAN=~/.local/lean/lean-4.36.0-linux/bin/lean formal/check-lean-core.sh` | `PASS` | 13 core-only theorems checked (`Compose.lean`, `Compass.lean`) |
| Chromium E2E (desktop + mobile) | `npx playwright test --project=chromium-desktop --project=chromium-mobile --workers=2 --retries=0` | `PASS` | 311 passed, 1 skipped (`river-tools.spec.mjs:56` on mobile), 0 failed |
| Worktree cleanup | `git worktree remove --force /tmp/pr3` | `PASS` | Removed; `git worktree list` shows only main workspace on `feat/river-next` |
| WebKit River Tools E2E | `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npx playwright test tests/e2e/river-tools.spec.mjs --project=webkit-desktop --project=webkit-mobile --workers=2 --retries=0` | `PASS` | All active `river-tools.spec.mjs` tests passed on WebKit desktop + mobile |
| Firefox River Tools E2E | `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npx playwright test tests/e2e/river-tools.spec.mjs --project=firefox-desktop --project=firefox-mobile --workers=2 --retries=0` | `FAIL` | `Compass` test hit `frame.evaluate: Page crashed` in `AxeBuilder.runPartialRecursive` on `/freebies/compass/` (desktop + mobile); all other `river-tools.spec.mjs` tests passed |
| Mathlib/Lake Lean build | `Rank.lean`, `Eligibility.lean`, `Discovery.lean` (37 theorems) | `NOT RUN` | Lake/Mathlib build not executed in this pass |
| Jev live API | `npm run test:jev` | `NOT RUN` | Prohibited by zero-paid-runtime / no-billable-calls constraint |
| Independent PDF validation | `qpdf`/`pdfinfo` test inside `npm test` | `PASS` | Passed inside `npm test` (520/520, 0 skipped) |

## Astra Finalization Reconciliation · 2026-12-08

Reconciled on `feat/river-next` (PR #5 → `main`, `Refs #2`) after resolving the Firefox Compass accessibility crash, Firefox `/freebies/flow/` module-worker JSON import failure, early file-pick hydration races, CLS/TBT budgets, and expanded WebAudio/canvas/Passport E2E tests. Full details in [ASTRA_FINALIZATION.md](ASTRA_FINALIZATION.md).

| Check | Command | Status | Observed Result |
| --- | --- | --- | --- |
| Build & static validation | `npm run build && npm run validate && git checkout -- docs/overhaul/qa/static-validation.json` | `PASS` | 612 static pages; `ok: true`, 10 schemas, 277 active resources, 0 issues |
| Production dependency audit | `npm audit --omit=dev` | `PASS` | 0 vulnerabilities |
| CSS lint | `npm run lint:css` | `PASS` | 0 violations |
| Unit, contract & integration (incl. `qpdf`/`pdfinfo`) | `npm test` | `PASS` | 521 passed, 0 failed, 0 skipped |
| Jev offline | `npm run test:jev:offline` | `PASS` | 8/8 passed |
| Protected baseline & visual preservation | `node --test tests/unit/freebies/visual-preservation.test.cjs` | `PASS` | 2/2 passed (218/218 assets, 374/375 routes exact + `/freebies/` exact modulo 2 additive links) |
| Lean 4.36.0 + Mathlib (all 50 theorems) | `RIVER_MATHLIB_PROJECT=/tmp/river-mathlib bash formal/check-lean.sh` | `PASS` | 50/50 theorems (`Compass` 4, `Compose` 9, `Discovery` 6, `Eligibility` 17, `Rank` 14), standard axioms only |
| TLA+ / TLC model checking | `bash formal/check-tla.sh` | `PASS` | Safety 917 states, Liveness 438 states, `NoTrigger` expected `NoResurrection` counterexample |
| Playwright — Chromium (desktop + mobile) | `npx playwright test --project=chromium-desktop --project=chromium-mobile --workers=2 --retries=0` | `PASS` | 317 passed, 1 skipped, 0 failed (18 specs) |
| Playwright — Firefox (desktop + mobile) | `npx playwright test --project=firefox-desktop --project=firefox-mobile --workers=2 --retries=0` | `PASS` | 312 passed, 6 skipped, 0 failed (18 specs) |
| Playwright — WebKit (desktop + mobile) | `webkit-desktop` + `webkit-mobile` (`--workers=2 --retries=0`) | `PASS` | 156 + 155 = 311 passed, 7 skipped, 0 failed (18 specs) |
| Mobile Lighthouse CI budgets (10 routes × 3 runs) | `npm run lighthouse` (`lighthouserc.cjs`, incl. `/freebies/tools/` & `/freebies/compass/`) | `PASS` | 30/30 runs, 0 assertion failures (Perf 0.96–1.00, A11y/BP/SEO 1.00, LCP 914–2429 ms, CLS 0–0.0768) |
| Jev live API | `npm run test:jev` | `NOT RUN` | Prohibited by zero-paid-runtime / no-billable-calls constraint |



## Release candidate · December 12, 2026

After integrating the Firefox fixes from 6ffda78, 522 repository tests passed locally with zero skips, including independent Poppler checks. Both Firefox projects passed the eight focused tests covering Compass and Passport. See [release verification](ASTRA_FINALIZATION.md#release-candidate-update) for the CI distinction.


## Candidate v19 Full Verification Matrix · December 20, 2026

Verified on Linux x64 Ubuntu 24.04 (`Node v22.23.5`, `npm 12.2.2`, `poppler-utils` + `qpdf`, Playwright browsers at `/opt/ms-playwright`). Full 10-gate report in [release-acceptance-2026-12-20.md](../freebies/reports/release-acceptance-2026-12-20.md).

| Check | Command | Result | Observed Details |
|---|---|---|---|
| Clean install & audit | `npm ci && npm audit --omit=dev` | **PASS** | 438 packages, **0 vulnerabilities** |
| Build & static validate | `npm run build && npm run validate` | **PASS** | `ok: true`, 10 schemas, `282` active, `0` review overdue, `0` issues |
| Scoped CSS lint | `npm run lint:css` | **PASS** | 0 errors, 0 warnings |
| Unit / contract / integration | `npm test` | **PASS** | **556/556 passed, 0 failed, 0 skipped** (incl. `qpdf`/`pdfinfo`, 20 safety regressions A–T, 6 offer decision fixtures, 27 dossiers + 8 path format compatibility, 15/15 primary portfolio byte-identity) |
| Jev offline transport | `npm run test:jev:offline` | **PASS** | **8/8 passed** (0 external API calls) |
| Search benchmark (64 queries) | `node scripts/eval-search-benchmark.mjs` | **PASS** | Holdout: **17/18 (94.4%)** top-3, **3/3 (100%)** abstention, **0** hard-constraint violations; 1× p95 `8.05 ms`, 10× p95 `49.8 ms` |
| 10 real hands-on tasks | `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright node scripts/run-hands-on-tests.mjs` | **PASS** | **10/10 passed** (incl. SRT/VTT, 3-page PDF + `qpdf`/`pdfinfo`, RGBA 1080px PNG, WAV DSP, CSV sanitization, Passport SHA-256 tamper rejection, 360px returning-freelancer journey) |
| Competitor / usability benchmark | `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright node scripts/benchmark-competitors.mjs` | **PASS (Lab)** | River: **9/9** answerable ≤60s (`1,020 ms` median), **1/1** abstention; Future Tools reachable; Toolify/TAAFT/OpenAlternative `BLOCKED` (HTTP 403) |
| Playwright 6-browser matrix | `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npx playwright test ...` | **PASS** | **336/336 passed** across all 6 browsers (`chromium`, `firefox`, `webkit` × desktop + mobile) on modified-surface specs (6 expected SW skips) + **329/329** across all 19 specs on Chromium desktop/mobile after Signal stat fix |
| Lighthouse CI (idle CPU) | `CHROME_PATH=/opt/ms-playwright/chromium-1255/chrome-linux64/chrome npm run lighthouse` | **PASS** | **30/30 runs passed** across 10 routes; Perf `0.98–1.00`, A11y `1.00`, BP `1.00`, SEO `1.00`, LCP `910–2,424 ms`, CLS `0.0000–0.0768`, `fetched_dossiers: false` |
| Formal proofs (Lean 4 / TLC) | `formal/check-lean.sh`, `formal/check-tla.sh` | **NOT RUN** | `lean`/`lake`/`tlc` not installed on VM; `compass-score.mjs` & publish gateway contracts unchanged |
