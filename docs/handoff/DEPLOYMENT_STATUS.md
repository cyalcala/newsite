# Deployment status

The production portfolio is documented at `https://cyrusalcala.com`, on Pages project `cyrusalcala`. The River review branch is `feat/freebies-river`. Review HTML, CSS, assets and static endpoints are generated in `build/`.

| Surface | Verification |
| --- | --- |
| Local platform | Node SQLite and Wrangler’s emulated D1 binding completed the 162-record pipeline. Worker bundle and D1 migration local dry runs were exercised. |
| Credentials | No configured Cloudflare or Turso credentials for the River were present in the selected environment. GitHub branch access was available. |
| Target setup | The constrained D1 binding path requires explicit `--remote-d1` and a private Wrangler config. [Exact setup and owner controls](../freebies/setup.md) describe permissions, migrations, dry run, seed, export and preview. |
| Runtime design | Pages serves validated static files. Browsing requires zero D1/Turso reads and zero paid inference. |
| Release | Current verification applies to a local build. Cloudflare preview, production release, remote cost/headroom and device-level QR checks remain owner-controlled. |

The deployment and rollback procedures live in [setup](../freebies/setup.md) and [runbook](../freebies/runbook.md).

## Production launch check, 2026-11-28

The owner approved publishing River on the existing domain. Both `https://cyrusalcala.com/` and `https://cyrusalcala.pages.dev/` serve FRAME / FORM. The corresponding home page in `newsite` at `main` (`3ec9986`) and in the reviewed River revision (`65629fa`) is the September website studio. The deployed sitemap includes film studies and Useful Stuff routes absent from these Git builds. `/freebies/` and `/work/ai-freebies-river/` returned HTTP 404 on the custom domain.

Build and static validation passed again for `65629fa` with 206 HTML pages and 162 catalog entries. Use the current FRAME / FORM source or its complete deployment bundle as the base for a combined Pages upload. A direct upload of the reviewed River branch's entire `build/` would replace the current site. Verify the existing homepage, Work, Lab, Useful Stuff, contact and media alongside the River routes before promotion, and record the previous production deployment ID for rollback.

Wrangler reported no active Cloudflare authentication. The first device authorization expired before sign-in completed. A new device authorization and the current studio source or full bundle are pending. No upload was attempted.
