# Local pipeline benchmark

Measured November 28, 2026 in a two-vCPU Debian 13 cloud environment with Node 22.23.5 and the repository’s checked-in editorial input. The pipeline sent zero upstream requests for these runs.

## From source to visitor

```text
Registered source and editorial evidence
    → local file intake (public GitHub metadata is a separate, optional adapter)
    → private lake of observations and decisions
    → qualification, deduplication and exception handling
    → guarded D1 publication with receipts
    → validated snapshot and version
    → static HTML, search index and RSS
```

| Measurement | Observed result |
| --- | --- |
| Same 162 editorial inputs before the import-accounting fix | 84 observed and published. The 78 remaining entries reached an upstream HTTP budget despite local file intake. |
| After the fix, fresh databases and the same checked-in inputs | 162 observed, qualified and first published. Zero held, quarantined, blocked or uncertain in this run. |
| Initial catalog output | Version 1, 162 active resources across 27 registered sources and 12 resource types. 487 statements in the atomic publication batch. |
| Two incremental repeats on the same database | Cursor 162, zero new refinement decisions or confirmed publications per repeat. Version 1 and 162 active entries in both exports. |
| Wrangler local D1 binding | The same 162 entries passed source-to-snapshot publication using the D1 binding. This verified local D1 batch semantics independently of the Node SQLite catalog adapter. |
| Failure and recovery | Integration tests confirm missed acknowledgements from receipts, preserve the last export on invalid metadata, and withdraw an entry after its access changes behind the replay cursor. |

These are local counts against the same inputs. The accounting fix corrected incomplete coverage. It does not establish production savings, user adoption or faster upstream verification. Initial shell wall times for ingest, refine, publish and export were about 1.63 s, 1.15 s, 1.10 s and 0.99 s in the shared test environment. CLI/Node startup and concurrent browser work contribute to these times.

## Indexed query sample

Each query used a prepared statement on the 162-record SQLite catalog. Measurements use 50 warm-up executions and 1,000 measured executions in one process. Times are local query latency in milliseconds.

| Query | Rows returned | SQLite index | p50 | p95 |
| --- | --- | --- | --- | --- |
| Active ordered by update time, limit 24 | 24 | `idx_catalog_resources_status_updated` | 0.010 | 0.014 |
| Active repositories by update time, limit 24 | 23 | `idx_catalog_resources_status_type_updated` | 0.014 | 0.024 |
| Stable detail by slug, limit 1 | 1 | Unique slug index | 0.002 | 0.002 |

After the initial run and two repeats the lake file occupied 4,599,808 bytes and the catalog file 1,409,024 bytes. The committed snapshot is 538,482 bytes. The visitor path performs zero database queries. Live Worker CPU, billed D1 units, Turso operations, storage growth and shared account headroom require measurements on an approved isolated run. See [cost and limits](budget.md).

## Reproduction

Use an empty pair of SQLite paths for the first run. Repeat with the same paths and a separate export directory to inspect repeat behavior without changing the review snapshot.

```sh
mkdir -p .river-local/benchmark
for stage in ingest refine publish export state; do
  npm run "river:$stage" -- --local \
    --lake-db .river-local/benchmark/lake.sqlite \
    --catalog-db .river-local/benchmark/catalog.sqlite \
    --out-dir .river-local/benchmark/export || break
done
```
