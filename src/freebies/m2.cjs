'use strict';

// M2: effort modes, quick-win collections, free-alternatives engine, ranking config.
// Everything here is a pure, deterministic function of (content JSON, catalog snapshot resources).

const fs = require('node:fs');
const path = require('node:path');
const { evaluateRule, validateRule, describeRule } = require('./rules.cjs');

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DISPLAY_LIMIT = 48;

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function loadM2Content(contentDir) {
  const modes = readJson(path.join(contentDir, 'effort-modes.json'), { modes: [] });
  const quick = readJson(path.join(contentDir, 'quick-wins.json'), { collections: [] });
  const alts = readJson(path.join(contentDir, 'alternatives.json'), { alternatives: [] });
  const ranking = readJson(path.join(contentDir, 'ranking.config.json'), null);
  return {
    effortDoc: modes,
    quickDoc: quick,
    altDoc: alts,
    ranking,
    modes: (Array.isArray(modes.modes) ? modes.modes : []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)),
    collections: Array.isArray(quick.collections) ? quick.collections : [],
    alternatives: Array.isArray(alts.alternatives) ? alts.alternatives : []
  };
}

function rankOf(r) {
  return r.rank && typeof r.rank.score === 'number' ? r.rank.score : 0;
}

function byRankThenSlug(a, b) {
  return rankOf(b) - rankOf(a) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
}

/** Returns Map(stable_id -> string[] effort slugs), modeMembers Map(slug -> resource[]), and unclassified resource[]. */
function computeEffort(resources, modes) {
  const perResource = new Map();
  const members = new Map();
  const unclassified = [];
  for (const mode of modes) members.set(mode.slug, []);
  for (const r of resources) {
    const hit = [];
    for (const mode of modes) {
      if (evaluateRule(r, mode.rule)) {
        hit.push(mode.slug);
        members.get(mode.slug).push(r);
      }
    }
    perResource.set(r.stable_id, hit);
    if (hit.length === 0) unclassified.push(r);
  }
  for (const list of members.values()) list.sort(byRankThenSlug);
  unclassified.sort(byRankThenSlug);
  return { perResource, members, unclassified };
}

function computeCollections(resources, collections, perResourceEffort) {
  const out = new Map();
  for (const c of collections) {
    const list = resources.filter((r) => evaluateRule(r, c.rule, { effort: perResourceEffort.get(r.stable_id) || [] }));
    list.sort(byRankThenSlug);
    out.set(c.slug, list);
  }
  return out;
}

function yn(v, yes, no) {
  return v === true ? yes : v === false ? no : 'Unknown';
}

/** Tradeoffs are copied from catalog fields only. Unknown stays "Unknown". */
function deriveTradeoffs(r) {
  const { ACCESS_LABELS } = require('./data.cjs'); // lazy: data.cjs requires this module
  const acc = r.access || {};
  const req = r.requirements || {};
  const lic = r.license || {};
  return {
    access: Object.hasOwn(ACCESS_LABELS, acc.class) ? ACCESS_LABELS[acc.class] : (acc.class || 'Unknown'),
    limits: acc.limits || 'Unknown',
    upsell: acc.upsell || 'None recorded',
    signup: acc.registration_required === false && acc.account_required === false
      ? 'No sign-up recorded'
      : acc.registration_required === true || acc.account_required === true ? 'Sign-up or account required' : 'Unknown',
    setup: req.setup ? String(req.setup).replace(/_/g, ' ') : 'Unknown',
    hardware: req.hardware || 'Unknown',
    gpu: yn(req.gpu_required, 'GPU required', 'No GPU required'),
    phone: yn(req.phone_friendly, 'Phone friendly', 'Not phone friendly'),
    commercial: lic.commercial_use && lic.commercial_use !== 'unknown'
      ? String(lic.commercial_use).replace(/_/g, ' ')
      : 'Unknown',
    license: lic.spdx || lic.code || 'Unknown'
  };
}

function resolveAlternatives(alternatives, bySlug) {
  return alternatives.map((alt) => {
    const options = [];
    for (const o of Array.isArray(alt.options) ? alt.options : []) {
      const resource = bySlug.get(o.resource);
      if (!resource) continue; // not publicly eligible => silently omitted, never invented
      options.push({ resource, tradeoffs: deriveTradeoffs(resource) });
    }
    options.sort((a, b) => byRankThenSlug(a.resource, b.resource));
    return { ...alt, resolvedOptions: options };
  }).filter((alt) => alt.resolvedOptions.length > 0);
}

