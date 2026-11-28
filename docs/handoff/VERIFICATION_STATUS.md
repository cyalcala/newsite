# Verification Status — Measured Evidence & Known Failures

**Last Measured:** 2026-11-28T06:22Z on branch `feat/freebies-river` (after M5 security/a11y fixes and M2b implementation).

---

## 1. Passing Checks (Measured Directly)

| Check | Exact Command | Result (2026-11-28T06:22Z) | Notes |
|---|---|---|---|
| **Static Site Build** | `npm run build` | **PASS** (exit 0) — Built 43 static pages | Built against current M1 empty `catalog.snapshot.json` (M6 populates real snapshot). |
| **Static & Freebies Validation** | `npm run validate` | **PASS** (exit 0) — 0 errors | `docs/overhaul/qa/static-validation.json` churn reverted cleanly. |
| **Freebies CSS Lint** | `npm run lint:css` | **PASS** (exit 0) — 0 errors/warnings | Scoped to `src/freebies/**/*.css`. |
| **Unit, Contract & Integration Tests** | `npm test` | **PASS** — **107 / 107** subtests pass (`0` fail, `0` skip) | Includes M1 contract, M2a lake/adapters/refine, **M2b gateway-exclusivity + publish-and-cli integration**, M3 content, M4 frontend, and **M5 hardened lab (33/33)** tests. |
| **Jev Offline Tests** | `npm run test:jev:offline` | **PASS** — **8 / 8** pass (`0` fail) | Zero API calls. |

---

## 2. Resolved Defects (Fixed Since Initial Handoff)

- **L3 Sequential & Variable-Bounded ReDoS Bypasses (`src/freebies/lab/tools/template-validator.js`):** Resolved and covered by unit regression tests (`.*.*=.*`, `a*a*a*a*a*b`, `((a{1,4}){1,4}){1,4}$`, `(a{1,4})+$`, `^(a{0,2})*$`, while preserving `^(?:[a-z]{2}-){1,3}[0-9]{2}$`).
- **L6 `.lab-table-wrap` `scrollable-region-focusable` (`src/freebies/lab/pages.cjs`):** Added `tabindex="0" role="region" aria-label="Editable budget assumptions table"` + unit regression test.
- **L4/Lab 24px Checkbox Tap Target (`src/freebies/lab/lab.css`):** Increased `.lab-checkbox-row input[type="checkbox"]` from `20px` to `24px` to satisfy `assertMinimumTapTargets(..., 24)`.

---

## 3. Open Verification Gates (Blocked Until M6)

- Full `npm run test:e2e` across all 774 Playwright tests (requires M6 populated `data/freebies/catalog.snapshot.json` and `/work/ai-freebies-river/`).
- `npx impeccable detect src/freebies/ build/freebies/ --json`
- `npm run lighthouse`
- `npm audit --omit=dev`
