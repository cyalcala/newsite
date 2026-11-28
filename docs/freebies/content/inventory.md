# AI Freebies River — Content & Starter Kit Inventory (Deliverable D16)

**Date:** 2026-11-28  
**Scope:** Milestone M3 (`content/freebies/**`)  
**Total Verified Useful Resources:** **162** (exceeds the ≥100 initial launch target without padding; zero `paid_only`, `expired`, `unknown`, `free_trial`, or `archived` entries).

---

## 1. Resource Catalog Breakdown (162 Verified Entries)

### 1.1 By Ingestion Lane
| Lane | Count | Notes |
|---|---|---|
| GitHub Repositories (`github_api`) | **102** | All verified `archived: false` via `gh api` on `2026-11-28T03:16Z`; exact stars, forks, `pushed_at`, and license evidence URLs recorded. |
| Curated Web Sources (26 allowlisted sources, 57 distinct canonical hosts) | **60** | All verified `HTTP 200` via live `curl` on `2026-11-28T03:16Z`; free portions, account/registration requirements, and upsells disclosed. |
| **Total Active Public-Eligible Resources** | **162** | 100% unique `stable_id`, `slug`, and `canonical_url`. |

### 1.2 By Journey (Multi-Journey Overlap: 102 Resources Span ≥2 Journeys)
| Journey | Resource Count | Focus |
|---|---|---|
| `learn` | **50** | University OCW (CS50 AI, MIT 6.S191, Stanford CS229), Elements of AI, Microsoft Learn/Beginners, fast.ai, Kaggle, DataTalksClub, Anthropic Academy |
| `create` | **67** | AI video (ComfyUI, Wan2.1/2.2, LTX-Video, HunyuanVideo, CogVideo, Runway, Luma, Pika, Kling), audio cleanup, TTS, Whisper/SRT, Kdenlive, DaVinci Resolve Free, Photopea |
| `build` | **103** | MCP specification/SDKs/servers, Ollama, llama.cpp, Jan, Open WebUI, vLLM, coding agents (Cline, Aider, Continue, OpenCode), n8n, Activepieces, RAG & evals |
| `earn` | **48** | TESDA Philippines, HubSpot Academy, Bobo To VA Community, Dan Koe public letters, VA Freelance Hub, Obsidian, Notion, LanguageTool, Cal.com, Invoice Ninja, Clockify |
| `connect` | **12** | Hugging Face Forums, n8n Forum, ComfyUI Forum, EleutherAI, AI Stack Exchange, OpenAI Community, Kaggle Discussions, PyTorch Discuss, Nate Herk Skool, Liam Ottley Skool, Bobo To VA |

### 1.3 By Resource Type
| `resource_type` | Count |
|---|---|
| `tool` | 74 |
| `repo` | 23 |
| `public_course` | 20 |
| `model` | 10 |
| `free_community` | 10 |
| `free_guide` | 5 |
| `free_certification_opportunity` | 5 |
| `tutorial` | 5 |
| `workflow` | 4 |
| `public_creator_resource` | 3 |
| `professional_pathway` | 2 |
| `prompt` | 1 |

### 1.4 By Access Classification
| `access.class` | Count | Default Visible? |
|---|---|---|
| `osi_open_source` | 86 | Yes |
| `free_tier_limited` | 17 | Yes |
| `free_public_with_optional_paid` | 15 | Yes |
| `free_hosted_no_expiry` | 13 | Yes |
| `source_available` | 10 | Yes |
| `genuinely_free_membership` | 9 | Yes |
| `freemium` | 6 | Yes |
| `personal_noncommercial` | 3 | Yes |
| `free_credits_expiring` | 2 | Yes |
| `application_gated_free` | 1 | Yes |

### 1.5 Device, Hardware & Verification Breakdown
- **Phone-friendly & No-GPU (`phone_friendly: true && gpu_required: false`):** **74** resources (45.7%)
- **No GPU required (`gpu_required: false`):** **140** resources (86.4%)
- **GPU required (`gpu_required: true`):** **22** resources (local diffusion/video/LLM serving tools)
- **AI Video / Filmmaking category (`ai-video`):** **19** core resources (plus audio, captioning, upscaling, and editing companions)
- **Verification levels:** **68** `editorially_curated`, **94** `source_verified`, **0** `hands_on_tested` (never overstated)

