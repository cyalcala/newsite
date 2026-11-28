# AI Freebies River — Manual Provisioning & Setup Guide (Deliverable D8)

All pipeline stages run locally today via `node:sqlite` (`npm run river:* -- --local`). Follow these exact owner-executed steps when provisioning live Turso + Cloudflare D1 + Worker Cron:

---

## 1. Provision Turso LibSQL Lake

```sh
turso db create ai-freebies-river-lake
turso db show ai-freebies-river-lake --url
turso db tokens create ai-freebies-river-lake
```

Apply lake migrations once (`TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` set in shell):
```sh
node river/cli.ts state
```

## 2. Provision Cloudflare D1 Catalog

```sh
npx wrangler d1 create ai-freebies-river-catalog
# Copy the returned database_id UUID into river/worker/wrangler.toml
npx wrangler d1 migrations apply ai-freebies-river-catalog --remote
```

## 3. Configure Secrets (Never Commit Values)

For GitHub Actions / local scheduled runs:
- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`
- `GITHUB_TOKEN` (read-only public repo metadata)

For Cloudflare Worker (`river/worker/`):
```sh
npx wrangler secret put RIVER_CRON_SECRET --config river/worker/wrangler.toml
npx wrangler deploy --config river/worker/wrangler.toml
```

## 4. Static Site Deployment (Cloudflare Pages)

```sh
npm run build
npm run validate
npx wrangler pages deploy build --project-name=cyrusalcala --branch=main
node scripts/check-deployment.cjs https://cyrusalcala.com
```
