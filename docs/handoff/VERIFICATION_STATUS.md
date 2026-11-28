# Verification status

These checks ran locally on November 28, 2026 with Node 22.23.5.

| Gate | Evidence |
| --- | --- |
| Build and static validation | 206 pages, 162 active resources, zero validation errors. |
| CSS lint | Passed. |
| Unit, contract and integration | 110 passed, zero skipped. |
| Jev | Eight offline checks passed, zero API calls. |
| TypeScript | River source passed TypeScript 5.9.3 with Node 22 types, without emitting files. |
| npm audits | Production and full trees report zero known advisories after the Wrangler update. |
| Catalog | Version 1 with 162 active entries on Node SQLite and Wrangler’s D1 binding. Two incremental repeats produced zero duplicate publications. |
| QR | The actual slide decodes to the canonical River URL at 1600 and 640 px. |
| Browser | 774/774 passed across Chromium, Firefox and WebKit desktop and mobile. A later targeted rerun passed 48/48 after the hosted-run fixes. |
| Hosted CI | All 774 Playwright cases passed in the final hosted run at `65629fa`. [GitHub Actions](https://github.com/cyalcala/newsite/actions/runs/46128716343). |
| Lighthouse | Six simulated mobile routes passed performance, accessibility and CLS thresholds. Catalog heading recheck scored 100 for accessibility. |
| Impeccable | 789 warnings and 169 advisories with exit 2. Four skipped headings resolved. [Rule counts and interpretation](../freebies/final-review.md). |
| Local provider preview | Wrangler Pages served the home, catalog endpoints, feed, QR asset and case study, and returned 404 for an unknown River route. |
| Production | The scoped Worker bundle passed local Chromium smoke at 1360 and 390 px. On the public domain, 22 endpoints returned 200 and the negative route returned the expected 404. Catalog size, cache/security headers, canonical redirect, QR bytes and two preserved studio assets were verified. Remote ingestion usage remains unmeasured. [Deployment record](DEPLOYMENT_STATUS.md). |

Evidence and reproducible instructions are in [the browser setup](../../TEST_READY.md), [the benchmark](../freebies/benchmark.md), [the sharing pack](../freebies/sharing/README.md), and [the audit summary](../freebies/final-review.md).

The later homepage layout revision passed 24 final affected tests across six browser profiles and a separate contrast recheck on the homepage. All three Lighthouse mobile runs scored 90 for performance and 100 for accessibility. The [release review](../freebies/final-review.md#reference-aligned-homepage-revision) distinguishes those results from the initial site audit.
