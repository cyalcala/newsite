# AI Freebies River continuation

Resume `cyalcala/newsite` on `feat/freebies-river`. The incoming checkpoint was `b90ca43eec629474bad70b8ae03feb104de3f4a2`. The earlier continuation sections instructing a redo of M5 and M2b are superseded by the commits at `2196aa5` and `277bea0`.

1. Read [project status](PROJECT_STATE.md), [remaining work](REMAINING_WORK.md), [verification](VERIFICATION_STATUS.md), [architecture](ARCHITECTURE_DECISIONS.md) and [deployment](DEPLOYMENT_STATUS.md). The [Master Prompt v8 and amendments](ORIGINAL_REQUIREMENTS.md) preserve the original brief.
2. Use the Node 22 line. `npm ci`, `npm run build`, `npm run validate`, `npm run lint:css`, `npm test`, and `npm run test:jev:offline` are the checkpoint commands. Run Playwright’s installed browser versions from its default cache or the environment’s configured path. [Test setup](../../TEST_READY.md) records the full matrix.
3. [Local and production setup](../freebies/setup.md) describes the tested local D1 binding and the separate credentialed rehearsal. Keep proof from local tests separate from provider measurements. [The next steps](../freebies/NEXT_STEPS.md) record the owner’s review gate.
4. Keep an ordinary fast-forward feature branch checkpoint and a draft PR. Treat preview, merge, production deployment, DNS, billing and third-party changes as separate owner decisions.
5. The static River is live. Use the [scoped static release](../freebies/setup.md#publish-the-static-river) for an approved update. The current studio Pages build comes from `6bbf335` and is unavailable in this checkout.

## AI Pocket Guide · November 28, 2026

The AI Pocket Guide is live from the reviewed branch. See DEPLOYMENT_STATUS.md for the verified release and rollback versions. Review the downloadable PDF or open the HTML inside the ZIP. For editorial updates, edit src/freebies/pocket/cards.json and run node scripts/export-pocket-guide.cjs with Playwright Chromium and zip available, then rebuild and validate.

## River Field Kit · November 28, 2026

Field Kit source lives in src/freebies/toolkit. The ordinary site build generates the manifests, worker and self-contained HTML files. The .txt download URLs serve an HTML filename via Content-Disposition. Run tests/e2e/field-kit.spec.mjs for editable inputs, exports, manifests and offline behavior.

## Public resource library

See [the market review](../freebies/public-offer-research.md) and [library verification](../freebies/library-verification.md). For recurring review use Node 22 and run `npm run river:public-intake` from the repository root with outbound HTTPS available. Retain .river-local/public-intake/history.sqlite between runs. The command prints review candidates and reserves at most one attempt per seven days. On failure inspect the recorded reason. Re-review changed source terms before editing their fingerprint. For approved new candidates add editorial records, use the documented ingest/refine/publish/export sequence and compare the last known good snapshot before proposing publication. A weekly editorial task was registered separately. The database-backed production scheduler needs the existing provider rehearsal.

Continue from catalog version 3 and the live deployment in DEPLOYMENT_STATUS.md. The public evidence export is at /freebies/data/usefulness.json. Use the 28 November library evidence as the baseline for future source and accessibility reviews.

## Dedicated environment handoff

Use the [dedicated environment guide](DEDICATED_ENVIRONMENT.md) for the GitHub checkout, offline backup restore, verification baseline and restart commands.
