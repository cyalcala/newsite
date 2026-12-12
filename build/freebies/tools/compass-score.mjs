// River Compass scoring. Pure and transparent: every factor is a number in [0, 1] or null
// (unknown), derived only from published catalog evidence. A score is the weighted mean of
// factors, where unknown factors contribute 0 (conservative) and are shown as unknown.
// Properties (tests/unit/tools/compass.test.mjs, formal/lean/RiverMath/Compass.lean):
//   * monotone: raising any factor never lowers the score (non-negative weights);
//   * scale-invariant: multiplying all weights by c > 0 leaves scores unchanged;
//   * bounded: 0 <= score <= 1; filters only remove items, never reorder the rest.

export const FACTORS = Object.freeze([
  { id: 'cost', label: 'Real free access', help: 'How durable the free access is: open source and no-expiry free hosting score highest; expiring credits score lowest.' },
  { id: 'friction', label: 'Low friction', help: 'No account or registration needed.' },
  { id: 'device', label: 'Device fit', help: 'Works on a phone and needs no GPU.' },
  { id: 'rights', label: 'Commercial rights', help: 'Published licence allows commercial use. Unknown when the publisher states no terms.' },
  { id: 'openness', label: 'Openness', help: 'Source code is available, so you can run it without depending on the vendor.' },
  { id: 'confidence', label: 'Source confidence', help: 'Checked against the primary source rather than only editorially curated.' },
  { id: 'freshness', label: 'Freshness', help: 'Days since River last verified the listing, relative to the catalog build date.' },
  { id: 'usefulness', label: 'Usefulness', help: 'River’s existing evidence-backed rank score.' },
]);

export const DEFAULT_WEIGHTS = Object.freeze({ cost: 3, friction: 2, device: 1, rights: 1, openness: 1, confidence: 1, freshness: 1, usefulness: 2 });

const COST = { osi_open_source: 1, free_hosted_no_expiry: 1, genuinely_free_membership: 0.9, source_available: 0.8, free_public_with_optional_paid: 0.8, free_tier_limited: 0.6, personal_noncommercial: 0.6, freemium: 0.5, application_gated_free: 0.5, free_credits_expiring: 0.2 };
const RIGHTS = { allowed: 1, restricted: 0.4, noncommercial_only: 0 };
const DAY = 86400000;

/** Derive factors from one catalog resource. `asOf` is the catalog build time (ISO). */
export function factorsOf(r, asOf) {
  const a = r.access || {}, l = r.license || {}, q = r.requirements || {}, v = r.verification || {};
  const friction = a.registration_required === false && a.account_required === false ? 1 : (a.registration_required === true || a.account_required === true) ? 0.3 : null;
  let device = null;
  if (typeof q.phone_friendly === 'boolean' || typeof q.gpu_required === 'boolean') device = ((q.phone_friendly === true ? 1 : 0) + (q.gpu_required === false ? 1 : 0)) / 2;
  const verified = Date.parse(v.last_verified_at || '');
  const ref = Date.parse(asOf || '');
  let freshness = null;
  if (Number.isFinite(verified) && Number.isFinite(ref)) { const days = Math.max(0, (ref - verified) / DAY); freshness = days <= 30 ? 1 : days >= 180 ? 0 : 1 - (days - 30) / 150; }
  return {
    cost: COST[a.class] ?? null,
    friction,
    device,
    rights: RIGHTS[l.commercial_use] ?? null,
    openness: a.class === 'osi_open_source' ? 1 : a.class === 'source_available' ? 0.7 : (a.class ? 0 : null),
    confidence: v.level === 'source_verified' ? 1 : v.level === 'editorially_curated' ? 0.7 : null,
    freshness,
    usefulness: Number.isFinite(r.rank?.score) ? Math.max(0, Math.min(1, r.rank.score / 100)) : null,
  };
}

export function sanitizeWeights(w) {
  const out = {};
  for (const f of FACTORS) { const n = w && Object.prototype.hasOwnProperty.call(w, f.id) ? Number(w[f.id]) : NaN; out[f.id] = Number.isFinite(n) ? Math.max(0, Math.min(5, n)) : DEFAULT_WEIGHTS[f.id]; }
  return out;
}

/** Weighted mean in [0,1]; unknown factors contribute 0. Returns 0 when all weights are 0. */
export function score(factors, weights) {
  const w = sanitizeWeights(weights);
  let num = 0, den = 0;
  for (const f of FACTORS) { den += w[f.id]; num += w[f.id] * (factors[f.id] ?? 0); }
  return den > 0 ? num / den : 0;
}

/** Hard requirements. Each filter only removes items. */
export function passes(item, req = {}) {
  const f = item.factors;
  if (req.commercial && item.commercial_use !== 'allowed') return false;
  if (req.noAccount && f.friction !== 1) return false;
  if (req.phone && item.phone_friendly !== true) return false;
  if (req.noGpu && item.gpu_required !== false) return false;
  if (req.open && !(f.openness >= 0.7)) return false;
  return true;
}

/** Rank items (stable: ties keep catalog order by title). */
export function rank(items, { weights, req, query, journey } = {}) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 12);
  return items
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => passes(it, req) && (!journey || it.journeys.includes(journey)) && words.every((w) => it.terms.includes(w)))
    .map(({ it, i }) => ({ ...it, score: score(it.factors, weights), i }))
    .sort((a, b) => b.score - a.score || a.i - b.i);
}

/** Plain-language explanation of the strongest and weakest weighted factors. */
export function explain(item, weights) {
  const w = sanitizeWeights(weights);
  const parts = FACTORS.filter((f) => w[f.id] > 0).map((f) => ({ f, v: item.factors[f.id] }));
  const known = parts.filter((p) => p.v !== null).sort((a, b) => b.v * w[b.f.id] - a.v * w[a.f.id]);
  const strong = known.filter((p) => p.v >= 0.8).slice(0, 2).map((p) => p.f.label.toLowerCase());
  const weak = known.filter((p) => p.v < 0.5).slice(-2).map((p) => p.f.label.toLowerCase());
  const unknown = parts.filter((p) => p.v === null).map((p) => p.f.label.toLowerCase());
  return [strong.length ? `Strong on ${strong.join(' and ')}.` : '', weak.length ? `Weaker on ${weak.join(' and ')}.` : '', unknown.length ? `Unknown: ${unknown.join(', ')}.` : ''].filter(Boolean).join(' ');
}
