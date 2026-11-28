# Project State — AI Freebies River (`cyrusalcala.com/freebies`)

**Last Updated:** 2026-11-28T06:16Z  
**Branch:** `feat/freebies-river` (branched from `main` @ `3ec9986e43b80999ac520d8481777a68b988eaac`)  
**Estimated Overall Completion:** **~75%** (Foundation, Curated Content, Lake/Refinery, Frontend SSG, AI Lab tools, and E2E suite are implemented; M2b Publication Gateway/CLI, M5 3 remaining security/a11y fixes, M6 real snapshot integration + Case Study, and M7 final E2E/QA/PR remain).

---

## 1. Milestone Status Matrix

| Milestone | Scope | Status | Evidence & Notes |
|---|---|---|---|
| **M1 — Foundation & Frozen Contracts** | Branch, schemas, `eligibility.cjs`, `build-site.cjs` river layout, `validate-freebies.cjs`, CI workflow, Phase-A docs (`docs/freebies/`) | **Verified Complete (100%)** | Committed at `68e3150` & hardened at `59bc780`. Passes `tests/contract/m1-foundation.test.cjs`. |
| **M3 — Content & Curation** | `content/freebies/**` (27 sources, 162 resources, 6 kits incl. Filipino Starter Path, 3 tracks, journeys, synonyms, templates), `docs/freebies/content/`, `tests/unit/content/` | **Implemented (100%), Iter 2 Verification Pending (~95%)** | Committed at `9c8a027` + Iter 2 fix `d2a62cb` (aligned M5 lab slugs, bidirectional kit/track links). `npm test` content tests pass; Iter 2 verifier wave was interrupted by quota. |
| **M2a — River Lake, Adapters & Refinery** | `river/shared/`, `river/lake/`, `river/migrations/lake/`, `river/adapters/`, `river/refine/`, `tests/unit/river/`, `tests/integration/river/`, `tests/fixtures/m2/` | **Implemented, Pending Commit & Final Gate (~90%)** | Exists in working tree (uncommitted); 29/29 M2a tests pass inside `npm test` (total 100/100 unit/integration tests green). Iter 2 verification wave interrupted. |
| **M2b — Publication Gateway, D1 Catalog, CLI, Worker & Ops Docs** | `river/publish/`, `river/migrations/catalog/`, `river/cli.ts`, `river/worker/`, `docs/freebies/{runbook,budget,setup}.md`, Q1–Q14 integration/contract tests | **Unimplemented (0%)** | Must be built next (`package.json` already wires `river:ingest`, `river:refine`, `river:publish`, `river:state`, `river:export` to `node river/cli.ts`). |
| **M4 — `/freebies` Frontend & Digital Paradise Art** | `src/freebies/**` (excluding `lab/`), `assets/freebies/**`, `tests/unit/freebies/**`, `tests/fixtures/m4/` | **Implemented, Pending Commit & Iter 2 Verification (~95%)** | Exists in working tree (uncommitted). Iter 2 worker resolved all 8 Iter 1 defects; builds 43 pages, `validate` 0 errors, `lint:css` 0 errors, all M4 unit tests pass. |
| **M5 — AI Lab (6 Deterministic Tools)** | `src/freebies/lab/**`, `tests/unit/lab/**`, `tests/fixtures/m5/` | **Implemented (~95%), 3 Concrete Defects Identified** | Exists in working tree (uncommitted). Iter 2 verification: Reviewers 1/2 `APPROVE`, Auditor `CLEAN`, Challengers found 2 ReDoS bypasses in `L3` (`template-validator.js`) and 1 axe `scrollable-region-focusable` defect in `L6` (`pages.cjs`). |
| **E2E — Opaque-Box Playwright Suite** | `TEST_INFRA.md`, `playwright.config.mjs`, `tests/e2e/**` (12 spec files, 774 matrix tests across 6 projects) | **E2E-M1 Verified (100%); E2E-M2 Implemented (~95%)** | Exists in working tree (uncommitted). E2E-M1 passed 5/5 gate. E2E-M2 applied Cycle 6 surgical fixes; Cycle 6 verification + `TEST_READY.md` + full live run against populated `build/` remain. |
| **M6 — Pipeline Integration, Case Study & Sharing** | Run real pipeline -> `data/freebies/{catalog.snapshot,version}.json`; `/work/ai-freebies-river/`, Work/footer links, QR slide, `benchmark.md`, `role-evidence.md`, committed `build/` | **Unimplemented (0%)** | Blocked on M2b + M3 + M4 + M5 commits. |
| **M7 — Final E2E, Tier-5 Hardening, Quality Wave & PR** | Run full E2E Tiers 1–4 on populated `build/`, Tier-5 challengers, Lighthouse, `impeccable detect`, final reviews, `NEXT_STEPS.md`, open PR (no merge/deploy) | **Unimplemented (0%)** | Blocked on M6. |

---

## 2. Requirement Classification Summary

- **Verified (Committed & Gate-Passed):**
  - M1 foundation contracts, JSON schemas (`docs/freebies/schemas/*.schema.json`), `river/shared/eligibility.cjs`, scoped `/freebies/*` CSP `_headers`, `scripts/build-site.cjs` River layout support, `scripts/validate-freebies.cjs`, `.github/workflows/freebies-ci.yml`, `tests/contract/m1-foundation.test.cjs`.
  - E2E-M1 (`TEST_INFRA.md`, `playwright.config.mjs`, `tests/e2e/helpers/{opaque,static-server}.mjs`, `home-nav`, `journeys`, `catalog-search`, `resource-detail`, `kits-tracks`).
- **Implemented-but-Unverified (In Repo, Passing `npm test` / `build` / `validate`, Needs Commit + Verification Gate):**
  - M3 Iter 2 commit (`d2a62cb`): canonical lab slugs & bidirectional kit/track links.
  - M2a (`river/adapters/`, `river/lake/`, `river/migrations/lake/`, `river/refine/`, `river/shared/{config,hash,redact,types}.ts`).
  - M4 (`src/freebies/{assets,data,escape,river.css,river.js,og/*,templates/*}`, `assets/freebies/*`).
  - E2E-M2 Cycle 6 (`ai-lab`, `freshness-feeds`, `bookmarks-share`, `case-study-regression`, `security-a11y-mobile`, `tier3-pairwise`, `tier4-scenarios`).
- **Partially Implemented (Known Exact Defects to Fix):**
  - M5 AI Lab: all 7 routes (`L0`–`L6`) work and pass unit tests, **except** 3 concrete defects logged in `.agents/teamwork/sub_orch_m5_lab_gen2/challenger1_iter2_handoff.md` and `challenger2_iter2_handoff.md` (see `REMAINING_WORK.md`).
- **Unimplemented:**
  - M2b (`river/publish/**`, `river/migrations/catalog/**`, `river/cli.ts`, `river/worker/**`, `docs/freebies/{runbook,budget,setup}.md`, Q1–Q14 gateway/D1 tests).
  - M6 (real `catalog.snapshot.json` + `/work/ai-freebies-river/` + sharing/evidence docs + committed `build/`).
  - M7 (full E2E Tiers 1–4 against populated catalog, Tier-5 hardening, Lighthouse, `impeccable detect`, final review, `NEXT_STEPS.md`, PR).
- **Intentionally Deferred (Per Master Prompt / `PROJECT.md`):**
  - Live Cloudflare D1 / Turso / Worker Cron provisioning & live Pages deployment (requires owner account credentials & explicit approval).
  - Optional features marked `DEFER`: `C12`, `F44`, `F45`, `L7`.
