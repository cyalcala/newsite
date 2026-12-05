# River Next competitive audit

Audit date: 5 December 2026. Subject: https://jellykit.site/. Branch: `feat/river-next`. This file extends [design-review.md](design-review.md). That review already records a one-click browser observation of Images to PDF and the 546/547 count discrepancy. Nothing here repeats its timed-benchmark protocol.

**Method.** Two kinds of read-only access were used. First, a text extraction of the rendered pages through the agent browse tool. Second, `curl` fetches of server HTML, response headers, `robots.txt`, `manifest.webmanifest` and `sitemap.xml`, with markup signals counted by grep. No files were processed on Jellykit. No scripts were executed against it, and no accounts were used. JavaScript-hydrated tool UIs were not exercised in this pass.

Labels used below:
- **Site claim:** text the site displays about itself.
- **Observed:** something counted or read directly from fetched bytes.
- **UNKNOWN:** not tested.
- **BLOCKED:** access failed.

## 1. Jellykit inventory

### 1.1 Tool counts and categories

| Item | Value | Type | Source |
|---|---|---|---|
| Title count | "540+ Free Online Tools, No Upload" | Site claim | [home](https://jellykit.site/) `<title>` |
| Hero count | "546 free tools to edit photos, compress images, merge and sign PDFs…" | Site claim | [home](https://jellykit.site/) |
| Browse link count | "Browse 547 tools" | Site claim | [home](https://jellykit.site/) |
| English `/tools/` URLs in sitemap | 547 | Observed | [sitemap.xml](https://jellykit.site/sitemap.xml) |
| Total sitemap URLs | 12,322. Every `<lastmod>` is `2026-12-05T02:11:27.441Z`, a single build stamp rather than per-page freshness. | Observed | sitemap.xml |
| Locales | 21 non-English path prefixes, each with 560 URLs: zh, ja, es, fr, de, hi, pt, ru, te, ta, pl, nl, kn, vi, id, ur, bho, mai, ko, bn, ar | Observed | sitemap.xml |
| Users | "3,000,000+ users" | Site claim, unverifiable | [home](https://jellykit.site/) |

Category counts, as listed in the navigation (site claim): Images 99, PDF 61, Data 38, Developer 134, Text 68, Design 45, Career 1, Files 17, Utilities 91, Business 32, Social 33, Security 36, Media 41.

- These counts add up to **696**, but there are 547 English tool URLs. Some tools are probably listed in more than one category. The exact cause is UNKNOWN.
- The [Images category page](https://jellykit.site/images/) links to 99 distinct `/tools/` URLs (observed). That matches its claimed count.
- `/tools/` returns HTTP 404, so there is no flat index at that path. `/tools/image-compressor/` (a guessed slug) also returns 404, so the real slug is UNKNOWN.

### 1.2 Search, navigation and return paths

- **Search:** the header shows "Search everything Ctrl K" (site claim). How it ranks results, how keyboard focus behaves, and whether touch users can reach it are UNKNOWN in this pass. design-review.md records it as surfaced in the desktop UI.
- **Navigation:** the home page has a sidebar with Home / Recent / Favorites and 13 categories, plus "Quick actions" (12 tools) and "Most used" (16 tools). The "Most used" list carries the note "Hand-picked, we don't track usage" (site claim).
- **Favorites and recent:**
  - Favorites: "Tap the star on any tool… Favorites are stored in this browser."
  - Recent files: "Only names and thumbnails are kept, in this browser."
  - Both are site claims on the [home page](https://jellykit.site/).
  - `robots.txt` disallows `/settings/`, `/favorites/` and `/recent/` (observed).
- **Tool page template** (observed on [images-to-pdf](https://jellykit.site/tools/images-to-pdf/) and [file-type-detector](https://jellykit.site/tools/file-type-detector/)), in order:
  1. H1
  2. Drop zone ("Choose files or paste Ctrl V")
  3. A 3-step how-to
  4. An "Also useful for" keyword line
  5. FAQ
  6. Related tools
- **Templated how-to:** the File Type Detector page repeats the same steps, "Adjust the options: the preview updates instantly" and "Download the result." That reads as template copy for an inspector, which has no download step (observed text; whether the tool actually offers a download is UNKNOWN).

### 1.3 File-processing claims

All of the following are site claims from the [privacy page](https://jellykit.site/privacy/) unless marked otherwise.

- "Your files are processed inside this browser. Nothing is uploaded for processing."
- Files are processed with "JavaScript, WebAssembly, Canvas and Web Workers"; "There are no API routes, no server functions and no third-party trackers."
- Workers: "Heavy work (image filters, CSV profiling, ZIP, PDF assembly, regular expressions) runs in Web Workers."
- Offline: "After the first visit those files are cached on your device so the tools keep working offline." The tool page FAQ repeats this ("Works offline after the first visit").
  - `/sw.js` returns 404 (observed). The service-worker path, and whether offline actually works, are UNKNOWN.
- Storage: IndexedDB holds favorites, recent tools, and recent-file name, size, type and thumbnail (this can be turned off). Copies of files are stored only if "Keep copies" is enabled. Saved projects include their source images.
- Stated limits:
  - Per-tab memory.
  - HEIC and encrypted PDFs cannot be decoded in every browser.
  - JWT verification supports HMAC only.
  - Client-side PDF compression has limits.
  - "OCR isn't available offline."
- Analytics: a self-hosted Umami instance, cookieless, recording page, referrer, country, browser and device. The `analytics.jellykit.site` link appears in the home HTML (observed).
- Universal drop: "Drop anything. We'll figure out what it is. Image PDF CSV JSON ZIP Text Audio Video SVG Font" (home, site claim). The detection method is UNKNOWN. A separate File Type Detector tool claims to identify a file "by its contents, not its name", with keywords "magic bytes · signature · extension mismatch".
- Sponsorship: the home page shows "Powered by HydraDB" and 10 sponsor slots (observed). Sponsor logos are self-hosted under `/sponsors/*.png` and link out (observed). That is consistent with the "no third-party trackers" claim at the level of markup.
- **Not verified:** whether processing actually makes zero network requests, the correctness of any output, peak memory, and behavior on large files are all UNKNOWN.

### 1.4 Workflows

- No multi-tool chaining, pipeline or recipe feature appears in the public HTML (observed absence). Whether an equivalent exists elsewhere is UNKNOWN.
- "Studio" tools (PDF Studio, CSV Studio, JSON Studio) bundle several operations inside one tool (site claim, from tool descriptions).
- "Batch Image Processor" outputs a ZIP (site claim).

### 1.5 Accessibility and mobile signals in server HTML

These are pre-hydration counts. Client-rendered tool bodies are not included.

| Signal | Home | Images to PDF | File Type Detector | Privacy |
|---|---|---|---|---|
| `<html lang>` | `en` | `en` | `en` | `en` |
| Skip link ("Skip to content") | yes | yes | yes | yes |
| `<h1>` / `<h2>` / `<h3>` | 1 / 17 / 64 | 1 / 3 / 0 | 1 / 3 / 0 | 1 / 9 / 0 |
| `<img>` (with `alt`) | 11 (11, all `alt=""`) | 0 | 0 | 0 |
| `<label>` elements | 0 | 0 | 0 | 0 |
| `aria-label` attributes | 49 | 25 | 25 | 31 |
| `aria-live` | 2 | 2 | 2 | 1 |
| `<main>` / `<nav>` | 1 / 5 | 1 / 4 | 1 / 4 | 1 / 3 |

- Viewport: `width=device-width, initial-scale=1, viewport-fit=cover`. Zoom is not disabled (observed).
- File input on home: `<input type="file" class="hidden" … tabindex="-1" aria-hidden="true">`. A visible `<button>Choose file</button>` triggers it (observed). The input is reachable by keyboard only through that button. Whether drag-and-drop has a keyboard equivalent is UNKNOWN.
- The decorative `alt=""` on sponsor logos is acceptable because the sponsor name appears as adjacent text (observed).
- PWA manifest: `display: standalone`, a single SVG icon, `theme_color #f4f0e8` (observed, [manifest](https://jellykit.site/manifest.webmanifest)).
- Response headers: `strict-transport-security: max-age=63072000`, `server: cloudflare`. **No `Content-Security-Policy` header was observed** on `/`.
- Framework: Next.js / Turbopack chunks (`/_next/static/chunks/…`), with 19 `<script>` tags on home (observed).
- **UNKNOWN / not measured:** axe results, keyboard focus order, contrast, 360/390 px rendering, touch target sizes, Lighthouse, INP.

### 1.6 Access failures

- **BLOCKED:** none on jellykit.site. Every page requested returned 200 or 404.
- **BLOCKED:** the Nintendo support page ([play-mode options](https://en-americas-support.nintendo.com/app/answers/detail/a_id/22511/~/play-mode-options-overview-on-nintendo-switch)) and the Figma export guide ([exports](https://help.figma.com/hc/en-us/articles/360040028114-Guide-to-exports-in-Figma)), both via the browse tool. design-review.md cites these from an earlier read.

## 2. Principles from public sources

These are principles only. No implementation, asset or copy is taken.

| Source (read status) | Principle | River application |
|---|---|---|
| Apple HIG, [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) (read) | Match the level of interruption to how significant the information is. Show when a command can't be carried out and explain why. Confirm significant completions only. | Rejected inputs explain why and how to fix them, inline. Downloads give a quiet status message rather than a modal. No warning when data loss is the expected result. |
| Linear, [Principles & Practices](https://linear.app/method/introduction) (read) | "Simple first, then powerful". "Aim for clarity… Don't invent terms". "Say no to busy work". | Tool names say what they do in plain verbs. Advanced options are disclosed progressively. Product names (Passport, Compass, Signal, Pocket, Canvas) always appear next to a plain description. |
| Raycast, [Action Panel](https://manual.raycast.com/action-panel) and [Extensions](https://manual.raycast.com/extensions) (read) | A primary action runs on ↵. ⌘/Ctrl K lists contextual actions with their shortcuts. Favorites are pinned. Ranking can be reset ("Reset Ranking"). Extensions are "focused set[s] of commands". | The palette's first result is runnable. Shortcuts are shown inline. Favorites are reorderable. Recent history can be cleared. Each tool is a focused contract. |
| Nintendo: Iwata, 1999 interview ([shmuplations translation](https://shmuplations.com/iwata/), search-result excerpt only) | "One simple idea, and from that one idea so many different gameplay possibilities emerge." | A small set of typed primitives (file, image, PDF, text, table) produces many tools. Interaction feedback should be immediate and legible to novices. Secondary source; treated as advisory. |
| Figma, components ([help center](https://help.figma.com/hc/en-us/articles/360039150173-Create-and-insert-component-instances), search snippet only; the full guide was truncated) | A main component defines properties. Instances reuse it with local overrides. | One tool contract generates its page, its palette entry, its workflow node and its documentation. Workflows override parameters, not behavior. |
| Canva, [Free templates](https://www.canva.com/templates/) (read) | Browse by outcome ("Resumes", "Instagram Posts", "Posters") before choosing a tool. | The tools index groups by outcome ("Prepare a submission", "Clean a list") as well as by type. Workflows act as outcome templates. |
| Unix philosophy ([Wikipedia](https://en.wikipedia.org/wiki/Unix_philosophy), read; McIlroy 1978) | "Make each program do one thing well." "Expect the output of every program to become the input to another." | Every tool declares typed input and output so the next step can consume them. Workflows compose only type-compatible steps. No tool gains unrelated options. |
| Notion, [What is a block?](https://www.notion.com/help/what-is-a-block) (read) | "Any block… can be turned into any other type of block". Blocks can be rearranged. | A Canvas tray item can be sent to any compatible tool ("turn into"). Workflow steps can be reordered by keyboard and pointer. |
| Minecraft, [How to craft](https://www.minecraft.net/en-us/article/how-craft) (read) | The recipe book shows the required supplies and highlights missing ones in red. Recipes are exact. | A workflow shows the required inputs up front and flags missing or incompatible inputs before it runs. Use text plus color, never color alone. |

## 3. Prioritized gap matrix

**What "River before" covers.** It means main at `34af74d` plus open PR #3 ("River Next: prepare submission photos locally and preserve the illustrated River", branch `feat/river-next-workspace`).

- Main: catalog v17 (277 resources), Field Kit offline poster PWA, AI Lab validators, Pocket Guide, saved resources.
- PR #3: `/freebies/flow/`, which turns photos into an A4 PDF in a worker with one declared contract (`river.submission-photos` in `src/freebies/flow/engine/capabilities.json`), plus a directory and an optional `sw.js`.

**What "River Next target" means.** Every entry in that column is **in progress** on `feat/river-next`. `src/freebies/tools/` is untracked, and its `workflows.json` currently names 4 workflows: clean-pasted-list, share-safely, pdf-copy-to-paragraphs and headline-to-slug. Nothing in that column is implemented until the PR and tests show it.

| # | Capability | Jellykit observed | River before (main / PR #3) | River Next target (in progress) | Pri | Acceptance criteria | Complexity |
|---|---|---|---|---|---|---|---|
| 1 | Local tool breadth from typed contracts | 547 English tool URLs (observed); 546/547/540+ (claims) | 1 declared contract plus existing Lab validators and Field Kit | 100+ tools at `/freebies/tools/` generated from typed contracts running in workers | P0 | One manifest count = rendered tool pages = palette entries = contract tests. Each tool declares input/output types, limits and permissions, and has a golden-fixture unit test. Unsupported input yields an actionable error. | L |
| 2 | Verifiable local processing | Claims "nothing uploaded" and workers; no CSP header observed; zero-request processing UNKNOWN | Flow processes in a worker; scoped CSP `script-src 'self'` | CSP on `/freebies/tools/**` with `connect-src 'self'` (or stricter); the privacy statement is generated from the contracts | P0 | Playwright intercepts all requests during each tool family's run and records zero non-self requests. CSP header asserted by validate. No `eval`/remote fetch in worker bundles (static check). | M |
| 3 | Universal drop zone with signature detection | "Drop anything. We'll figure out what it is" (claim); method UNKNOWN; separate magic-byte tool (claim) | Flow accepts JPEG/PNG via native picker | Drop, paste and native picker. Magic-byte sniffing, an extension-mismatch notice, and routing to compatible tools. | P0 | Fixture corpus covers every supported type plus mislabeled, truncated and oversized files, with detection matching the expected type. The picker has a visible label, works by keyboard, and has a 44 px target. A mismatch shows text, not color alone. | M |
| 4 | Accessible tool surfaces at small widths | SSR shows 0 `<label>`; skip link and `lang` present; hydrated UI UNKNOWN | Home Lighthouse a11y 1.00 (quality.md); existing axe suite | Every tool control labelled; same a11y bar as existing River | P0 | axe has 0 violations on every tool template and state (empty, loaded, error, done). No horizontal overflow at 360/390 px. 200% zoom works. Reduced motion completes every task. Input font ≥ 16 px. | M |
| 5 | Protected art and page non-regression | n/a | Pixel and byte baselines (visual-audit.md) | Additive surfaces only | P0 | `visual-preservation.test.cjs` and the baseline compare pass with zero tolerance on protected routes. | S |
| 6 | Command palette | "Search everything Ctrl K" (claim); behavior UNKNOWN | Catalog search, no palette | Palette across tools, workflows and resources, with deep links | P1 | `role="dialog"` with a labelled combobox/listbox. Esc closes and returns focus. A visible touch trigger. ↵ runs the top result. No open/close animation. Results are URL-addressable. Keyboard and screen-reader e2e. | M |
| 7 | Favorites and recent | IndexedDB favorites/recent; recent-file thumbnails stored by default (claim) | Saved resources (bookmarks) | Favorite and recent **tools**. File contents and thumbnails are never stored by default. | P1 | Survives a reload. Clear-all control. Denied or exhausted storage degrades with a message and no crash. Storage contains no file bytes (test inspects it). | S |
| 8 | Workflows composed from the same tools | No chaining observed | One fixed Flow workflow | `workflows.json` chains of existing tool contracts, type-checked at build | P1 | The build fails on a type-incompatible step. Each workflow e2e produces verified output. The UI lists required inputs before the run, Minecraft-style. | M–L |
| 9 | Pocket offline for tools | "Works offline after first visit" (claim); `/sw.js` 404; mechanism UNKNOWN | Field Kit and Flow service workers | Opt-in offline precache of the tools shell and engines | P1 | An e2e test goes offline after opt-in and completes one tool per family. Cache is versioned with cleanup. No caching of user files. | M |
| 10 | Honest per-tool instructions | Templated how-to repeats "Download the result" on an inspector page | Hand-written copy on Flow | Steps generated from the contract (input → action → output type) | P1 | No page promises an output its contract lacks (lint test). Unknown values render as "Unknown". | S |
| 11 | Canvas tray (intermediate results) | Not observed | None | A local tray holds outputs and sends them to compatible tools | P2 | Items carry type, size and source tool. "Send to" lists only compatible tools. Tray clears on demand. In-memory unless the user saves. | M |
| 12 | Passport import/export bundles | Saved projects in IndexedDB (claim); export not observed | None | Versioned JSON bundle of favorites, workflows and settings | P2 | Validated against a schema with prototype-pollution-safe parsing. Rejects unknown versions with a message. Round-trip test. File contents only on explicit opt-in. | M |
| 13 | Compass transparent ranking | "Hand-picked, we don't track usage" (claim) | Rank/momentum in `river/refine`; Lean ranking theorems | Show the ranking factors for each resource result | P2 | Each ranked item exposes its factors and dates. The ranking is reproducible from the snapshot (unit test). No invented popularity. | M |
| 14 | Signal change notices | Single sitemap build stamp; no changelog observed | `feed.xml`, Today's Flow with ledger dates | Dated notices of added or changed tools and resources, from the build ledger | P2 | Every notice has a real date and links its diff. No "Hot"/"Trending" labels. RSS validates. | S |
| 15 | Localization | 21 locales in sitemap (observed) | English | Not in this slice | P3 | Deferred; record the decision in handoff docs. | L |
| 16 | Sponsorship slots | 10 sponsor slots plus a "Powered by" line (observed) | None | **Non-goal.** Rejected under the free, no-upsell owner rule. | — | No third-party promotional slots on tool surfaces. | — |

### Top 8 gaps for River Next

1. Contract-generated tool breadth (#1)
2. Verifiable zero-upload processing (#2)
3. Universal drop with signature detection (#3)
4. Accessible tool surfaces (#4)
5. Command palette (#6)
6. Type-checked composable workflows (#8)
7. Favorites/recent that never store file content (#7)
8. Pocket offline for tools (#9)

**Where River is ahead.** River leads on three points:
- Editorial resource verification with source evidence.
- A strict scoped CSP.
- Formal ranking and eligibility checks.

Jellykit's lead is breadth and polish of local tools. River's planned differentiators are composition (workflows, Canvas, Passport) and transparency (Compass, Signal). Both columns stay targets until they are measured.
