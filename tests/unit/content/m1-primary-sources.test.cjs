'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../../..');
const RES_DIR = path.join(ROOT, 'content', 'freebies', 'resources');

const resources = fs
  .readdirSync(RES_DIR)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(fs.readFileSync(path.join(RES_DIR, f), 'utf8')));
const bySlug = new Map(resources.map((r) => [r.slug, r]));
const snapshot = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'data', 'freebies', 'catalog.snapshot.json'), 'utf8')
);
const version = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'data', 'freebies', 'version.json'), 'utf8')
);
const registry = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'content', 'freebies', 'sources.registry.json'), 'utf8')
);

// Primary sources from the brief that were verified from their public pages in M1.
const M1_SLUGS = [
  'bens-bites',
  'the-rundown-ai-guides',
  'openai-academy',
  'curious-refuge',
  'comfyui-docs',
  'langflow',
  'mixkit',
  'freesound',
  'openrouter-free-models',
  'gemini-api-free-tier',
  'cloudflare-workers-ai-free-tier',
  'vibe-coders-ph'
];

test('M1 primary sources are present in curated content and in the published snapshot', () => {
  for (const slug of M1_SLUGS) {
    assert.ok(bySlug.has(slug), `${slug} missing from content/freebies/resources`);
    assert.ok(
      snapshot.resources.some((r) => r.slug === slug),
      `${slug} missing from data/freebies/catalog.snapshot.json`
    );
  }
});

test('snapshot active set equals curated content set and counts are internally consistent', () => {
  const contentSlugs = [...bySlug.keys()].sort();
  const snapSlugs = snapshot.resources.map((r) => r.slug).sort();
  assert.deepEqual(snapSlugs, contentSlugs);
  assert.equal(snapshot.counts.active, snapshot.resources.length);
  for (const field of ['catalog_version', 'generated_at', 'last_success_at', 'pipeline_status']) {
    assert.equal(snapshot[field], version[field], `version.json ${field} differs from snapshot`);
  }
});

test('every registered resource source_id exists in the registry with matching host', () => {
  const sources = new Map(registry.sources.map((s) => [s.source_id, s]));
  for (const slug of M1_SLUGS) {
    const res = bySlug.get(slug);
    const src = sources.get(res.source_id);
    assert.ok(src, `${slug}: unknown source_id ${res.source_id}`);
    assert.equal(src.content_scope, 'metadata_only');
    assert.match(src.terms_evidence.sha256, /^[a-f0-9]{64}$/);
    assert.equal(src.terms_evidence.robots_checked, true);
    assert.ok(src.allowed_hosts.includes(new URL(res.canonical_url).hostname));
  }
});

// Pre-existing records datatalks-*, drawio and zotero are classed free_public_with_optional_paid but
// carry no upsell text; that gap is tracked in docs/handoff/REMAINING_WORK.md and not asserted here.
test('limited, freemium and optional-paid resources disclose their limit or upsell', () => {
  for (const res of resources) {
    const cls = res.access.class;
    if (cls === 'free_tier_limited') {
      assert.ok(res.access.limits && res.access.limits.length > 20, `${res.slug} lacks limits text`);
    }
    if (M1_SLUGS.includes(res.slug) && (cls === 'freemium' || cls === 'free_public_with_optional_paid')) {
      assert.ok(res.access.upsell, `${res.slug} (${cls}) must name what is paid`);
      assert.ok(res.access.free_portion, `${res.slug} (${cls}) must name what is free`);
    }
  }
});

test('volatile quota claims quote their official source and carry a verification date', () => {
  const expectations = {
    'openrouter-free-models': [/20 requests\/min/, /openrouter\.ai/],
    'cloudflare-workers-ai-free-tier': [/10,000 Neurons/, /developers\.cloudflare\.com/],
    'gemini-api-free-tier': [/Free tier/, /aistudio\.google\.com/]
  };
  for (const [slug, [textRe, urlRe]] of Object.entries(expectations)) {
    const res = bySlug.get(slug);
    assert.match(res.access.limits + res.summary, textRe);
    assert.match(res.access.evidence_url, urlRe);
    assert.equal(res.access.class, 'free_tier_limited');
    assert.ok(!Number.isNaN(Date.parse(res.verification.last_verified_at)));
  }
});

test('mixed-licence media sources never claim unrestricted commercial reuse', () => {
  // The schema has no 'mixed' value, so per-item licensing is recorded as 'unknown' with explanatory text.
  assert.equal(bySlug.get('freesound').license.commercial_use, 'unknown');
  assert.equal(bySlug.get('mixkit').license.commercial_use, 'unknown');
  assert.equal(bySlug.get('langflow').license.commercial_use, 'unknown');
  assert.equal(bySlug.get('freesound').access.account_required, true);
  // Mixkit has a restricted video licence, so the record must say so.
  assert.match(bySlug.get('mixkit').access.limits, /Restricted/);
});

test('unverifiable sources are not published: Pexels was blocked to automated verification', () => {
  assert.equal(
    resources.some((r) => /pexels\.com/.test(r.canonical_url)),
    false
  );
});

test('identical free-text boilerplate is not copy-pasted across unrelated records', () => {
  // A ComfyUI-specific hardware sentence was once pasted into seven unrelated web resources.
  const fields = {
    hardware: (r) => r.requirements && r.requirements.hardware,
    limits: (r) => r.access && r.access.limits,
    cost_notes: (r) => r.access && r.access.cost_notes,
    license_content: (r) => r.license && r.license.content
  };
  const generic = new Set(['Web browser', 'Web browser to read', 'Proprietary / Upstream Terms']);
  for (const [name, get] of Object.entries(fields)) {
    const groups = new Map();
    for (const r of resources) {
      const v = get(r);
      // Install-your-own open-source records legitimately share templated limits/cost text; only
      // web-only resources are checked for those two fields.
      const webOnly = r.requirements && r.requirements.os && r.requirements.os.join() === 'web';
      if ((name === 'limits' || name === 'cost_notes') && !webOnly) continue;
      if (typeof v !== 'string' || v.length < 40 || generic.has(v)) continue;
      groups.set(v, [...(groups.get(v) || []), r.slug]);
    }
    for (const [text, slugs] of groups) {
      // Templated text is legitimate only among records of the same kind (same access class AND setup).
      const kinds = new Set(slugs.map((s) => `${bySlug.get(s).access.class}|${bySlug.get(s).requirements.setup}`));
      assert.ok(
        slugs.length < 4 || kinds.size === 1,
        `${name} text shared by ${slugs.length} unrelated records (${slugs.join(', ')}): ${text}`
      );
    }
  }
  for (const r of resources) {
    if (r.slug !== 'comfyui-docs') {
      assert.doesNotMatch(JSON.stringify(r.requirements), /ComfyUI itself/, `${r.slug} carries ComfyUI-only hardware text`);
    }
  }
});
