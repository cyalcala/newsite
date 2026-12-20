# Remaining work

## Review branch

The local delivery and verification are recorded in [final review](../freebies/final-review.md). [Draft PR #1](https://github.com/cyalcala/newsite/pull/1) carries the build and evidence for review. Use its Checks tab for the hosted rerun.

The owner-approved static launch is live on its own routes. [The deployment record](DEPLOYMENT_STATUS.md) preserves the Cloudflare version, checks and reason for keeping FRAME / FORM on Pages.

## Owner release gate

- Independently review visual quality, accessibility, source evidence and public portfolio claims. Approve template redistribution rights and check the QR code on physical phones.
- With authorized credentials and confirmed allowance, run the [isolated rehearsal](../freebies/setup.md). Measure real account headroom and provider cost before deciding on a refresh cadence.
- Consider merging the review branch or releasing a later update after the separate approval in [next steps](../freebies/NEXT_STEPS.md).

## AI Pocket Guide · November 28, 2026

The owner approved the guide for release and the public downloads passed verification. First-time visitor usefulness and willingness to share require real feedback.

## River Field Kit · November 28, 2026

Native install and launch were verified using a clean Chromium desktop profile. Physical iPhone/Android home-screen installation and observation of real visitors remain open.

## Public resource library

Observe the first scheduled editorial review and check retention of local intake state across environments. Verify corrections against the original public source before the next edition. Per-device and per-file testing of 77 third-party utilities is incomplete. The public PAKS profile identifies its community; a public price and syllabus could not be established. No paid teaching or hands-on coaching equivalence has been established. Production D1/Turso capacity, physical-device use and independent human sign-off remain open.

## M1 follow-ups · 29 November 2026

- Pexels (license and API terms) could not be fetched by any automated route (HTTP 403); verify manually before adding.
- OpenRouter and Gemini free-tier limits change often; re-verify on a schedule. The OpenRouter list of `:free` models was 10 IDs on 29 November, while its pricing page said "25+"; no static model list is published.
- Per-course cost on OpenAI Academy, the contents of Curious Refuge "Try Free", and whether Rundown guides need a login were not established.
- `commercial_use: unknown` now applies to 94 records (83 existing: 77 utilities with no stated terms, five repositories with no declared licence, Hugging Face Spaces; plus eight new records whose publishers state no reuse terms on the pages read). It fell for none of the existing records; Mixkit, Freesound and Langflow docs were moved to `unknown` after review (per-item or unstated licences); ComfyUI docs states GPL-3.0 per the GitHub API. Owners need to confirm those terms with the publishers.
- `zotero` upsell filled from zotero.org/storage (300 MB free; paid 2 GB/6 GB/unlimited). `drawio` (its page says "No Paywalls", Apache 2.0) and `datatalks-*` (READMEs say the courses are free; only ~$1-5 API credits mentioned) show no paid upsell on their pages, so no upsell was invented. Their unsupported `free_public_with_optional_paid` class was changed to `free_hosted_no_expiry` in M1 review round 3.
- Schema has no `mixed` commercial_use value: Freesound, Mixkit and Langflow docs are `unknown` with explanatory licence text. Consider adding `mixed` to the schema in a later milestone.
- The local lake was rebuilt, so the snapshot was merged with the prior one to keep original `first_published_at`, ranks and change history. A persistent lake would remove that step. The merge is committed as `scripts/regenerate-snapshot.cjs` + `scripts/merge-snapshot-history.cjs` and documented in `docs/freebies/snapshot-regeneration.md`.

## M1 review round 3 · 29 November 2026

- Fixed: `river/refine/classify.ts` capped `license.code/weights/content` at 80 characters (16 records lost text such as "Reuse rights not granted; link only."). Cap is now 400, the schema declares matching `maxLength` (spdx 80), and the snapshot was regenerated; a test compares content licence text to the snapshot.
- 30 records with placeholder terms "Proprietary / Upstream Terms" and `commercial_use: allowed` were moved to `unknown` with text saying terms were not verified. No vendor terms pages were read, so none was upgraded. Owners should verify real terms (e.g. Notion, Loom, DaVinci Resolve, Google AI Studio, forum ToS) and restore `allowed` only with a cited clause. 33 further placeholder records remain (noncommercial_only/restricted/unknown) and also need real licence text.
- 85 records had summary = use_cases[0] = free_portion verbatim. Summaries are now neutral descriptions (title-derived for the 77 McStumble tools; one-line product descriptions for 8 classics) and free_portion states the listing fact. Remaining gap: the 77 McStumble records still share identical `limits`/`cost_notes` text, `use_cases` are editorial example tasks not publisher claims, and per-tool descriptions from the publisher pages were not collected.
- Not addressed (from challenger F2/F4): templated hardware strings ("Standard laptop/desktop (8 GB RAM)" x70, "Any modern phone or desktop browser" x55), identical content-level `rank.reasons`, and `canonical_url` trailing-slash normalisation in the snapshot.

## After M2–M5 (current state)
- Owner-approved open reuse (`CC0-1.0` original prompts, `CC-BY-4.0` original guides, `MIT` original templates) is now active (`authorization_status: "approved"`) across `content/freebies/templates/*`, `/freebies/data/licensing.json`, and `/freebies/about/`.
- Effort bands remain estimates derived from setup/type/GPU fields rather than per-resource timed measurements (`effort.json` records 31 `unclassified_ids` rather than guessing).
- `no-credit-card` collection remains deliberately narrow (1 verified match) because the catalog schema has no structured credit-card-required boolean; enrich via verified upstream evidence in future intake runs.
- `alternatives.json` currently covers 21 editorial paid-tool comparisons; expand as new verified free catalog resources land.
- Pexels remains excluded until manually verified. The cloud proxy denied access to Pexels and McStumble. The 77 McStumble records still share generic `limits`/`cost_notes`. Catalog v13 replaced two placeholder licences with GitHub Pages and MIT 6.S191 source evidence. The other 31 still await upstream clause verification.
- E2E coverage: All 15 Chromium Playwright specs (`283/283` cases across `chromium-desktop` and `chromium-mobile` using system Google Chrome) passed on the final build; Firefox & WebKit browsers are not installed in this VM (`~/.cache/ms-playwright` absent) and await CI.
- Deployment: `feat/freebies-river` pushed for Draft PR #1; Cloudflare Wrangler has no interactive auth token in this VM, so live Worker deployment (`ai-freebies-river-static`) requires running `docs/freebies/setup.md#publish-the-static-river` with owner Cloudflare credentials.

## After the v15 source review

The earlier Pexels exclusion, generic McStumble notes and missing licences for eight named services were addressed. Twenty-two records still carry a generic upstream licence label. Exact usage caps and hands-on coverage of every McStumble utility remain open. Physical-device testing, the first scheduled editorial run and provider headroom are separate verification items. See [the follow-up review](../freebies/antigravity-continuation.md).


## After the mathematics-first hardening

- Owner release actions are listed in the [MATH_HANDOFF release checklist](../freebies/MATH_HANDOFF.md#release-checklist-owner-approval-required).
- The GitHub fetcher now enforces registry rate budgets. A cross-run hourly request ledger is still open.
- Retention pruning is not scheduled.
- Pexels terms refuse automated fetches and need a manual re-check.
- Catalog v17 added records for technical writing, hosting and APIs, marketing, freelancing, agents and AI filmmaking. Workflows and templates is still thin, because no template gallery stated its free status clearly enough.

## River Next · 2026-12-05

Release requires owner review of the screenshots and final verification ledger. Subsequent work includes versioned project import/export and additional independently verified workflows. The expansion counts remain targets. [Review ledger](../freebies/river-next/README.md) · [Issue #2](https://github.com/cyalcala/newsite/issues/2)

## River Tools & PR #5 Release Gate · 2026-12-07

Completed on `feat/river-next` (Draft [PR #5](https://github.com/cyalcala/newsite/pull/5), `Refs #2`):
- E2E timeout fixes in `tests/e2e/ai-lab.spec.mjs:494` and `tests/e2e/freshness-feeds.spec.mjs:562` (without weakening assertions).
- Full verification gate passed (`build`, `validate`, `lint:css`, `npm test` 519/519 active, `test:jev:offline` 8/8, `visual-preservation.test.cjs` 2/2, `formal/check-lean-core.sh` 13/13 theorems, Chromium desktop/mobile Playwright 311/311 active), and `/tmp/pr3` worktree removed. See [ASTRA_FINALIZATION.md](ASTRA_FINALIZATION.md).

Remaining before PR #5 merge and deploy:
1. **Owner review** of PR #5 (`feat/river-next`), `docs/freebies/river-next/screenshots/`, and [ASTRA_FINALIZATION.md](ASTRA_FINALIZATION.md).
2. **Optional Firefox/WebKit E2E runs** (`firefox-desktop`, `firefox-mobile`, `webkit-desktop`, `webkit-mobile` — browsers are installed under `/opt/ms-playwright`, not run locally).
3. **Optional Mathlib/Lake Lean build** (`Rank.lean`, `Eligibility.lean`, `Discovery.lean` — 37 theorems) in CI if desired.
4. **Optional `qpdf`/`pdfinfo` PDF validation** in an environment with `qpdf` and `pdfinfo` installed on `PATH` (currently skipped in `npm test`).
5. **Gateway snapshot archiving (post-PR #5 enhancement):** archiving per-version resource snapshots in the publication gateway so `/freebies/signal/` can compute field-level historical diffs (currently states the v17 single-snapshot limitation honestly).
6. **Merge & Cloudflare Pages / scoped Worker deploy** after explicit owner approval.

## After Astra Finalization Reconciliation · 2026-12-08

Items 2, 3, and 4 above are now **complete and verified** on `feat/river-next` (PR #5 → `main`):
- Full 6-browser Playwright matrix (`chromium`, `firefox`, `webkit` × desktop + mobile): **940 passed, 14 intentional skips, 0 failed**.
- Full Lean 4.36.0 + Mathlib proof suite (`formal/check-lean.sh`): **50/50 theorems passed** (`Compass`, `Compose`, `Discovery`, `Eligibility`, `Rank`), plus TLA+ / TLC (`formal/check-tla.sh`) safety, liveness, and expected `NoTrigger` negative control.
- Independent `qpdf`/`pdfinfo` PDF validation inside `npm test`: **521/521 passed, 0 skipped**.
- Mobile Lighthouse CI budgets (`npm run lighthouse`, 10 routes incl. `/freebies/tools/` & `/freebies/compass/`): **30/30 runs passed**.

Only owner-gated and post-PR #5 items remain:
1. **Owner review & merge** of Draft PR #5 (and closing superseded Draft PR #3) after inspecting CI checks and screenshots.
2. **Owner-approved production deployment** (Cloudflare Pages / scoped Worker) and physical budget-Android / field Core Web Vitals validation.
3. **Post-PR #5 roadmap:** gateway per-version snapshot archiving for `/freebies/signal/` historical diffs, cross-run hourly rate ledger, and progressive expansion toward Issue #2 long-term inventory targets.


## Release candidate · December 12, 2026

The [PR #5 checks](https://github.com/cyalcala/newsite/pull/5/checks) govern the merge. Retain physical low-cost handset coverage and historical Signal comparisons as future work. Production release and unattended publication require separate approval.


## Candidate v19 Remaining Actions · December 20, 2026

Only owner-authorized external operations and physical/field checks remain:
1. **Owner-approved scoped Worker deploy (`ai-freebies-river-static`):** Push/merge candidate v19, run `CONFIG_PATH=$(node scripts/prepare-river-route.cjs) && npx wrangler deploy --config "$CONFIG_PATH"`, and run `npm run river:parity` to close the live v15 → v19 gap.
2. **Scheduled cadence activation & first observed run:** Enable the cron trigger in `.github/workflows/freebies-cadence.yml` (starting in `draft_review` mode) and observe at least one real scheduled run before marking Gate 10 production continuity verified.
3. **Catalog metadata coverage gaps (reported honestly, never guessed):** `141/282` records remain `commercial_use: unknown` and `253/282` remain `access.region: null`. Continue clearing high-traffic entries via the 10-minute daily review routine before the Dec 28–29 (31-item) and Feb 26 (199-item) waves.
4. **Physical device, Philippine ISP & human usability testing:** Validate on physical low-cost Android hardware over Philippine mobile networks, test burned-in MP4 video export outside the headless Linux sandbox, collect independent human task timings (beyond single-evaluator scripted timings), and re-test bot-blocked competitor directories manually (`Toolify`, `TAAFT`, `OpenAlternative`).
5. **Formal toolchain rerun in CI:** Run `formal/check-lean.sh` and `formal/check-tla.sh` in an environment with Lean 4 + TLC installed (`compass-score.mjs` and publish gateway contracts were not altered in v19).
6. **Optional `tesda-ph` manual browser re-check:** Automated HTTP fetch returned CloudFront HTTP 403; verify manually on a standard browser before updating its `last_verified_at`.
