# River Next verification

December 5, 2026. The protected reference is main at `34af74d6604f141ea46646b977921fc0cde4657f`.

## Formal checks

| Check | Result | Evidence and scope |
| --- | --- | --- |
| Publication safety and liveness | PASS | TLC 2.19 explored 917 distinct states in the safety model and 438 in the liveness model. The negative control with the suppression trigger removed reproduced the expected `NoResurrection` violation. This applies to the repository's finite publication model. |
| Lean checker regression | PASS | A failing compiler, an empty compiler report and a report with an undeclared axiom all produced exit 1. A fixture with one standard-axiom report per theorem produced exit 0. Run `node --test tests/unit/formal/check-lean.test.cjs`. |
| Local Lean proof run | BLOCKED | This environment has neither Lake nor a configured Mathlib project. The corrected checker reports the missing prerequisite with exit 2. A hosted PR check uses the official Lean v4.36.0 distribution and Mathlib commit `fc4f59e577feb1a4956671bc04ac18aaaf8cd842` from the existing lock. |

The inherited checker discarded the compiler's exit status. The new check requires compiler success and individual output from every `#print axioms` command. The 37 theorem declarations concern eligibility, ranking and bounded discovery. Browser file processing needs separate behavioral evidence.

Reproduce TLC with `bash formal/check-tla.sh` and the official TLC distribution on PATH. The SHA-256 of the tested `tla2tools.jar` is `936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`. The public PR-only Lean job checks the SHA-256 of the 4.36.0 binary archive, compares the toolchain files and fetches the official public Mathlib cache. To run the same proof checks locally, set `RIVER_MATHLIB_PROJECT` to a configured checkout of that Mathlib revision, add the matching Lake executable to PATH and run `bash formal/check-lean.sh`.

## Performance baseline

The inherited December 4 lab report records median mobile LCP of 2,144 ms for home, 1,877 ms for the catalog and 903 ms for the library on a different host. Those measurements provide historical context. Compare new measurements only under consistent browser, network, CPU and compression settings. [Original baseline](../MATH_HANDOFF.md)

On this host, the immutable main homepage was served with Brotli, the repository's simulated mobile settings and three runs. Median Lighthouse performance was 0.86, accessibility 1.00, LCP 2,609 ms, TBT 503 ms and CLS 0, with 207,484 transferred bytes. The performance and LCP gates failed. The first sample overlapped a short automated browser check. LCP ranged from 2,192 to 2,931 ms. TBT is a lab measure of main-thread blocking. Field INP requires real interactions and a field dataset. [All three samples](lighthouse-baseline.json)

## Reconciled candidate verification · 2026-12-08 (PR #5)

- **Formal (50 Lean theorems + TLA+):** `formal/check-lean.sh` verified all **50 theorems** (`Compass` 4, `Compose` 9, `Discovery` 6, `Eligibility` 17, `Rank` 14) with Lean v4.36.0 and the pinned Mathlib `fc4f59e577feb1a4956671bc04ac18aaaf8cd842` cache (zero `sorry`/`admit`, standard axioms only). `formal/check-tla.sh` verified safety (917 distinct states), liveness (438 distinct states), and the expected `NoTrigger` `NoResurrection` counterexample.
- **Full 6-browser Playwright matrix (`--workers=2 --retries=0`, 18 specs):** Chromium desktop+mobile `317 passed, 1 skipped, 0 failed`; Firefox desktop+mobile `312 passed, 6 skipped, 0 failed`; WebKit desktop `156 passed, 3 skipped, 0 failed`; WebKit mobile `155 passed, 4 skipped, 0 failed` (**940 passed, 14 intentional skips, 0 failed**).
- **Mobile Lighthouse CI budgets (`npm run lighthouse`, 10 routes × 3 runs, Brotli):** All 10 routes passed (`performance >= 0.90`, `accessibility >= 0.95`, `LCP <= 2500 ms`, `CLS <= 0.1`): `/freebies/` (Perf 0.98, LCP 2204 ms, CLS 0.0089), `/freebies/flow/` (Perf 0.99, LCP 2135 ms, CLS 0.0005), `/freebies/tools/` (Perf 0.98, LCP 2271 ms, TBT 96 ms, CLS 0.0001), `/freebies/compass/` (Perf 0.96, LCP 923 ms, CLS 0.0001), plus all 6 inherited routes (Perf 0.97–1.00, A11y 1.00). See [ASTRA_FINALIZATION.md](../../handoff/ASTRA_FINALIZATION.md).
