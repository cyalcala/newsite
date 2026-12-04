# AI Freebies River: mathematics-first hardening handoff

Status as of 2026-12-04 (Asia/Manila). Branch `feat/freebies-river`, PR #1. Nothing in this document has been deployed. Every release action is listed at the end and waits for owner approval.

Evidence labels: **proved** means machine-checked (Lean 4 or TLC). **tested** means property or unit tests in `npm test`, mutation-checked by hand. **measured** means observed on production or in a lab run. **integrated** means wired into the build, validator, gateway or editorial run.

## Toolchain

| Check | Command | Result at handoff |
| --- | --- | --- |
| Lean 4 (v4.36, Mathlib) | `bash formal/check-lean.sh` | 37 theorems, no `sorry`, `admit` or extra axioms |
| TLA+ / TLC | `bash formal/check-tla.sh` | Safety and liveness models pass. The no-trigger model fails as expected, which shows the trigger is load-bearing |
| Unit, contract, integration | `npm test` | All pass |
| Build and validate | `npm run build && npm run validate` | 358 pages, no issues |

`check-lean.sh` resolves Mathlib from an existing local Lean project (see the script header). It never runs a fresh Mathlib build. Kani, Verus, Charon/Aeneas and Rust were not used: the River is TypeScript, and the brief rules out a Rust rewrite. Each invariant uses the simplest checker that covers it.

## Challenge register and traceability

| ID | Invariant | Implementation | Proof / model | Tests | Evidence |
| --- | --- | --- | --- | --- | --- |
| RIVER-MATH-01 Identity | Canonicalization is idempotent. It is invariant to tracking params, fragments, host case, trailing dot, `:443` and ordinary param order. Distinct stable_ids never share a canonical hash. stable_id derivation is deterministic | `river/refine/canonicalize.ts`, `identity.ts` (unchanged; already correct) | none (tested) | `tests/unit/river/identity-properties.test.mts` | tested: 4/4 mutants killed; holds on all 263 real resources |
| RIVER-MATH-02 Temporal | No fabricated timestamps. Missing, invalid or future `last_verified_at` is never eligible. Review TTL is 30 d for volatile classes and 90 d for stable ones | `classify.ts`, `quarantine.ts`, `river/shared/eligibility.cjs`, `replay.ts`, `validate-freebies.cjs` | `RiverMath/Eligibility.lean` (verifiedAt and skew theorems) | `tests/unit/river/temporal.test.mts`, `tests/contract/eligibility-properties.test.cjs` | proved, tested (8/8 mutants), integrated (validator `reviewOverdue`) |
| RIVER-MATH-03 Eligibility | Fail-closed predicate: missing evidence never adds eligibility, and eligibility is monotone in evidence | `river/shared/eligibility.cjs` | `RiverMath/Eligibility.lean` (17 theorems total) | contract properties | proved, tested |
| RIVER-MATH-04 Ranking | The score is bounded and Lipschitz under clamping. The order is total, deterministic and unique (code-point tie-break). Configs with non-monotone bonuses or recency bands are rejected. Future dates get no recency points | `rank.ts`, `m2.cjs`, `assets.cjs`, `data.cjs` | `RiverMath/Rank.lean` (14 theorems) | `tests/unit/river/rank-properties.test.mts` | proved, tested (5/5 mutants); measured: max score 88.3, so the clamp never saturates, and 77 resources tie at 61 (tie-break matters) |
| RIVER-MATH-05 Sparse discovery | At most K review slots and B requests a week. Gated sources are never selected. The greedy pass keeps the forced prefix | `river/discovery/plan.ts` | `RiverMath/Discovery.lean` (6 theorems: length, cost, not-gated, sublist, forced prefix, steps) | `tests/unit/river/discovery-plan.test.mts` (320 seeded cases plus exact cases) | proved (model), tested (9/9 mutants); measured on the real registry with an empty history: 5 forced sources, 23 of 40 requests |
| RIVER-MATH-06 Diversity | The score has a `(1 - share)` factor, so a growing share never raises a source's priority. Cold sources (older than 90 days or never reviewed) are revisited first | `plan.ts` | ordering law reuses `Rank.order_unique` | `discovery-plan` properties | tested; measured: HHI 0.2454, effective sources 4.07, top-2 share 68.4% (github_api 103, mcstumble 77) |
| RIVER-MATH-07 Differential processing | A weekly diff of the index against known URLs. Additions and removals go to review only; nothing is auto-published. The Laplace yield estimate `(new+1)/(reviews+2)` is updated from the SQLite checkpoint | `river/public-intake.ts` (`compareIndex`, `discovery_plan`) | none | existing intake tests plus the planner tests | integrated into the existing weekly editorial run; no new scheduler |
| RIVER-MATH-08 Budget | Invalid budget config fails closed. Before this fix, NaN, Infinity and non-integers disabled the daily write cap and the SQL LIMIT | `river/shared/config.ts` (`RIVER_CONFIG_BOUNDS`), `gateway.ts`, `cli.ts` | none | `tests/unit/river/budget.test.mts` | tested: 6/6 mutants killed (one survivor was fixed by adding a lease-TTL passthrough test) |
| RIVER-MATH-09 Publication integrity | A suppressed resource can never become active again: not in the same run and not through any later write path. Publication timestamps come from verification evidence, never from `now` | `river/migrations/catalog/0002_suppression_guard.sql` (triggers), `gateway.ts` | `formal/tla/RiverPublish.tla` | `tests/integration/river/suppression-guard.test.mts` | proved (TLC), tested; removing the trigger or the in-run guard fails the tests |
| RIVER-MATH-10 Scheduling and concurrency | Independent runners may race. With no shared lease, safety comes from the DB trigger alone. Liveness: every withdrawal settles | lease plus trigger | `RiverPublish.tla` (`LiveSpec`, `Settled`); `_NoTrigger.cfg` counterexample | TLC | proved within the model bounds |

