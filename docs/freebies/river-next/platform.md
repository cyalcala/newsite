# River Tools platform (River Next)

Working names follow Issue #2: River Flow (outcome-first workflows), Canvas (local tray),
Compass (transparent ranking), Passport (portable bundle), Signal (verified changes) and
Pocket (offline). Everything below is static, runs in the visitor's browser and costs nothing
to operate.

## Routes

| Route | Purpose |
| --- | --- |
| `/freebies/tools/` | Start box (file-signature detection, paste detection, suggestions), filterable index of every tool, workflows, offline save, agent manifest link |
| `/freebies/tools/<slug>/` | One workbench page per tool, generated from its contract |
| `/freebies/tools/workflows/` | Published typed workflows plus a builder that only offers type-compatible next steps |
| `/freebies/tools/canvas/` | Canvas tray (IndexedDB) and Passport export/import |
| `/freebies/compass/` | Weighted, explained ranking of the verified catalog |
| `/freebies/signal/` | Verification freshness, unknown commercial rights, recorded free-terms changes, withdrawals |
| `/freebies/tools/manifest.json` | Contracts for agents (no code) |
| `/freebies/data/compass.json`, `/freebies/data/signal.json` | Derived, read-only data |
| `/freebies/flow/` | PR #3 photo-packet workflow (unchanged) |

## Layers

```mermaid
flowchart LR
  C["Contracts (engine/ops/*.mjs)"] --> R["Registry + manifest (ops/index.mjs)"]
  R --> P["Static pages (tools/page.cjs)"]
  R --> M["manifest.json"]
  C --> X["execute(): limits, cancellation, output check (core.mjs)"]
  X --> K["compose.run(): typed pipelines + budgets (compose.mjs)"]
  K --> W["runtime.mjs: one worker per job, timeouts"]
  W --> U["app.mjs: workbench, palette, Canvas, Passport, Compass"]
```

* **Pure core** — `engine/core.mjs` (types, contracts, execute) and `engine/compose.mjs`
  (composition) never touch the DOM, storage or network. Ops modules are pure functions of
  `(input, params)` except `worker-canvas` tools (OffscreenCanvas in a worker) and
  `window-audio` tools (WebAudio decode on the main thread).
* **Effectful edge** — `public/runtime.mjs` owns workers, timeouts, IndexedDB, localStorage
  and downloads. Every effect is triggered by an explicit user action.

## Capability contract (version 1)

Stable `id` (`domain.name`), `version`, `slug`, `title`, `summary`, `category`, `tags`,
`input` and `output` types, `params` (int/number/enum/bool/string/textarea with bounds and
defaults), `permissions` (`read-selected-files`, `canvas`, `audio-decode`, `clock`,
`crypto-random`, …; there is **no network permission**), `deterministic`, `runtime`,
`limits` (may only tighten defaults), `examples` (executable; required for pure tools) and
structured error codes (`PARAM`, `INPUT`, `LIMIT`, `TIMEOUT`, `CANCELLED`, `UNSUPPORTED`,
`INTERNAL`, plus `TYPE`, `PIPELINE`, `BUDGET`, `VERIFY` for pipelines). `validateContract`
rejects malformed contracts at import time, so a broken tool cannot be published.

Types: `none`, `text`, `file`, `image`, `pdf`, `audio` and one-level lists `T[]`.
`image`, `pdf`, `audio` are subtypes of `file`; lists are covariant. Subtyping is a partial
order (Lean: `RiverMath.Compose.sub_refl/sub_trans/sub_antisymm`; property tests in
`tests/unit/tools/compose.test.mjs`).

## Composition

Pipelines are plain JSON — storable, exportable in a Passport and readable by agents; no code
is evaluated:

`tool` · `seq` (left-to-right) · `each` (map over a list, concurrency 1–4) · `all` (same input
to several steps) · `branch` (declarative predicate) · `repeat` (max 1–16, `T → T` only) ·
`verify` (identity that fails unless a predicate holds).

`typecheck` is total and side-effect free; `run` refuses ill-typed pipelines and enforces a
budget (400 steps, 512 MiB, 300 s by default) and cancellation. Traces record tool, sizes and
duration only — never content. Associativity of `seq` is proved in Lean
(`RiverMath.Compose.seq_assoc`) and property-tested on the implementation.

## Privacy and security properties

* No tool performs a network request with user input; CSP `connect-src 'self'` enforces it
  and the E2E suite intercepts requests to prove it.
* Files are read only from explicit selection/drop/paste, processed in workers, and leave the
  device only as user-initiated downloads.
* Passport import never trusts the file: unknown keys dropped, sizes bounded, prototype keys
  rejected, file hashes re-verified, unknown tools skipped with a warning.
* Canvas is capped at 512 MiB; handoff items between pages expire after an hour.
* Pocket is opt-in, versioned by a build digest, caches only River's own files, and can be
  removed from the same page.

## Compass scoring

Each factor is in [0, 1] or unknown, derived only from published catalog evidence:
real free access, low friction, device fit, commercial rights, openness, source confidence,
freshness (relative to the catalog build date) and River's existing rank score. The score is
the weighted mean; unknown counts as 0 so missing evidence never helps. Must-have filters only
remove items. Properties (monotone, bounded, unknown = 0, scale-invariant, filter = sublist)
are property-tested and modelled in `formal/lean/RiverMath/Compass.lean`.

## Signal limitation (stated)

Signal compares resource snapshots stored with consecutive change-log entries. In catalog
v17 the change log stores the current resource with each entry, so no historical field-level
differences are detectable yet; the page says so rather than inventing changes. Archiving a
per-version snapshot in the publication gateway would make the diff meaningful (see
`docs/handoff/ASTRA_FINALIZATION.md`).

## Adding a tool

1. Add a contract to the right `src/freebies/tools/engine/ops/<module>.mjs` with at least one
   executable example (or a browser E2E for canvas/audio tools).
2. `node --test tests/unit/tools/` — examples run automatically.
3. `npm run build` generates its page, manifest entry and offline cache entry.
