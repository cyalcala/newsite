# AI Freebies River — M3 Live Verification Evidence & Receipts

**Verification Timestamp:** `2026-11-28T03:16:22Z` – `2026-11-28T03:17:20Z`  
**Verification Methods:**
1. Authenticated `gh api repos/<owner>/<repo>` + `/license` + `/contents` inspections for **102** GitHub repositories (`archived: false`, live `stargazers_count`, `forks_count`, `pushed_at`, SPDX / LICENSE text headers).
2. Live `curl -sSL` HTTP status, redirect chain, `<title>`, SHA-256 body digest, and `/robots.txt` checks for **72** candidate web URLs (**71** returned HTTP 200; **1** blocked `www.make.com/en` excluded).
3. Automated schema + eligibility validation (`tests/unit/content/content-validation.test.cjs` against `docs/freebies/schemas/*.schema.json` and `river/shared/eligibility.cjs`).

---

## 1. Source Registry SHA-256 Receipts (`content/freebies/sources.registry.json`)

Lease duration: **180 days** (`lease_expires_at: "2027-05-27T00:00:00Z"`). All 27 sources enforce `content_scope: "metadata_only"` and `robots_checked: true`.

| `source_id` | Kind | Terms / Evidence URL | SHA-256 | Captured At (UTC) |
|---|---|---|---|---|
| `github_api` | `github_api` | `https://docs.github.com/en/site-policy/github-terms/github-terms-of-service` | `fdd258fdc29006dd2e75b671beca24bb32168f8331b5eb06bc874daa4471cf7f` | `2026-11-28T03:16:30.932Z` |
| `huggingface` | `huggingface` | `https://huggingface.co/terms-of-service` | `96e7cd7fa90e1ba66a30127d257f1b55f156d44a87de8015fbb83981dd2d1aff` | `2026-11-28T03:16:30.995Z` |
| `harvard_cs50` | `university_course` | `https://cs50.harvard.edu/ai/` | `6e485883520f6dafffa6ed87f4cb540a2273099d61654081dba9c1ee72c17ad2` | `2026-11-28T03:16:24.778Z` |
| `mit_6s191` | `university_course` | `https://introtodeeplearning.com/` | `1b57e8e92da712f3d44b650d625d1613ce67b6d3716e81fb6097912d53ed1625` | `2026-11-28T03:16:24.881Z` |
| `stanford_cs229` | `university_course` | `https://cs229.stanford.edu/` | `bb8878d763416ce5085785d57af17b9c53b7db5c6dc2a35adeee79aacbdecf7e` | `2026-11-28T03:16:24.945Z` |
| `elements_of_ai` | `university_course` | `https://www.elementsofai.com/` | `fc684c4794e40008161db5b38060e33510ede32ebbb60137f0f2b83396c7e5ba` | `2026-11-28T03:16:25.133Z` |
| `fast_ai` | `curated_allowlist` | `https://course.fast.ai/` | `90ff0312a92eaa9dadf39c936e975b55ec16115bae8a7f0d0782957ac7c03126` | `2026-11-28T03:16:25.691Z` |
| `kaggle_learn` | `curated_allowlist` | `https://www.kaggle.com/learn` | `8c019b48c853c0232f8938280fc019bc62e5417f94b7fa28656fc3d94effbe31` | `2026-11-28T03:16:25.401Z` |
| `microsoft_learn` | `official_docs` | `https://learn.microsoft.com/en-us/training/` | `cfc1265dbe0716b40bb5975adee715db15810e81d8f94f73da3cf5b4ef5025ab` | `2026-11-28T03:16:26.439Z` |
| `deeplearning_ai` | `curated_allowlist` | `https://www.deeplearning.ai/courses` | `4236e777430693749534322b98a780259f33063d8b19713253f168e79240d6e5` | `2026-11-28T03:16:25.634Z` |
| `google_ai` | `official_docs` | `https://grow.google/ai/` | `652f66ba4d36fea7e733ad7af7ce0b23300c8465392145c92929ed7659f717e3` | `2026-11-28T03:16:25.825Z` |
| `anthropic_learn` | `official_docs` | `https://anthropic.skilljar.com/` | `8e69aacc540fcde44a01557f20ac07daed6f0f538b37068c57e6d80c897e392c` | `2026-11-28T03:16:26.059Z` |
| `ibm_skillsbuild` | `curated_allowlist` | `https://skillsbuild.org/` | `da245fa5f31f9bce087d58462280b77eb90d98aae12019dfed15d3af30f62d5d` | `2026-11-28T03:16:25.748Z` |
| `learn_prompting` | `curated_allowlist` | `https://learnprompting.org/` | `c68b87b8746aaac5549c13cb8982008d9b1d2ce757e30efcfdf31d2b92ab7cbb` | `2026-11-28T03:16:25.701Z` |
| `comfy_org` | `community` | `https://comfy.org/` | `0a8734d18ccfe39e94b80efb1458748bbc44e8d621a4c333e15860c2f2a0ad57` | `2026-11-28T03:16:31.025Z` |
| `n8n_official` | `community` | `https://n8n.io/legal/` | `425696207de608364da7b7e1ecc5fa36116f7e4cd5ad42e76f50eb06a514d9c9` | `2026-11-28T03:16:31.040Z` |
| `tesda_ph` | `official_docs` | `https://tesda.gov.ph/` | `cfedd7f5aff93da6cf2259259e73bc0873b4af7074dd7f164504aa0f4e229b12` | `2026-11-28T03:16:26.588Z` |
| `hubspot_academy` | `curated_allowlist` | `https://academy.hubspot.com/` | `dc7e13f1d858677875a481cbf2aaf721cd78663e45a1fa59e505d74af7ff3124` | `2026-11-28T03:16:26.669Z` |
| `boboto_va` | `community` | `https://bobotovacommunity.com/homepage` | `672c3c474e5afab48dc2072cbccecdcb2c3eb1ffb6fc0be859a7c2cc76ec9613` | `2026-11-28T03:16:29.330Z` |
| `dan_koe` | `curated_allowlist` | `https://thedankoe.com/letters/` | `16d8fea8da3dd7805f7c5d9ac1528d85f41884b4d29c52d5333da360be9a84ec` | `2026-11-28T03:16:29.096Z` |
| `skool_nate_herk` | `community` | `https://www.skool.com/ai-automation-society/about` | `3a0f5d52689d80b7264da7d64fcd91306e7fcd0975d85b1d337059677e5dc08d` | `2026-11-28T03:16:30.536Z` |
| `skool_morningside` | `community` | `https://www.skool.com/learn-ai/about` | `140899785a4527e483e63f01954465969c36b42ee46aa4cffb9dd49e23dd11b0` | `2026-11-28T03:16:30.678Z` |
| `sifu_yik` | `community` | `https://sifuyik.substack.com/` | `971d48593be1eb7aeaf8322f2781c78d9c8b820147a01bf519e61c57e91e086a` | `2026-11-28T03:16:30.864Z` |
| `vafh` | `curated_allowlist` | `https://remotejobs-ph.pages.dev/` | `3766e0be8de5ca4d2d2f0d5946bbedb29dc06b6a26b7ad4890eb7a4298bd00fb` | `2026-11-28T03:16:29.017Z` |
| `curated_creative_web` | `curated_allowlist` | `https://www.blackmagicdesign.com/products/davinciresolve` | `455bfa16cf04ed2940da6bac9d0e2007ec2c26ad726ce70430b119de59a25058` | `2026-11-28T03:16:22.790Z` |
| `curated_earn_web` | `curated_allowlist` | `https://zapier.com/` | `51c53d394e9d3e3f529f27b801f067e9ea04705c93350f804c142ac2599d1d1c` | `2026-11-28T03:16:27.160Z` |
| `curated_communities_web` | `community` | `https://eleuther.ai/` | `dd2c51cacc8e9bd42970a91a498c26bedeec46148e669d33ba8e74d814d96006` | `2026-11-28T03:16:30.049Z` |

