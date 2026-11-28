# Project: AI Freebies River (cyrusalcala.com/freebies)

Owner: root Project Orchestrator (`.agents/teamwork/teamwork_preview_orchestrator_root`).
Spec and authorized amendments: [Master Prompt v8](docs/handoff/ORIGINAL_REQUIREMENTS.md). The repo-only continuation starts with the [current project state](docs/handoff/PROJECT_STATE.md).
User approval: "all approved, all proceed and all act in this." → execute autonomously; stop at reviewable PR (no merge / live deploy / DNS / billing / provisioning).

Survey inputs (authoritative evidence — every sub-orchestrator should read the parts relevant to its scope):
- Requirements inventory (feature IDs F/C/L/N/I/R/P/S/Q/O, hard constraints §2, deliverables D1–D22 §3, gates §4, scoping §5, URL probes §6): `.agents/teamwork/survey_specminer_reqs/handoff.md`
- Target repo + environment recon (git state, build shell, validator rules, risks, proven local toolchain): `.agents/teamwork/survey_explorer_repo/handoff.md`
- VA Freelance Hub reference study (patterns P1–P17, rejected patterns, River state machine, data contracts, permission model, reconciliation sequence, threat model, quotas, offline test plan §3): `.agents/teamwork/survey_explorer_vafh/handoff.md`

## Baseline facts (verified by survey, 2026-11-28)
- Repo `cyalcala/newsite`, `main` @ `3ec9986e43b80999ac520d8481777a68b988eaac`, clean. `gh` authenticated as `cyalcala` (ADMIN) → feature branch + PR feasible. No PRs exist yet.
- Static Node/CommonJS SSG: `scripts/build-site.cjs` wraps the 12-route `pages` array from `src/pages.cjs`; `scripts/validate-site.cjs` validates exported pages (exactly one `<h1`, literal `<main id="main">`, local links/anchors exist). Build is deterministic; `build/` is tracked; build never cleans `build/` (media live only in `build/`).
- No wrangler.toml, no functions/, no bindings, no CSP. **No Cloudflare/Turso credentials** → live D1/Turso/cron/preview deploy are BLOCKED; deliver a working local implementation + exact manual setup steps (spec §11).
- Proven locally: wrangler 4.136.3 local D1 + `pages dev`, `@libsql/client` file: DB, `node:sqlite`, Playwright 1.65.1 (chromium/firefox/webkit at /opt/ms-playwright), axe 4.14.1, Lighthouse 13.6, Stylelint 18, sharp, qrcode+jsQR. Node 22.23.5 (native TS type stripping). 2 vCPU.
- GitHub API: unauthenticated quota unusable (shared IP); authenticated via env token works. Adapter must read a token from env (`GITHUB_TOKEN`), never commit it.
- VA Freelance Hub public URL verified: `https://remotejobs-ph.pages.dev/` (200). VAFH reference HEAD = `4a4c6a3aab344ea7782934086c859512b998b2cb` (no drift). Its lake publisher is fail-closed/blocked — River builds its own publisher.
- `npm run validate` rewrites tracked `docs/overhaul/qa/static-validation.json` — do not commit incidental churn.

