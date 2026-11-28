# Verification status

These checks ran locally on November 28, 2026 with Node 22.23.5.

| Gate | Evidence |
| --- | --- |
| Build and static validation | 206 pages, 162 active resources, zero validation errors. |
| CSS lint | Passed. |
| Unit, contract and integration | 109 passed, zero skipped. |
| Jev | Eight offline checks passed, zero API calls. |
| TypeScript | River source passed TypeScript 5.9.3 with Node 22 types, without emitting files. |
| npm audits | Production and full trees report zero known advisories after the Wrangler update. |
| Catalog | Version 1 with 162 active entries on Node SQLite and Wrangler’s D1 binding. Two incremental repeats produced zero duplicate publications. |
| QR | The actual slide decodes to the canonical River URL at 1600 and 640 px. |
| Browser | The first complete review matrix ran 774 tests and found 16 failures. The final rerun includes the resulting fixes. |
| Production | Provider usage and deployed URL remain unverified. |

Evidence and reproducible instructions are in [the browser setup](../../TEST_READY.md), [the benchmark](../freebies/benchmark.md), [the sharing pack](../freebies/sharing/README.md), and [the audit summary](../freebies/final-review.md).
