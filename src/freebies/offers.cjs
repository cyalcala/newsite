'use strict';

/**
 * Evidence-backed Offer Layer (Section 08).
 *
 * Strict positive-proof rules:
 *   - Never convert null / omitted values into favorable claims.
 *   - Conflicted or investigating assertions SUSPEND the corresponding hard claim
 *     without presenting an unverified user report as fact.
 *   - Separate one-time credits, trials, and local compute costs from recurring free access.
 *   - A code license alone never establishes client deliverable rights.
 */

const fs = require('node:fs');
const path = require('node:path');

const HARD_CLAIM_KEYS = Object.freeze([
  'no_card',
  'no_signup',
  'no_watermark',
  'works_in_ph',
  'client_use_allowed',
  'works_offline',
  'free_export',
  'no_upload',
  'works_on_android',
  'works_without_gpu',
  'free_certificate',
  'filipino_taglish_processing',
  'recurring_free'
]);

function readOffersFile(contentDir) {
  const filePath = path.join(contentDir, 'offers.json');
  if (!fs.existsSync(filePath)) return { schema_version: '1.0.0', updated_at: null, offers: [] };
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function getConflictedClaims(offer) {
  const suspended = new Set();
  const assertions = Array.isArray(offer && offer.assertions) ? offer.assertions : [];
  for (const a of assertions) {
    if (!a || typeof a !== 'object') continue;
    if (a.conflict_status === 'investigating' || a.conflict_status === 'conflicted_suspended') {
      suspended.add(a.claim);
    }
  }
  return suspended;
}

/**
 * Resolves a hard-claim value with strict tri-state semantics:
 *   true  -> positive evidence confirmed and unconflicted
 *   false -> explicitly disproven / not supported
 *   null  -> unknown, missing, or suspended under conflict investigation
 */
function resolveHardClaim(offer, resource, claimKey) {
  const suspended = offer ? getConflictedClaims(offer) : new Set();
  if (suspended.has(claimKey)) {
    return { value: null, status: 'suspended_conflict', reason: `Claim "${claimKey}" is suspended pending conflict verification.` };
  }

  let raw = null;
  if (offer) {
    switch (claimKey) {
      case 'no_card':
        raw = offer.start_gates ? offer.start_gates.no_card : null;
        break;
      case 'no_signup':
        raw = offer.start_gates ? offer.start_gates.no_account : null;
        break;
      case 'no_watermark':
        raw = offer.export ? offer.export.no_watermark : null;
        break;
      case 'free_export':
        raw = offer.export ? offer.export.free_export : null;
        break;
      case 'works_in_ph':
        raw = offer.localization ? offer.localization.works_in_ph : null;
        break;
      case 'filipino_taglish_processing':
        raw = offer.localization ? offer.localization.filipino_taglish_processing : null;
        break;
      case 'client_use_allowed':
        raw = offer.rights ? offer.rights.client_use_allowed : null;
        break;
      case 'free_certificate':
        raw = offer.rights ? offer.rights.free_certificate : null;
        break;
      case 'works_offline':
        raw = offer.device ? offer.device.works_offline : null;
        break;
      case 'works_on_android':
        raw = offer.device ? offer.device.works_on_android : null;
        break;
      case 'works_without_gpu':
        raw = offer.device ? offer.device.works_without_gpu : null;
        break;
      case 'no_upload':
        raw = offer.privacy && typeof offer.privacy.leaves_device === 'boolean'
          ? !offer.privacy.leaves_device
          : null;
        break;
      case 'recurring_free':
        raw = offer.allowance ? offer.allowance.recurring_free : null;
        break;
      default:
        raw = null;
    }
  } else if (resource) {
    // Backward-compatible conservative fallback from core catalog resource.
    // NEVER infer positive proof from null!
    const acc = resource.access || {};
    const req = resource.requirements || {};
    const lic = resource.license || {};
    if (claimKey === 'no_signup') {
      if (acc.registration_required === false && acc.account_required === false) raw = true;
      else if (acc.registration_required === true || acc.account_required === true) raw = false;
    } else if (claimKey === 'works_without_gpu') {
      if (req.gpu_required === false) raw = true;
      else if (req.gpu_required === true) raw = false;
    } else if (claimKey === 'works_on_android') {
      if (req.phone_friendly === false) raw = false;
      else if (req.phone_friendly === true && Array.isArray(req.os) && (req.os.includes('android') || req.os.includes('web'))) raw = true;
    } else if (claimKey === 'client_use_allowed') {
      // Conservative: noncommercial_only or restricted is definitely false;
      // code-only SPDX without explicit offer rights only counts for OSI desktop/tool outputs when commercial_use === 'allowed'.
      if (lic.commercial_use === 'noncommercial_only' || lic.commercial_use === 'restricted') raw = false;
      else if (lic.commercial_use === 'allowed') raw = true;
    } else if (claimKey === 'recurring_free') {
      if (acc.class === 'free_credits_expiring' || acc.class === 'free_trial' || acc.class === 'time_limited_event') raw = false;
      else if (acc.class === 'free_hosted_no_expiry' || acc.class === 'osi_open_source' || acc.class === 'genuinely_free_membership') raw = true;
    }
  }

  if (raw === true) return { value: true, status: 'confirmed', reason: 'Positive evidence confirmed.' };
  if (raw === false) return { value: false, status: 'disproven', reason: 'Explicitly unsupported or gated.' };
  return { value: null, status: 'unknown', reason: 'No verified positive proof recorded.' };
}

function hasPositiveProof(offer, resource, claimKey) {
  return resolveHardClaim(offer, resource, claimKey).value === true;
}

/**
 * Evaluates a list of hard constraints against an offer/resource.
 * Returns confirmed | unverified | disqualified so callers NEVER silently relax
 * critical constraints like no_upload or client_use_allowed.
 */
function evaluateHardConstraints(offer, resource, constraints = {}) {
  const failed = [];
  const unknown = [];
  const confirmed = [];

  for (const [key, required] of Object.entries(constraints)) {
    if (!required) continue;
    if (key === 'export_format') {
      const want = String(required).toLowerCase();
      const formats = Array.isArray(offer?.export?.formats)
        ? offer.export.formats.map((f) => String(f).toLowerCase())
        : [];
      const freeExport = resolveHardClaim(offer, resource, 'free_export');
      if (freeExport.value === false) {
        failed.push({ claim: `export_format:${want}`, reason: 'Export requires payment on free plan.' });
      } else if (formats.includes(want) && freeExport.value === true) {
        confirmed.push(`export_format:${want}`);
      } else if (offer && offer.export && formats.length > 0 && !formats.includes(want)) {
        failed.push({ claim: `export_format:${want}`, reason: `Free export supports [${formats.join(', ')}], not ${want}.` });
      } else {
        unknown.push({ claim: `export_format:${want}`, reason: `Free ${want.toUpperCase()} export is unverified.` });
      }
      continue;
    }

    const res = resolveHardClaim(offer, resource, key);
    if (res.value === true) confirmed.push(key);
    else if (res.value === false) failed.push({ claim: key, reason: res.reason });
    else unknown.push({ claim: key, status: res.status, reason: res.reason });
  }

  let verdict = 'confirmed';
  if (failed.length > 0) verdict = 'disqualified';
  else if (unknown.length > 0) verdict = 'unverified';

  return { verdict, confirmed, unknown, failed };
}

/**
 * Computes finished-output bottleneck from credit/quota math (Section 08 & Section 12).
 * Example: 20 one-time credits, 6 credits/clip -> max 3 clips total (never "3/month").
 * Sums shared pool consumption across multi-step operations before dividing.
 */
function calculateAllowanceBottleneck(pool) {
  if (!pool || typeof pool.totalCredits !== 'number' || !Number.isFinite(pool.totalCredits)) {
    return {
      max_outputs: null,
      cadence_label: 'Unknown',
      is_recurring: null,
      note: 'Allowance quantity or per-step cost is unknown.'
    };
  }
  const costs = Array.isArray(pool.stepCosts) ? pool.stepCosts : [pool.costPerOutput];
  if (costs.some((c) => typeof c !== 'number' || !Number.isFinite(c) || c <= 0)) {
    return {
      max_outputs: null,
      cadence_label: 'Unknown',
      is_recurring: pool.resetPeriod ? pool.resetPeriod !== 'one_time' : null,
      note: 'At least one mandatory step has an unknown credit cost.'
    };
  }
  const totalCostPerOutput = costs.reduce((a, b) => a + b, 0);
  const maxOutputs = Math.floor(pool.totalCredits / totalCostPerOutput);
  const isOneTime = pool.resetPeriod === 'one_time';
  const cadenceLabel = isOneTime
    ? `at most ${maxOutputs} total (one-time credits; not recurring)`
    : pool.resetPeriod === 'monthly'
      ? `up to ${maxOutputs} per month`
      : pool.resetPeriod === 'daily'
        ? `up to ${maxOutputs} per day`
        : `${maxOutputs} per ${pool.resetPeriod || 'period'}`;

  return {
    max_outputs: maxOutputs,
    total_cost_per_output: totalCostPerOutput,
    cadence_label: cadenceLabel,
    is_recurring: !isOneTime,
    note: isOneTime
      ? 'One-time credit grant: never advertise as a monthly recurring allowance.'
      : 'Recurring free allowance subject to stated reset period.'
  };
}

/**
 * Verifies whether a 304 HTTP response can renew a claim.
 * Rule (Section 08): A 304 proves reachability/unchanged bytes; it NEVER renews an untested hands-on task claim.
 */
function canHttp304RenewAssertion(assertion) {
  if (!assertion || typeof assertion !== 'object') return false;
  if (assertion.method === 'hands_on_test') return false;
  return assertion.method === 'http_get' || assertion.method === 'pricing_page_read' || assertion.method === 'license_file_read';
}

function summarizeCatalogOfferCoverage(activeResources, offersDoc) {
  const byStableId = new Map();
  for (const o of offersDoc?.offers || []) {
    if (!byStableId.has(o.stable_id)) byStableId.set(o.stable_id, []);
    byStableId.get(o.stable_id).push(o);
  }
  const coverage = {
    total_active_resources: activeResources.length,
    resources_with_structured_offer: 0,
    total_offer_variants: (offersDoc?.offers || []).length,
    hard_claim_confirmed_counts: {},
    hard_claim_unknown_counts: {},
    conflicted_offers: []
  };
  for (const k of HARD_CLAIM_KEYS) {
    coverage.hard_claim_confirmed_counts[k] = 0;
    coverage.hard_claim_unknown_counts[k] = 0;
  }
  for (const r of activeResources) {
    const list = byStableId.get(r.stable_id) || [];
    const primary = list[0] || null;
    if (primary) {
      coverage.resources_with_structured_offer += 1;
      const conflicts = getConflictedClaims(primary);
      if (conflicts.size > 0) {
        coverage.conflicted_offers.push({ stable_id: r.stable_id, claims: [...conflicts] });
      }
    }
    for (const k of HARD_CLAIM_KEYS) {
      const resolved = resolveHardClaim(primary, r, k);
      if (resolved.value === true) coverage.hard_claim_confirmed_counts[k] += 1;
      else if (resolved.value === null) coverage.hard_claim_unknown_counts[k] += 1;
    }
  }
  return coverage;
}

module.exports = {
  HARD_CLAIM_KEYS,
  readOffersFile,
  getConflictedClaims,
  resolveHardClaim,
  hasPositiveProof,
  evaluateHardConstraints,
  calculateAllowanceBottleneck,
  canHttp304RenewAssertion,
  summarizeCatalogOfferCoverage
};