## Architecture
```
content/freebies/ (editorial truth: sources registry, curated resource seeds, kits, tracks, journeys, synonyms)
        │                                   GitHub REST (token from env, bounded)
        ▼                                            ▼
 river/adapters (curated allowlist, github) ──► river/lake (libSQL "Turso remembers": fetches, candidates,
                                                  sightings, decisions, intents, cursors, leases, runs)
                                                       │ river/refine (canonicalize, identity, dedupe,
                                                       │  classify access/license, rubric, rank, quarantine, replay)
                                                       ▼
                                   river/publish gateway (single fail-closed writer; receipts in same atomic batch;
                                     reconcile uncertain; suppressions; pause; dry-run)
                                                       ▼
                                   D1 catalog ("D1 publishes"; local: wrangler --local / node:sqlite D1-compatible adapter)
                                                       │ export-snapshot (only after confirmed commit + schema-valid)
                                                       ▼
                       data/freebies/catalog.snapshot.json  (committed last-known-good; build input)
                                                       ▼
 scripts/build-site.cjs + src/freebies/** prerender static /freebies (+ version.json, catalog.json, feed.xml, OG, sitemap)
                                                       ▼
                       build/freebies/** → Cloudflare Pages (deploy only after owner approval)
 Scheduling (not deployed): River Worker Cron Trigger config (wrangler config with placeholder IDs) and/or GHA schedule — documented, dry-run demonstrable locally.
```
Principles: static-first, last-known-good snapshot, no per-visitor DB reads, no mandatory runtime AI, Jev advisory only (never a dependency; never run `npm run test:jev`), no new paid services, /freebies namespace isolation, portfolio pages byte-identical except intentional footer/Work link additions.

## Feature Inventory
Feature IDs refer to `.agents/teamwork/survey_specminer_reqs/handoff.md §1` (full descriptions + spec refs + priorities there). Every feature is assigned:

| IDs | Feature group | Milestone |
|-----|---------------|-----------|
| S3, S5, S6, Q15 (tooling install/config only), Q17 (regression guard), D1, D2, D3, D4, D6, D9, D11 | Branch, build integration, contracts/schemas, ADR/reference-architecture, data contract, threat model, source/license policy, design-system tokens + component map + wireframes + art asset plan, audit-tool manifest, scoped CSP/headers, pinned devDeps, npm scripts, CI workflow | M1 |
| I1–I7, R1–R8, P1–P9, S1, S4, Q1–Q14, O1–O3, F43 (momentum calc), C2/C10 (classifier + rubric implementation), D5, D7, D8, D22 (pipeline parts) | Lake, adapters, refinery, publication gateway, receipts/reconcile, replay, scheduler/lease, state check, snapshot export, failure-injection fixtures, runbook, budget, manual setup | M2 |
| C1, C3, C4 (records), C5, C6, C7, C8, C9 (except recruiter → M6), C11, C12 (DEFER), F44 (DEFER/optional collection), F46 (data facets), D16 | Verified source registry, ≥100 genuine verified resources (honest shortfall allowed), 6 outcome kits incl. Filipino Starter Path, 3 learning tracks, journeys mapping, synonyms/outcome intents, original prompts/templates | M3 |
| F1–F43 (render side), F45 (DEFER), F46 (UI), F47, N1 (byline), N6, S2 | /freebies frontend: home (5 sections), journeys, catalog/search/filters/keyset pages, resource detail 3 levels, kits/tracks pages, Today's Flow/latest/recap/release radar, version poll + "new discoveries", bookmarks, share, RSS, OG images, sitemap/canonical, methodology/corrections/takedown/privacy, unavailable/stale/degraded/empty states, river animation + pause/reduced motion, original layered hero art, escaping | M4 |
| L0–L6, L7 (DEFER, recorded) | /freebies/lab hub + 6 browser-first deterministic tools with fixtures | M5 |
| N1 (about/creator entry), N2, N3, N4, N5, N7, C9 (recruiter), D10, D17, D18 | Case study `/work/ai-freebies-river/`, Work page + footer entry points, process map, role-to-evidence matrix, QR closing slide, sharing evidence pack, benchmark matrix, integration of real snapshot into build, committed build output | M6 |
| Q16, D12–D15, D19–D21, all §4 gates | E2E 100% pass (Tiers 1–4), Tier-5 adversarial hardening, final quality wave (Creative Director / UX / Technical Auditor, Lighthouse, axe, screenshots, rubric, scenario reviews), NEXT_STEPS.md, PR opened, stop at owner gate | M7 (Final) |
| Opaque-box E2E suite (Tiers 1–4), TEST_INFRA.md, TEST_READY.md | E2E Testing Track | E2E |

## Original milestone plan

The table below preserves the initial Teamwork work plan. The [handoff state](docs/handoff/PROJECT_STATE.md) records implementation and verification after resumption.

