# Continue AI Freebies River in a dedicated environment

Checkpoint date: 28 November 2026. The maintained repository is `cyalcala/newsite`, branch `feat/freebies-river`. The review remains in [draft PR #1](https://github.com/cyalcala/newsite/pull/1). The backup tag is `river-handoff-2026-11-28`.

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

3. Read [project state](PROJECT_STATE.md), [continuation notes](CODEX_CONTINUATION.md), [remaining work](REMAINING_WORK.md), [verification evidence](../freebies/library-verification.md) and [deployment status](DEPLOYMENT_STATUS.md) before making changes.

## Release and verification baseline

Catalog v3 contains 247 entries. The public library serves six original downloads and a ten-factor evidence export. Production is already live on the existing River and case-study routes. See [deployment status](DEPLOYMENT_STATUS.md) for the live and rollback versions. A checkout, static build and local preview are sufficient to continue editorial and frontend work. Production access is a separate setup step described in [the release runbook](../freebies/setup.md).

The [hosted verification on 36e2380](https://github.com/cyalcala/newsite/actions/runs/46159378619) passed after the polling test began waiting for the complete refresh response. The handoff commit adds documentation only. Physical-device reviews, visitor feedback, the first weekly editorial run and remote provider capacity remain open.

## Restore from the offline backup

Verify the checksum alongside the bundle with `sha256sum -c ai-freebies-river-2026-11-28.sha256`. Then run:

```sh
git clone --branch feat/freebies-river ai-freebies-river-2026-11-28.bundle newsite
cd newsite
git rev-parse HEAD
git show --no-patch river-handoff-2026-11-28
git remote set-url origin https://github.com/cyalcala/newsite.git
```

The bundle contains branch history, the named checkpoint, committed source, the catalog snapshot, built assets and verification evidence. Local databases, installed dependencies, caches and account credentials are outside the bundle. Rebuild local pipeline state using the [local setup instructions](../freebies/setup.md). If moving an existing weekly intake run, transfer its local reservation history separately or wait until its seven-day interval has elapsed before running from the new checkout.
