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
  return rankOf(b) - rankOf(a) || a.slug.localeCompare(b.slug);
}

/** Returns Map(stable_id -> string[] effort slugs) and modeMembers Map(slug -> resource[]). */
function computeEffort(resources, modes) {
  const perResource = new Map();
  const members = new Map();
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
  }
  for (const list of members.values()) list.sort(byRankThenSlug);
  return { perResource, members };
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
  const r = content.ranking;
  if (!r) issues.push('ranking.config.json: missing');
  else {
    if (typeof r.rubric_weight !== 'number' || r.rubric_weight < 0 || r.rubric_weight > 1) issues.push('ranking.config.json: rubric_weight must be 0..1');
    const rubricMax = (r.rubric_components || []).reduce((s, c) => s + c.max, 0);
    if (rubricMax !== 100) issues.push(`ranking.config.json: rubric component maxima sum to ${rubricMax}, expected 100`);
    if (!Array.isArray(r.never_used) || r.never_used.length === 0) issues.push('ranking.config.json: never_used must list excluded signals');
  }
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
  return {
    effort: {
      schema_version: '1.0.0',
      method_note: m2.effortDoc.method_note || null,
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
  validateM2Content,
  buildM2,
  buildM2Artifacts
};