| # | Name | Scope | Dependencies | Status |
|---|------|-------|--------------|--------|
| M1 | Foundation & frozen contracts | Feature branch `feat/freebies-river` from 3ec9986; `.agents/` gitignored; build-site.cjs optional page fields + river layout + `rm -rf build/freebies` only; `src/freebies/pages.cjs` stub wired into `src/pages.cjs`; `scripts/validate-freebies.cjs` chained into validate; JSON Schemas + empty-but-valid snapshot; pinned devDeps + npm scripts; CI workflow (mocks only); scoped `/freebies/*` headers/CSP; Phase-A docs (ADR/reference-architecture, data contract, threat model, source/license policy, design system/component map/wireframes/art plan, audit-tool manifest, workstream ownership) | none | DONE (`59bc7802`, `f77c20db`) |
| M2 | River pipeline (lake → refinery → gateway → D1 → snapshot) | `river/**`, `tests/{unit,integration,contract}/river/**`, river migrations, Worker cron config (placeholders), ops docs (runbook, budget, manual setup) | M1 | IN_PROGRESS (558c08a41e9a48dc5db30b7a54973512) |
| M3 | Content & curation | `content/freebies/**`, `tests/unit/content/**`, `docs/freebies/content/**` (kit/track inventory, verification evidence) | M1 schemas (research may start immediately) | IN_PROGRESS (fbd7b740f17f81d55ef2c9d5317bc89c) |
| M4 | /freebies frontend experience | `src/freebies/**` except `src/freebies/lab/**`; `assets/freebies/**` art; `tests/unit/freebies/**` | M1 (uses snapshot contract; develops against synthetic test fixture, never shipped) | IN_PROGRESS (e78a1a393e02661ac1f58c19666d4bd4) |
| M5 | AI Lab (6 tools) | `src/freebies/lab/**`, `tests/unit/lab/**` | M1 | IN_PROGRESS (cc2b4557955e93158d39096444b48139) |
| M6 | Integration, case study & sharing | Run pipeline over M3 content (+ bounded authenticated GitHub reads) → real snapshot; `/work/ai-freebies-river/` via existing `casePage()`; Work + footer links in `src/pages.cjs`/`build-site.cjs`; QR slide; benchmark matrix; role-to-evidence matrix; commit regenerated `build/` | M2, M3, M4, M5 | PLANNED |
| M7 | Final: E2E 100% → Tier-5 hardening → release quality wave + PR | Phase 1 tiers 1→4 sub-milestones; Phase 2 Tier 5 challengers; Phase 3 independent Creative/UX/Technical review, Lighthouse/axe/screenshots evidence packs, final reconciliation, push branch + open PR (no merge) | M6, E2E (TEST_READY.md) | PLANNED |
| E2E | E2E Testing Track | `tests/e2e/**`, `playwright.config.*` (E2E-owned), `TEST_INFRA.md`, `TEST_READY.md` | none (route map below); runs in parallel | IN_PROGRESS (b66e265a94931fed672081a4e65c8d50) |

## Interface Contracts
All contracts below are binding; M1 freezes exact JSON Schemas in `docs/freebies/schemas/` and the prose in `docs/freebies/data-contract.md`. Changes after M1 require the owning milestone to update the schema + this section and notify the root orchestrator.

