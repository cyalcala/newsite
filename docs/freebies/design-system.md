# AI Freebies River — Design System, Component Map, Wireframes & Art Plan (Deliverable D9)

**Document Status:** Phase-A Frozen Visual & UX Contract  
**Date:** 2026-11-28  
**Mandates Integrated:** Digital Paradise (v4) + Serene Abundance (v5) + Remarkable Experience Protocol (v5-J) + Unslop (`heydamir/unslop` CC-BY-4.0 adaptation) + Existing `cyalcala.com` Identity (`src/fonts.css`, `src/site.css`, `docs/overhaul/design-system.md`).

---

## 1. Typography & Shared Brand Bridge

AI Freebies River reuses the existing self-hosted `.woff2` font files in `/assets/fonts/` (`src/fonts.css`, **0 KB** additional font download):
- `--font-display`: `'Bricolage Grotesque', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- `--font-body`: `'Public Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- `--font-mono`: `'JetBrains Mono', SFMono-Regular, Menlo, Monaco, Consolas, monospace`
- `--font-serif`: `Georgia, 'Times New Roman', serif` (editorial accent only)

**CSS Isolation & Reset Rules (Critical):**
- `src/site.css` applies global body defaults (`background: #ece7de`, `font-size: 15px`, `letter-spacing: -0.025em` via `:where(...)`) and defines `.chip`, `.section`, `.stage`, `.offer`, `.workflow`, `.timeline`, `.disclosure`, `.note-box`, `.canvas`.
- Therefore, all River styles MUST be scoped under `body.river-layout` / `.river-*` prefixes in `src/freebies/river.css` (NEVER bare `.chip` or `.section`, which collide with `#inquiry-dialog` and portfolio sections).
- `body.river-layout` resets `background: var(--river-ivory)`, `color: var(--river-ink)`, `font-size: 16px`, `letter-spacing: 0` while leaving `#contact` (`footerHtml`) and `#inquiry-dialog` (`inquiryDialogHtml`) variables intact.

---

## 2. Digital Paradise `--river-*` Design Tokens

### 2.1 Color System (Light-First, Near-Opaque Reading Surfaces)
| Token | Value | Role & Contrast Notes |
|---|---|---|
| `--river-sky-top` | `#cce8ff` | Natural daylight sky backdrop (hero only) |
| `--river-sky-mid` | `#e8f4ff` | Mid-sky atmospheric transition (hero only) |
| `--river-ocean` | `#0b4f8a` | Deep ocean brand/heading ink & active nav (`> 7:1` on ivory/white) |
| `--river-ocean-accent` | `#0c5cb3` | Primary CTA background with `#ffffff` text (`> 6:1` contrast); hover `#084488` |
| `--river-turquoise` | `#0d8a94` | Decorative river accent; use `--river-turquoise-ink: #096c74` for text on ivory/white (`>= 4.5:1`) |
| `--river-turquoise-soft` | `#e3f6f7` | Active filter chip fill / gentle water highlight |
| `--river-lavender` | `#6b5ca5` | Editorial/collection accent; use `--river-lavender-ink: #524488` for text (`>= 4.5:1`) |
| `--river-lavender-soft` | `#f0edf9` | Collection/Create accent surface |
| `--river-ivory` | `#fcfaf5` | Primary page canvas below hero (bridges warmly to `#ece7de`) |
| `--river-surface` | `#ffffff` | Reading cards & primary panels (nearly opaque `rgba(252,250,245,0.96)` near hero) |
| `--river-surface-alt` | `#f4f7f9` | Secondary quiet panel surface |
| `--river-ink` | `#14191f` | Primary reading ink |
| `--river-ink-2` | `#475463` | Secondary descriptive text |
| `--river-muted` | `#5c6875` | Metadata & timestamps (`>= 4.5:1` on ivory/white) |
| `--river-rule` | `rgba(20, 25, 31, 0.10)` | Quiet 1px structural hairline |
| `--river-free` / `-bg` | `#0f6b4e` / `#e6f5ef` | Verified permanent/open free access badge |
| `--river-limited` / `-bg` | `#8a4b08` / `#fdf3e4` | Limited free tier / credits / trial disclosure badge |
| `--river-unknown` / `-bg` | `#4b5563` / `#f1f3f5` | Unknown field / unverified detail badge |
| `--river-warn` / `-bg` | `#9f2d2d` / `#fdecec` | Stale / withdrawn / expired / blocked notice |

### 2.2 Type Scale, Spacing, Radii, Motion & Targets
- **Type:** `h1` `clamp(36px, 5vw, 60px)` (600, `1.05`, `-0.03em`); `h2` `clamp(24px, 3vw, 34px)` (600, `1.12`); `h3` `18–20px` (600, `1.25`); body `16–17px` (400, `1.6`, max measure `65ch`); metadata `12–13px` sentence case (eyebrows max `11px`).
- **Spacing (4px unit):** `4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96`. Max container `1280px`; gutters `16px` (`320–430px`), `24px` (`768px`), `32px` (`1024–1440px`).
- **Radii:** `4px` inputs/tags, `8px` buttons/chips, `14px` cards/panels, `20px` hero search/feature containers, `9999px` pill toggles.
- **Tap Targets & Focus:** Min `44px` height/hit area on interactive buttons, links, and chips (`>= 24x24` WCAG 2.2 AA minimum); focus ring `3px solid var(--river-ocean-accent)` with `2px` offset.
- **Motion:** Subtle CSS/SVG water-flow shimmer in hero only (`160ms`/`280ms` `--ease-out`); user-controlled `Pause river motion` button; `@media (prefers-reduced-motion: reduce)` disables animation; IntersectionObserver + `document.hidden` pauses offscreen/backgrounded motion.

