# AI Freebies River project state

Continuation began from `b90ca43eec629474bad70b8ae03feb104de3f4a2` on `feat/freebies-river`. Node 22.23.5 and the Playwright versions pinned in the lockfile were used for local verification.

| Milestone | Review status |
| --- | --- |
| M1–M5 | Existing foundations, curation, pipeline, frontend and six deterministic Lab tools were found on the branch. The M5 fixes and M2b work were already present. Integration defects discovered later are recorded separately. |
| M6 | The real catalog published 162 qualified entries from 27 registered sources. Version 1 became the committed snapshot. The portfolio case study, work and footer paths, sharing assets, QR round-trip and role-to-evidence record are present. |
| M7 | The 206-page build, static validation, CSS lint, 110 tests, eight Jev offline checks and dependency audits passed. All 774 local browser cases passed. After the initial hosted run surfaced timing issues, 48 affected cases passed across the six profiles. Lighthouse and Impeccable evidence is recorded in [verification](VERIFICATION_STATUS.md). |
| Release | Snapshot version 1 is live at `https://cyrusalcala.com/freebies/` via approved static-only routes. The FRAME / FORM studio stays on its existing Pages deployment. Remote content refresh rehearsal remains separate. |

See the [benchmark](../freebies/benchmark.md), [role evidence](../freebies/role-evidence.md), [actual screenshots](../freebies/evidence/) and [deployment status](DEPLOYMENT_STATUS.md).

## AI Pocket Guide · November 28, 2026

The approved release adds the live AI Pocket Guide under the existing Prompt Builder. Six original worked examples cover writing, planning, learning, comparing options, reviewing evidence and practicing conversations. The same material is available as printable cards and an offline HTML editor.

## River Field Kit · November 28, 2026

The five working Field Kit tools produce source-linked briefs, editable messages, practice decks, square PNG posters and price comparisons. The homepage and Lab link to the collection. Each tool also has an individual install page and standalone download.

## Public resource library · 28 November 2026

Snapshot v3 holds 247 resources. The second version added the new records, and the third identified the noncommercial conditions on MIT OpenCourseWare materials. All 162 prior records match the previous snapshot field for field. Added 77 utilities from Matty McTech’s public toolbox plus eight established resources. Six original download-and-check exercises extend six existing kits. The library presents twelve skill areas, the Field Kit and an export of the ten-factor evidence for eligible resources. The [market review](../freebies/public-offer-research.md) maps advertised outcomes to the free exercises and records the limits of each comparison.

The library, six practice downloads, 247-resource ranking and updated case study were published on the existing static routes. Release verification and rollback are in DEPLOYMENT_STATUS.md.

## M1 source ingestion and truthful classification · 29 November 2026

Snapshot v7 holds 259 resources, 12 more than v3. Added from their public pages on 29 November 2026: Ben's Bites, The Rundown AI guides, OpenAI Academy, Curious Refuge, ComfyUI docs, Langflow, Mixkit, Freesound, OpenRouter free models, the Gemini API free tier, Cloudflare Workers AI free tier and Vibe Coders PH. Twelve matching entries were added to the source registry, each with a captured page hash. Pexels was not added: every automated request returned HTTP 403, so its terms could not be verified. Five existing records with no declared licence (DataTalks zoomcamps, fast.ai course22, Anthropic prompt tutorial) now say so explicitly. The previously ingested brief sources (Microsoft courses, Hugging Face Learn, Kaggle Learn, fast.ai, prompts.chat, n8n, Activepieces, Dify, TESDA) were confirmed present and reachable but not re-verified or re-dated. Review fixes: a ComfyUI-only hardware sentence that had been copied into seven unrelated records was removed; Mixkit, Freesound and Langflow docs are now `commercial_use: unknown` (per-item or unstated licences); Zotero's paid storage tiers were filled in. Snapshot regeneration is reproducible via `scripts/regenerate-snapshot.cjs` (see `docs/freebies/snapshot-regeneration.md`). Catalog version continues above 3 so returning visitors still see the update banner.

## M2 (effort modes, quick wins, alternatives, ranking) - implemented & hardened on feat/freebies-river
See `docs/freebies/effort-collections-alternatives-ranking.md`. New: `src/freebies/{rules,m2}.cjs`, `src/freebies/templates/m2.cjs`,
`content/freebies/{effort-modes,quick-wins,alternatives,ranking.config}.json`, 4 schemas, catalog `?effort=` filter,
`/freebies/data/{effort,quick-wins,alternatives,ranking}.json`. `river/refine/rank.ts` reads `ranking.config.json` with strict `validateRankingConfig()` bounds.
Challenger fixes applied: tri-state `not` never flips unknown/null fields; `not_contains` guards negation; `works-on-a-phone` cross-checks mobile/web OS; `no-signup` requires browser/app setup with zero API-key items; `unclassified_ids` tracked in `effort.json` and explained on `/freebies/effort/`; headings (`h1->h2`), table captions/headers, search input border contrast (`>= 3:1`), and `.river-editorial-panel[hidden]` CSS fix verified.