### C-1 Snapshot (M2 → M4/M5/M6): `data/freebies/catalog.snapshot.json`
Produced only by `river` export-snapshot after a confirmed D1 commit and schema validation; previous file retained on failure (last-known-good). Shape (indicative; M1 freezes):
```
{ schema_version, catalog_version:int, generated_at, last_success_at, last_attempt_at,
  pipeline_status: "ok"|"stale"|"paused"|"degraded",
  counts: { active, fetched, observed, qualified, held, quarantined, withdrawn, expired, first_published, updated, replayed }  // unknown → null, never fabricated
  resources: [ Resource ],           // ONLY public-eligible records
  unavailable: [ { stable_id, slug, title, reason: "withdrawn"|"expired", alternative_stable_id|null, at } ],
  changes: [ { stable_id, action: "published"|"updated"|"withdrawn"|"expired", at, catalog_version } ]  // real history for Today's Flow / latest / RSS / recap
}
Resource = { stable_id, slug, title, summary (original/attributed), canonical_url, source_id, contributor {name,url},
  resource_type, journeys[], categories[], tags[], use_cases[], skill_level, audience[],
  access { class, limits, registration_required, account_required, cost_notes, region, free_portion, upsell, evidence_url },
  license { spdx|null, code, weights, content, commercial_use, evidence_url },
  requirements { os[], hardware, gpu_required, phone_friendly, setup }, event { starts_at, ends_at }|null,
  verification { level: "discovered"|"source_verified"|"editorially_curated"|"hands_on_tested", last_verified_at, evidence_urls[] },
  first_discovered_at, upstream_updated_at, first_published_at, updated_at,
  metrics { github_stars, forks, archived, last_push_at }|null, rank { score, reasons[] }, related { kits[], tracks[], lab[] } }
```
Unknown fields are `null` (rendered as "unknown"), never guessed.

### C-2 Editorial content (M3 → M2 curated adapter, M4/M5 renderers): `content/freebies/`
`sources.registry.json` (source_id, kind, allowed hosts, terms/robots evidence URL + sha256 + captured_at, collection_allowed, publication_allowed, content_scope=metadata_only, rate budget, cadence, kill switch, lease_expires_at), `resources/*.json` (curated seed records with evidence, same field vocabulary as Resource), `kits/*.json`, `tracks/*.json`, `journeys.json`, `synonyms.json`. Kits/tracks reference resources by `stable_id`; renderers show only snapshot-eligible references (eligibility parity) and degrade honestly if a reference is unavailable.

### C-3 Build page objects (M1 → M4/M5/M6)
`scripts/build-site.cjs` accepts optional fields with byte-identical defaults for existing pages: `layout` (`'river'` = River header + shared footer, still emits exactly one `<main id="main">`), `css[]`, `js[]`, `ogImage`, `titleSuffix`, `jsonLd`, `robots` (`noindex` → excluded from sitemap). `src/freebies/pages.cjs` exports an array (M4) that includes `require('./lab/pages.cjs')` (M5). `src/pages.cjs` appends the freebies array.

### C-4 Public static endpoints (M2/M4 → browser, E2E)
`/freebies/data/version.json` = `{catalog_version, generated_at, last_success_at, pipeline_status}` (short TTL via `_headers`); `/freebies/data/catalog.json` (trimmed public index for client search); `/freebies/feed.xml` (RSS of real changes). Client polls version.json every 60–120 s only while visible, with jitter/backoff; shows a non-shifting "New discoveries available" control.

### C-5 Eligibility (single predicate)
`river/shared/eligibility.cjs` exports `isPublicEligible(resource, now)` (M2 owns; M1 creates the stub with the contract). Used by export-snapshot AND by the build (defence in depth) so UI/catalog.json/RSS/search/detail/sitemap stay identical (fixture Q12).

### C-6 Route map (frozen for E2E; M1 may refine slugs in data-contract.md and must notify E2E)
`/freebies/` home · `/freebies/catalog/` (search + filters via URL query: `q`, `type`, `access`, `journey`, `level`, `device`, `sort`, `page`) · `/freebies/r/<slug>/` resource detail (withdrawn/expired → honest unavailable page, `noindex`) · `/freebies/learn/` `/freebies/create/` `/freebies/build/` `/freebies/earn/` `/freebies/connect/` journeys · `/freebies/start/` Start Here · `/freebies/collections/` + `/freebies/kits/<slug>/` · `/freebies/tracks/<slug>/` · `/freebies/latest/` (chronological flow / release radar) · `/freebies/recap/` weekly recap · `/freebies/saved/` local bookmarks · `/freebies/lab/` + `/freebies/lab/<tool>/` · `/freebies/about/` (methodology, verification levels, corrections/takedown, privacy) · `/freebies/feed.xml` · `/freebies/data/version.json` · `/freebies/data/catalog.json` · case study `/work/ai-freebies-river/`.

