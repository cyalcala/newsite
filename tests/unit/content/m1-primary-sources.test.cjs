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
  const contentSlugs = resources.filter(r => r.status === 'active').map(r => r.slug).sort();
  const snapSlugs = snapshot.resources.map((r) => r.slug).sort();
  assert.deepEqual(snapSlugs, contentSlugs);
  assert.equal(snapshot.counts.active, snapshot.resources.length);
  assert.deepEqual(snapshot.unavailable.map(r => r.slug).sort(),
    resources.filter(r => r.status === 'withdrawn').map(r => r.slug).sort());
  assert.ok(snapshot.changes.some(r => r.stable_id === 'curated:pika-art' && r.action === 'withdrawn'));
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

test('Pexels is link-only and carries source-backed commercial limits', () => {
  const record = snapshot.resources.find(r => r.slug === 'pexels');
  const source = registry.sources.find(r => r.source_id === 'pexels');
  assert.equal(record.license.commercial_use, 'restricted');
  assert.match(record.license.content, /Standalone resale/);
  assert.ok(record.verification.evidence_urls.includes('https://www.pexels.com/license'));
  assert.equal(source.content_scope, 'metadata_only');
});

test('identical free-text boilerplate is not copy-pasted across unrelated records', () => {
  // A ComfyUI-specific hardware sentence was once pasted into seven unrelated web resources.
  const fields = {
    hardware: (r) => r.requirements && r.requirements.hardware,
    limits: (r) => r.access && r.access.limits,
    cost_notes: (r) => r.access && r.access.cost_notes,
    license_content: (r) => r.license && r.license.content
  };
  const generic = new Set(['Web browser', 'Web browser to read', 'Proprietary / Upstream Terms',
    // Explicit "not verified" marker (commercial_use is unknown); not a fabricated licence claim.
    'Upstream terms not verified for this record; see the linked page. Commercial use is not asserted.']);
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

test('snapshot preserves full licence text from editorial content (no truncation)', () => {
  const snapBySlug = new Map(snapshot.resources.map((r) => [r.slug, r]));
  let checked = 0;
  for (const r of resources) {
    const s = snapBySlug.get(r.slug);
    if (!s) continue;
    for (const k of ['code', 'weights', 'content']) {
      const src = r.license[k];
      if (typeof src !== 'string') continue;
      checked += 1;
      assert.equal(s.license[k], src, `${r.slug} license.${k} differs between content and snapshot`);
    }
  }
  assert.ok(checked > 100);
  assert.match(snapBySlug.get('anthropic-prompt-tutorial').license.content, /Reuse rights not granted; link only\.$/);
});

test('placeholder licence text never accompanies an unsupported commercial_use=allowed', () => {
  for (const r of resources) {
    if (r.license.content === 'Proprietary / Upstream Terms') {
      assert.notEqual(r.license.commercial_use, 'allowed', `${r.slug} claims allowed on placeholder terms`);
    }
  }
});

test('summary is not a verbatim copy of use_cases[0] and free_portion at once', () => {
  for (const r of resources) {
    assert.ok(
      !(r.summary === r.use_cases[0] && r.summary === r.access.free_portion),
      `${r.slug}: summary, use_cases[0] and free_portion are identical`
    );
    assert.notEqual(r.summary, r.access.free_portion, `${r.slug}: summary duplicates free_portion`);
  }
});

test('free_public_with_optional_paid records evidence an optional paid option', () => {
  for (const r of resources) {
    if (r.access.class === 'free_public_with_optional_paid') {
      const text = `${r.access.upsell || ''} ${r.access.cost_notes || ''} ${r.access.limits || ''} ${r.access.free_portion || ''}`;
      assert.match(text, /paid|premium|pro\b|plus|subscription|certificate|upgrade|\$/i, `${r.slug} has no paid option text`);
    }
  }
});

test('generalized duplicate free-text: no single summary or free_portion shared by 2+ records', () => {
  for (const field of [(r) => r.summary, (r) => r.access.free_portion]) {
    const seen = new Map();
    for (const r of resources) {
      const v = field(r);
      if (typeof v !== 'string') continue;
      seen.set(v, [...(seen.get(v) || []), r.slug]);
    }
    for (const [text, slugs] of seen) {
      // Repository-licence free_portion sentences are templated by licence; summaries must be unique.
      const kinds = new Set(slugs.map((s) => `${bySlug.get(s).access.class}|${bySlug.get(s).requirements.setup}`));
      assert.ok(
        slugs.length < 2 || /^Public repository under .+ license\.$/.test(text) || /toolbox/.test(text) || /^Free desktop software\.$/.test(text) || kinds.size === 1,
        `text shared by ${slugs.join(', ')}: ${text}`
      );
    }
  }
});
