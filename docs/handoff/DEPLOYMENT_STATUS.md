# Deployment status

The production portfolio at `https://cyrusalcala.com` uses Pages project `cyrusalcala`. The River is live at `https://cyrusalcala.com/freebies/`. Its source remains on `feat/freebies-river`.

| Surface | Verification |
| --- | --- |
| Local platform | Node SQLite and Wrangler’s emulated D1 binding completed the 162-record pipeline. Worker bundle and D1 migration local dry runs were exercised. |
| Credentials | The owner authorized temporary Cloudflare device sessions for Pages inspection and the scoped static launch. Turso and D1 refresh credentials were outside that launch. |
| Target setup | The constrained D1 binding path requires explicit `--remote-d1` and a private Wrangler config. [Exact setup and owner controls](../freebies/setup.md) describe permissions, migrations, dry run, seed, export and preview. |
| Runtime design | Pages serves the FRAME / FORM studio. A static-assets Worker serves River and its case study. Browsing requires zero D1/Turso reads and zero paid inference. |
| Release | The first static snapshot is live. Remote ingestion quotas, scheduled refresh and device-level QR checks remain separate. |

The deployment and rollback procedures live in [setup](../freebies/setup.md) and [runbook](../freebies/runbook.md).

## Production launch, 2026-11-28

Cloudflare showed that FRAME / FORM was deployed from `6bbf335`, which was unavailable in GitHub. A full Pages direct upload of the reviewed River revision (`65629fa`) would have replaced the studio. The owner approved a static-assets Worker scoped to the River and its case study.

- Worker `ai-freebies-river-static`, version `9c407545-13d6-4914-b4bb-159246718f7b`. Its four route patterns are `cyrusalcala.com/freebies`, `cyrusalcala.com/freebies/*`, `cyrusalcala.com/work/ai-freebies-river`, and `cyrusalcala.com/work/ai-freebies-river/*`.
- FRAME / FORM remained on Pages deployment `b5fde482-e2d3-4fa5-b4bc-fd42eb7c2525`. Its homepage, Work, Lab, Useful Stuff and contact routes passed HTTP checks, and the studio stylesheet and featured image matched their prior hashes.
- The live River checks covered the canonical redirect, HTML, catalog with 162 entries, RSS, sitemap, QR, OG image, cache and security headers, case study, and expected 404. Production DNS and billing settings stayed in place. The PR remains a draft.