function effortRefs(rule, depth = 0) {
  if (!rule || typeof rule !== 'object' || depth > 6) return [];
  const kids = [].concat(rule.all || [], rule.any || [], rule.not ? [rule.not] : []);
  if (kids.length) return kids.flatMap((k) => effortRefs(k, depth + 1));
  return rule.field === 'effort' && Array.isArray(rule.value) ? rule.value : [];
}

function isFiniteRange(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function validateRankingConfig(r) {
  const issues = [];
  if (!r || typeof r !== 'object' || Array.isArray(r)) {
    return ['ranking.config.json: must be an object'];
  }
  if (!isFiniteRange(r.rubric_weight, 0, 1)) {
    issues.push('ranking.config.json: rubric_weight must be a finite number in 0..1');
  }
  const vb = r.verification_bonus;
  if (!vb || typeof vb !== 'object' || Array.isArray(vb)) {
    issues.push('ranking.config.json: verification_bonus object is required');
  } else {
    for (const k of ['discovered', 'source_verified', 'editorially_curated', 'hands_on_tested']) {
      if (!Object.hasOwn(vb, k)) issues.push(`ranking.config.json: verification_bonus.${k} is required`);
    }
    for (const [k, v] of Object.entries(vb)) {
      if (!isFiniteRange(v, 0, 30)) issues.push(`ranking.config.json: verification_bonus.${k} must be 0..30`);
    }
  }
  if (!Array.isArray(r.recency_bonus) || r.recency_bonus.length === 0) {
    issues.push('ranking.config.json: recency_bonus must be a non-empty array');
  } else {
    r.recency_bonus.forEach((b, idx) => {
      if (!b || typeof b !== 'object') { issues.push(`ranking.config.json: recency_bonus[${idx}] invalid`); return; }
      if (!Number.isInteger(b.max_age_days) || b.max_age_days < 1) {
        issues.push(`ranking.config.json: recency_bonus[${idx}].max_age_days must be >= 1`);
      }
      if (!isFiniteRange(b.points, 0, 30)) {
        issues.push(`ranking.config.json: recency_bonus[${idx}].points must be 0..30`);
      }
      if (typeof b.label !== 'string' || !b.label.trim()) {
        issues.push(`ranking.config.json: recency_bonus[${idx}].label required`);
      }
    });
  }
  const checkClassMod = (name, minPts, maxPts) => {
    const obj = r[name];
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      issues.push(`ranking.config.json: ${name} object is required`);
      return;
    }
    if (!Array.isArray(obj.classes) || obj.classes.length === 0 || obj.classes.some((c) => typeof c !== 'string' || !c.trim())) {
      issues.push(`ranking.config.json: ${name}.classes must be a non-empty string array`);
    }
    if (!isFiniteRange(obj.points, minPts, maxPts)) {
      issues.push(`ranking.config.json: ${name}.points must be ${minPts}..${maxPts}`);
    }
  };
  checkClassMod('permanent_access', 0, 30);
  checkClassMod('trial_penalty', -50, 0);
  if (!r.momentum || typeof r.momentum !== 'object' || Array.isArray(r.momentum)) {
    issues.push('ranking.config.json: momentum object is required');
  } else if (!isFiniteRange(r.momentum.max_points, 0, 30)) {
    issues.push('ranking.config.json: momentum.max_points must be 0..30');
  }
  if (!Array.isArray(r.rubric_components) || r.rubric_components.length === 0) {
    issues.push('ranking.config.json: rubric_components must be a non-empty array');
  } else {
    let sum = 0;
    r.rubric_components.forEach((c, idx) => {
      if (!c || typeof c !== 'object' || typeof c.key !== 'string' || !c.key.trim()) {
        issues.push(`ranking.config.json: rubric_components[${idx}].key required`);
      }
      if (!c || !Number.isInteger(c.max) || c.max < 1) {
        issues.push(`ranking.config.json: rubric_components[${idx}].max must be a positive integer`);
      } else {
        sum += c.max;
      }
    });
    if (sum !== 100) issues.push(`ranking.config.json: rubric component maxima sum to ${sum}, expected 100`);
  }
  if (!Array.isArray(r.never_used) || r.never_used.length === 0 || r.never_used.some((x) => typeof x !== 'string' || !x.trim())) {
    issues.push('ranking.config.json: never_used must list non-empty excluded signals');
  }
  return issues;
}

