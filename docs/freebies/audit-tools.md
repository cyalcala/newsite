# AI Freebies River — Pinned Audit Tools & QA Stack Manifest (Deliverable D11)

**Document Status:** Phase-A Frozen Manifest  
**Date:** 2026-11-28

---

## 1. Pinned Audit & QA Dependencies (`package.json` `devDependencies`)

All packages below are pinned to exact versions (`--save-dev --save-exact`) so runtime/production dependencies of the static site remain zero:

| Package / Repo | Pinned Version / Commit | License | Purpose in River | Exact Verification Command |
|---|---|---|---|---|
| `impeccable` (`pbakaus/impeccable`) | `4.11.1` (`2fc5e1459efbbf06d92c7306517c286bf12490cf`, CLI `@impeccable/cli-linux-x64@0.1.31`) | `Apache-2.0` | 62 deterministic anti-slop, typography, contrast, layout, and motion checks (`detect` mode only; zero LLM/API key). | `npx impeccable detect src/freebies/ build/freebies/ --json` |
| `heydamir/unslop` | Commit `620163eedb3529d9cd23a3994ed8d287d06f760d` (2026-11-15) | `CC-BY-4.0` (attribution required) | Offline UI/UX refinement checklist (4px grid, neutral ramp, contrast, 1.5-stroke line icons, factual copy, weight discipline). Not an npm dependency. | Manual/reviewer pass using `docs/freebies/design-system.md` |
| `@playwright/test` | `1.65.1` | `Apache-2.0` | Cross-engine functional & visual regression testing (Chromium, Firefox, WebKit via `/opt/ms-playwright`). | `npm run test:e2e` |
| `@axe-core/playwright` | `4.14.1` | `MPL-2.0` | Automated WCAG 2.2 AA accessibility scans inside Playwright tests (paired with manual keyboard/zoom/SR checks). | Executed via `npm run test:e2e` |
| `@lhci/cli` (`lighthouse`) | `0.16.1` (`lighthouse@13.6.0`) | `Apache-2.0` | Representative mobile performance (`>=90`) and accessibility (`>=95`) lab proxy budgets. | `npm run lighthouse` |
| `stylelint` + `stylelint-config-standard` | `18.1.0` + `41.1.0` | `MIT` | Deterministic CSS linting scoped strictly to `src/freebies/**/*.css`. | `npm run lint:css` |
| `sharp` | `0.35.5` | `Apache-2.0` | Build-time responsive WebP/AVIF encoding and static OG card generation. | Invoked by build/asset scripts |
| `qrcode` + `jsqr` | `1.5.4` + `1.4.0` | `MIT` + `Apache-2.0` | QR closing-slide generation and offline round-trip decode verification. | Invoked by M6 sharing scripts & tests |
| `@libsql/client` | `0.18.0` | `MIT` | Offline `file:` and production libSQL lake client. | Exercised in M2 `npm test` |

---

## 2. Unslop Attribution & Digital Paradise Adaptation

- **Attribution:** Design refinement guidance adapts **Unslop** by Damir (`heydamir/unslop` @ `620163eedb3529d9cd23a3994ed8d287d06f760d`, licensed under **CC-BY-4.0**).
- **Documented Adaptation ("Anti-slop is not anti-art"):** Unslop's SaaS-oriented rule to drop all hue gradients is intentionally scoped out for the River **hero sky and water layer**, which preserve the approved Digital Paradise natural daylight blue sky gradient and anime-inspired nature art. Unslop's discipline (4px spacing grid, quiet hairlines, >=4.5:1 contrast, non-hype factual copy, restrained weights, consistent 16/18px 1.5-stroke line icons) governs all reading surfaces, resource cards, kits, tracks, and AI Lab panels below the hero.
- **Impeccable Safety Boundary:** Only deterministic `impeccable detect` is permitted. Interactive `impeccable live` / agent-apply commands and unreviewed install hooks are prohibited. If any natural-palette hero token triggers a generic gradient advisory, it must be documented with rendered screenshots and rationale rather than silenced globally.

---

## 3. Excluded Candidate Tools & Substitutions

| Candidate | Inspected Revision / License | Disposition & Reason |
|---|---|---|
| `heydamir/unslop` image-gen scripts (fal/Replicate/OpenAI) | `620163ee...` / `CC-BY-4.0` | **Prohibited:** Paid external image inference. Substituted with original in-repo SVG/WebP/AVIF assets + `sharp@0.35.5`. |
| `gabelul/pixelslop` | `45cd615d2581024b3d5b767f4373ba42d5cc6aa9` / `Apache-2.0` | **Skipped in CI:** Requires interactive Claude/Codex agent harness; covered by Playwright visual snapshots + `impeccable detect` + independent Creative/UX review. |
| `ItsssssJack/SlopMonster` | `MIT` | **Skipped:** Python prose-only detector; copy honesty is enforced via curation rules and editorial review. |
| `hayattcodes/Slop-Detector` | No license | **Rejected:** Unlicensed repository. |
| `1LunarVeil/polishkit` | `NOASSERTION` | **Rejected:** Unclear license; covered by `impeccable` + `stylelint` + Playwright. |
| `anthropics/skills` (`frontend-design`) | `e4bb5d960d87126ff3b3a8af1a104b7db67560ba` / `null` | **Reference only:** No code copied or redistributed. |
| `scripts/judge.cjs` (Jev 1.13 / OpenRouter) | Repo existing | **Non-dependency:** Advisory only. Never imported by `river/` or `src/freebies/`; `npm run test:jev` is never run in CI or automated checks. |

---

## 4. Vulnerability Audit Caveat (`npm audit --omit=dev` vs Full `npm audit`)

- `npm audit --omit=dev` reports **0 vulnerabilities** (required CI and release gate).
- Full `npm audit` (including `devDependencies`) reports **4 dev-only advisories** (`1 moderate, 3 high`) inside `wrangler@4.136.3` → `miniflare@5.20260921.0-alpha`, which pins exact `sharp@0.35.4` and `undici@7.29.0` internally (`npm` nests `sharp@0.35.4` inside `miniflare` even with top-level `sharp@0.35.5`). Do not force-downgrade `wrangler` without re-verifying local D1.
