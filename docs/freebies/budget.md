# River cost and quota controls

Target zero incremental recurring spend within shared free allowances. Confirm account-level headroom before approving any scheduled or remote run.

| Surface | Observed locally | Operating control |
| --- | --- | --- |
| Public serving | Static HTML, JSON and RSS. Zero visitor database reads or inference calls. | Keep Pages serving the reviewed build. The browser polls a 149-byte version payload while foregrounded and uses ETags where available. |
| Catalog publication | 162 updates to the initial empty catalog in one local D1 batch with 487 SQL statements. Two no-change repeats confirmed zero publications. | Gateway limits staged intents to 250 per default run, estimates writes before committing and uses at most 100 parameters per statement. The 5,000 default write threshold applies to the individual batch estimate. It does not meter the shared account. |
| Private lake | 4.60 MB after one initial and two repeat runs. | Default payload record cap is 65,536 bytes and default expiry is 30 days. The operator must verify that retention pruning runs before unattended scheduling. |
| GitHub | Zero requests for the seed import. Bounded public smoke checks are recorded separately. | Registry limits HTTP requests. Keep the adapter optional. Avoid overlapping runs and stop when reported remaining quota falls below its threshold. |
| Advisory and image tooling | Local art, PNG and audit generation. No paid inference calls. | Jev runs offline in CI. Third-party LLM keys are optional developer tooling. |

Cloudflare Worker CPU/requests, D1 billed rows, Turso usage and shared Actions minutes are unknown. For the first isolated rehearsal, capture available quota before and after one dry run, one bounded real run and two repeats. Stop before the smallest shared limit or when a service returns a quota warning. Record the exact allowance and approved cadence in the owner’s runbook before enabling automation. See [setup](setup.md) and [local measurements](benchmark.md).
