# AI Freebies River — Operating Routine, Emergency Takedown & Rollback Runbook (2026-12-20)

All commands below were verified directly in this checkout (`/home/antigravity/cyalcala/newsite`, Node `v22.23.5`).

---

## 1. Ten-Minute Daily Editorial Routine (No Daily Additions Quota)

Target sustainable review capacity: **7–14 due packets/day** (35-day simulation @ 10/day: 0 overdue; 95-day simulation @ 14/day: 0 overdue; stress test @ 7/day peaks at 60 overdue during the Feb 26 90-day wave and recovers in 11 days).

1. **Check live public vs local candidate parity (1 min):**
   ```sh
   npm run river:parity
   ```
   - Expected: Editorial inputs == Snapshot == Built output (same `catalog_version`, eligible count, and sorted ID digest). If Live differs from Candidate, note the pending release delta; never assume a local change is live.
2. **Generate today's staggered due-review slice (1 min):**
   ```sh
   npm run river:plan-reviews -- --local --daily-quota 10
   ```
   - Expected: Emits prioritized review packets (`review-queue.json` & `review-queue.md`) ordered by consequence severity (paid-boundary/watermark/commercial-use claims first, then approaching expiry, then 30-day volatile hosted tiers). Formal `reviewDueAt` is never mutated.
3. **Run bounded offline replay or bounded live dry-run (2 min):**
   ```sh
   npm run river:replay -- --clock "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --out .river-local/daily-replay
   # Optional bounded live check (respects request cap & SSRF guard; never writes production):
   # npm run river:dry-run -- --budget 20 --max-items 10 --out .river-local/daily-dry-run
   ```
   - Expected: Stage ledger shows exact input/output counts; unchanged checks stay in `routine_recheck` (0 fake `"New"` badges).
4. **Verify 3–5 top-priority items directly on first-party pricing/license pages (5 min):**
   - Check actual pricing/terms URLs (or GitHub API via `gh api repos/<owner>/<repo>`).
   - Reject HTTP 200 login walls / Cloudflare Turnstile / unsupported-client redirects (`remove.bg` → Canva is a real example). Do **not** guess unknown fields (`null` / `"unknown"` stays unknown).
   - Apply verified edits to `content/freebies/resources/<slug>.json`, `content/freebies/offers.json` (if covered), and `content/freebies/change-events.json` (only for substantive changes).
5. **Regenerate, build, and validate (1 min):**
   ```sh
   node scripts/regenerate-snapshot.cjs HEAD
   npm run build && npm run validate && npm run lint:css
   git checkout -- docs/overhaul/qa/static-validation.json
   ```
   - **Safe stop condition:** Stop immediately and do **not** publish if `validate-freebies.cjs` reports any issue, if `reviewOverdue` is non-empty after review, if a source drops >40% of items unexpectedly (mass-drop guard holds for review), or if `visual-preservation.test.cjs` flags any primary portfolio route.

---

## 2. Weekly Deeper Review (30–45 Minutes)

1. **Run full verification suite & search benchmark:**
   ```sh
   npm test
   npm run test:jev:offline
   node scripts/eval-search-benchmark.mjs
   PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npx playwright test tests/e2e/returning-freelancer.spec.mjs
   ```
   - Expected: 0 test failures; Compass holdout top-3 ≥ 90%, 0 hard-constraint violations, 100% abstention on impossible fixtures.
2. **Audit approaching 30-day & 90-day review waves:**
   ```sh
   npm run river:simulate-cadence -- --days 95 --daily-quota 14
   ```
   - Inspect whether any wave (e.g., Dec 28–29 30-day wave or Feb 26 90-day wave) requires raising daily review quota temporarily or pre-reviewing high-consequence items early.
3. **Check candidate intake backlog & source health:**
   - Review `docs/freebies/reports/exa-reconciliation-2026-12-20.md` and `content/freebies/sources.registry.json` (`github_api` and `mcstumble` concentration).
   - Never add bulk unverified lists; prioritize gap-filling primary sources (subtitles, audio, OCR, local models, PH learning, commercial-safe utilities).
4. **Inspect `commercial_use: unknown` and `access.region: null` denominators:**
   - Verify whether any high-traffic tools have newly published explicit commercial terms or regional restrictions; update `offers.json` and `dossiers.json` with dated primary evidence URLs.
5. **Clean up temporary run folders:**
   ```sh
   rm -rf .river-local/daily-replay .river-local/daily-dry-run
   ```

---

## 3. Emergency Process: Misleading Free Claim or Maintainer Takedown (< 15 Minutes)

Trigger: A visitor report (`/freebies/about/#corrections`), maintainer opt-out, or upstream check shows a listed tool turned paid-only, added a surprise credit-card/watermark wall, lost commercial-use permission, or requested removal.

1. **Verify the claim** on the provider's official pricing/terms page (capture URL + UTC timestamp; never rely on hearsay).
2. **Recompute downstream blast radius immediately:**
   ```sh
   node -e '
   const { loadFreebiesData } = require("./src/freebies/data.cjs");
   const { recomputeRestrictionImpact } = require("./src/freebies/dependency-map.cjs");
   const d = loadFreebiesData();
   console.log(JSON.stringify(recomputeRestrictionImpact(d.dependencyMap, {
     stable_id: "curated:REPLACE_ME",
     change_type: "paid_only" // or "retired" | "limit_reduced" | "commercial_use_lost"
   }), null, 2));
   '
   ```