---

## 3. Strict 5-Section Homepage Hierarchy (v5-H)

1. **Welcome to Paradise:** Compact header (`AI Freebies River` mark + `by Cyrus Alcala` + compact nav) → layered mountain-river hero behind semantic HTML: `<h1>`, short truthful promise, single prominent goal search (`role="search"`), compact outcome/device chips, one `Start Here` primary entry, real active count + `last_success_at`, and non-shifting `"New discoveries available"` slot.
2. **Choose your journey:** Exactly **5** illustrated tiles — **Learn**, **Create**, **Build**, **Earn**, **Connect** (Discover is NOT a 6th tile).
3. **Today's Flow:** Up to **3** genuinely new/updated qualified items with visible real ISO/human dates + `View all updates` link (or truthful quiet state / clearly labeled evergreen picks when 0 new items).
4. **Featured Journey:** One substantial curated pathway (e.g., *Filipino Starter Path* or *AI Filmmaking on a Budget*) with clear outcome benefit, prerequisites, and single next action.
5. **Explore the River:** Direct doorways to Full Catalog (`/freebies/catalog/`), Outcome Kits & Collections (`/freebies/collections/`), Learning Tracks (`/freebies/tracks/`), Latest & Weekly Recap (`/freebies/latest/`, `/freebies/recap/`), and AI Lab (`/freebies/lab/`).

---

## 4. Wireframes (Desktop 768–1440 px & Mobile 320–430 px)

### 4.1 Desktop (`1024–1440 px`)
```
+------------------------------------------------------------------------------+
| [River Mark] AI Freebies River (by Cyrus Alcala) | Discover Learn Create ... |
+------------------------------------------------------------------------------+
| [Hero Art: Explorer+Cat Left | Quiet Sky/Water Center | Pause Motion Toggle] |
|                 H1: Clear Free AI Resource Discovery Promise                 |
|                 [   Goal-oriented Search Input   ] [Search]                  |
|                 (Phone-only) (No GPU) (Video) (VA) (Open Source)             |
|                 [ Start Here ]   42 verified freebies · Updated YYYY-MM-DD   |
+------------------------------------------------------------------------------+
| 2. Choose your journey: [Learn]  [Create]  [Build]  [Earn]  [Connect]        |
+------------------------------------------------------------------------------+
| 3. Today's Flow (<=3 real dated items)   | 4. Featured Journey               |
|  - Item 1 (YYYY-MM-DD)                   |    [Pathway Panel + Next Step ->] |
|  - Item 2 (YYYY-MM-DD)                   |                                   |
|  - Item 3 (YYYY-MM-DD) [View all ->]     |                                   |
+------------------------------------------------------------------------------+
| 5. Explore the River: [Full Catalog] [6 Outcome Kits] [3 Tracks] [AI Lab]    |
+------------------------------------------------------------------------------+
| Shared cyrusalcala.com Footer (#contact) + Methodology / VAFH / RSS Links    |
+------------------------------------------------------------------------------+
```

### 4.2 Mobile (`320–430 px`, Dedicated Composition)
```
+------------------------------------+
| AI Freebies River   [Menu <details>]|
+------------------------------------+
| [Cropped Art w/ Quiet Text Scrim]  |
| H1 Promise                         |
| [ Search Input            ] [Go]   |
| < Scrollable/Wrapping Chips >      |
| [ Start Here ] · Count & Date      |
| [Pause motion]                     |
+------------------------------------+
| 2. Choose your journey (1-2 col)   |
| [Learn] [Create] [Build]           |
| [Earn]  [Connect]                  |
+------------------------------------+
| 3. Today's Flow (stacked)          |
+------------------------------------+
| 4. Featured Journey (stacked)      |
+------------------------------------+
| 5. Explore the River (stacked)     |
+------------------------------------+
| Shared Footer                      |
+------------------------------------+
```
Zero horizontal page overflow (`overflow-x: hidden` never hides content; horizontal scroll confined strictly inside chip rails when needed). All 5 journeys + Saved + Lab + About reachable via native `<details>` menu without JS.

---

## 5. Content-Varied Component Map (No Uniform Card Walls)

