# AI Freebies River — Exploratory Competitor & Usability Benchmark (2026-12-20)

> **Scope & Honesty Notice:** Single-evaluator scripted walkthrough on `390×844` Linux x64 headless Chromium (signed-out). Scripted timing is **lab measurement**, NOT independent human participant testing. No global leadership is claimed. Anti-bot / WAF-blocked competitor sites are recorded honestly as `BLOCKED` and never bypassed.

## River Candidate v19 Summary (10 Real Task Briefs, 390×844 Mobile)

- **Answerable tasks qualified within 60s target:** **9/9** (target: ≥ 8/10 answerable; 9 answerable + 1 unanswerable abstention test)
- **Impossible / unverified abstention test (B10):** **1/1**
- **Median scripted time to qualified match:** `1020 ms` (localhost static serving)
- **Clicks to learn free limit:** `0` (inline on Compass cards & decision guides)
- **Material restrictions missed:** `0`

| Task | Brief | Result | Scripted Time (ms) | Free Limit Clicks | First Paywall Visible |
|---|---|---|---:|---:|---|
| B01 | Watermark-free commercial captions / SRT on laptop | **PASS** | 1109 | 0 | Yes |
| B02 | Transcribe 1-hour meeting and export SRT | **PASS** | 1055 | 0 | Yes |
| B03 | Clean noisy podcast locally without uploading audio | **PASS** | 1053 | 0 | Yes |
| B04 | Offline scanned PDF OCR with zero upload (Taglish) | **PASS** | 969 | 0 | Yes |
| B05 | Summarize public PDF with page citations | **PASS** | 1015 | 0 | Yes |
| B06 | Deploy beginner portfolio without buying a domain | **PASS** | 1020 | 0 | Yes |
| B07 | AI course with genuinely free certificate | **PASS** | 999 | 0 | Yes |
| B08 | Run open model locally on 8 GB RAM CPU-only | **PASS** | 990 | 0 | Yes |
| B09 | 1080p watermark-free video editor | **PASS** | 1020 | 0 | Yes |
| B10 | Paying-client Filipino voiceover no card (honest abstention test) | **PASS_ABSTENTION** | 1003 | 0 | Yes |

## Public Competitor Observations (Signed-Out, 390×844 Mobile)

| Directory | URL | Observation Status | HTTP / Notes |
|---|---|---|---|
| Future Tools | https://www.futuretools.io/ | **REACHABLE** | HTTP 200 · Future Tools - The Pulse of AI · 4 sample queries observed |
| Toolify | https://www.toolify.ai/ | **BLOCKED** | HTTP 403 anti-bot / access block |
| There's An AI For That | https://theresanaiforthat.com/ | **BLOCKED** | HTTP 403 anti-bot / access block |
| OpenAlternative | https://openalternative.co/ | **BLOCKED** | HTTP 403 anti-bot / access block |

## Top 3 Friction Points Identified & Addressed

1. **Friction:** Before candidate v19, mobile visitors had to guess catalog search terms instead of starting from plain-language task goals or Taglish queries.
   - **Fix applied in v19:** Added first-screen task shortcuts on /freebies/ and upgraded /freebies/compass/ with English/Taglish outcome parsing, typo tolerance, hard-constraint filtering, and Compare-up-to-3.
2. **Friction:** Returning visitors had no automated way to see if a bookmarked tool added a watermark or paywall without manually re-reading every listing.
   - **Fix applied in v19:** Added persistent returning-visitor cursor (never auto-advanced on page load) with Saved Tool Alerts on /freebies/ and /freebies/signal/#saved-impact.
3. **Friction:** Users previously had to bridge separate tools manually without verified file-format handoffs or privacy boundary disclosures.
   - **Fix applied in v19:** Published 27 decision-ready dossiers (/freebies/guides/) and 8 verified end-to-end paths (/freebies/paths/) with Step N->N+1 format compatibility checks and explicit zero-upload vs external-upload labels.

## Recorded Biases & Remaining Human-Testing Need

- Localhost static serving eliminates real mobile cellular / Philippine ISP RTT for River compared to live public competitors.
- Remote sandbox network egress may be restricted or flagged by third-party WAF/Cloudflare anti-bot checks on public competitor domains.
- Scripted navigation measures UI/search availability and result relevance, not human comprehension speed — independent human participant sessions remain future work.
