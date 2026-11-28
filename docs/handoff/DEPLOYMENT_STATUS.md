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
