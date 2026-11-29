# AI Freebies River — AI-Agent Discovery & Licensing Guide

AI Freebies River is designed to be consumed directly by AI agents, scripts, and CLI tools without scraping HTML or triggering database/inference spend.

## Machine-Readable Endpoints

The scoped River Worker serves the endpoints under `https://cyrusalcala.com/freebies/` as static edge-cached artifacts. The full site build also generates a root `/llms.txt` mirror. Serving that mirror on the live site requires the studio Pages release because the River Worker routes cover only River and its case study.

| Endpoint | Content-Type | Cache-Control | Purpose |
| --- | --- | --- | --- |
| `/freebies/llms.txt` | `text/plain; charset=utf-8` | `max-age=300, must-revalidate` | Plain-text orientation and endpoint directory |
| `/freebies/data/agent-index.json` | `application/json` | `max-age=300, must-revalidate` | Endpoint catalog, query parameters, verification states, MCP evaluation |
| `/freebies/data/version.json` | `application/json` | `max-age=60, must-revalidate` | Lightweight catalog version & `pipeline_status` check (`ETag` supported) |
| `/freebies/data/catalog.json` | `application/json` | `max-age=300, must-revalidate` | Full active resource index (`stable_id`, `access_class`, `limits`, `upsell`, `license_spdx`, `commercial_use`, `effort`, `rank_score`) |
| `/freebies/data/effort.json` | `application/json` | `max-age=300, must-revalidate` | Effort band rules, `unclassified_count`, `unclassified_ids`, and matching `stable_ids` |
| `/freebies/data/quick-wins.json` | `application/json` | `max-age=300, must-revalidate` | Quick-win collection rules, caveats, and matching `stable_ids` |
| `/freebies/data/alternatives.json` | `application/json` | `max-age=300, must-revalidate` | Paid tool -> free catalog options with copied tradeoffs |
| `/freebies/data/ranking.json` | `application/json` | `max-age=300, must-revalidate` | Transparent ranking weights and `never_used` exclusions |
| `/freebies/data/usefulness.json` | `application/json` | `max-age=300, must-revalidate` | Ten-factor documented evidence scores |
| `/freebies/data/licensing.json` | `application/json` | `max-age=300, must-revalidate` | Two-tier licensing manifest (owned materials vs third-party upstream licenses) |
| `/freebies/feed.xml` | `application/rss+xml` | `max-age=300` | Chronological RSS 2.0 release log |

## Query & Filtering Semantics

- Poll `/freebies/data/version.json` with `If-None-Match` before re-fetching `/freebies/data/catalog.json`.
- Filter `catalog.json` deterministically using `default_visible === true` unless explicitly requesting opt-in trials (`access_class === 'free_trial'`).
- Human/agent HTML catalog route `/freebies/catalog/` accepts: `q`, `journey`, `type`, `access`, `level`, `device` (`phone`, `no-gpu`), `effort`, `no_account=1`, `no_code=1`, `commercial=1`, `local=1`, `include_trials=1`, `sort`, `page`.
- Unknown fields are `null` (rendered as `"Unknown"`), never guessed.

## MCP Interface Evaluation

- **Decision:** Do **not** deploy a live hosted MCP server on Cloudflare Workers/Pages.
- **Reason:** Hosting a dynamic MCP endpoint would introduce per-call Worker CPU/invocation metering and risk exhausting free-tier budgets under automated traffic, while providing no data beyond what static CDN-cached `catalog.json`, `alternatives.json`, `effort.json`, and `quick-wins.json` already expose with zero runtime compute cost.
- **Reversibility:** Any developer or agent can wrap `https://cyrusalcala.com/freebies/data/catalog.json` and `alternatives.json` in a thin local `stdio` MCP adapter with zero server cost.

## Commercial Reuse & Licensing Boundaries

- **Third-party catalog entries:** Never relicensed by River. Each record preserves its upstream `license_spdx`, `commercial_use`, `evidence_url`, and `contributor`.
- **Owned original River materials:** Owner-approved open reuse (2026-11-29, recorded in `/freebies/data/licensing.json`, status `approved`):
  - `CC0-1.0` for original prompts and prompt packs
  - `CC-BY-4.0` for original educational guides, checklists, and worked examples
  - `MIT` for original code, Field Kit HTML tools, and structured workflow templates
