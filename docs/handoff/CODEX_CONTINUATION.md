# AI Freebies River continuation

Resume `cyalcala/newsite` on `feat/freebies-river`. The incoming checkpoint was `b90ca43eec629474bad70b8ae03feb104de3f4a2`. The earlier continuation sections instructing a redo of M5 and M2b are superseded by the commits at `2196aa5` and `277bea0`.

1. Read [project status](PROJECT_STATE.md), [remaining work](REMAINING_WORK.md), [verification](VERIFICATION_STATUS.md), [architecture](ARCHITECTURE_DECISIONS.md) and [deployment](DEPLOYMENT_STATUS.md). The [Master Prompt v8 and amendments](ORIGINAL_REQUIREMENTS.md) preserve the original brief.
2. Use the Node 22 line. `npm ci`, `npm run build`, `npm run validate`, `npm run lint:css`, `npm test`, and `npm run test:jev:offline` are the checkpoint commands. Run Playwright’s installed browser versions from its default cache or the environment’s configured path. [Test setup](../../TEST_READY.md) records the full matrix.
3. [Local and production setup](../freebies/setup.md) describes the tested local D1 binding and the separate credentialed rehearsal. Keep proof from local tests separate from provider measurements. [The next steps](../freebies/NEXT_STEPS.md) record the owner’s review gate.
4. Keep an ordinary fast-forward feature branch checkpoint and a draft PR. Treat preview, merge, production deployment, DNS, billing and third-party changes as separate owner decisions.
5. The static River is live. Use the [scoped static release](../freebies/setup.md#publish-the-static-river) for an approved update. The current studio Pages build comes from `6bbf335` and is unavailable in this checkout.

## AI Pocket Guide · November 28, 2026

The AI Pocket Guide is live from the reviewed branch. See DEPLOYMENT_STATUS.md for the verified release and rollback versions. Review the downloadable PDF or open the HTML inside the ZIP. For editorial updates, edit src/freebies/pocket/cards.json and run node scripts/export-pocket-guide.cjs with Playwright Chromium and zip available, then rebuild and validate.

## River Field Kit · November 28, 2026

Field Kit source lives in src/freebies/toolkit. The ordinary site build generates the manifests, worker and self-contained HTML files. The .txt download URLs serve an HTML filename via Content-Disposition. Run tests/e2e/field-kit.spec.mjs for editable inputs, exports, manifests and offline behavior.

## Public resource library

See [the market review](../freebies/public-offer-research.md) and [library verification](../freebies/library-verification.md). For recurring review use Node 22 and run `npm run river:public-intake` from the repository root with outbound HTTPS available. Retain .river-local/public-intake/history.sqlite between runs. The command prints review candidates and reserves at most one attempt per seven days. On failure inspect the recorded reason. Re-review changed source terms before editing their fingerprint. For approved new candidates add editorial records, use the documented ingest/refine/publish/export sequence and compare the last known good snapshot before proposing publication. A weekly editorial task was registered separately. The database-backed production scheduler needs the existing provider rehearsal.

Continue from catalog version 3 and the live deployment in DEPLOYMENT_STATUS.md. The public evidence export is at /freebies/data/usefulness.json. Use the 28 November library evidence as the baseline for future source and accessibility reviews.

## Dedicated environment handoff

Use the [dedicated environment guide](DEDICATED_ENVIRONMENT.md) for the GitHub checkout, offline backup restore, verification baseline and restart commands.

## Continuation checkpoint · November 29, 2026 (Snapshot v11)

- **Branch & PR:** `feat/freebies-river` on `cyalcala/newsite` ([Draft PR #1](https://github.com/cyalcala/newsite/pull/1)), backup tag `river-handoff-2026-11-29`.
- **Completed since Snapshot v3:**
  - M1 primary-source ingestion + Snapshot `v11` (`262` active resources across `357` static pages, including `fullstack-deep-learning`, `openai-developers`, and `n8n-self-hosted-ai-starter-kit`).
  - M2 effort modes, `12` declarative quick-win collections (`content/freebies/quick-wins.json`), `21` free-alternative comparisons (`alternatives.json`), transparent ranking (`ranking.config.json` with strict `validateRankingConfig` bounds), and all M2 challenger fixes.
  - M3 `/freebies/filipino/` bilingual guide, Tagalog/Taglish search synonyms, Data-saver / Lite mode (`Save-Data` / `2g` auto-detect + persistent toggle), `no_account` / `no_code` / `commercial` / `local` catalog filters, and `Copy upstream address` detail action.
  - M4 `/llms.txt`, `/freebies/llms.txt`, `/freebies/data/agent-index.json`, `/freebies/data/licensing.json` (`authorization_status: "approved"` for `CC0-1.0` prompts, `CC-BY-4.0` guides, `MIT` templates; `relicensing_permitted: false` on third-party entries), and `docs/freebies/agent-access.md`.
  - M5 [`docs/freebies/competitive-intelligence.md`](../freebies/competitive-intelligence.md), updated [`docs/freebies/budget.md`](../freebies/budget.md), and `283/283` Chromium Playwright + Axe verification across all 15 `tests/e2e/*.spec.mjs` files.
- **Remaining work for Codex:**
  1. Run full 6-browser Playwright (`chromium`, `firefox`, `webkit`) + `tsc --noEmit` + Lighthouse CI in an environment with Playwright browsers and `typescript` installed.
  2. Manually verify Pexels (`pexels.com`, returned HTTP 403 to automated fetches), upgrade the 33 placeholder-license records with cited upstream license clauses, and enrich per-tool `limits`/`cost_notes` across the 77 McStumble entries.
  3. After owner review of PR #1, run the authenticated Cloudflare release (`docs/freebies/setup.md#publish-the-static-river`) for `ai-freebies-river-static` and run the isolated D1/Turso rehearsal before enabling scheduled automation.

## Follow-up checkpoint · catalog v13

Use the v13 snapshot for the next release review. GitHub Pages and MIT 6.S191 have source-backed licence notes. Snapshot regeneration preserves the weekly intake reservation database. See [verification status](VERIFICATION_STATUS.md) for the local release rehearsal and [remaining work](REMAINING_WORK.md) for source and provider checks.

## Follow-up checkpoint · catalog v15

Pexels is a link-only resource, Pika’s listing was withdrawn after a free-access correction, and all 77 McStumble utilities now have individual format, usage or output notes. For source decisions and the release evidence, see [the follow-up review](../freebies/antigravity-continuation.md). Root `/llms.txt` remains part of the separate studio deployment.

## River Next · 2026-12-05

Resume from feat/river-next-workspace and read the review ledger before editing. Visual reference commit 34af74d is immutable. Use the linked reproduction commands to compare subsequent builds. [Review ledger](../freebies/river-next/README.md) · [Issue #2](https://github.com/cyalcala/newsite/issues/2)

## River Tools & Finalization Checkpoint · 2026-12-07

- **Branch & PR:** Resume from `feat/river-next` (stacked on PR #3 `21e462a`, Draft [PR #5](https://github.com/cyalcala/newsite/pull/5), `Refs #2`). Leftover `/tmp/pr3` worktree has been removed (`git worktree list` shows only the main workspace).
- **Verification commands:**
  - `npm run build && npm run validate && git checkout -- docs/overhaul/qa/static-validation.json`
  - `npm run lint:css`
  - `npm test`
  - `npm run test:jev:offline`
  - `node --test tests/unit/freebies/visual-preservation.test.cjs`
  - `LEAN=~/.local/lean/lean-4.36.0-linux/bin/lean formal/check-lean-core.sh`
  - `npx playwright test --project=chromium-desktop --project=chromium-mobile --workers=2 --retries=0`
- **Next steps:** See [ASTRA_FINALIZATION.md](ASTRA_FINALIZATION.md) and [REMAINING_WORK.md](REMAINING_WORK.md) for owner review, optional Firefox/WebKit E2E and Mathlib/Lake CI runs, merge, and Cloudflare Pages / scoped Worker deployment.

## Astra Finalization Complete · 2026-12-08

- **Status:** All reconciliations for Draft [PR #5](https://github.com/cyalcala/newsite/pull/5) (`feat/river-next` → `main`, `Refs #2`) are complete and locally verified: 521/521 `npm test` (with `qpdf`/`pdfinfo`), 50/50 Lean 4.36.0 + Mathlib theorems (`formal/check-lean.sh`), TLC TLA+ (`formal/check-tla.sh`), full 6-browser Playwright matrix (`940 passed, 14 intentional skips, 0 failed`), 10-route `npm run lighthouse` mobile budgets (30/30 runs), `npm audit --omit=dev` (0 vulnerabilities), and `visual-preservation.test.cjs` (2/2).
- **Next steps:** Await owner review of PR #5 and GitHub Actions CI run before merge and separate production deployment approval. See [ASTRA_FINALIZATION.md](ASTRA_FINALIZATION.md).


## Release candidate · December 12, 2026

Use [PR #5](https://github.com/cyalcala/newsite/pull/5) and its final checks as the source of merge status. PR #3 is fully contained in #5. Its earlier verification findings are historical.


## Candidate v19 Checkpoint · December 20, 2026

- **Resume from:** Working tree on `main` (base `8412656ac8494da4e235d9b9193800c0992d3b82`), catalog **v19** (`282` active, `27` decision guides, `41` offer profiles, `8` end-to-end paths, `10` substantive change events).
- **Daily/Weekly/Emergency commands & release/rollback runbook:** See [docs/freebies/operating-routine.md](../freebies/operating-routine.md), [release-manifest-2026-12-20.json](../freebies/release-manifest-2026-12-20.json), and [release-acceptance-2026-12-20.md](../freebies/reports/release-acceptance-2026-12-20.md).
- **Quick verification command:**
  ```sh
  npm run build && npm run validate && npm run lint:css && npm test && npm run test:jev:offline
  git checkout -- docs/overhaul/qa/static-validation.json
  ```
- **Next owner-gated step:** Review candidate diff and release acceptance report; if approved for live release, run `CONFIG_PATH=$(node scripts/prepare-river-route.cjs) && npx wrangler deploy --config "$CONFIG_PATH"` with owner Cloudflare credentials, then verify with `npm run river:parity`.
