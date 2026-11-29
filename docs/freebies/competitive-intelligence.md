# AI Freebies River — Public Competitive Intelligence & Benchmark

**Updated:** 2026-11-29  
**Methodology:** Publicly observable offerings only. No private communities accessed, no paywalls bypassed, no proprietary course content copied, and no unverified competitive advantages invented. See [public-offer-research.md](./public-offer-research.md) for Philippine & global paid-course-to-free-route mappings.

---

## 1. Public Educator & Directory Benchmarks

| Educator / Platform | Publicly Observed Format & Access Model | Verified in River Catalog? | How River Complements or Differs (Evidence-Based) |
| --- | --- | --- | --- |
| **Ben's Bites** (`bensbites.com`) | Public newsletter & tool archive; curated AI news and directory | Yes (`bens-bites`, `source_verified`) | River links directly to Ben's Bites while adding structured access classes, hardware/phone filters, and open-source alternatives. |
| **The Rundown AI** (`therundown.ai` / `app.therundown.ai/guides`) | Public AI guides library ("227 free step-by-step guides" stated on `/guides`); courses free to start with Pro membership for full access | Yes (`the-rundown-ai-guides`, `source_verified`) | River indexes the public guides directly and separates free guides from Pro-gated courses. |
| **Prompts.chat** (`prompts.chat`) | Public open-source prompt library (CC0 / MIT repo) | Yes (`prompts-chat`, `editorially_curated`) | River links upstream and also provides offline Pocket Guide & Field Kit HTML prompt utilities. |
| **Curious Refuge** (`curiousrefuge.com/ai-tutorials`) | AI filmmaking tutorials, free newsletter/try-free entry, paid flagship cohorts | Yes (`curious-refuge`, `source_verified`) | River pairs Curious Refuge tutorials with zero-fee open filmmaking routes (Kdenlive, Blender, ComfyUI, Wan 2.1, LTX). |
| **Nate Herk** (`skool.com/ai-automation-society`) | Public Skool community + n8n automation tutorials (Skool account required; optional Plus tier) | Yes (`nate-herk-ai-automation-society`) | Indexed honestly with external account + optional Plus disclosure; paired with self-hosted n8n & Activepieces kits. |
| **Liam Ottley / Morningside** (`skool.com/learn-ai`) | Free approval-gated private Skool community; paid AAA Accelerator upsell | Yes (`ai-automation-agency-hub`) | Indexed with approval-gate & upsell disclosures; River never guarantees agency income or client acquisition. |
| **Vibe Coders PH** (`vibecoders.ph`) | Philippine builder/vibe-coding community & public site | Yes (`vibe-coders-ph`, `source_verified`) | Highlighted for Filipino builders alongside TESDA and Filipino Starter Path. |
| **AI Creator Simplified** (`aicreatorsimplified.com/acs`) | Paid Philippine AI content creation program (₱2,997 displayed) | Mapped in `public-offer-research.md` | River offers free storyboard, subtitle validator, and open-source editing practice routes without claiming coaching parity. |
| **PAKS** (`facebook.com/adminpakshet`) | Public Facebook profile identifying FB group & Discord; public price/syllabus unverified | Mapped in `public-offer-research.md` | Documented honestly with unverified pricing/syllabus; zero invented equivalence claims. |
| **Matt Wolfe / Future Tools**, **There's An AI For That**, **Futurepedia**, **Superhuman AI**, **The Neuron**, **JayFlix** | Public AI tool directories and newsletters (typically mix free, freemium, trial, and sponsored/featured slots) | Benchmark reference (not auto-ingested) | Structural differences: (1) River never accepts paid placement or affiliate overrides (`ranking.json`), (2) River hides `free_trial` by default and distinguishes 13 access classes rather than generic "Free" badges, (3) River ships phone/no-GPU/Filipino/Data-saver filters and static `llms.txt` + `agent-index.json` endpoints. Note: live feature parity of external sites changes frequently and was not exhaustively crawled. |

---

## 2. Source Coverage Audit vs. Master Expansion List

### Verified & Active in Snapshot (`data/freebies/catalog.snapshot.json`)
- **AI Literacy & Open Curricula:** Microsoft Generative AI for Beginners, Microsoft AI Agents for Beginners, Microsoft AI/ML for Beginners, Hugging Face Learn, Kaggle Learn, fast.ai, OpenAI Academy, Full Stack Deep Learning (`fullstackdeeplearning`), Anthropic Interactive Prompt Engineering Tutorial, Elements of AI, CS50 AI, TESDA (`tesda.gov.ph`).
- **Filmmaking, Media & Design:** Curious Refuge, ComfyUI & ComfyUI Docs, LTX, Wan 2.1, Blender, Kdenlive, DaVinci Resolve (Free), GIMP, Inkscape, Krita, Photopea, Mixkit, Freesound, Audacity, FFmpeg, Whisper / faster-whisper / whisper.cpp.
- **Automation, Agents & APIs:** n8n & n8n Self-Hosted AI Starter Kit, Activepieces, Langflow, Dify, MCP Specification & Servers, OpenRouter (`:free` models), Google Gemini API Free Tier, Cloudflare Workers AI Free Tier, Ollama, llama.cpp.
- **Philippine & Freelancing:** TESDA, Vibe Coders PH, VA Freelance Hub, Bobo To VA, Filipino Starter Path, Filipino / Taglish Guide (`/freebies/filipino/`).

### Intentionally Held / Pending Manual Verification
- **Pexels (`pexels.com`):** Automated requests returned HTTP `403`, so license & API terms could not be verified automatically; excluded until manually verified.
- **Live Paid-Only Sites & Private Communities:** Excluded by `eligibility.cjs`; never scraped behind auth or paywalls.
