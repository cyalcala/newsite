# Deployment Status — AI Freebies River

**Last Updated:** 2026-11-28T06:16Z  
**Production Portfolio URL:** `https://cyrusalcala.com` (Cloudflare Pages project `cyrusalcala`, currently serving `main`)  
**Feature Branch:** `feat/freebies-river` (not yet merged or deployed)

---

## 1. Current Infrastructure & Free-Tier Boundaries

- **Hosting:** Static bundle deployed from `build/` to Cloudflare Pages (`npx wrangler pages deploy build --project-name=cyrusalcala --branch=main`).
- **Headers & CSP:** `build/_headers` applies scoped security headers to `/freebies/*` (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`) and short cache TTL on `/freebies/data/version.json`.
- **Free-Tier Constraints:**
  - Zero per-visitor DB queries (all public pages and `catalog.json` / `version.json` / `feed.xml` are static files in `build/freebies/`).
  - Zero paid external image generation, search APIs, or runtime LLM calls.
  - Scheduled River pipeline (`river/worker/` in M2b) designed for Cloudflare Worker Cron Triggers + D1 free tier + Turso libSQL free tier (or GitHub Actions scheduled snapshot PRs).

---

## 2. Environment Variable Names (Values Never Committed)

Only variable **names** are listed below; never store secrets in git, `build/`, `.github/workflows/freebies-ci.yml` (mocks only), or prompts:

| Variable Name | Scope | Purpose |
|---|---|---|
| `GITHUB_TOKEN` | Local / CI / River ingest | Optional authenticated GitHub REST reads for `river/adapters/github.ts` (adapts gracefully if absent). |
| `TURSO_DATABASE_URL` | Future River Lake (prod) | LibSQL lake URL (`file:` used locally; `https://` in prod). |
| `TURSO_AUTH_TOKEN` | Future River Lake (prod) | LibSQL auth token for Turso. |
| `CLOUDFLARE_API_TOKEN` | Manual deploy / future CI | Cloudflare Pages & D1 deployment token (owner-controlled). |
| `CLOUDFLARE_ACCOUNT_ID` | Manual deploy / future CI | Target Cloudflare account ID (placeholder in `wrangler.toml`). |
| `RIVER_CRON_SECRET` | Future River Worker | Shared secret for manual/scheduled Worker trigger verification. |
| `OPENROUTER_API_KEY` | Optional dev-only (`Jev 1.13`) | Advisory `scripts/judge.cjs` only; never required for site build, runtime, or CI. |

---

## 3. Live Provisioning Status (Deferred / Owner-Gated)

Because no Cloudflare/Turso account credentials are present in the automated build environment (and live deploy/billing/DNS actions require explicit owner approval):
- **Working Locally Today:** Local `node:sqlite` + `@libsql/client` (`file:` DB), `wrangler d1 --local`, static server (`tests/e2e/helpers/static-server.mjs`), and `build/` generation.
- **Blocked / Deferred to Owner Follow-Up (`docs/freebies/setup.md` & `docs/freebies/NEXT_STEPS.md`):**
  1. Provision Turso libSQL database and Cloudflare D1 database, then fill placeholder IDs in `river/worker/wrangler.toml`.
  2. Apply `river/migrations/lake/*.sql` to Turso and `river/migrations/catalog/*.sql` to remote D1.
  3. Set GitHub Actions / Cloudflare Worker secrets (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `RIVER_CRON_SECRET`, `GITHUB_TOKEN`).
  4. Review and merge PR from `feat/freebies-river` -> `main`, then deploy `build/` to Cloudflare Pages and verify with `node scripts/check-deployment.cjs https://cyrusalcala.com`.
