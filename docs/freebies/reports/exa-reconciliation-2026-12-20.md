# Candidate Registry & Exa 117-Site Backlog Reconciliation (2026-12-20)

## 1. Seed Sources Registry (`ai_freebies_river_seed_sources.json`)

- **Status:** `unavailable_in_workspace_or_drive` (not present in this repository checkout or accessible Google Drive). Per Section 07, execution proceeded without requiring it, and every named example source was audited directly:
  - **Present in catalog:** Hugging Face Learn/Spaces/Smol Course, Kaggle Learn, fast.ai (`fast-ai-course` + `course22`), Microsoft learning repos (`AI-For-Beginners`, `ai-agents-for-beginners`, `generative-ai-for-beginners`, `ML-For-Beginners`, `microsoft-learn-ai`), official model docs (`google-gemini-cookbook`, `anthropic-building-effective-agents`, `openai-developers`), ComfyUI (`ComfyUI`, `comfyui-docs`), Kdenlive, n8n, Activepieces, Pexels, Mixkit, Freesound, TESDA Online Program.
  - **Confirmed gaps filled in this candidate:** Subtitle Edit (`github:SubtitleEdit/subtitleedit`, MIT), Tesseract OCR (`github:tesseract-ocr/tesseract`, Apache-2.0), Excalidraw (`github:excalidraw/excalidraw`, MIT), OpenRefine (`github:OpenRefine/OpenRefine`, BSD-3-Clause), UPOU MODeL (`curated:upou-model`, Philippine public open university MOOCs).

## 2. December 5 Exa Backlog (117 Candidates across 110 Distinct Hosts)

- **Total candidates reconciled:** 117
- **Disposition breakdown:** `native_build_candidate`: 55, `backlog_unverified`: 50, `already_in_catalog`: 8, `priority_first_party_intake`: 2, `rejected_paywall_preview`: 1, `rejected_core_feature_paid`: 1

### Already in Catalog (Deduplicated / Alias-Resolved)

- **Photopea** (`https://www.photopea.com`) → matched `curated:photopea`
- **Audacity Web** (`https://audacity.com`) → matched `github:audacity/audacity`
- **Airtable** (`https://airtable.com`) → matched `curated:airtable-free`
- **Notion** (`https://www.notion.so`) → matched `curated:notion-free`
- **Llama.cpp** (`https://github.com/ggerganov/llama.cpp`) → matched `github:ggml-org/llama.cpp`
- **Hugging Face Spaces** (`https://huggingface.co/spaces`) → matched `curated:huggingface-spaces`
- **Freesound** (`https://freesound.org/`) → matched `curated:freesound`
- **prompts.chat** (`https://prompts.chat/`) → matched `github:f/prompts.chat`

### Explicit Rejections & Priority First-Party Intakes

- **Excalidraw** (`https://excalidraw.com`) — `priority_first_party_intake`: OSI open-source tool filling diagramming / messy spreadsheet cleanup gap; eligible for first-party GitHub verification.
- **Remove.bg** (`https://www.remove.bg`) — `rejected_paywall_preview`: Free tier outputs low-resolution preview only; full-resolution transparent PNG requires paid credits (fails zero-cost delivery standard).
- **OpenRefine** (`https://openrefine.org`) — `priority_first_party_intake`: OSI open-source tool filling diagramming / messy spreadsheet cleanup gap; eligible for first-party GitHub verification.
- **WolframAlpha** (`https://www.wolframalpha.com`) — `rejected_core_feature_paid`: Step-by-step explanations gated behind paid Pro subscription.

See full machine-readable 117-row table in [exa-reconciliation-2026-12-20.json](./exa-reconciliation-2026-12-20.json).
