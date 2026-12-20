# AI Freebies River — Public Parity & Release Drift Report

- **Observed at (UTC):** 2026-12-20T06:21:15.066Z
- **Git branch / SHA:** `main` @ `8412656ac8494da4e235d9b9193800c0992d3b82`
- **Working tree dirty files:** 422
- **Runtime:** Node v22.23.5

## 1. Layer Parity Summary

| Layer | Version | Generated / Last Success | Eligible IDs | Sorted ID Digest (prefix) | Separate Units |
| --- | --- | --- | ---: | --- | --- |
| Editorial inputs (`content/freebies/resources/`) | n/a | n/a | 282 (283 files, 1 withdrawn) | `07b93bc67608` | 60 sources |
| Exported snapshot (`data/freebies/`) | v19 | 2026-12-20T05:47:19.133Z | 282 | `07b93bc67608` | 1 unavailable, 532 change events |
| Built output (`build/freebies/`) | v19 | 2026-12-20T05:47:19.133Z | 282 | `07b93bc67608` | 233 native tools, 14 workflows |
| Preview | unknown | unknown | unknown | unknown | n/a |
| Public live (`https://cyrusalcala.com`) | v15 | 2026-11-29T09:35:25.307Z | 262 | `28cd4deba160` | 0 visible native tools |

## 2. Snapshot Ground-Truth Breakdown (Reproduced from Source)

- **Active eligible records:** 282
- **By resource_type:** tool: 170, public_course: 26, repo: 24, free_guide: 14, free_community: 11, model: 10, public_creator_resource: 8, tutorial: 6, free_certification_opportunity: 5, workflow: 4, professional_pathway: 2, prompt: 1, template: 1
- **By verification.level:** source_verified: 215, editorially_curated: 67
- **access.region:** 253 null / 29 populated
- **commercial_use unknown:** 141
- **Channel concentration (60 sources):** github_api (107, 37.9%), mcstumble (77, 27.3%), curated_creative_web (15, 5.3%), curated_earn_web (11, 3.9%), curated_communities_web (4, 1.4%)
- **Publisher concentration (179 distinct contributors):** Matty McTech / McStumble (77, 27.3%), microsoft (4, 1.4%), modelcontextprotocol (4, 1.4%), Anthropic (3, 1.1%), Cloudflare (3, 1.1%)
- **Last verified UTC dates:** 2026-11-28: 221, 2026-11-29: 19, 2026-12-04: 15, 2026-12-20: 27
- **Review schedule (as of 2026-12-20T06:21:15.066Z):** 30-day cohort=49, 90-day cohort=233, overdue=0, due ≤7d=0, due ≤14d=31, due ≤30d=49
- **Due dates (UTC):** 2026-12-28: 22, 2026-12-29: 9, 2027-01-03: 5, 2027-01-19: 13, 2027-02-26: 199, 2027-02-27: 10, 2027-03-04: 10, 2027-03-20: 14

## 3. Exact Live vs Candidate Record Diff (by `stable_id`)

- Live active: **262** · Candidate active: **282** · Net delta: **+20**
- Added: **20** · Removed: **0** · Edited: **22** · Unchanged: **240**

**Added records:** `curated:anthropic-building-effective-agents` (Anthropic: Building Effective Agents), `curated:buffer-free-plan` (Buffer (Free Plan)), `curated:cloudflare-workers-free-plan` (Cloudflare Workers (Free Plan)), `curated:diataxis` (Diátaxis Documentation Framework), `curated:freelancers-union-contract-creator` (Freelancers Union Contract Creator), `curated:google-developer-documentation-style-guide` (Google Developer Documentation Style Guide), `curated:google-machine-learning-crash-course` (Google Machine Learning Crash Course), `curated:google-seo-starter-guide` (Google Search Central SEO Starter Guide), `curated:google-technical-writing-courses` (Google Technical Writing Courses), `curated:invoice-generator` (Invoice Generator), `curated:microsoft-writing-style-guide` (Microsoft Writing Style Guide), `curated:netlify-free-plan` (Netlify (Free Plan)), `curated:runway-academy` (Runway Academy), `curated:upou-model` (UPOU MODeL (UP Open University MOOCs)), `curated:vercel-hobby-plan` (Vercel (Hobby Plan)), `curated:write-the-docs-guide` (Write the Docs Documentation Guide), `github:excalidraw/excalidraw` (Excalidraw), `github:OpenRefine/OpenRefine` (OpenRefine), `github:SubtitleEdit/subtitleedit` (Subtitle Edit), `github:tesseract-ocr/tesseract` (Tesseract OCR)

**Edited records:** `curated:cloudflare-pages` (access_limits/last_verified_at), `curated:cloudflare-workers-ai-free-tier` (access_limits/last_verified_at), `curated:cs50-ai` (last_verified_at), `curated:davinci-resolve-free` (access_limits/last_verified_at), `curated:descript` (access_limits/last_verified_at), `curated:elements-of-ai` (last_verified_at), `curated:elevenlabs` (access_limits/last_verified_at), `curated:gemini-api-free-tier` (last_verified_at), `curated:github-pages` (access_limits/last_verified_at), `curated:openrouter-free-models` (canonical_url/last_verified_at), `curated:photopea` (last_verified_at), `curated:zotero` (access_limits/last_verified_at), `github:activepieces/activepieces` (last_verified_at), `github:anthropics/prompt-eng-interactive-tutorial` (last_verified_at), `github:audacity/audacity` (last_verified_at), `github:Comfy-Org/ComfyUI` (last_verified_at), `github:ggml-org/llama.cpp` (last_verified_at), `github:ggml-org/whisper.cpp` (last_verified_at), `github:KDE/kdenlive` (last_verified_at), `github:n8n-io/n8n` (last_verified_at), `github:ollama/ollama` (last_verified_at), `github:SYSTRAN/faster-whisper` (last_verified_at)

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
| D1 | Live public River serves catalog v15 (262 resources) while repo main is v19 (282 resources); River Next routes (/tools/, /compass/, /signal/, /flow/) return 404 live. | Manual release hold: PR #5 merged to main on 2026-12-12, but scoped Worker "ai-freebies-river-static" was last manually deployed on 2026-11-29 (version f9ae1cce-7c07-43a6-9590-bd1b4a52d7df, commit d0efad4). GitHub Actions CI only validates and does not deploy Cloudflare Workers; cron Worker has RIVER_PUBLISH_ENABLED="false". | Not a cache mismatch or route-precedence bug: cf-cache-status=MISS returned exact v15 bytes, /freebies/tools/ returns Worker 404 (not Pages fallback), and portfolio Pages / serves independently. | Complete candidate verification, obtain explicit owner Cloudflare deployment approval, then deploy scoped Worker via scripts/prepare-river-route.cjs (never full Pages overwrite). | `node scripts/river-parity.mjs` |
| D2 | Synchronized review wave approaching: 49 resources on 30-day TTL (due 2026-12-28, 2026-12-29, 2027-01-03); 253/282 records have access.region=null; 0/282 marked hands_on_tested. | Bulk November 28–29 ingestion without a durable due-work queue, offer evidence layer, or hands-on test ledger. | Recomputed directly from reviewDueAt() in river/shared/eligibility.cjs on checked-in snapshot. | Add due-work planner, staggered daily review queue, evidence-backed offer layer, and hands-on test verification. | `node river/cli.ts plan-reviews --local` |