| Content Form | Component Presentation |
|---|---|
| **Courses & Outcome Kits** | Editorial panels with prerequisites, step count, phone/no-GPU badge, and origin label (`editorial` vs `automated_assisted`). |
| **Similar Repositories** | Compact structured rows (`name`, `SPDX/license`, `GPU/OS`, `last_verified_at`, `Visit original ↗`). |
| **Free Communities** | Contributor profile panel with explicit account/application/paid-upsell terms before click. |
| **Learning Tracks & Pathways** | Ordered numbered steps (`01 → 02 → 03`) with checklists & project deliverable. |
| **Original Prompts** | Monospace copyable text panels with placeholder legend, example I/O, and live-region copy confirmation. |
| **Recent Discoveries / Radar** | Chronological feed with real dates and `New` / `Updated` labels. |
| **Resource Cards (Glance)** | Name, 1 concrete benefit, contributor, accurate access badge, license badge (GitHub stars labeled `"GitHub stars"`, never rating), primary `Visit original ↗` + secondary `Details`, `Save`, `Share`. |
| **3-Level Detail (`/freebies/r/<slug>/`)** | **Glance** (hero summary + primary CTA + access/cost/account warning) → **Explore** (suitability, skill, hardware/phone, next step) → **Deep Dive** (docs, prerequisites, separate code/weights/content licenses, limitations, alternatives, verification history, related kits/tracks/lab). Unknown fields display `"Unknown"`. |
| **Unavailable Tombstone (`noindex`)** | Honest notice explaining `withdrawn` or `expired` reason + verified alternative link if present. |

---

## 6. Art Asset Plan, Provenance Template & Mockup Exclusions

### 6.1 Planned Assets (`assets/freebies/` → `build/freebies/assets/`, created in M4)
1. `hero-sky-mountains.webp/.avif` — responsive mountain/sky backdrop.
2. `hero-riverbank-foreground.webp/.avif` — original explorer + cat + cherry blossoms composed on left so center/right sky & water stay quiet for `<h1>` and search at both desktop and mobile crops.
3. `hero-water-layer.svg` — lightweight animated water shimmer with pause toggle & `prefers-reduced-motion` static fallback.
4. `journey-{learn,create,build,earn,connect}.svg` — 5 original ~2–5 KB riverside motifs (library, garden, workshop, marketplace, gathering place).
5. `fallback-{tool,repo,course,community,prompt,video}.svg` — original category thumbnails when a resource lacks a permitted logo.
6. `build/freebies/og/*.png` — build-time static OG cards generated via `sharp@0.35.5`.
7. Closing slide & QR PNG/SVG — generated via `qrcode@1.5.4` and decode-verified via `jsqr@1.4.0`.

### 6.2 Asset Provenance Table Template (`assets/freebies/provenance.md`)
Columns: `Asset Path | Role | Creation Method | Author / Tool | License / Rights | Dimensions & Byte Budget | Alt Text / Decorative | Date`.

### 6.3 Explicit Anti-Slop Exclusions from Mockup PNG
Direct inspection of `/home/antigravity/file_00000000ed8482099006c30bb0e6ce33.png`:
- **Keep:** Explorer with headphones & cat on left riverbank under cherry blossoms, sunlit mountains, waterfall, turquoise river with koi, natural sky, calm light surfaces below hero.
- **Reject (Prohibited):** `"FREE · OPEN SOURCE · VERIFIED · EVER-GROWING"` slogan, notification bell with red dot, `"5m ago"`/`"12m ago"`/`"26m ago"` fake freshness, `"★ 4.9"`/`"★ 4.8"` ratings, `"Hot"`/`"Trending"`/`"★ New"` hype badges, invented names (`"Open Agent Framework"`, `"The Cinema Vault"`, `"Wan 2.1 Video (Open)"`, `"ComfyUI Cinematic Pack"`, `"Flux.1 Tools"`), repeated anime art on discovery cards, 8 competing journey tiles, and any floating city / urban drainage.

## 7. Owner-requested home reference alignment

The November 28 revision uses the full-bleed art, central search, blue glass surfaces, featured collection rail and four-card discovery row from the supplied 1280 × 720 composition. Its eight home shortcuts include three of the five canonical journeys and useful entry points to Start Here, catalog search and kits. Earn and Connect remain available through the header and Explore links. Mobile uses a cropped version of the same visual and a four-column shortcut grid with two columns of discoveries. The desktop and mobile captures are in [render evidence](evidence/).

Today’s Flow uses publication ledger dates. The four discovery cards use the latest eligible publication records, same-batch editorial tie ordering, true access labels and original decorative illustrations. Category controls lead to the filtered catalog. The original mockup’s fake badges, ratings and alerts are excluded.

The river’s optional shimmer plays once for 3.8 seconds when the device permits motion. Reduced-motion preferences disable it, and offscreen or backgrounded motion is paused. A stored pause preference sits below the homepage content. The control reports when the device setting already disables the shimmer.

### Direct resource access

The catalog and resource pages reuse the homepage river artwork, deep-water navigation and pale-blue reading surfaces. The catalog opens with a search row and collapsed native filters. An active-filter count, reset action and explicit results action preserve discoverability. The first card leads with the access class, account status and a direct publisher link. Opt-in trial limits stay ahead of the publisher link. River details keep licence, hardware, free-access and verification information. Returning from a resource uses the same-origin catalog query when present.