## M3 (accessibility, Filipino guide, low-bandwidth Lite mode) - implemented on feat/freebies-river
Added `/freebies/filipino/` (`src/freebies/templates/filipino.cjs`), Tagalog/Taglish search synonyms in `content/freebies/synonyms.json`, Data-saver / Lite mode (`Save-Data` / `2g` auto-detect + `data-river-lite-toggle` suppressing decorative images and polling), 1-click `Copy URL` on resource detail pages, subfooter `>= 44px` tap target widths, and catalog filters `no_account=1`, `no_code=1`, `commercial=1`, `local=1`.

## M4 (AI-agent discovery & owner-approved two-tier licensing) - implemented on feat/freebies-river
Added `/llms.txt`, `/freebies/llms.txt`, `/freebies/data/agent-index.json`, `/freebies/data/licensing.json`, `/freebies/about/#agents-and-licensing`, and `docs/freebies/agent-access.md`. Owner approved open-reuse schedule on 2026-11-29 (`authorization_status: "approved"`): `CC0-1.0` original prompts, `CC-BY-4.0` original guides, `MIT` original templates, without relicensing third-party resources; static JSON + `llms.txt` chosen over a live hosted MCP server.

## M5 & Snapshot v11 expansion (262 active resources, 12 quick-win collections)
- Added `docs/freebies/competitive-intelligence.md` and updated `docs/freebies/budget.md` with M2–M4 static serving, Lite mode polling savings, and zero-paid-runtime-API guardrails.
- Verified and added the 3 remaining reachable Requirement 6 primary sources (`fullstack-deep-learning`, `openai-developers`, `n8n-self-hosted-ai-starter-kit`) into `content/freebies/` and regenerated `data/freebies/catalog.snapshot.json` via `scripts/regenerate-snapshot.cjs` -> Snapshot `v11` (`262` active resources, `357` static pages).
- Expanded `content/freebies/quick-wins.json` from 7 to `12` declarative outcome-oriented collections (`learn-ai-from-zero`, `run-ai-locally`, `subtitles-and-audio`, `ai-video-filmmaking`, `build-first-ai-agent`).

## Catalog v13 editorial checkpoint

Catalog v13 preserves all 262 resources and adds two source-backed licence updates. GitHub Pages now cites the hosting restrictions and storage and bandwidth limits. MIT 6.S191 cites the MIT licence for repository software and accompanying documentation and keeps the broader course reuse status unknown. Snapshot regeneration uses isolated temporary databases and preserves the weekly intake reservation history.

## 29 November follow-up · catalog v15

Catalog v15 retains 262 active resources and one unavailable page. Pexels joined after publisher terms were verified. Pika moved out of free discovery because generation currently requires paid credits. The build has 358 static pages. [Follow-up evidence](../freebies/antigravity-continuation.md).

## Direct resource access · 29 November

The homepage, catalog and active resource pages offer an explicit publisher link. The catalog puts results before the expanded filter inventory and carries the homepage scene into discovery and details. Shareable River detail URLs still carry the full access and licence evidence.


## 2026-12-04: mathematics-first hardening

The branch adds fail-closed temporal, ranking, budget and suppression invariants with property and mutation tests. It also adds Lean proofs (`formal/lean`), a TLA+ model (`formal/tla`) and a non-fetching weekly discovery planner (`river/discovery/plan.ts`). The cron worker template now ships with publishing disabled. Nothing has been deployed. See [MATH_HANDOFF](../freebies/MATH_HANDOFF.md).

## River Next · 2026-12-05

Issue #2 starts from merged main at 34af74d. The first review adds a photo submission workflow and searchable workspace at /freebies/flow/. [Review ledger](../freebies/river-next/README.md) · [Issue #2](https://github.com/cyalcala/newsite/issues/2)

## River Tools & Verification Checkpoint · 2026-12-07

