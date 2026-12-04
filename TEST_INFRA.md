# E2E Test Infrastructure — AI Freebies River (`cyrusalcala.com/freebies`)

## 1. Opaque-Box, Requirement-Driven Philosophy

This E2E test suite is **strictly opaque-box** and **requirement-driven**. Tests interact with the built static site (`build/`) exclusively the way a real visitor, assistive technology, or HTTP client does:

- **Allowed interfaces only**:
  - Playwright browser navigation, DOM/ARIA queries (`getByRole`, `getByLabel`, `getByText`, semantic selectors), keyboard/pointer events, computed CSS styles, and URL state.
  - Public HTTP endpoints served from `build/`: `/freebies/**`, `/work/**`, `/`, `/sitemap.xml`, `/robots.txt`, `/freebies/feed.xml`, `/freebies/data/version.json`, and `/freebies/data/catalog.json`.
  - Playwright `page.route()` interception for deterministic simulation of network failures, corrupt JSON, `version.json` polling updates, `stale`/`degraded`/`paused` states, and asset failures.
- **Strictly prohibited**:
  - Zero `import` / `require` / `fs.readFile` against `src/**`, `river/**`, `content/**`, `scripts/**`, or `data/freebies/catalog.snapshot.json`.
  - Zero reliance on internal build structures or unexported implementation details.
  - Zero tautological assertions or hardcoded test outcomes. Populated-catalog tests explicitly assert `catalog.resources.length > 0` before running resource assertions so they fail loudly rather than passing vacuously on an empty fixture.

---

## 2. Authoritative Precedence & Route Map

### Precedence Rule
Requirements follow Master Prompt v8 precedence:
`v8 (Living Portfolio) > v7 (Networking) > v6 (Repo-grounded Architecture) > v5 (Serene Abundance / Remarkable Experience) > v4 (Digital Paradise) > v3/v2 > Original`.

