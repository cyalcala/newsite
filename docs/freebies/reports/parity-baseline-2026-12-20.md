# AI Freebies River — Public Parity & Release Drift Report

- **Observed at (UTC):** 2026-12-20T05:37:30.094Z
- **Git branch / SHA:** `main` @ `8412656ac8494da4e235d9b9193800c0992d3b82`
- **Working tree dirty files:** 1
- **Runtime:** Node v22.23.5

## 1. Layer Parity Summary

| Layer | Version | Generated / Last Success | Eligible IDs | Sorted ID Digest (prefix) | Separate Units |
| --- | --- | --- | ---: | --- | --- |
| Editorial inputs (`content/freebies/resources/`) | n/a | n/a | 277 (278 files, 1 withdrawn) | `7c5ffdafcff4` | 59 sources |
| Exported snapshot (`data/freebies/`) | v17 | 2026-12-04T08:09:26.672Z | 277 | `7c5ffdafcff4` | 1 unavailable, 505 change events |
| Built output (`build/freebies/`) | v17 | 2026-12-04T08:09:26.672Z | 277 | `7c5ffdafcff4` | 233 native tools, 14 workflows |
| Preview | unknown | unknown | unknown | unknown | n/a |
| Public live (`https://cyrusalcala.com`) | v15 | 2026-11-29T09:35:25.307Z | 262 | `28cd4deba160` | 0 visible native tools |

## 2. Snapshot Ground-Truth Breakdown (Reproduced from Source)

- **Active eligible records:** 277
- **By resource_type:** tool: 166, public_course: 25, repo: 24, free_guide: 14, free_community: 11, model: 10, public_creator_resource: 8, tutorial: 6, free_certification_opportunity: 5, workflow: 4, professional_pathway: 2, prompt: 1, template: 1
- **By verification.level:** source_verified: 210, editorially_curated: 67
- **access.region:** 271 null / 6 populated
- **commercial_use unknown:** 140
- **Channel concentration (59 sources):** github_api (103, 37.2%), mcstumble (77, 27.8%), curated_creative_web (15, 5.4%), curated_earn_web (11, 4%), curated_communities_web (4, 1.4%)
- **Publisher concentration (174 distinct contributors):** Matty McTech / McStumble (77, 27.8%), microsoft (4, 1.4%), modelcontextprotocol (4, 1.4%), Anthropic (3, 1.1%), Cloudflare (3, 1.1%)
- **Last verified UTC dates:** 2026-11-28: 238, 2026-11-29: 24, 2026-12-04: 15
- **Review schedule (as of 2026-12-20T05:37:30.094Z):** 30-day cohort=49, 90-day cohort=228, overdue=0, due ≤7d=0, due ≤14d=44, due ≤30d=49
- **Due dates (UTC):** 2026-12-28: 30, 2026-12-29: 14, 2027-01-03: 5, 2027-02-26: 208, 2027-02-27: 10, 2027-03-04: 10

## 3. Exact Live vs Candidate Record Diff (by `stable_id`)

- Live active: **262** · Candidate active: **277** · Net delta: **+15**
- Added: **15** · Removed: **0** · Edited: **0** · Unchanged: **262**

**Added records:** `curated:anthropic-building-effective-agents` (Anthropic: Building Effective Agents), `curated:buffer-free-plan` (Buffer (Free Plan)), `curated:cloudflare-workers-free-plan` (Cloudflare Workers (Free Plan)), `curated:diataxis` (Diátaxis Documentation Framework), `curated:freelancers-union-contract-creator` (Freelancers Union Contract Creator), `curated:google-developer-documentation-style-guide` (Google Developer Documentation Style Guide), `curated:google-machine-learning-crash-course` (Google Machine Learning Crash Course), `curated:google-seo-starter-guide` (Google Search Central SEO Starter Guide), `curated:google-technical-writing-courses` (Google Technical Writing Courses), `curated:invoice-generator` (Invoice Generator), `curated:microsoft-writing-style-guide` (Microsoft Writing Style Guide), `curated:netlify-free-plan` (Netlify (Free Plan)), `curated:runway-academy` (Runway Academy), `curated:vercel-hobby-plan` (Vercel (Hobby Plan)), `curated:write-the-docs-guide` (Write the Docs Documentation Guide)

## 4. Public Route Probes

