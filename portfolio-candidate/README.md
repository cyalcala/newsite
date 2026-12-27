# Cyrus Alcala — Personal Portfolio Candidate (`portfolio-candidate/`)

Isolated, runnable personal portfolio candidate for `https://cyrusalcala.com/`, built on branch `feat/cyrus-personal-portfolio` off `origin/main` (`0f1c1f3`).

## Why This Lives in an Isolated Candidate Directory

Live `https://cyrusalcala.com/` currently serves the **FRAME / FORM** site from Cloudflare Pages project `cyrusalcala` (live asset footer/source reference `6bbf335`), which does not exist in `cyalcala/newsite` (`origin/main` is the older September 2026 portfolio + AI Freebies River v19) or any other authorized `cyalcala/*` repository checked during audit.

Per the implementation mandate:
- Existing `src/`, `build/`, and AI Freebies River files in `cyalcala/newsite` are left **untouched** (zero byte diff in `build/`).
- This candidate reproduces all verified public route paths in a separate output directory (`build-portfolio-candidate/`, gitignored) using verified public media, local SIL OFL fonts, accurate personal positioning (**Technical writing / Customer service** with web development and video editing as secondary skills), and the repaired 4:5 portrait crop.
- A scoped live hotfix stylesheet is also provided in [`live-portrait-patch.css`](live-portrait-patch.css) if the owner wishes to patch the currently live FRAME / FORM markup (`6bbf335`) before integrating the full redesign.

## Preview & Build Commands

```bash
# Build the 24 static HTML routes + social card + assets into build-portfolio-candidate/
node scripts/build-portfolio-candidate.cjs

# Preview Pages-only mode (returns explicit 404 for Worker-owned River routes)
node scripts/serve-portfolio-candidate.cjs

# Preview combined with local AI Freebies River build/ for local link checking only
# (Does not simulate the live Cloudflare Worker ai-freebies-river-static)
node scripts/serve-portfolio-candidate.cjs --with-local-river
```

## Verification Commands

```bash
node tests/e2e/helpers/portrait-check.cjs --self-test
node --test tests/unit/portfolio-candidate.test.cjs
npx stylelint "portfolio-candidate/*.css"
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npx playwright test tests/e2e/portfolio-candidate.spec.mjs --workers=2 --retries=0
```

## Preserved Route Boundaries & AI Freebies River Ownership

The Cloudflare Worker `ai-freebies-river-static` owns these four route patterns and must remain untouched during any Pages deployment:
- `/freebies`
- `/freebies/*`
- `/work/ai-freebies-river`
- `/work/ai-freebies-river/*`

`build-portfolio-candidate/` intentionally does **not** emit files at those four paths so Cloudflare Pages deployment will never shadow or collide with the Worker routes.

## Requirements Before Production Integration

1. **Confirm deployment target**: Map Cloudflare Pages project `cyrusalcala` build output to `build-portfolio-candidate/` (after explicit owner approval), or merge these templates into the authoritative `cyrusalcala` Pages repository once commit `6bbf335` is reconciled. Do **not** deploy stale `newsite/build/` over live `cyrusalcala.com`.
2. **Confirm public contact address**:
   - Live website (`/`, `/about/`, `/contact/`, `/hire/`) currently displays `cyrusalcala@gmail.com` and `https://m.me/cyrusbenedict`.
   - Live public résumé PDF (`/assets/Cyrus-Alcala-Resume-2026.pdf`) lists `cyrusalcala@live.com`.
   - Legacy `newsite/src/contact.cjs` referenced a Google Form.
   - This candidate preserves the current live website contact (`cyrusalcala@gmail.com` + Messenger) in a single source of truth ([`contact.cjs`](contact.cjs)) so updating it takes one edit.
3. **Optional immediate live hotfix**: Apply [`live-portrait-patch.css`](live-portrait-patch.css) to the live `cinema.css` stylesheet on `6bbf335` to remove the `max-height: 570px` / `460px` clamp and shift `.cinema-founder img` from `4 / 4.4` at `50% 34%` (`−6.38%` headroom) to `4 / 5` at `50% 12%` (`+7.75%` headroom).

## Rollback

- **Repository rollback**: `git checkout main` or `git branch -D feat/cyrus-personal-portfolio` (no existing `main` files were modified except adding `build-portfolio-candidate/` to `.gitignore`).
- **Cloudflare Pages rollback (after any future authorized deploy)**: Re-promote the previous `6bbf335` deployment in Cloudflare Pages (`cyrusalcala` → Deployments → Rollback to deployment).
