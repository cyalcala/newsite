# Source Registry & Adapter Permission Inventory (2026-12-20)

- **Registry sources:** 59
- **Active catalog records mapped:** 277
- **Core rule:** An allowed domain is insufficient proof for every path. Every source honors current terms, robots rules, rights, attribution, rate limits, and `content_scope: "metadata_only"`.

## 1. Ingestion & Discovery Adapters

| Adapter | Kind | Discovery | Fetching | Storage | Quotation | Publication | Redistribution |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `river/adapters/curated.ts` | curated_allowlist / university_course / official_docs / community | Local git-reviewed JSON records in content/freebies/resources/ | None (offline local filesystem only) | metadata_only in Lake DB raw_items + candidates | Original River summary + short factual quotes only | Allowed only if source_id passes two-axis fail-closed gate | Never relicenses third-party resources; link-out to official canonical URL |
| `river/adapters/github.ts` | github_api | GitHub REST API metadata + releases (allowlisted hosts: api.github.com, github.com) | Bounded per rate_budget (requests_per_run=30, requests_per_hour=120, min_interval=1s), SSRF-guarded, conditional headers | metadata_only (repo stats, license SPDX, release tag; never clones or executes code) | Short factual description & SPDX license tag with attribution | Gated by source lease, kill_switch, opt_out, and isPublicEligible() | None; external repository code retains upstream SPDX license |
| `river/public-intake.ts` | mcstumble (directory lead monitor) | Weekly index diff of https://mcstumble.com/tools (robots SHA-256 verified) | Strict weekly atomic SQLite lock, max 2 requests/run, max 512 KB HTML, no redirects | Review report only (.river-local/public-intake/history.sqlite) — never auto-publishes | Lead URLs only; each candidate must be verified at the actual provider before publication | Blocked from direct auto-publish; requires editorial review packet | None; directory scraping into River is prohibited |
| `river/adapters/channels.ts (new)` | structured_release / official_learning_feed / manual_hosted_review | Three independent channels: GitHub releases, official learning Atom/RSS/JSON feeds, and reviewed hosted-tool packets | SSRF-guarded, per-host spacing, conditional ETag/If-Modified-Since, login-wall HTTP 200 detector, <=40 outbound requests/run | metadata_only + durable review packets in .river-local/ops/queue.json (restorable) | Concise factual terms/limits with dated provenance URL & SHA-256 hash | Drafts review packets by default; deterministic allowlisted updates only when owner-enabled | None for third-party resources; original River guides CC-BY-4.0 / prompts CC0-1.0 / code MIT |

## 2. All Registered Sources (59 Rows)

| Source ID | Kind | Active | Discovery | Fetching Budget | Storage | Publication | Robots | Redistribution |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- |
| `github_api` | github_api | 103 | permitted | permitted (30/run, 120/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `huggingface` | huggingface | 3 | permitted | permitted (10/run, 30/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `harvard_cs50` | university_course | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `mit_6s191` | university_course | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `stanford_cs229` | university_course | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `elements_of_ai` | university_course | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `fast_ai` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `kaggle_learn` | curated_allowlist | 2 | permitted | permitted (5/run, 20/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `microsoft_learn` | official_docs | 2 | permitted | permitted (5/run, 20/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `deeplearning_ai` | curated_allowlist | 1 | permitted | permitted (5/run, 20/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `google_ai` | official_docs | 4 | permitted | permitted (5/run, 20/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `anthropic_learn` | official_docs | 3 | permitted | permitted (5/run, 20/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `ibm_skillsbuild` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `learn_prompting` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `comfy_org` | community | 1 | permitted | permitted (5/run, 20/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `n8n_official` | community | 1 | permitted | permitted (5/run, 20/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `tesda_ph` | official_docs | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `hubspot_academy` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `boboto_va` | community | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `dan_koe` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `skool_nate_herk` | community | 1 | permitted | permitted (3/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `skool_morningside` | community | 1 | permitted | permitted (3/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `sifu_yik` | community | 1 | permitted | permitted (3/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `vafh` | curated_allowlist | 1 | permitted | permitted (3/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `curated_creative_web` | curated_allowlist | 15 | permitted | permitted (10/run, 30/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `curated_earn_web` | curated_allowlist | 11 | permitted | permitted (10/run, 30/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `curated_communities_web` | community | 4 | permitted | permitted (8/run, 20/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `mcstumble` | curated_allowlist | 77 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `classic_inkscape` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `classic_krita` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `classic_handbrake` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `classic_vlc` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `classic_libreoffice` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `classic_zotero` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `classic_drawio` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `classic_mit_ocw` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `bens_bites` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `therundown_ai` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `openai_academy` | official_docs | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `curious_refuge` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `comfy_docs` | official_docs | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `langflow_docs` | official_docs | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `mixkit` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `freesound` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `openrouter` | official_docs | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `google_gemini_api` | official_docs | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `cloudflare_workers_ai` | official_docs | 2 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `vibecoders_ph` | community | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `fullstack_deep_learning` | university_course | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `openai_developers` | official_docs | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `pexels` | curated_allowlist | 1 | permitted | permitted (5/run, 10/hr, 1s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `google_developers` | official_docs | 4 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `writethedocs` | community | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `diataxis` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `netlify` | official_docs | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `vercel` | official_docs | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `buffer` | official_docs | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `freelancers_union` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
| `invoice_generator` | curated_allowlist | 1 | permitted | permitted (4/run, 12/hr, 3s spacing) | metadata_only | permitted (allowed, lease 2027-05-27) | yes | none (link-out only; third-party terms govern) |