function validateM2Content(content, resourcesBySlug) {
  const issues = [];
  const seen = new Set();
  const checkSlug = (slug, where) => {
    if (typeof slug !== 'string' || !SLUG_RE.test(slug)) issues.push(`${where}: invalid slug`);
    else if (seen.has(`${where.split('[')[0]}:${slug}`)) issues.push(`${where}: duplicate slug "${slug}"`);
    else seen.add(`${where.split('[')[0]}:${slug}`);
  };
  const needText = (v, where) => {
    if (typeof v !== 'string' || v.trim() === '') issues.push(`${where}: required non-empty text`);
  };
  const modeSlugs = new Set();
  content.modes.forEach((m, i) => {
    const w = `effort-modes.modes[${i}]`;
    checkSlug(m.slug, w);
    modeSlugs.add(m.slug);
    ['title', 'time_label', 'summary', 'caveat'].forEach((k) => needText(m[k], `${w}.${k}`));
    validateRule(m.rule, `${w}.rule`, issues);
  });
  if (content.modes.length < 5) issues.push('effort-modes: expected at least 5 modes');
  content.collections.forEach((c, i) => {
    const w = `quick-wins.collections[${i}]`;
    checkSlug(c.slug, w);
    ['title', 'summary', 'caveat'].forEach((k) => needText(c[k], `${w}.${k}`));
    validateRule(c.rule, `${w}.rule`, issues);
    for (const s of effortRefs(c.rule)) {
      if (!modeSlugs.has(s)) issues.push(`${w}: references unknown effort mode "${s}"`);
    }
  });
  content.alternatives.forEach((a, i) => {
    const w = `alternatives.alternatives[${i}]`;
    checkSlug(a.slug, w);
    ['paid_tool', 'job'].forEach((k) => needText(a[k], `${w}.${k}`));
    if (!Array.isArray(a.aliases) || a.aliases.some((x) => typeof x !== 'string' || !x.trim())) issues.push(`${w}.aliases: must be non-empty strings`);
    if (!Array.isArray(a.options) || a.options.length === 0) issues.push(`${w}.options: required`);
    else {
      const dup = new Set();
      a.options.forEach((o, j) => {
        if (!o || typeof o.resource !== 'string') { issues.push(`${w}.options[${j}]: resource slug required`); return; }
        if (dup.has(o.resource)) issues.push(`${w}.options[${j}]: duplicate resource "${o.resource}"`);
        dup.add(o.resource);
        if (resourcesBySlug && !resourcesBySlug.has(o.resource)) {
          issues.push(`${w}.options[${j}]: "${o.resource}" is not a publicly eligible catalog resource`);
        }
      });
    }
  });
  issues.push(...validateRankingConfig(content.ranking));
  return issues;
}

/** One-stop builder used by data loader, pages, artifacts, tests. */
function buildM2(contentDir, resources, bySlug) {
  const content = loadM2Content(contentDir);
  const effort = computeEffort(resources, content.modes);
  const collections = computeCollections(resources, content.collections, effort.perResource);
  const alternatives = resolveAlternatives(content.alternatives, bySlug);
  return { ...content, effort, collectionMembers: collections, resolvedAlternatives: alternatives };
}

function buildM2Artifacts(m2) {
  const ids = (list) => list.map((r) => r.stable_id);
  const unclassified = m2.effort.unclassified || [];
  return {
    effort: {
      schema_version: '1.0.0',
      method_note: m2.effortDoc.method_note || null,
      unclassified_count: unclassified.length,
      unclassified_ids: ids(unclassified),
      modes: m2.modes.map((m) => ({
        slug: m.slug, title: m.title, time_label: m.time_label, summary: m.summary, caveat: m.caveat,
        criteria: describeRule(m.rule), rule: m.rule, count: m.slug ? m2.effort.members.get(m.slug).length : 0,
        stable_ids: ids(m2.effort.members.get(m.slug))
      }))
    },
    quickWins: {
      schema_version: '1.0.0',
      method_note: m2.quickDoc.method_note || null,
      collections: m2.collections.map((c) => ({
        slug: c.slug, title: c.title, summary: c.summary, caveat: c.caveat,
        criteria: describeRule(c.rule), rule: c.rule, count: m2.collectionMembers.get(c.slug).length,
        stable_ids: ids(m2.collectionMembers.get(c.slug))
      }))
    },
    alternatives: {
      schema_version: '1.0.0',
      method_note: m2.altDoc.method_note || null,
      alternatives: m2.resolvedAlternatives.map((a) => ({
        slug: a.slug, paid_tool: a.paid_tool, job: a.job, aliases: a.aliases,
        options: a.resolvedOptions.map((o) => ({ stable_id: o.resource.stable_id, slug: o.resource.slug, tradeoffs: o.tradeoffs }))
      }))
    },
    ranking: m2.ranking
  };
}

module.exports = {
  DISPLAY_LIMIT,
  loadM2Content,
  computeEffort,
  computeCollections,
  deriveTradeoffs,
  resolveAlternatives,
  validateRankingConfig,
  validateM2Content,
  buildM2,
  buildM2Artifacts
};
