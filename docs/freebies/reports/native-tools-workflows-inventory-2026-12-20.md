# River Native Tools & Workflows Inventory (2026-12-20)

This inventory separates River’s **built-in browser-local utilities** from the **282 external catalog resources** (never conflated into one total). Every tool listed below is **deterministic local JavaScript/Canvas/WebAudio/pdf-lib** running inside the visitor’s browser (`network: false`, 0 bytes uploaded, $0 runtime cost) — **none of these 233 native utilities run AI inference**.

## Summary Counts (Kept Strictly Separate)

| Surface | Unit Type | Count | Runs AI? | Network / Upload | Cost |
|---|---|---:|---|---|---|
| River Tools (`/freebies/tools/`) | Deterministic browser utilities | 233 | **No** (pure deterministic transforms) | `network: false` (0 bytes uploaded) | $0 |
| River Workflows (`/freebies/tools/workflows/`) | Composed local pipelines | 14 | **No** (chained deterministic ops) | `network: false` (0 bytes uploaded) | $0 |
| River Field Kit (`/freebies/toolkit/`) | Offline-ready HTML forms & canvas poster | 5 | **No** (structured templates & canvas) | Local only (optional PWA install) | $0 |
| River AI Lab (`/freebies/lab/`) | Structured prompt/shot/caption helpers | 6 | **No** (deterministic validators & builders) | Local only (0 API keys) | $0 |
| River Flow (`/freebies/flow/`) | Local photo preparation workspace | 1 | **No** (Canvas/EXIF/PDF pipeline) | Local only | $0 |
| Curated End-to-End Paths (`/freebies/paths/`) | Multi-step paths combining local + external tools | 8 | Mixed (explicitly labeled per step) | Explicit boundary per step | $0 free paths |
| External Catalog (`/freebies/catalog/`) | Verified external tools, OSS, courses, models | 282 | Mixed (AI-native, companions, utilities, learning) | External links (`noopener noreferrer`) | Free / disclosed limits |

## Existing 14 Built-In Local Workflows (`/freebies/tools/workflows/`)

| Workflow ID | Title | Category | Input | Composed Deterministic Ops | Browser Requirements & Failure Behavior |
|---|---|---|---|---|---|
| `clean-pasted-list` | Clean up a pasted list | productivity | `text` | `text.trim-lines` → `text.remove-empty-lines` → `text.dedupe-lines` → `text.sort-lines` | Standard JS string engine; instant on mobile & desktop, rejects malformed syntax gracefully |
| `share-safely` | Share text without personal data | privacy | `text` | `text.normalize-unicode` → `text.redact` | Standard JS string engine; instant on mobile & desktop, rejects malformed syntax gracefully |
| `pdf-copy-to-paragraphs` | Fix text copied from a PDF | writing | `text` | `text.unwrap` → `text.straight-quotes` → `text.collapse-spaces` | Standard JS string engine; instant on mobile & desktop, rejects malformed syntax gracefully |
| `headline-to-slug` | Headline to URL slug | marketing | `text` | `text.collapse-spaces` → `text.title-case` → `text.slugify` | Standard JS string engine; instant on mobile & desktop, rejects malformed syntax gracefully |
| `photos-to-private-pdf` | Photos to a private, compact PDF | privacy | `image[]` | `image.strip-metadata` → `image.resize` → `image.to-pdf` | Canvas2D + Blob; fails cleanly with size/format error on corrupt images |
| `photos-for-sharing` | Prepare photos for sharing | images | `image[]` | `image.strip-metadata` → `image.resize` → `image.compress` | Canvas2D + Blob; fails cleanly with size/format error on corrupt images |
| `square-social-images` | Square images for social posts | marketing | `image[]` | `image.pad-aspect` → `image.resize` | Canvas2D + Blob; fails cleanly with size/format error on corrupt images |
| `combine-pdfs-numbered` | Combine PDFs into one numbered document | pdf | `pdf[]` | `pdf.merge` → `pdf.page-numbers` → `pdf.remove-metadata` | pdf-lib 1.17.1 WASM-free JS; fails cleanly on encrypted/corrupt PDFs |
| `pdf-draft-for-review` | Mark a PDF as a draft for review | pdf | `pdf` | `pdf.fit-paper` → `pdf.watermark` → `pdf.page-numbers` | pdf-lib 1.17.1 WASM-free JS; fails cleanly on encrypted/corrupt PDFs |
| `voice-note-cleanup` | Clean up a voice recording | audio | `audio` | `audio.to-wav` → `audio.wav-trim-silence` → `audio.wav-mono` → `audio.wav-normalize` | Web Audio API decodeAudioData; bounded by browser RAM (~50 MB safe clip cap) |
| `subtitles-delay-to-vtt` | Fix subtitle timing and convert to WebVTT | video | `text` | `subtitle.shift` → `subtitle.fix-overlaps` → `subtitle.renumber` → `subtitle.srt-to-vtt` | Standard JS string engine; instant on mobile & desktop, rejects malformed syntax gracefully |
| `spreadsheet-safe-csv` | Make a CSV safe and tidy | spreadsheet | `text` | `data.csv-trim` → `data.csv-remove-empty` → `data.csv-dedupe` → `data.csv-formula-sanitize` | Standard JS string engine; instant on mobile & desktop, rejects malformed syntax gracefully |
| `csv-to-markdown-report` | CSV to a sorted Markdown table | spreadsheet | `text` | `data.csv-trim` → `data.csv-sort` → `data.csv-to-markdown` | Standard JS string engine; instant on mobile & desktop, rejects malformed syntax gracefully |
| `bundle-files-zip` | Bundle files into one ZIP | files | `file[]` | `archive.create-zip` | FileReader/ArrayBuffer; bounded by device RAM |

