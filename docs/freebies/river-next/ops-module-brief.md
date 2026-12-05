# River Tools ops-module brief (shared by all implementation agents)

Repository: /home/antigravity/cyalcala/newsite (branch feat/river-next). Read first:
- src/freebies/tools/engine/core.mjs   (contracts, types, params, errors, execute)
- src/freebies/tools/engine/ops/text.mjs (reference module — copy its style exactly)
- src/freebies/tools/engine/ops/index.mjs (MODULES list — already includes your module name)
- tests/unit/tools/examples.test.mjs   (runs every example of every runtime:'any' tool)

## Rules
1. Each module file `src/freebies/tools/engine/ops/<name>.mjs` exports `tools` = array of `defineTool({...})`.
   Pure ES module: no DOM/window access at import time, no network (never fetch/XHR/WebSocket), no storage,
   no eval/new Function, no dynamic code. Node 22 and modern browsers/workers must both import it.
2. Contract fields: id (`domain.name`, unique), version 1, slug (kebab-case, unique across ALL modules — prefix if
   generic), title (3–60 chars), summary (20–200 chars, plain, specific, honest), category (use the module's
   category names below), tags, input/output types (`none|text|file|image|pdf|audio` or `T[]`), params
   (kinds int/number/enum/bool/string/textarea, with labels and defaults; enum default must be in options),
   permissions (subset of core PERMISSIONS; any file input needs `read-selected-files`; random → `crypto-random`
   + deterministic:false; time → `clock` + deterministic:false), deterministic, runtime (`any` unless it needs the
   canvas → `worker-canvas` + `canvas` permission, or Web Audio → `window-audio` + `audio-decode`), optional
   `accept` (MIME/extension hint string for the file picker), `limits` (only tighten), `examples`.
3. Every runtime:'any' tool MUST have ≥1 executable example: `{ input, params?, output }` (deepEqual) or
   `{ input, params?, check: (out) => boolean }`, or `{ input, error: 'CODE' }`. For binary inputs use
   `input: async () => file('x.png','image/png', bytes)` (import `file` from core). Prefer examples whose expected
   output you have verified independently (known test vectors: RFC/NIST hashes, RFC 4648 base64, etc.).
   Include at least one malformed-input example (error: 'INPUT') where a parser is involved.
4. Text outputs are strings. File outputs are `{ name, mime, bytes: Uint8Array }` via `file(name, mime, bytes)`.
   Use `safeName`/`renameExt` for names. Multi-file outputs are `file[]`.
5. Failures: `fail('INPUT'|'PARAM'|'LIMIT'|'UNSUPPORTED', 'Human message telling the user what to do.')`.
   Never echo huge input in messages. Bound loops/allocations (respect limits). Guard against prototype
   pollution (never assign untrusted keys onto plain objects without `Object.create(null)` or a key check for
   `__proto__`, `constructor`, `prototype`). No catastrophic-backtracking regexes on untrusted input; user
   supplied regex patterns are NOT allowed.
6. Never fabricate facts in outputs (no invented platform limits, prices, ratings). Formulas must be standard and
   labelled as estimates where appropriate.
7. Quality over count, but aim for the target count with genuinely distinct, useful tools — no near-duplicates
   (e.g. do not make separate tools for every unit pair; use an enum param instead).
8. Verify with: `node --test tests/unit/tools/examples.test.mjs` (all must pass) and add focused extra tests in
   `tests/unit/tools/<name>.test.mjs` for tricky logic (edge cases, malformed input, round-trips, properties).
9. DO NOT edit core.mjs, compose.mjs, index.mjs, text.mjs, package.json, build scripts or any file outside your
   assigned files. DO NOT run `npm run build`, `npm install`, git commit/push, or e2e. If you need a core change,
   describe it in your final report instead.
10. Final report: list every tool id + one-line purpose, test results (pass counts), known limitations.