## Continuous discovery (Phase 4)

- **Endpoints.** All 51 registry sources are active. None has a kill switch, all allow collection, and every lease runs to at least 2027-05-27. Cadence: 36 weekly, 14 daily, 1 hourly. On 2026-12-04 one polite GET per terms URL (1 s spacing, identifying UA) returned 50 × 200 and 1 × 403 (pexels refuses non-browser clients, so its terms cannot be re-verified automatically and need a manual check). 12 terms pages are byte-identical to their captured hash. 38 differ, which is expected for dynamic pages; they are review signals, not automatic policy changes.
- **Rate budgets.** `requests_per_hour`, `requests_per_run` and `min_interval_seconds` are declared per source, but only `public-intake.ts` enforces them. The planner uses `requests_per_run` as each review's cost. Run `node river/discovery/plan.ts` to print this week's plan, and `node river/discovery/plan.ts --record <source_id> <new_records>` after a review, which updates the checkpoint at `.river-local/discovery/history.sqlite`. Wiring per-adapter enforcement is listed under remaining work.
- **Skill-area coverage.** All 12 library areas have live exemplars (28 in total). The thinnest categories are freelancing and client ops (freelancing 5, crm 2, invoicing 1, client-ops 1), marketing (2), workflows and templates (3) and hosting and APIs (4). These are the gaps to prioritise in editorial review.
- **New records.** No new records were added during this hardening pass. The planner only proposes reviews; publication still needs full verification evidence.

## UX and LCP (Phase 5)

Measured with Lighthouse in simulated mobile mode, 3 runs per route, against production https://cyrusalcala.com/freebies/:

| Route | LCP | Performance | CLS |
| --- | --- | --- | --- |
| /freebies/ | 1556–1866 ms | 0.99 | ≤ 0.009 |
| /freebies/library/ | 1548–1566 ms | 0.99 | ≤ 0.009 |

Both routes are under the 2.5 s target. The earlier 3.3–3.5 s readings came from the uncompressed local static server (396 KB raw vs 216 KB brotli in production). `lighthouserc.cjs` has no LCP assertion and does not cover the library route; adding both is an owner decision.

## Zero-cost doctrine (Phase 6)

- The site is served as static assets. Visitors trigger no database reads, and the client fetches only same-origin `/freebies/data/*.json`. There is no runtime inference.
- Production `catalog.json` (v15: 262 active, 1 unavailable) is byte-identical to the committed `build/`. The full 503-file bundle also matches, except for the Cloudflare Web Analytics beacon, which Cloudflare injects for browser user agents.
- The repo is public, so GitHub Actions minutes are free. There were about 63 runs since 2026-11-27 (about 359 wall-minutes in total).
- Jev (`@typesafe-ai/sdk`, dev-only) is billable and variably priced on OpenRouter. It is not called in CI and was not called in this pass.
- `river/worker/wrangler.toml` now ships `RIVER_PUBLISH_ENABLED = "false"`. The cron worker is not deployed, and unattended remote refresh stays off.
- Cloudflare, Turso and D1 usage cannot be measured without account credentials.

## Release checklist (owner approval required)

1. Review and merge PR #1. The PR body is stale (it still says catalog v3 / 247 resources) and needs replacing.
2. Scoped River release: `node scripts/prepare-river-route.cjs`, then deploy the Workers Static Assets worker `ai-freebies-river-static` only. FRAME / FORM stays on Pages. Note the current worker version first as the rollback target (records list f9ae1cce, previous d884c0d3).
3. If a remote D1 is ever used, apply `river/migrations/catalog/0002_suppression_guard.sql`.
4. Decide on the CF Web Analytics beacon versus CSP `script-src 'self'`: either allow the beacon host or turn auto-injection off.
5. Decide on Jev usage and budget before any paid call.
6. Optionally add an LCP assertion (≤ 2500 ms) and the library route to `lighthouserc.cjs`, and serve compressed assets in the lab.
7. Keep the cron worker undeployed until shared account headroom and cadence are agreed.
