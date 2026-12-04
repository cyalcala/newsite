# Local and production setup

## Verify locally

Use Node 22.23.5 or a compatible Node 22 release with native TypeScript and SQLite support.

```sh
npm ci
npm run river:ingest -- --local
npm run river:refine -- --local
npm run river:publish -- --local
npm run river:export -- --local --out-dir .river-local/review-export
npm run build
npm run validate
npx playwright install chromium firefox webkit
npm run test:e2e
```

To exercise D1 locally, add `--d1-config river/worker/wrangler.toml` to the publish, export and state commands. The catalog adapter then uses the Wrangler D1 emulator under `.river-local/d1-proxy`. Use a common lake/catalog pair for a run. The setup also works with the checked-in snapshot and zero database calls via `npm run build`.

## Check discovery connectivity on GitHub Actions

Open **AI Freebies River CI → Run workflow**, select the River branch, and choose **discovery**. The runner uses River's HTTP client to check GitHub public metadata and the McStumble robots endpoint. It reports one result per source. The check needs no provider credentials or package installation. It leaves the weekly intake history untouched. The scheduled index fetch and remote database rehearsal are separate checks.

## Owner-approved isolated production rehearsal

1. Review the PR, actual desktop/mobile captures, QR slide, public case-study claims and permissions for redistribution. Confirm shared free-tier headroom for Pages, Workers, D1, Turso and any Actions schedule. Budget values in this repo are limits or estimates until measured in an isolated account or project.
2. Select or create a River-only Turso lake and D1 catalog within approved allowances. Keep both separate from the live portfolio and VA Freelance Hub. Scope the Wrangler identity to the River rehearsal account or project and provide the token through the runner’s protected environment. Avoid copying IDs or credentials into Git.
3. Make a private copy of `river/worker/wrangler.toml` alongside the original so `migrations_dir` remains valid. Ignore the private file locally. Set the River D1 database UUID, name and `remote = true` in its `[[d1_databases]]` entry. Keep `workers_dev = false`. The CLI enables remoting only with `--remote-d1`.
4. Apply the target D1 migrations with that config. The River CLI applies Lake migrations when opening the Turso URL. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the runner’s protected environment. Set `GITHUB_TOKEN` only when enabling the bounded GitHub adapter. Wrangler’s remote binding may use a temporary Cloudflare preview session. Approve that isolated usage before running it.

```sh
npx wrangler d1 migrations apply ai-freebies-river-catalog --remote \
  --config river/worker/wrangler.owner.toml
npm run river:ingest
npm run river:refine
npm run river:publish -- --dry-run --remote-d1 --d1-config river/worker/wrangler.owner.toml
```

5. Inspect source state, proposed writes, quota and publication authorization. On the approved River-only database, run real publication and export to a separate directory for review.

```sh
npm run river:publish -- --remote-d1 --d1-config river/worker/wrangler.owner.toml
npm run river:export -- --remote-d1 --d1-config river/worker/wrangler.owner.toml \
  --out-dir .river-local/remote-review
```

Review the JSON diff, record the version and SHA-256, and use a review branch to copy both files to `data/freebies/` and rebuild. Check a second run republishes zero unchanged entries. Test changed access, pause and interrupted writes on isolated data. Measure usage before activating a cadence. If authorized, schedule the same commands on an existing trusted runner with one active job, an elapsed-time cap and a review branch for updated artifacts. The included optional Worker exposes a health probe and authenticated trigger endpoint. Its checked-in configuration has no Lake binding, so it does not perform the ingest-to-snapshot sequence. The runner is the publishing path.

6. After explicit preview approval, deploy the verified `build/` to an isolated Pages preview branch and run the release checks against the returned URL. Confirm the portfolio project’s target branch in Pages before sending any build. Do not use `main` or the live hostname for rehearsal.
7. After explicit production approval, publish any reviewed snapshot using the scoped route below. If integrating into the studio’s Pages build in the future, obtain the current FRAME / FORM source or complete deployed artifact first. A Pages direct upload replaces the production bundle.

## Publish the static River

The first live snapshot uses a dedicated static-assets Worker named `ai-freebies-river-static` on `cyrusalcala.com`. Its four routes are the exact River and case study URLs and their slash-delimited subpaths. The existing portfolio and its assets continue to come from the studio's Pages project. See the [deployment record](../handoff/DEPLOYMENT_STATUS.md).

For an approved update, use Cloudflare access for the account and zone that own `cyrusalcala.com`. Wrangler device login can request `account:read`, `user:read`, `zone:read`, `workers_scripts:write` and `workers_routes:write`. Reuse the existing Worker name and route patterns. Keep the authentication in a protected runner or local profile.

```sh
npm run build
npm run validate
river_config=$(node scripts/prepare-river-route.cjs)
npx wrangler deploy --dry-run --config "$river_config"
npx wrangler deploy --config "$river_config"
```

Save the previously serving Worker version before publishing an update. Check the `/freebies` redirect, homepage, catalog search, data/cache headers, RSS, sitemap, preview image, QR download, case study and a missing River route. Confirm the FRAME / FORM homepage, Work, Lab, Useful Stuff, contact and media still serve. Roll back a later upload by selecting the prior Worker version in Cloudflare. To revert the first River launch, remove the four River Worker routes through the Cloudflare dashboard. The Pages project stays in place.
