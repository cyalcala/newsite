# AI Freebies River — Data & Interface Contracts (Deliverable D2)

**Document Status:** Phase-A Frozen Specification  
**Date:** 2026-11-28  
**Schemas Directory:** [`docs/freebies/schemas/`](./schemas/)  
**Shared Eligibility Implementation:** [`river/shared/eligibility.cjs`](../../river/shared/eligibility.cjs)

All contracts **C-1 through C-6** below are binding across M1–M7 and the opaque-box E2E suite. Post-M1 modifications require updating the corresponding JSON Schema, this document, and notifying the orchestrator.

---

## C-1: Published Snapshot Contract (`data/freebies/catalog.snapshot.json`)

- **Schema:** [`docs/freebies/schemas/catalog.snapshot.schema.json`](./schemas/catalog.snapshot.schema.json) (`Resource` items validated by [`resource.schema.json`](./schemas/resource.schema.json)).
- **Producer:** `river/cli.ts export-snapshot` (M2), **only** after a confirmed D1 commit and full schema + `isPublicEligible()` validation. On error, the previous committed file remains intact (last-known-good).
- **Consumer:** `src/freebies/` static site generator (M4/M5/M6) and `scripts/validate-freebies.cjs`.
- **Nullability & Honesty Rules:**
  - Unknown metrics or counters MUST be `null` (rendered as `"Unknown"`), never `0` or guessed strings.
  - All 11 `counts` keys (`active`, `fetched`, `observed`, `qualified`, `held`, `quarantined`, `withdrawn`, `expired`, `first_published`, `updated`, `replayed`) are required; `counts.active === resources.length`.
  - `resources[]` contains **only** public-eligible records (`isPublicEligible(r, generated_at) === true`).
  - `unavailable[]` records withdrawn/expired slugs (`reason: "withdrawn" | "expired"`, optional `alternative_stable_id`) so shared links render honest `noindex` tombstone pages instead of 404s or silent resurrections.
  - `changes[]` holds real chronological publication/update/withdrawal/expiry events (`catalog_version >= 1`) driving Today's Flow, `/freebies/latest/`, `/freebies/recap/`, and `/freebies/feed.xml`.

---

## C-2: Editorial Content Contract (`content/freebies/`)

- `content/freebies/sources.registry.json` — validated by [`sources.registry.schema.json`](./schemas/sources.registry.schema.json). Human-reviewed source allowlist; never modified by automated ingestion.
- `content/freebies/resources/*.json` — curated seed records conforming to [`resource.schema.json`](./schemas/resource.schema.json).
- `content/freebies/kits/*.json` — 6 outcome kits (including the Filipino Starter Path) conforming to [`kit.schema.json`](./schemas/kit.schema.json).
- `content/freebies/tracks/*.json` — 3 learning tracks conforming to [`track.schema.json`](./schemas/track.schema.json).
- `content/freebies/journeys.json` & `content/freebies/synonyms.json` — journey metadata and deterministic search alias/outcome-intent mappings.
- **Eligibility Parity Rule:** Kits and tracks reference resources by `stable_id`. Renderers MUST display only references that are currently public-eligible in `catalog.snapshot.json` and degrade honestly when a referenced resource is unavailable/withdrawn.

---

## C-3: Build Page Object Contract (`scripts/build-site.cjs` & `src/freebies/pages.cjs`)

- `src/freebies/pages.cjs` exports an array of page objects (joined by `require('./lab/pages.cjs')` in M5) appended to `src/pages.cjs`.
- `scripts/build-site.cjs` cleans **only** `build/freebies` before regenerating pages and supports optional page fields with **byte-identical defaults** when omitted:
  - `layout`: `'river'` renders skip link, River header (`page.headerHtml` or accessible default `<header class="river-header">`), literal `<main id="main">${page.body}</main>`, shared `footerHtml`, and shared `inquiryDialogHtml`; sets `body class="river-layout"` unless overridden by `bodyClass`.
  - `css`: optional array of stylesheet paths emitted after `/site.css` (plus optional `includeSiteCss: false`).
  - `js`: optional array of script paths emitted with `defer` after `/site.js`.
  - `ogImage`: defaults to `'https://cyrusalcala.com/assets/social-card.png'`; relative `/...` paths resolve against `https://cyrusalcala.com`.
  - `titleSuffix`: defaults to `' — Cyrus Alcala'` (empty string `""` allowed for custom full titles).
  - `jsonLd`: `undefined` → default Person JSON-LD; `null` → omitted; object/array → `<script type="application/ld+json">` safely escaped (`<` → `\u003c`).
  - `robots`: emits `<meta name="robots" content="...">`; any page with `noindex` is excluded from `build/sitemap.xml`.
  - `headExtra`: optional raw `<head>` tags (e.g., RSS `<link rel="alternate">`).

