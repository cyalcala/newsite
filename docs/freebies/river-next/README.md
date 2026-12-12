# River Next review

From River home, open **Menu** on a phone or **More River pages** on desktop and choose **River Flow**. On the new page, choose up to eight JPEG or PNG photos, inspect their order and previews, then download an A4 submission PDF or individual prepared images. Saving the workspace for offline use is optional. Source files stay in browser memory. The directory searches River tools, curated external resources, prompts, templates and workflows.

## Scope and evidence

- [Design review](design-review.md) records seven pinned references, their licences and three proposed directions for the new page.
- [Visual audit](visual-audit.md) describes the original girl, cat, river, shared assets, menus, About and portfolio protections. [Inventory](protected-baseline.json) covers the merged main reference.
- [Quality ledger](quality.md) records measured checks and limits. [Baseline tasks](baseline-tasks.json) contains dated desktop and mobile samples.
- [Photo contracts](../../../src/freebies/flow/engine/capabilities.json) declare input types, execution limits and permissions. The worker verifies page count and PDF object offsets before returning a result. JPEG encoding can vary across browsers.
- The unchanged source SVG now selects an approved PNG by its SHA-256. This preserves all 56 existing share cards across host fonts. In three local runs, emitting 56 cards took 4,835 / 6,801 / 4,777 ms with the original renderer and 85 / 31 / 14 ms with original-file reuse. These are build timings measured with other local work active. Changed SVGs still use Sharp.

## Reproduce

Use Node 22, run npm ci, npm run build, npm run validate, npm run lint:css, npm test and npm run test:jev:offline. Install the Playwright browsers corresponding to the lockfile, then run npm run test:e2e -- --workers=2 --retries=0. Serve build with node tests/e2e/helpers/static-server.mjs and visit /freebies/flow/. The visual audit provides separate capture and comparison commands.

## Scope for subsequent reviews

The first review delivers photo preparation and discovery. Portable project import/export, additional workflows, expanded verified resources and user testing on physical budget Android devices remain open. Field Core Web Vitals require real visitor data. Catalog expansion goes through the existing editorial gateway. Rollback before merge consists of closing the draft. A later approved release can revert the feature commits and rebuild from the previous reviewed snapshot.

## River Tools · second review (branch feat/river-next, draft PR #5)

Stacked on PR #3. Adds `/freebies/tools/` (233 local tools generated from typed contracts), `/freebies/tools/workflows/` (14 executable workflows), `/freebies/tools/canvas/` (local workspace + Passport import/export), `/freebies/compass/` (transparent ranking of the published catalog) and `/freebies/signal/` (verified change feed). The tools index can be saved for offline use.

- [Platform contract](platform.md): types, capability contracts, composition algebra, effects, failures, Passport format, Compass scoring.
- [Competitive audit](competitive-audit.md) and [design council review](design-council.md).
- [Ops module brief](ops-module-brief.md) for contributors adding tools.
- [Screenshots](screenshots/) of every new page at desktop (1280) and mobile (390) widths.
- Agent-readable inventory: `/freebies/tools/manifest.json` (built from the same contracts the UI runs).
- Proofs: `formal/lean/RiverMath/{Compose,Compass}.lean`, checked with `formal/check-lean-core.sh` (core Lean only, no Mathlib).
- Astra handoff: [ASTRA_FINALIZATION](../../handoff/ASTRA_FINALIZATION.md).