3. **Apply fail-closed remediation:**
   - **Paid-only or takedown:** Set `status: "withdrawn"` in `content/freebies/resources/<slug>.json`, add `alternative_stable_id` (if a verified free replacement exists), record the suppression entry so automated refreshes cannot resurrect it, and add a `retired` event to `content/freebies/change-events.json`.
   - **New restriction (e.g., watermark / cap drop / commercial-use lost):** Update `access.limits`, `license.commercial_use`, `offers.json` claims, and add a `new_restriction` / `limit_reduced` event to `content/freebies/change-events.json` so returning visitors who bookmarked the tool see a **Saved Tool Alert** on `/freebies/` and `/freebies/signal/#saved-impact`.
   - **Affected end-to-end paths (`paths.json`):** Switch affected steps to the verified fallback or mark the path degraded if no viable fallback exists.
4. **Rebuild, verify, and ship (only with owner Cloudflare authorization):**
   ```sh
   node scripts/regenerate-snapshot.cjs HEAD
   npm run build && npm run validate && npm run lint:css && npm test
   git checkout -- docs/overhaul/qa/static-validation.json
   ```
5. **Re-check after deployment:** Run `npm run river:parity` to confirm the live public `/freebies/data/version.json`, `/freebies/data/catalog.json`, `/freebies/r/<slug>/` (404 or `noindex` unavailable page), and `/freebies/signal/` reflect the fix.

---

## 4. Scoped Production Release & Rollback Runbook (Owner-Authorized Only)

**Critical Architecture Rule:** Production `https://cyrusalcala.com` serves FRAME / FORM (`/`, `/work/`, etc.) from Cloudflare Pages project `cyrusalcala`, while `/freebies`, `/freebies/*`, `/work/ai-freebies-river`, and `/work/ai-freebies-river/*` are served by scoped Cloudflare Worker **`ai-freebies-river-static`**. **Never** overwrite the root Pages project with a River release.

### Release Procedure (Requires Explicit Owner Cloudflare Credentials)
```sh
npm ci
npm run build && npm run validate && npm run lint:css && npm test
CONFIG_PATH=$(node scripts/prepare-river-route.cjs)
npx wrangler deploy --config "$CONFIG_PATH"
node scripts/river-parity.mjs --out-json docs/freebies/reports/parity-post-release.json
```

### Rollback Procedure & Time-Sensitive Expiry Guard (Scenario M)
- **Current live Worker version (pre-v19):** `f9ae1cce-7c07-43a6-9590-bd1b4a52d7df` (catalog v15, 262 active, commit `d0efad4`).
- **Previous rollback target:** `d884c0d3-69d0-4e71-9158-713ce9bd8d77`.
- **CRITICAL BEFORE ROLLBACK:** Never blindly roll back to an older Worker version if that older snapshot contains an offer that has **since expired or been withdrawn** (e.g., an emergency takedown or newly paid-only tool).
  1. **Immediate emergency edge rollback (only when no newer withdrawal/expiry would be resurrected):**
     ```sh
     npx wrangler rollback --name ai-freebies-river-static --version-id f9ae1cce-7c07-43a6-9590-bd1b4a52d7df
     ```
  2. **Safe forward-revert rollback (required when a withdrawal/expiry happened after the prior release):**
     Revert the faulty code commit (`git revert <sha>`), keep the latest `content/freebies/` suppression/expiry state intact, re-run `node scripts/regenerate-snapshot.cjs HEAD && npm run build && npm run validate`, re-run `scripts/prepare-river-route.cjs`, and deploy the clean re-evaluated bundle so zero withdrawn/expired offers are resurrected.
  3. **Post-rollback parity verification:** Run `npm run river:parity` and confirm HTTP 200 on `/freebies/`, `/freebies/data/version.json`, and primary portfolio `/` (`/work/`).

---

## 5. Recovery Steps for Common Failures

| Failure Condition | Safe Behavior | Recovery Action |
|---|---|---|
| Build fails after snapshot export | Previous `build/` or live Worker stays untouched; `version.json` does not advance | Fix build error, rerun `npm run build && npm run validate` |
| Upstream source returns HTTP 429 / 503 / timeout | Preserve existing `last_verified_at` and record; do NOT withdraw | Wait for `Retry-After` or next scheduled run; never treat downtime as paid-only |
| Upstream source returns HTTP 200 login wall / Cloudflare challenge | `detectGateOrWall()` blocks verification; `last_verified_at` unchanged | Verify manually in browser or mark source `manual_review` in registry |
| Source drops >40% of records in one run | `evaluateMassDrop()` holds unexplained deletions for editorial review | Inspect upstream HTML/API change before approving any mass removal |
| Local `review-queue.json` interrupted mid-run | Atomic temp+rename write + `resume_token` preserves completed items | Re-run with `--resume-token <token>` and optimistic revision check |
| Scheduled GitHub Actions workflow has no Cloudflare token | Runs in safe `draft_review` mode, uploads `run-summary.json` + `review-queue.md` artifacts only | Review uploaded artifacts; apply approved changes in PR |
