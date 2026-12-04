# Continue AI Freebies River in a dedicated environment

Checkpoint date: 29 November 2026. The maintained repository is `cyalcala/newsite`, branch `feat/freebies-river`. The review remains in [draft PR #1](https://github.com/cyalcala/newsite/pull/1). The backup tag is `river-handoff-2026-11-29` (superseding `river-handoff-2026-11-28`).

## Start here

1. Open the existing branch in the dedicated environment. For a fresh checkout, run:

   ```sh
   git clone --branch feat/freebies-river https://github.com/cyalcala/newsite.git
   cd newsite
   git status --short --branch
   git rev-parse HEAD
   ```

2. Use Node.js 22. From the checkout, install the locked dependencies and verify the static build:

   ```sh
   npm ci
   npm run build
   npm run validate
   npm run lint:css
   npm test
   npm run test:jev:offline
   npx playwright install --with-deps chromium firefox webkit
   npm run test:e2e -- --workers=2 --retries=0
   ```

   Follow [AGENTS.md](../../AGENTS.md) for incidental output from the build and validators. Inspect the working tree before committing. The browser suite uses a local test server and installed browsers.

3. Read [project state](PROJECT_STATE.md), [continuation notes](CODEX_CONTINUATION.md), [remaining work](REMAINING_WORK.md), [verification status](VERIFICATION_STATUS.md) and [deployment status](DEPLOYMENT_STATUS.md) before making changes.

## Release and verification baseline

Catalog v11 contains 262 active entries across 357 static pages (including `12` quick-win collections, `21` free-alternative comparisons, `/freebies/filipino/`, Lite mode, `/llms.txt`, `agent-index.json`, and owner-approved `CC0-1.0` / `CC-BY-4.0` / `MIT` licensing in `licensing.json`). Production remains live on the earlier Snapshot v3 static-assets Worker; `feat/freebies-river` is ready for CI/full-browser verification and owner-approved static release. See [deployment status](DEPLOYMENT_STATUS.md) and [the release runbook](../freebies/setup.md).

All 164 repository tests, 8 offline Jev checks, Stylelint, static schema validation, and 283/283 Chromium Playwright + Axe cases passed on this baseline. Firefox/WebKit E2E, `tsc`, Lighthouse CI, physical-device reviews, Pexels/33-placeholder license verification, and remote D1/Turso rehearsal remain open for Codex.

## Restore from the offline backup

Verify the checksum alongside the bundle with `sha256sum -c ai-freebies-river-2026-11-29.bundle.sha256`. Then run:

```sh
git clone --branch feat/freebies-river ai-freebies-river-2026-11-29.bundle newsite
cd newsite
git rev-parse HEAD
git show --no-patch river-handoff-2026-11-29
git remote set-url origin https://github.com/cyalcala/newsite.git
```

The bundle contains branch history, the named checkpoint, committed source, the catalog snapshot, built assets and verification evidence. Local databases (`.river-local/`), installed dependencies, caches and account credentials are outside the bundle. Rebuild local pipeline state using the [local setup instructions](../freebies/setup.md). If moving an existing weekly intake run, transfer its local reservation history separately or wait until its seven-day interval has elapsed before running from the new checkout.
