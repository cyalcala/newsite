# AI Freebies River — Workstream & File Ownership Map (Deliverable D6)

**Document Status:** Phase-A Frozen Ownership Contract  
**Date:** 2026-11-28  
**Branch:** `feat/freebies-river` (branched from `main` @ `3ec9986e43b80999ac520d8481777a68b988eaac`)

---

## 1. Milestone Ownership Matrix

| Milestone | Owned Paths (Exclusive) | Delivered Features & Artifacts |
|---|---|---|
| **M1 — Foundation & Frozen Contracts** | `.gitignore`, `.stylelintrc.json`, `.github/workflows/freebies-ci.yml`, `package.json` & `package-lock.json` (until M6), `scripts/build-site.cjs`, `scripts/validate-freebies.cjs`, `scripts/run-tests.cjs`, `src/freebies/pages.cjs` (stub), `src/pages.cjs` (append stub), `river/shared/eligibility.cjs`, `docs/freebies/schemas/*.schema.json`, `data/freebies/{catalog.snapshot,version}.json`, `tests/fixtures/{README.md,synthetic.cjs}`, `tests/contract/m1-foundation.test.cjs`, `docs/freebies/{adr/0001-architecture,reference-architecture,data-contract,threat-model,source-policy,ownership,design-system,audit-tools}.md` | S3, S5, S6, Q15 (tooling install/config), Q17 (byte-identical portfolio guard), D1, D2, D3, D4, D6, D9, D11. |
| **M2 — River Pipeline** | `river/**` (excluding frozen `river/shared/eligibility.cjs`), `river/migrations/{lake,catalog}/*.sql`, `tests/{unit,integration,contract}/river/**`, `tests/fixtures/m2/**`, Worker cron config (placeholders only), `docs/freebies/{runbook,budget,setup}.md` | I1–I7, R1–R8, P1–P9, S1, S4, Q1–Q14, O1–O3, F43, C2/C10 classifier/rubric code, D5, D7, D8, D22 (pipeline). |
| **M3 — Content & Curation** | `content/freebies/**`, `tests/unit/content/**`, `tests/fixtures/m3/**`, `docs/freebies/content/**` | C1 (>=100 verified entries target; honest shortfall allowed), C3, C4, C5 (6 kits), C6 (Filipino Starter Path), C7 (3 tracks), C8 (original templates), C9 (starters except recruiter), C11 (source registry), F46 (data facets), D16. |
| **M4 — `/freebies` Frontend Experience** | `src/freebies/**` (excluding `src/freebies/lab/**`), `assets/freebies/**`, `tests/unit/freebies/**`, `tests/fixtures/m4/**` | F1–F43 (render), F46 (UI), F47, N1 (byline), N6, S2. Develops against synthetic fixture without shipping fixture data. |
| **M5 — AI Lab (6 Tools)** | `src/freebies/lab/**`, `tests/unit/lab/**`, `tests/fixtures/m5/**` | L0 (hub) + L1–L6 deterministic browser-first utilities (L7 deferred & documented). |
| **M6 — Integration, Case Study & Sharing** | Real pipeline run → `data/freebies/{catalog.snapshot,version}.json`; `/work/ai-freebies-river/` + Work/footer links in `src/pages.cjs` & `scripts/build-site.cjs`; `docs/freebies/{sharing/,benchmark.md,role-evidence.md}`; regenerated `build/` committed | N1 (about/creator), N2, N3, N4, N5 (QR closing slide), N7, C9 (recruiter), D10, D17, D18. |
| **M7 — Final QA, Hardening & PR** | `docs/freebies/{evidence/,final-review.md,NEXT_STEPS.md}` + targeted defect fixes coordinated with owners; branch push & PR open (no merge/deploy) | Q16, D12–D15, D19–D21, §4 quality gates, independent Creative/UX/Technical review wave. |
| **E2E Testing Track (Parallel)** | `tests/e2e/**`, `playwright.config.*`, `TEST_INFRA.md`, `TEST_READY.md` | Opaque-box Playwright + axe + visual + responsive E2E suite (Tiers 1–4 + Tier 5 challengers). |

---

## 2. Shared-Workspace & Coordination Rules

1. **Single Working Tree on `feat/freebies-river`:** Commit only owned paths using explicit `git add <paths>`. Never run `git add -A`, `git stash`, `git reset --hard`, `git checkout -- .`, rebase, or force-push.
2. **Protected & Untracked Files:** Never modify `PROJECT.md`, `.agents/` (gitignored), `va-freelance-hub`, or `Hypercore`. Discard incidental `docs/overhaul/qa/static-validation.json` churn from `npm run validate` (`git checkout -- docs/overhaul/qa/static-validation.json`).
3. **`build/` Ownership:** Only M6 and M7 commit regenerated `build/`. M1–M5 run `build` locally for verification without staging `build/` (and never delete `build/`).
4. **Locking & Ports:** Serialize all commands touching `build/` or shared test ports with `flock /tmp/newsite-build.lock <cmd>`.
5. **`package.json` Freeze:** Owned by M1 until M6. M2–M5 request any needed scripts/deps via orchestrator handoff rather than editing `package.json`.
6. **Contract Sync Rule:** Any schema or route change after M1 requires updating `docs/freebies/schemas/*.schema.json`, `docs/freebies/data-contract.md`, and notifying the root orchestrator and E2E track.