The [static release procedure](../freebies/setup.md#publish-the-static-river) records how to update and roll back the scoped routes.

## Reference-aligned homepage update, 2026-11-28

The live `ai-freebies-river-static` Worker serves version `4d279320-3672-4e07-b0fe-478c04b066c6` from source/build commit `ee40058`. The prior version `9c407545-13d6-4914-b4bb-159246718f7b` is the rollback target. The same four River and case study routes remain active.

Public checks verified the new homepage, exact desktop/mobile artwork and CSS, catalog version 1 with 162 resources, RSS, sitemap, QR, case study and key FRAME / FORM routes. Two studio assets matched their pre-launch hashes. [Design and verification evidence](../freebies/final-review.md#reference-aligned-homepage-revision).

## AI Pocket Guide · November 28, 2026

The owner approved publication. Source revision `af3c102` is live on the existing River routes as Worker version `29c9d7eb-af3c-44f4-8a21-dcf1c203a8ce`. The prior version `4d279320-3672-4e07-b0fe-478c04b066c6` is the rollback target. The [interactive guide](https://cyrusalcala.com/freebies/lab/prompt-builder/pocket-guide/), PDF, offline ZIP, script, stylesheet, homepage and case study matched the release files over public HTTPS. The studio homepage also responded successfully.

## River Field Kit · November 28, 2026

After explicit owner approval, release commit `4e29104` was published as static Worker version `b9548cbe-566d-43cc-a979-85103299594b` on the existing River and case-study routes. Rollback version is `29c9d7eb-af3c-44f4-8a21-dcf1c203a8ce`. The collection and five individual apps were installed and launched from public HTTPS in a temporary Chromium profile. The collection also reopened offline and recalculated a changed quote.

Twenty-nine public endpoints matched the release bytes, including the six manifests, six HTML downloads with the expected attachment filenames, homepage, Lab, case study and sitemap. The FRAME / FORM homepage responded with the expected title; its full HTML hash differed from the historical baseline. The studio stylesheet and hero image matched that baseline exactly. [Live collection](https://cyrusalcala.com/freebies/toolkit/).

## Public resource library checkpoint

The River-only production target was checked before release. Its preceding version was b9548cbe-566d-43cc-a979-85103299594b at 100 percent. See the [verification record](../freebies/library-verification.md) for the release checks.

The public library is live at https://cyrusalcala.com/freebies/library/. Workers Static Assets version 0786d2a1-1a89-4709-942d-db6c01acbb43 serves snapshot v3 on the four existing River and case-study routes. Its immediately previous rollback target is b9548cbe-566d-43cc-a979-85103299594b. The release matched 29 packaged River/case resources and checked the separate FRAME / FORM studio as the thirtieth URL. The bare River URL also redirected successfully. See [the exact checks](../freebies/evidence/library-verification.json).
## Catalog v13 release candidate

The scoped static Worker bundle passed a local Wrangler dry run and route checks. Publication requires access to the existing Cloudflare account and a record of the currently serving Worker version for rollback. The root `/llms.txt` mirror belongs to the separate studio Pages release. The scoped Worker serves `/freebies/llms.txt` and the River discovery endpoints.

## Live catalog v15 · 29 November

The approved scoped Worker release from `30abc98` is live as `d884c0d3-69d0-4e71-9158-713ce9bd8d77`. Rollback target is `0786d2a1-1a89-4709-942d-db6c01acbb43`. The deployed scope is the same four River and case-study routes. [Release and rollback evidence](../freebies/antigravity-continuation.md#live-scoped-release).

## Direct resource access redesign · 29 November

Worker version `f9ae1cce-7c07-43a6-9590-bd1b4a52d7df` serves the approved redesign from code checkpoint `d0efad4`. Rollback is `d884c0d3-69d0-4e71-9158-713ce9bd8d77`. The existing River scope serves catalog version 15. [Browser, performance and production evidence](../freebies/direct-access-review.md).

## River Next · 2026-12-05

River Next is a draft-branch change. The public home reported catalog v15 and 262 resources on December 5. The merged main baseline uses v17 and 277. Production changes require separate approval. [Review ledger](../freebies/river-next/README.md) · [Issue #2](https://github.com/cyalcala/newsite/issues/2)

## River Tools · 2026-12-07

`feat/river-next` (Draft [PR #5](https://github.com/cyalcala/newsite/pull/5), `Refs #2`) remains draft and unmerged; no production deployment has been performed. The branch builds against catalog v17 (277 active resources) with zero paid runtime dependencies. Production release requires owner review, PR #5 merge, and explicit deployment approval. See [ASTRA_FINALIZATION.md](ASTRA_FINALIZATION.md).

## Astra Finalization Candidate · 2026-12-08

PR #5 now targets `main` directly (including PR #3) with all local formal, 6-browser Playwright, Lighthouse, and visual-preservation gates green. Still draft, unmerged, and undeployed pending explicit owner approval; unattended cron publication remains disabled.


## Release candidate · December 12, 2026

The merge authorization applies only after successful mandatory checks on #5. The scoped production Worker, Pages deployment and scheduled publication controls are outside that authorization. A source rollback after a merge uses git revert -m 1 on the recorded merge SHA followed by normal validation and review.


## Candidate v19 · December 20, 2026 (Local Verified — Not Yet Deployed Live)

- **Live Production (unchanged):** `https://cyrusalcala.com/freebies/` still serves Worker `ai-freebies-river-static` version `f9ae1cce-7c07-43a6-9590-bd1b4a52d7df` (**catalog v15**, **262 active**, commit `d0efad4`). All River Next and v19 routes (`/tools/`, `/compass/`, `/signal/`, `/flow/`, `/guides/`, `/paths/`) return HTTP `404` live. FRAME / FORM (`cyrusalcala` Pages) remains independent and untouched.
- **Local Candidate v19 Ready:** Verified locally with `scripts/prepare-river-route.cjs` dry rehearsal (4 scoped route patterns only, `_headers` fixed with `! Cache-Control` detach so `/freebies/data/version.json` sends a single `public, max-age=60, must-revalidate` header).
- **Exact Manifest & Rollback Runbook:** Recorded in [release-manifest-2026-12-20.json](../freebies/release-manifest-2026-12-20.json) and [operating-routine.md](../freebies/operating-routine.md). Rollback target is `f9ae1cce-7c07-43a6-9590-bd1b4a52d7df` (subject to Scenario M expiry/takedown guard before rolling back).
- **Unattended Production Cron:** Remains **disabled** (`RIVER_PUBLISH_ENABLED="false"`, `.github/workflows/freebies-cadence.yml` defaults to manual `workflow_dispatch` + `draft_review` mode) until explicitly authorized and observed in production.