---

## 2. Special License & Access Verification Notes

- **Non-OSI / Source-Available / Custom Licenses (`gh api repos/<owner>/<repo>/license` inspected `2026-11-28T03:17:10Z`):**
  - `Tencent-Hunyuan/HunyuanVideo` → Tencent Hunyuan Community License (`spdx: null`, `source_available`, EU/UK/South Korea exclusion disclosed).
  - `remotion-dev/remotion` → Remotion License (`spdx: null`, `source_available`, free for individuals & teams ≤3).
  - `fishaudio/fish-speech` → Fish Audio Community License v1.0 (`spdx: null`, `source_available`, `commercial_use: "restricted"`).
  - `open-webui/open-webui` → Open WebUI License (`spdx: null`, `source_available`).
  - `langgenius/dify` → Dify Open Source License (modified Apache-2.0, `spdx: null`, `source_available`).
  - `n8n-io/n8n` & `nocodb/nocodb` → Sustainable Use License (`spdx: null`, `source_available`, `commercial_use: "restricted"`).
  - `invoiceninja/invoiceninja` → Elastic License 2.0 (`Elastic-2.0`, `source_available`).
  - `Significant-Gravitas/AutoGPT` → MIT core + Polyform Shield on `autogpt_platform` (`source_available`).
  - `NirDiamant/{Prompt_Engineering,RAG_Techniques,GenAI_Agents}` → Custom Non-Commercial License (`personal_noncommercial`, `commercial_use: "noncommercial_only"`).
  - `fastai/course22` → No LICENSE file in repository (`spdx: null`, link-only study).
  - `DataTalksClub/*` & `anthropics/prompt-eng-interactive-tutorial` → Public curriculum repos without top-level LICENSE (`free_public_with_optional_paid`).
  - `modelcontextprotocol/{servers,modelcontextprotocol,typescript-sdk}` → Transitioning MIT → Apache-2.0 (`osi_open_source`).
  - `OpenTalker/SadTalker` → Apache-2.0; `KlingAIResearch/LivePortrait` → MIT; `pgvector/pgvector` → PostgreSQL License.