### Frozen Route Map (`PROJECT.md §C-6`)
- **River routes**:
  - `/freebies/` — Homepage (5-section hierarchy: Welcome to Paradise → Choose your journey → Today's Flow → Featured Journey → Explore the River)
  - `/freebies/catalog/` — Full searchable/filterable catalog (`?q=`, `type=`, `access=`, `journey=`, `level=`, `device=`, `sort=`, `page=`)
  - `/freebies/r/<slug>/` — Resource detail (3 levels: Glance, Explore, Deep dive; withdrawn/expired honest unavailable state with `noindex`)
  - `/freebies/learn/`, `/freebies/create/`, `/freebies/build/`, `/freebies/earn/`, `/freebies/connect/` — Five journeys
  - `/freebies/start/` — Start Here beginner guide
  - `/freebies/collections/` — Collections hub (6 outcome kits + 3 learning tracks)
  - `/freebies/kits/<slug>/` — Outcome kit detail (including Filipino Starter Path)
  - `/freebies/tracks/<slug>/` — Learning track detail
  - `/freebies/latest/` — Chronological flow / release radar
  - `/freebies/recap/` — Weekly River Recap
  - `/freebies/saved/` — Local `localStorage` bookmarks & JSON/text export
  - `/freebies/lab/` & `/freebies/lab/<tool>/` — AI Lab hub & 6 deterministic browser-only tools
  - `/freebies/about/` — Methodology, verification levels, corrections/takedown, privacy
  - `/freebies/feed.xml` — Public RSS/Atom feed of approved catalog changes
  - `/freebies/data/version.json` — Lightweight polling endpoint (`{ catalog_version, generated_at, last_success_at, pipeline_status }`)
  - `/freebies/data/catalog.json` — Trimmed public index for client search & opaque discovery
- **Portfolio & Case Study routes (regression + v8)**:
  - `/work/ai-freebies-river/` — Case study ("How this was built")
  - `/`, `/work/`, `/services/`, `/about/`, `/hire/`, `/lab/`, `/work/hvac-ad-crew/`, `/work/va-freelance-hub/`, `/work/techwriter-bot/`, `/work/cyrusalcala/`, `/work/video/`, `/404/`

---

## 3. Complete Feature-to-Spec Mapping

| Feature Group | Feature IDs | Spec File | Owner |
|---|---|---|---|
| Home, nav, hero, journeys entry, Today's Flow, Featured Journey, Explore, Start Here, footer, living river animation, tokens, art | F1–F11, F14, F17, F19, F20 | `tests/e2e/home-nav.spec.mjs` | E2E-M1 |
| Five journeys, ≤3 recs/step, VAFH (`https://remotejobs-ph.pages.dev`), phone/no-GPU facets, overlapping facets | F12, F13, F46, C6 | `tests/e2e/journeys.spec.mjs` | E2E-M1 |
| Outcome-intent & synonym search, single search box, filters, trial opt-in/excluded by default, URL query state, back nav, keyset pagination, compact dev mode, no-result recovery, real counts/freshness | F21–F27, F41, S2 | `tests/e2e/catalog-search.spec.mjs` | E2E-M1 |
| Resource glance/explore/deep-dive, primary original-source action, safe external links, verification distinction, GitHub stars vs rating, unknown fields, withdrawn/expired unavailable state + `noindex` | F28–F31, F34, C2–C4, S2 | `tests/e2e/resource-detail.spec.mjs` | E2E-M1 |
| 6 outcome kits (incl. Filipino Starter Path), 3 learning tracks, content-type panels, copyable prompts, starter outcomes, eligibility parity | F15, F31, F33, C5–C9, P6 | `tests/e2e/kits-tracks.spec.mjs` | E2E-M1 |
| AI Lab hub & 6 browser-only tools (reset, keyboard, sample input, deterministic output, copy/download, no LLM/API upload) | L0–L6 | `tests/e2e/ai-lab.spec.mjs` | E2E-M2 |
| `version.json` polling, non-shifting "New discoveries available", returning-visitor diff, stale/degraded/error retry, `feed.xml`, `/latest/`, `/recap/`, OG tags/images, canonical/sitemap/robots | F4, F16, F18, F34–F43 | `tests/e2e/freshness-feeds.spec.mjs` | E2E-M2 |
| Local bookmarks (no account), reset, export JSON/text, share/copy link ≤2 interactions + live region, no wall for recipient | F32, F33, F47 | `tests/e2e/bookmarks-share.spec.mjs` | E2E-M2 |
| Creator byline, zero homepage career clutter, `/freebies/about/`, `/work/ai-freebies-river/`, Work/footer links, portfolio non-regression | N1–N6, Q17 | `tests/e2e/case-study-regression.spec.mjs` | E2E-M2 |
| XSS escaping, `rel="noopener noreferrer"`, http/https URL scheme allowlist, `/freebies/*` CSP, axe-core WCAG 2.2 AA, 8-breakpoint overflow/tap targets, keyboard nav, reduced motion | S2, S3, F9, Q15 | `tests/e2e/security-a11y-mobile.spec.mjs` | E2E-M2 |
| Cross-feature pairwise integration matrix | Tier 3 | `tests/e2e/tier3-pairwise.spec.mjs` | E2E-M2 |
| Real-world v3/v5/v7/v8 end-to-end scenarios (5s purpose, ≤60s discovery, <2m outcome, QR arrival, recruiter inspection, outage LKG) | Tier 4 | `tests/e2e/tier4-scenarios.spec.mjs` | E2E-M2 |

---

## 4. Test Architecture & Runtime Configuration

- **Runner & A11y Engine**: `@playwright/test@1.65.1` and `@axe-core/playwright@4.14.1` (tags: `wcag2a`, `wcag2aa`, `wcag22aa`; zero `critical` or `serious` violations permitted).
- **Browser Matrix** (default Playwright cache or configured browser path):
  - `chromium-desktop` (`1280x800`), `firefox-desktop` (`1280x800`), `webkit-desktop` (`1280x800`)
  - `chromium-mobile` (`390x844`), `webkit-mobile` (`390x844`), `firefox-mobile` (`390x844`, `hasTouch: true`, `isMobile` omitted because Playwright's Firefox driver rejects `isMobile: true`)
- **Viewport Matrix** (tested programmatically via `opaque.mjs`):
  - Mobile: `320x568`, `360x800`, `390x844`, `430x932`
  - Tablet/Desktop: `768x1024`, `1024x768`, `1280x800`, `1440x900`
- **Isolated Static Server** (`tests/e2e/helpers/static-server.mjs`):
  - Serves `build/` on `127.0.0.1:${E2E_PORT || 4173}` (refuses port `3333` to avoid conflicting with `scripts/serve.cjs`).
  - Complete MIME types (`.html`, `.css`, `.js`, `.mjs`, `.json`, `.xml` as `application/xml; charset=utf-8`, `.svg`, `.webp`, `.avif`, `.woff2`, `.mp4`, `.pdf`, `.srt`, `.csv`, etc.).
  - Safe `decodeURIComponent` (`400`), path-traversal guard (`403`), `GET`/`HEAD`, directory `index.html`, `404.html` fallback (`404`).
  - Parses `build/_headers` and accumulates matching rules (`/*` + `/freebies/*`) so CSP and cache-control headers are authentically testable.
  - Computes `ETag` and serves `304 Not Modified` for matching `If-None-Match` (enabling F38 conditional polling verification).
  - Cleanly shuts down on `SIGTERM` / `SIGINT`.
- **Stabilization & Resource Bounds**:
  - Awaits `document.fonts.ready` before layout/overflow/tap-target geometry assertions.
  - Supports reduced-motion testing via `page.emulateMedia({ reducedMotion: 'reduce' })`.
  - Bounded `workers: process.env.CI ? 1 : 2` for 2 vCPU host stability.
  - Outer `npx playwright test` invocations are serialized with `flock /tmp/newsite-build.lock` when running build/test batches, while `playwright.config.mjs` `webServer` executes `node tests/e2e/helpers/static-server.mjs` directly to avoid nested `flock` deadlock.

### Frozen `tests/e2e/helpers/opaque.mjs` Contract
- Constants: `BASE_URL`, `MOBILE_VIEWPORTS`, `DESKTOP_VIEWPORTS`, `VIEWPORT_DIMENSIONS`
- Public Data Fetchers: `fetchCatalogIndex(request)`, `fetchVersionJson(request)`
- DOM Discovery: `discoverJourneyLinks(page)`, `discoverCollectionSlugs(page)`, `discoverTrackSlugs(page)`, `discoverCollectionLinks(page)`, `discoverLabToolLinks(page)`
- Geometry & Landmarks: `assertNoHorizontalOverflow(page)`, `assertMinimumTapTargets(page, selector, minPx = 24)`, `assertSingleH1AndMainLandmark(page)`
- Quality & Integrity: `runAxeScan(page, options)`, `assertNoConsoleOrPageErrors(page)`, `assertNoForbiddenMockupArtifacts(page)`

---

## 5. Coverage Thresholds & Anti-Tautology Rules

1. **Tier 1 (Happy Path)**: ≥5 isolated happy-path tests per spec file covering primary user flows and contracts.
2. **Tier 2 (Boundary / Negative / Error / Mobile)**: ≥5 boundary, empty/corrupt state, XSS/security, 404, reduced-motion, and mobile viewport tests per spec file.
3. **Tier 3 (Pairwise)**: Cross-feature state combinations (search + filter + back nav; bookmarks + export + reload; version poll + preserved scroll/focus; kit + share + recipient arrival).
4. **Tier 4 (Real-World Scenarios)**: Full v3/v5/v7/v8 timed/goal-oriented journeys including VA Freelance Hub pathway, QR landing, and recruiter evidence inspection.
5. **Anti-Tautology & Zero-Fabrication**:
   - Never mock `catalog.json` in Tier 1 happy-path tests; test real built `/freebies/data/catalog.json` and fail if empty.
   - Use `page.route()` strictly for simulated failure/version-bump/asset-abort edge cases in Tier 2+.
   - Verify no forbidden mockup artifacts (`★4.9`, `"5m ago"`, `"Hot"`/`"Trending"` fake badges, invented names like `"Open Agent Framework"` or `"Cinema Vault"`, blanket `"OPEN SOURCE"` slogans, or `"real-time"` streaming claims).
