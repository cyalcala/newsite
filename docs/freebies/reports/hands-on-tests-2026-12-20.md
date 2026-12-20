# AI Freebies River — 10 Real Hands-On Task Tests (2026-12-20)

- **Date:** 2026-12-20
- **Environment:** Linux x64 headless Chromium + Node 22 + independent `pdfinfo` / `qpdf` / `sharp` validators (**NOT** physical Android, **NOT** Philippine ISP)
- **Sign-in / Spend:** Signed-out, 0 external accounts created, $0 spent, 0 private files uploaded
- **Score:** **10 / 10 PASS**, 0 FAIL

| # | Task | Verdict | Key Observed Output & Boundaries |
|---|---|---|---|
| `task-01-captions-srt-vtt` | Captions acceptance protocol (English/Tagalog SRT timing repair + VTT conversion) | **PASS (SRT/VTT verified; MP4 burn-in untested)** | `{"has_webvtt_header":true,"cue_count":3,"timestamps_monotonic_no_overlap":true,"names_and_numbers_preserved":true,"external_bytes_uploaded":0}` |
| `task-02-document-pdf-work` | Document work acceptance protocol (3-page synthetic PDF inspect, metadata strip, formatting boundary) | **PASS (local PDF prep verified; LLM summary step documented as external/local-model boundary)** | `{"output_bytes":3242,"pdfinfo_pages":3,"author_metadata_stripped":true,"qpdf_structural_check_pass":true,"missing_field_preserved_in_formatter":true,"external_bytes_uploaded":0,"ai` |
| `task-03-creator-asset-png` | Creator asset acceptance protocol (transparent RGBA PNG inspection + 1080x1080 poster readiness) | **PASS** | `{"output_width":1080,"output_height":1080,"has_alpha_channel":true,"corner_pixel_alpha_zero":true,"field_kit_poster_canvas_present":true,"watermark_present":false,"external_bytes_u` |
| `task-04-audio-wav-cleanup` | Voice recording cleanup (silence trim + mono conversion + -1 dBFS normalization) | **PASS** | `{"input_bytes":153644,"output_bytes":51242,"output_channels":1,"silence_trimmed":true}` |
| `task-05-spreadsheet-csv-report` | Spreadsheet cleanup, formula-injection neutralization, and Markdown table report | **PASS** | `{"clean_row_count_incl_header":4,"formula_injection_neutralized":true,"markdown_table_generated":true}` |
| `task-06-flow-and-pdf-merge` | River Flow mobile photo workspace + multi-PDF merge verification | **PASS** | `{"flow_h1":"Prepare photos for submission","file_input_present":true,"mobile_overflow":false,"merged_pdf_pages":6,"external_requests":0}` |
| `task-07-client-brief-quote` | Client brief + itemized quote builder (Path #5 zero-upload freelance workflow) | **PASS** | `{"brief_heading":"Action brief","quote_heading":"Project quote builder","quote_contract_registered":true,"quote_engine_ok":true,"external_requests":0}` |
| `task-08-ai-lab-utilities` | AI Lab Prompt Builder & Caption Validator offline workflow | **PASS** | `{"prompt_builder_h1":"Structured Prompt Builder","caption_validator_h1":"Caption / SRT Validator & Formatter","external_requests":0}` |
| `task-09-passport-integrity` | Local Passport SHA-256 export/import round-trip & 1-file tamper rejection | **PASS** | `{"valid_roundtrip_bad_files":[],"tampered_flagged_files":["captions.srt"]}` |
| `task-10-signature-returning-freelancer` | Signature Returning-Freelancer Journey (360px mobile: Descript restriction -> Signal -> Compass -> Subtitle Edit dossier -> SRT check) | **PASS** | `{"saw_descript_alert_on_home":true,"cursor_survived_unacknowledged_reload":true,"signal_explained_consequence":true,"compass_recommended_oss_alternative":true,"compass_excluded_wat` |
