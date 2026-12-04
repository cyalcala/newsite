# AI Freebies River browser verification

Run against the populated, generated `build/` with Node 22 and the package-lock-pinned Playwright.

```sh
npm ci
npm run build
npm run validate
npx playwright install chromium firefox webkit
npm run test:e2e
```

The suite runs 129 scenarios per browser profile, across Chromium, Firefox and WebKit desktop and 390 px mobile profiles. The local harness serves the real build, applies Cloudflare-style headers and uses route interception for specific outage, stale, upgrade or opt-in fixtures. [TEST_INFRA.md](TEST_INFRA.md) describes the scope for Tiers 1–4.

Playwright uses its normal browser cache unless `PLAYWRIGHT_BROWSERS_PATH` is set. On a self-managed CI runner, use `npx playwright install --with-deps chromium firefox webkit` when the browsers’ runtime libraries are missing. The Debian 13 review environment used a user-local WebKit library bundle because its system dependencies were read-only. Browser launch and all checks used the installed Playwright revisions. No Antigravity paths are required.

Run focused audits with `npm run lint:css`, `npm audit --omit=dev`, `npm audit`, `npm run lighthouse` and `npx impeccable detect src/freebies/ build/freebies/ --json`. [The verification record](docs/handoff/VERIFICATION_STATUS.md) lists the measured outcomes.