---

## 2. Six Outcome Kits (`content/freebies/kits/*.json`)

| # | Slug | Title | Journeys | Phone/No-GPU Path? |
|---|---|---|---|---|
| 1 | `ai-filmmaking-on-a-budget` | AI Filmmaking on a Budget | `create`, `build` | Yes (Lab Shot-List + HF Spaces + CapCut mobile) |
| 2 | `cinematic-video-prompt-toolkit` | Cinematic Video Prompt Toolkit | `create`, `learn` | Yes (100% browser/mobile usable) |
| 3 | `ai-powered-va-workflow` | AI-Powered Virtual Assistant Workflow | `earn`, `create`, `build` | Yes (Obsidian/Notion mobile + LanguageTool web + Google AI Studio anonymized) |
| 4 | `no-code-automation-starter` | No-Code Automation Starter | `build`, `earn`, `connect` | Yes (Lab JSON Validator + Zapier Free 2-step) |
| 5 | `ai-agent-and-mcp-starter` | AI Agent & MCP Starter | `build`, `learn` | Yes (MCP Spec + Anthropic Skilljar MCP + Lab JSON Validator) |
| 6 | `filipino-starter-path` | Filipino Starter Path: Beginner to AI-Powered VA & Freelancer | `earn`, `learn`, `connect` | Yes (All 5 stages smartphone-accessible; links to `https://remotejobs-ph.pages.dev/`) |

---

## 3. Three Learning Tracks (`content/freebies/tracks/*.json`)

| # | Slug | Topic | Lessons | Capstone Project |
|---|---|---|---|---|
| 1 | `ai-filmmaking` | `ai_filmmaking` | 4 | 15-Second Silent or Voiceover Product Short |
| 2 | `practical-ai-for-va` | `practical_ai_for_va` | 3 | Anonymized Client Operations Starter Kit (2 Sample Deliverables) |
| 3 | `ai-agents-and-mcp` | `ai_agents_mcp` | 3 | Read-Only Local Docs MCP Assistant with Schema-Checked Output |

---

## 4. Original Templates (`content/freebies/templates/`)

All templates include **Version 1.0.0**, **Date 2026-11-28**, and explicit **`owner-approval-pending`** redistribution license notices (`C8`):
- `README.md`
- `cinematic-video-prompt-pack.md`
- `ai-filmmaking-shot-list.json`
- `va-ai-workflow-checklist.md`
- `mcp-agent-starter-prompts.md`
- `filipino-va-sample-portfolio-brief.txt`

---

## 5. Journeys, C9 Starter Outcomes & Search Synonyms

- **`content/freebies/journeys.json`**: Guided steps (≤3 curated recommendations/step with transparent reasons) for `learn`, `create`, `build`, `earn`, and `connect`, plus `starter_outcomes_c9` covering Student, Virtual Assistant, Creator, Engineer, Founder, and Educator (recruiter evidence lives in the M6 case study `/work/ai-freebies-river/`).
- **`content/freebies/synonyms.json`**: 12 outcome-intent phrases (including `"remove background noise"`, `"make product videos"`, `"AI video on my phone"`, `"no GPU"`, `"free alternatives to paid tools"`) and 16 deterministic synonym expansion groups.

---

## 6. Intentional Exclusions (Anti-Slop & Integrity Enforcement)

- **Archived GitHub repos excluded:** `facebookresearch/demucs`, `rhasspy/piper`, `microsoft/autogen`, `FlowiseAI/Flowise`, `instructlab/instructlab`, `anthropics/courses`.
- **404 / Unreachable / Blocked hosts excluded:** `open-interpreter/open-interpreter` (404), `links.thedankoe.com` (TLS failure; replaced with verified `https://thedankoe.com/letters/`), `canva.com` (403 Cloudflare challenge), `e-tesda.gov.ph` (403 CloudFront; linked verified `https://tesda.gov.ph/` with TOP registration note), `make.com/en` (403 Cloudflare challenge), `reddit.com/r/LocalLLaMA` (403).
- **Non-existent pages not fabricated:** Sifu Yik Chan has no verified Skool page; linked verified `https://sifuyik.substack.com/`.