## Code Layout
```
src/pages.cjs                     existing (M1 wires freebies array; M6 adds Work entry)
scripts/build-site.cjs            existing (M1 optional fields/river layout; M6 footer link)
scripts/validate-freebies.cjs     M1 (M4/M2 may extend checks via their own modules it requires)
src/freebies/                     M4 (templates/*.cjs, data.cjs, river.css, river.js, og/)
src/freebies/lab/                 M5 (pages.cjs, tools/*.js, lab.css)
assets/freebies/                  M4 (original art, provenance.md)
content/freebies/                 M3
data/freebies/catalog.snapshot.json  M1 creates empty-valid; M2 export writes; M6 commits real one
river/                            M2 (adapters/, lake/, refine/, publish/, shared/, migrations/{lake,catalog}/, worker/, cli)
tests/unit|integration|contract/river/  M2 · tests/unit/content/ M3 · tests/unit/freebies/ M4 · tests/unit/lab/ M5
tests/fixtures/                   M1 creates; each milestone owns its own subfolder
tests/e2e/, playwright.config.*   E2E track
docs/freebies/                    M1 (adr/, reference-architecture.md, data-contract.md, threat-model.md, source-policy.md, design-system.md, audit-tools.md, ownership.md, schemas/); M2 (runbook.md, budget.md, setup.md); M3 (content/); M6 (case-study evidence, sharing/, benchmark.md, role-evidence.md); M7 (evidence/, final-review.md, NEXT_STEPS.md)
.github/workflows/freebies-ci.yml M1 (mocks only, no secrets)
package.json / package-lock.json  M1 owns until M6; M2–M5 must NOT edit (request needed scripts/deps via handoff → root)
```

## Shared-workspace rules (all milestones, all agents)
1. Single working tree, branch `feat/freebies-river`. Commit ONLY your owned paths with explicit `git add <paths>`; never `git add -A`, `git stash`, `git reset --hard`, `git checkout -- .`, rebase, or force-push. Never commit secrets, `.agents/`, or incidental `docs/overhaul/qa/*.json` churn.
2. Generated `build/` changes are committed only by M6/M7. Other milestones may run builds locally but must simply not stage `build/` (and must not run checkout/reset on it either).
3. Serialize builds/tests that touch `build/` or shared ports: wrap with `flock /tmp/newsite-build.lock <command>`; log start time in your `progress.md`.
4. Local servers: pick a free port (not 3333 unless solo); kill servers you start.
5. No network writes anywhere except `git push` of the feature branch (M7, or when an orchestrator explicitly asks). Bounded authenticated GitHub reads allowed for M2/M3/M6 with token from env only.
6. Integrity: no hardcoded test results, facade implementations, fabricated metrics/evidence, fake ratings/freshness/testimonials. Forensic audit veto is binary.

## Decisions log
- 2026-11-28 Static-first + committed last-known-good snapshot; pipeline runs locally (libSQL file lake, local D1 / D1-compatible adapter); live provisioning deferred with exact setup docs (survey consensus).
- 2026-11-28T02:38:03Z Model authorization: User explicitly authorized Hydrogen High exclusively for all Teamwork roles (`Model: "inherit"` on every subagent invocation), superseding the Claude-only model restriction in v8 while preserving all other requirements.
- Jev: advisory only; never a build/runtime dependency; `npm run test:jev` never run.
- Mockup: visual guidance only; do NOT reproduce fake ratings, Hot/Trending badges, "5m ago", notification bell, "OPEN SOURCE" slogan, invented tool names. Hero art: original layered SVG/raster created in-repo with provenance; commissioned art is an owner follow-up.
- Owner-approval items deferred to PR review: template redistribution license, final art, public case-study claims, live deploy.