## Native Tool Set by Category (`233` Deterministic Browser Utilities)

| Category | Count | Input → Output Types | Representative Slugs | AI? | Failure Behavior |
|---|---:|---|---|---|---|
| text | 49 | text→text, none→text | `uppercase`, `lowercase`, `title-case`, `sentence-case`, `camel-case` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| encode | 27 | text→text, file→text, text→file | `base64-encode`, `base64-decode`, `file-to-base64`, `base64-to-file`, `url-encode` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| json | 18 | text→text | `json-formatter`, `json-minify`, `json-validator`, `json-sort-keys`, `json-to-csv` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| spreadsheet | 22 | text→text | `csv-to-json`, `csv-to-markdown-table`, `csv-to-html-table`, `csv-change-delimiter`, `csv-transpose` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| developer | 23 | none→text, text→text | `uuid-generator`, `password-generator`, `random-token`, `password-strength`, `timestamp-converter` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| freelance | 9 | none→text, text→text | `freelance-hourly-rate-calculator`, `project-quote-builder`, `invoice-text-generator`, `late-payment-interest-calculator`, `profit-margin-markup-calculator` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| marketing | 5 | text→text, none→text | `utm-link-builder`, `meta-open-graph-tag-generator`, `robots-txt-generator`, `text-length-limit-checker`, `email-subject-line-checker` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| productivity | 9 | none→text | `percentage-calculator`, `tip-bill-splitter`, `unit-converter`, `time-zone-converter`, `date-difference-calculator` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| education | 8 | none→text, text→text | `loan-amortization-schedule`, `compound-interest-calculator`, `number-list-statistics`, `syllabus-reading-planner`, `weighted-grade-calculator` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| subtitles | 14 | text→text | `srt-to-vtt`, `vtt-to-srt`, `subtitle-shift-timing`, `subtitle-frame-rate`, `subtitle-validator` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| image | 15 | image→text, image→image, image→file[], image[]→pdf | `image-info`, `exif-viewer`, `remove-photo-metadata`, `resize-image`, `convert-image-format` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| pdf | 14 | pdf[]→pdf, pdf→pdf[], pdf→pdf, pdf→text | `merge-pdf`, `split-pdf`, `extract-pdf-pages`, `delete-pdf-pages`, `reorder-pdf-pages` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| audio | 16 | audio→text, audio→audio, audio[]→audio, audio→audio[] | `wav-info`, `trim-wav`, `fade-wav`, `normalize-wav`, `change-wav-volume` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |
| files | 4 | file[]→file, file→file[], file→text | `create-zip`, `extract-zip`, `list-zip-contents`, `file-info` | No (deterministic) | Typed validation via `engine/core.mjs`; preserves prior output on error; zero network egress |

## Discoverability Improvements Applied in Candidate v19

- Added `/freebies/paths/` surfacing **8 coherent end-to-end paths** that chain the highest-value existing workflows (`subtitles-delay-to-vtt`, `voice-note-cleanup`, `spreadsheet-safe-csv`, `csv-to-markdown-report`, `photos-for-sharing`, `square-social-images`, `pdf-copy-to-paragraphs`, `share-safely`, `bundle-files-zip`) with verified external open-source tools instead of adding near-duplicate tools.
- Embedded task shortcuts directly on `/freebies/` (`Make subtitles`, `Clean audio`, `Summarize PDF`, `Free portfolio`, `See what changed`) and linked complementary native utilities from every matching decision guide in `/freebies/guides/`.
- Preserved strict truth labeling: every deterministic local utility explicitly declares `(deterministic, not AI)` and `0 bytes uploaded`.