---

## C-4: Public Static Endpoints & Client Polling Contract

1. **`/freebies/data/version.json`** (mirrored in `data/freebies/version.json`, validated by [`version.schema.json`](./schemas/version.schema.json)):
   ```json
   {
     "catalog_version": 0,
     "generated_at": "2026-11-28T00:00:00Z",
     "last_success_at": null,
     "pipeline_status": "ok"
   }
   ```
   Served with `Cache-Control: public, max-age=60, must-revalidate` via `build/_headers`.
2. **`/freebies/data/catalog.json`**: Trimmed static public search/filter index derived solely from eligible `snapshot.resources` (`Cache-Control: public, max-age=300, must-revalidate`).
3. **`/freebies/feed.xml`**: Public RSS 2.0 feed (`application/rss+xml; charset=utf-8`) of real approved catalog additions/updates (`Cache-Control: public, max-age=300`).
4. **Client Freshness Polling Contract:**
   - Polls `/freebies/data/version.json` every `60–120 s` (with jitter and exponential backoff on error) **only while foregrounded** (`document.visibilityState === 'visible'`), plus conditional check on `visibilitychange` return and manual refresh.
   - Uses `ETag` / conditional fetch where supported.
   - When `catalog_version` advances, renders an unobtrusive, non-layout-shifting `"New discoveries available"` control that preserves current search query, focus, filters, and scroll position.

---

## C-5: Single Public Eligibility Predicate (`river/shared/eligibility.cjs`)

Shared across `river export-snapshot`, `scripts/validate-freebies.cjs`, build rendering, `catalog.json`, `feed.xml`, and `sitemap.xml`:
- `isPublicEligible(resource, now)`: Fail-closed boolean predicate requiring:
  1. Non-null object with non-empty `stable_id`, `slug`, `title`.
  2. `suppressed !== true` and (`status == null || status === 'active'`).
  3. `isSafePublicHttpsUrl(canonical_url)` === `true`.
  4. `access.class` in the 13 eligible classes (excludes `paid_only`, `expired`, `unknown`) and `isSafePublicHttpsUrl(access.evidence_url)`.
  5. `isSafePublicHttpsUrl(license.evidence_url)`.
  6. If `event.ends_at != null`, valid ISO timestamp strictly greater than `now`.
  7. `verification.level` in `['discovered', 'source_verified', 'editorially_curated', 'hands_on_tested']` with `>= 1` safe `https://` URL in `verification.evidence_urls`.
  8. Empty/absent `safety_flags`.
- `isDefaultCatalogVisible(resource, now)`: Returns `isPublicEligible(resource, now) && resource.access.class !== 'free_trial'` so trials are excluded from default views and revealed only when the user opts into the `free_trial` filter.

---

## C-6: Frozen Route Map

| Route | Purpose | Sitemap / Robots |
|---|---|---|
| `/freebies/` | 5-section Digital Paradise homepage | Index |
| `/freebies/catalog/` | Search & filters (`?q=`, `type`, `access`, `journey`, `level`, `device`, `sort`, `page`) | Index |
| `/freebies/r/<slug>/` | 3-level Resource Detail (active) OR honest Unavailable tombstone (`withdrawn`/`expired`) | Active: Index · Unavailable: `noindex` |
| `/freebies/learn/`, `/freebies/create/`, `/freebies/build/`, `/freebies/earn/`, `/freebies/connect/` | 5 Journey destinations | Index |
| `/freebies/start/` | Beginner Start Here guide | Index |
| `/freebies/collections/` | Outcome Kits & Tracks directory | Index |
| `/freebies/kits/<slug>/` | 6 Outcome Kits (incl. Filipino Starter Path) | Index |
| `/freebies/tracks/<slug>/` | 3 Learning Tracks | Index |
| `/freebies/latest/` | Chronological Today's Flow / Release Radar | Index |
| `/freebies/recap/` | Weekly evidence-based River Recap | Index |
| `/freebies/saved/` | Local bookmarks (`localStorage` only, export JSON/text) | Index (or `noindex` if empty shell — M4 confirms) |
| `/freebies/lab/` & `/freebies/lab/<tool>/` | AI Lab hub + 6 deterministic browser-first utilities | Index |
| `/freebies/about/` | Open methodology, verification levels, corrections/takedown, privacy | Index |
| `/freebies/feed.xml`, `/freebies/data/version.json`, `/freebies/data/catalog.json` | Public RSS & static JSON endpoints | Non-HTML endpoints |
| `/work/ai-freebies-river/` | "How this was built" case study (via `casePage()`, M6) | Index |