On branch `feat/river-next` (stacked on PR #3 `21e462a`, commits `bf675bd`..`6f04446` plus finalization fixes and tests; Draft [PR #5](https://github.com/cyalcala/newsite/pull/5), `Refs #2`), River Next adds the static, browser-local **River Tools** platform:

- **233 local tools** generated from typed capability contracts (`src/freebies/tools/engine/`), with `/freebies/tools/`, per-tool `/freebies/tools/<slug>/` workbenches, and `/freebies/tools/manifest.json`.
- **14 executable workflows** and a type-checked workflow builder at `/freebies/tools/workflows/`.
- **Canvas & Passport** (`/freebies/tools/canvas/`): IndexedDB local tray (512 MiB cap, 1-hour cross-page handoff expiry) and fail-closed SHA-256 verified Passport bundle export/import (`src/freebies/tools/public/passport.mjs`, `app.mjs`).
- **Compass** (`/freebies/compass/`, `/freebies/data/compass.json`): transparent weighted ranking of the 277-resource v17 catalog where `unknown = 0`.
- **Signal** (`/freebies/signal/`, `/freebies/data/signal.json`): verified freshness, unknown commercial rights, free-terms tracking, and withdrawals (honestly noting the v17 single-snapshot limitation on field-level diffs).
- **Pocket**: opt-in offline service worker (`sw.js`, `offline-cache.json`) versioned by build digest.
- **Formal & verification gate**: 13 core-only Lean 4 theorems (`formal/lean/RiverMath/{Compose,Compass}.lean`) pass via `formal/check-lean-core.sh`, alongside full `build`, `validate` (10 schemas, 277 active resources), `lint:css`, `npm test` (519 passed, 1 skipped), `test:jev:offline` (8/8), `visual-preservation.test.cjs` (218/218 assets, 374/375 routes exact + `/freebies/` exact modulo 2 additive River Flow links), and Chromium desktop/mobile Playwright E2E (311 passed, 1 skipped). See [ASTRA_FINALIZATION.md](ASTRA_FINALIZATION.md).

## Astra Finalization Reconciliation · 2026-12-08

Draft [PR #5](https://github.com/cyalcala/newsite/pull/5) (`feat/river-next` → `main`, `Refs #2`, includes PR #3) has completed full Astra reconciliation:
- Resolved Firefox `/freebies/compass/` Gecko accessibility crash (`aria-label` on dynamic section), Firefox `/freebies/flow/` module-worker JSON import failure (synchronous `capabilities.mjs` mirror + parity test), and early file-pick hydration races in `app.mjs`.
- Expanded E2E coverage for `window-audio`, `worker-canvas` crop, malformed-file recovery, and fail-closed Passport tampered-file rejection; optimized mobile CLS (`0.0001` on `/freebies/tools/` and `/freebies/tools/resize-image/`) and TBT (`96 ms`, Perf `0.98` on `/freebies/tools/`), and added `/freebies/tools/` and `/freebies/compass/` to `lighthouserc.cjs`.
- Verified **521/521** `npm test` (incl. `qpdf`/`pdfinfo`), **50/50** Lean 4.36.0 + Mathlib theorems, **TLA+ / TLC** safety/liveness/negative control, **940 passed / 0 failed** across all 6 Playwright browsers (Chromium, Firefox, WebKit × desktop + mobile, 18 specs), **10-route** `npm run lighthouse` mobile budgets, `npm audit --omit=dev` (0 vulnerabilities), and `visual-preservation.test.cjs` (2/2). Ready for owner review; unmerged and undeployed. See [ASTRA_FINALIZATION.md](ASTRA_FINALIZATION.md).


## Release candidate · December 12, 2026

The [PR #5 candidate](https://github.com/cyalcala/newsite/pull/5) includes the full history of #3, the Firefox compatibility fixes, early Compass input preservation and Passport export limits. Scope is frozen at 233 native tools, 14 workflows and 277 catalog resources.


## Master Implementation Candidate v19 · December 20, 2026

Built and verified a complete local release candidate (**catalog v19**, **282 active resources**, **1 unavailable `curated:pika-art`**, **60 sources**, **41 structured offer profiles**, **27 decision-ready dossiers**, **8 curated end-to-end paths**, **10 substantive change events**, alongside separately counted **233 non-AI browser utilities** and **14 local workflows**):
- **Parity & Drift Visibility:** Added read-only `scripts/river-parity.mjs` proving 100% candidate parity across editorial inputs, snapshot, and build (`v19`, `282`, digest `07b93bc67608`) while documenting that live `https://cyrusalcala.com/freebies/` stays on `v15` (`262`) pending owner-authorized scoped Worker deploy. Fixed duplicate `Cache-Control` header on `/freebies/data/version.json` in `scripts/build-site.cjs`.
- **Accountable Pipeline & Cadence:** Added `river/ops/{review-queue,event-history,pipeline-run,cadence-sim}.ts`, `river/adapters/channels.ts`, `.github/workflows/freebies-cadence.yml` (`draft_review` default, never auto-publishes without owner opt-in), source matrix (`source-registry-inventory-2026-12-20.md`), Exa 117-row reconciliation, 30 bounded first-party checks (+5 gap-filling additions, 22 re-verified, 1 real `remove.bg` rejection, 1 `tesda-ph` 403 skip), and 35d/95d scheduler stress simulations.
- **Offer Evidence, Outcome Search & Depth:** Added `docs/freebies/schemas/offers.schema.json`, `src/freebies/{offers,dependency-map}.cjs`, `content/freebies/{offers,change-events,dossiers,paths}.json`, `src/freebies/tools/public/outcome-search.mjs` (94.4% holdout top-3, 100% abstention, 0 violations on 64-query benchmark), Compare-up-to-3 in Compass, persistent returning-visitor Saved Tool Alerts, `/freebies/guides/`, `/freebies/paths/`, and `/freebies/about/#corrections`.
- **Verification:** `npm test` (**556/556**, 0 skipped incl. `qpdf`/`pdfinfo` & 20 safety regressions A–T), `visual-preservation.test.cjs` (**15/15** primary portfolio routes byte-identical), 10/10 hands-on task tests, 6-browser Playwright (**336/336** modified-surface + **329/329** full Chromium 19-spec), and idle-CPU Lighthouse CI (**30/30** across 10 routes, Perf `0.98–1.00`, A11y `1.00`, LCP ≤2.42s, CLS ≤0.077). See [release acceptance](../freebies/reports/release-acceptance-2026-12-20.md).
