# Remaining Work (Prioritized Critical Path)

M5 fixes and M2b (Publication Gateway, D1 Catalog, CLI, Worker, Ops Docs) are complete. Only **M6** and **M7** remain.

---

## P0 — M6: Real Pipeline Integration, Case Study (`/work/ai-freebies-river/`) & Sharing Pack

- **Dependencies:** M2a, M2b, M3, M4, M5 (all complete).
- **Steps & Affected Files:**
  1. Run River pipeline over `content/freebies/` into local `.river-local/*.sqlite` and export real `data/freebies/catalog.snapshot.json` and `data/freebies/version.json`:
     ```sh
     npm run river:ingest -- --local
     npm run river:refine -- --local
     npm run river:publish -- --local
     npm run river:export -- --local
     ```
     (Delete or ignore `.river-local/` — already gitignored).
  2. Update `src/pages.cjs` and `scripts/build-site.cjs`:
     - Add `/work/ai-freebies-river/` case study via `casePage()` covering architecture, operational evidence, role-to-evidence matrix (`N4`), and closing QR slide (`N5` via `qrcode` + `jsqr` verification).
     - Add `/work/` card and footer link to `/freebies/` + `/work/ai-freebies-river/` without breaking existing portfolio page parity (`Q17`).
  3. Create `docs/freebies/benchmark.md`, `docs/freebies/role-evidence.md`, `docs/freebies/sharing/`, and unit test for QR round-trip.
  4. Rebuild (`npm run build`), validate (`npm run validate`), test (`npm test`), and commit updated `data/freebies/`, `src/pages.cjs`, `scripts/build-site.cjs`, `docs/freebies/`, and regenerated `build/`.
- **Definition of done:** `data/freebies/catalog.snapshot.json` contains `>=100` active verified resources, `/work/ai-freebies-river/` is live in `build/`, QR round-trip test passes, `npm run build && npm run validate && npm test` green.

---

## P1 — M7: Full E2E Gate (Tiers 1–4), Tier-5 Hardening, Quality Wave & PR

- **Dependencies:** M6 complete (`build/` populated).
- **Steps:**
  1. Run full Playwright suite against populated `build/`:
     ```sh
     PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npm run test:e2e
     ```
     Fix any real defects surfaced across Chromium, Firefox, WebKit (desktop + mobile) and `@axe-core/playwright`.
  2. Write `TEST_READY.md`.
  3. Run final audit commands:
     ```sh
     npm audit --omit=dev
     npm run lint:css
     npx impeccable detect src/freebies/ build/freebies/ --json
     npm run lighthouse
     npm run test:jev:offline
     ```
  4. Write `docs/freebies/evidence/`, `docs/freebies/final-review.md`, and `docs/freebies/NEXT_STEPS.md`.
  5. Update `docs/handoff/*.md`, push `feat/freebies-river`, and open a reviewable Pull Request via `gh pr create` (**stop before merge or live deploy**).