| Route | Status | Content-Type | Cache-Control | HTML-as-JSON? | Notes |
| --- | ---: | --- | --- | --- | --- |
| `/freebies/data/version.json` | 200 | `application/json` | `public, max-age=300, must-revalidate, public, max-age=60, must-revalidate` | no | 150 B |
| `/freebies/data/catalog.json` | 200 | `application/json` | `public, max-age=300, must-revalidate` | no | 628901 B |
| `/freebies/feed.xml` | 200 | `application/rss+xml; charset=utf-8` | `public, max-age=300` | no | 27533 B |
| `/freebies/latest/` | 200 | `text/html` | `public, max-age=0, must-revalidate` | no | Latest Discoveries &amp; Release Radar — AI Freebies River |
| `/freebies/recap/` | 200 | `text/html` | `public, max-age=0, must-revalidate` | no | Weekly River Recap — AI Freebies River |
| `/freebies/` | 200 | `text/html` | `public, max-age=0, must-revalidate` | no | AI Freebies River — Free AI Tools, Courses &amp; Open Workfl |
| `/freebies/r/comfyui/` | 200 | `text/html` | `public, max-age=0, must-revalidate` | no | ComfyUI — AI Freebies River |
| `/freebies/r/pexels/` | 200 | `text/html` | `public, max-age=0, must-revalidate` | no | Pexels · free stock photos and video — AI Freebies River |
| `/freebies/tools/` | 404 | `text/html` | `public, max-age=0, must-revalidate` | no | Page not found – AI Freebies River |
| `/freebies/tools/manifest.json` | 404 | `text/html` | `public, max-age=0, must-revalidate` | YES | 298 B |
| `/freebies/compass/` | 404 | `text/html` | `public, max-age=0, must-revalidate` | no | Page not found – AI Freebies River |
| `/freebies/signal/` | 404 | `text/html` | `public, max-age=0, must-revalidate` | no | Page not found – AI Freebies River |
| `/freebies/flow/` | 404 | `text/html` | `public, max-age=0, must-revalidate` | no | Page not found – AI Freebies River |
| `/freebies/about/` | 200 | `text/html` | `public, max-age=0, must-revalidate` | no | Methodology, Verification &amp; Privacy — AI Freebies River |
| `/freebies/nonexistent-parity-check-404/` | 404 | `text/html` | `public, max-age=0, must-revalidate` | no | 298 B |
| `/` | 200 | `text/html; charset=utf-8` | `public, max-age=0, must-revalidate` | no | Cinematic Product Films &amp; Campaign Creative — FRAME / FO |
| `/work/` | 200 | `text/html; charset=utf-8` | `public, max-age=0, must-revalidate` | no | Selected Films — FRAME / FORM |
| `/work/ai-freebies-river/` | 200 | `text/html` | `public, max-age=0, must-revalidate` | no | AI Freebies River — Cyrus Alcala |

## 5. Confirmed Discrepancies, Causes, Disconfirming Evidence & Fixes

| # | Confirmed Discrepancy | Likely Cause | Disconfirming Evidence | Minimal Fix | Repeatable Check |
| --- | --- | --- | --- | --- | --- |
| D1 | Overlapping _headers rules emit duplicate Cache-Control on /freebies/data/version.json (max-age=300 + max-age=60) | build/_headers matches both /freebies/data/version.json and /freebies/data/*.json without detaching (! Cache-Control). | Confirmed directly on live HTTP response header: cache-control: public, max-age=300, must-revalidate, public, max-age=60, must-revalidate. | Place /freebies/data/*.json before /freebies/data/version.json and use "! Cache-Control" override in scripts/build-site.cjs. | `curl -sI https://cyrusalcala.com/freebies/data/version.json | grep -i cache-control` |
| D2 | Live public River serves catalog v15 (262 resources) while repo main is v17 (277 resources); River Next routes (/tools/, /compass/, /signal/, /flow/) return 404 live. | Manual release hold: PR #5 merged to main on 2026-12-12, but scoped Worker "ai-freebies-river-static" was last manually deployed on 2026-11-29 (version f9ae1cce-7c07-43a6-9590-bd1b4a52d7df, commit d0efad4). GitHub Actions CI only validates and does not deploy Cloudflare Workers; cron Worker has RIVER_PUBLISH_ENABLED="false". | Not a cache mismatch or route-precedence bug: cf-cache-status=MISS returned exact v15 bytes, /freebies/tools/ returns Worker 404 (not Pages fallback), and portfolio Pages / serves independently. | Complete candidate verification, obtain explicit owner Cloudflare deployment approval, then deploy scoped Worker via scripts/prepare-river-route.cjs (never full Pages overwrite). | `node scripts/river-parity.mjs` |
| D3 | Synchronized review wave approaching: 49 resources on 30-day TTL (due 2026-12-28, 2026-12-29, 2027-01-03); 271/277 records have access.region=null; 0/277 marked hands_on_tested. | Bulk November 28–29 ingestion without a durable due-work queue, offer evidence layer, or hands-on test ledger. | Recomputed directly from reviewDueAt() in river/shared/eligibility.cjs on checked-in snapshot. | Add due-work planner, staggered daily review queue, evidence-backed offer layer, and hands-on test verification. | `node river/cli.ts plan-reviews --local` |

