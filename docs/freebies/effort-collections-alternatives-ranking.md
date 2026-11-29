# Effort modes, quick-win collections, free alternatives, transparent ranking (M2)

Everything here is derived at build time from the verified catalog snapshot. No resource facts are changed and
nothing is guessed: a resource qualifies for a mode or collection only when the recorded field **positively** says so.
`null` / unknown never qualifies and renders as `Unknown`.

## Data files (`content/freebies/`)

| File | Schema | Purpose |
|---|---|---|
| `effort-modes.json` | `docs/freebies/schemas/effort-modes.schema.json` | 5 bands: instant, five-minute, hour, weekend, project-agent |
| `quick-wins.json` | `quick-wins.schema.json` | 7 collections (under 5 min, no sign-up, no credit card stated, phone, phone + no sign-up, free no expiry, commercial use allowed) |
| `alternatives.json` | `alternatives.schema.json` | Paid tool -> free catalog resource slugs, aliases for search |
| `ranking.config.json` | `ranking-config.schema.json` | Every weight used by `river/refine/rank.ts` |

Rules are declarative JSON trees (`all` / `any` / `not` / leaf) evaluated by `src/freebies/rules.cjs` (no `eval`,
no regex from data, whitelisted field paths). `describeRule()` renders the human-readable criteria shown on each page,
so the displayed criteria cannot drift from the executed rule.

Effort is an **estimate from setup type, account requirement and resource type**; the catalog stores no per-resource
timing. Each mode carries a published caveat. Modes may overlap.

## Honesty decisions
- "No credit card" matches only records whose `access.cost_notes` explicitly say so (currently 1). The catalog has no
  card field, so absence of a statement is not proof.
- "Free, no expiry" is the catalog access classification, not a promise vendors will not change terms.
- `hour` requires `gpu_required === false`; unknown GPU need is excluded.
- Alternatives tradeoffs (access, limits, upsell, sign-up, setup, GPU, phone, commercial use, licence) are **copied from
  the catalog record**, never hand-written. Listing is explicitly not a claim of feature parity or quality.

## Pages and artifacts
`/freebies/effort/`, `/freebies/effort/<mode>/`, `/freebies/quick-wins/`, `/freebies/quick-wins/<slug>/`,
`/freebies/alternatives/` (client-side search over name, job, aliases), `/freebies/alternatives/<slug>/` (tradeoff table),
`/freebies/ranking/`. Catalog filter gains `?effort=<mode>`. Machine-readable: `/freebies/data/{effort,quick-wins,alternatives,ranking}.json`.

## Ranking
`score = rubric_total * rubric_weight + verification_bonus + recency_bonus + permanent_access (or trial penalty) + documented momentum`,
clamped 0-100. Weights live only in `content/freebies/ranking.config.json`; `rank.ts` loads them (`RANKING_CONFIG`) and
`explainRank()` returns itemised components. Never used: user ratings, view counts, "Hot"/"Trending" labels without a
documented momentum window, paid placement. Detail pages show "Why ranked" plus a link to the method page.

## Validation
`scripts/validate-freebies.cjs` (part of `npm run validate`) schema-checks the four files and runs
`validateM2Content()` (unknown fields/ops, duplicate slugs, dangling effort references, alternatives pointing at
non-eligible resources, rubric maxima != 100). Tests: `tests/unit/freebies/m2.test.cjs`, `tests/unit/river/rank-config.test.mts`.