- **External Account / Approval / Upsell Disclosures Verified:**
  - `https://www.skool.com/ai-automation-society/about`: Nate Herk, free public group, external Skool account required, optional Plus tier.
  - `https://www.skool.com/learn-ai/about`: Morningside Education / Liam Ottley ("AI Automation Agency Hub"), free private approval-gated group, external Skool account required, AAA Accelerator upsell.
  - `https://bobotovacommunity.com/homepage`: Ante Tracey ("Bobo To VA Community ni Ante"), free VA webinars and Stage 1 training alongside optional paid deep dives.
  - `https://sifuyik.substack.com/`: Sifu Yik Chan, public Substack posts free, optional paid tier ($199/yr); no Skool community page exists.
  - `https://tesda.gov.ph/`: Official Philippine portal (`tesda.gov.ph/Media/NewsDetail/21500` verified HTTP 200); e-TESDA TOP requires free registration and `e-tesda.gov.ph` returned 403 CloudFront to automated VM requests.

---

## 3. Excluded / Blocked URLs Log

| Candidate URL | Observed Status | Disposition |
|---|---|---|
| `https://www.make.com/en` | `403` Cloudflare challenge (`"Just a moment..."`) | Excluded |
| `https://canva.com/` | `403` Cloudflare challenge (Explorer 2/3) | Excluded |
| `https://e-tesda.gov.ph/` | `403` CloudFront (Explorer 2/3) | Replaced with canonical `https://tesda.gov.ph/` + disclosure |
| `https://links.thedankoe.com/` | `000` TLS failure (Specminer / Explorer 2) | Replaced with verified `https://thedankoe.com/letters/` |
| `https://www.reddit.com/r/LocalLLaMA` | `403` block (Explorer 2) | Excluded |
| `https://github.com/open-interpreter/open-interpreter` | `404` (Explorer 3) | Excluded |
| `facebookresearch/demucs`, `rhasspy/piper`, `microsoft/autogen`, `FlowiseAI/Flowise`, `instructlab/instructlab`, `anthropics/courses` | `archived: true` (Explorer 3) | Excluded |
