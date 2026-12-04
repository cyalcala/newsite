'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  isPublicEligible,
  isDefaultCatalogVisible,
  isSafePublicHttpsUrl
} = require('../../../river/shared/eligibility.cjs');

const {
  loadSchemas,
  validateAgainstSchema
} = require('../../../scripts/validate-freebies.cjs');

const ROOT = path.resolve(__dirname, '../../..');
const CONTENT_DIR = path.join(ROOT, 'content', 'freebies');
const SCHEMAS_DIR = path.join(ROOT, 'docs', 'freebies', 'schemas');

const PLACEHOLDER_RE = /\b(?:TODO|TBD|FIXME|lorem\s+ipsum)\b/i;
const PLACEHOLDER_HOST_RE = /(?:^|[^a-z0-9.-])(?:[a-z0-9-]+\.)*example\.(?:com|org|net)(?=$|[^a-z0-9.-])/i;

const VALID_LAB_SLUGS = new Set([
  'prompt-builder',
  'shot-list',
  'template-validator',
  'stack-matcher',
  'caption-validator',
  'budget-planner'
]);

function scanNoPlaceholders(value, loc, errors = []) {
  if (typeof value === 'string') {
    if (PLACEHOLDER_RE.test(value) || PLACEHOLDER_HOST_RE.test(value)) {
      errors.push(`${loc}: placeholder text detected ("${value.slice(0, 80)}")`);
    }
    return errors;
  }
  if (Array.isArray(value)) {
    value.forEach((v, idx) => scanNoPlaceholders(v, `${loc}[${idx}]`, errors));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      scanNoPlaceholders(v, `${loc}.${k}`, errors);
    }
  }
  return errors;
}

const { index: schemaIndex } = loadSchemas(SCHEMAS_DIR);

const registry = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'sources.registry.json'), 'utf8'));
const resourceFiles = fs.readdirSync(path.join(CONTENT_DIR, 'resources')).filter((f) => f.endsWith('.json')).sort();
const resources = resourceFiles.map((f) => ({
  filename: f,
  data: JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'resources', f), 'utf8'))
}));
const resourceById = new Map(resources.map((r) => [r.data.stable_id, r.data]));

const kitFiles = fs.readdirSync(path.join(CONTENT_DIR, 'kits')).filter((f) => f.endsWith('.json')).sort();
const kits = kitFiles.map((f) => ({
  filename: f,
  data: JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'kits', f), 'utf8'))
}));
const kitSlugs = new Set(kits.map((k) => k.data.slug));

const trackFiles = fs.readdirSync(path.join(CONTENT_DIR, 'tracks')).filter((f) => f.endsWith('.json')).sort();
const tracks = trackFiles.map((f) => ({
  filename: f,
  data: JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'tracks', f), 'utf8'))
}));
const trackSlugs = new Set(tracks.map((t) => t.data.slug));

test('sources.registry.json: validates against schema, enforces metadata_only, real SHA-256, https://, and future lease', () => {
  const regEntry = schemaIndex.byFile.get('sources.registry.schema.json');
  const errors = validateAgainstSchema(registry, regEntry.schema, schemaIndex, 'sources.registry.json', regEntry.dir);
  assert.deepEqual(errors, []);
  assert.ok(registry.sources.length >= 20, 'Expected rich source diversity (>=20 sources)');

  const seenIds = new Set();
  const nowMs = Date.parse('2026-11-28T04:00:00Z');
  for (const src of registry.sources) {
    assert.equal(seenIds.has(src.source_id), false, `Duplicate source_id: ${src.source_id}`);
    seenIds.add(src.source_id);
    assert.equal(src.content_scope, 'metadata_only');
    assert.equal(src.terms_evidence.robots_checked, true, `${src.source_id} must have robots_checked=true`);
    assert.match(src.terms_evidence.sha256, /^[a-f0-9]{64}$/);
    assert.equal(isSafePublicHttpsUrl(src.terms_evidence.url), true, `${src.source_id} terms_evidence.url must be safe https://`);
    assert.ok(Date.parse(src.lease_expires_at) > nowMs, `${src.source_id} lease_expires_at must be in future`);
    assert.deepEqual(scanNoPlaceholders(src, src.source_id), []);
  }
});

test('resources/*.json: >=100 schema-valid, eligible, default-visible, unique, host-allowlisted, zero placeholders/hands_on_tested', () => {
  assert.ok(resources.length >= 100, `Expected >=100 resources, got ${resources.length}`);

  const resEntry = schemaIndex.byFile.get('resource.schema.json');
  const sourceMap = new Map(registry.sources.map((s) => [s.source_id, s]));
  // Evaluate at the snapshot's own generation time so newly verified records are judged against their evidence.
  const evalNow = new Date(JSON.parse(fs.readFileSync(path.join(__dirname, '../../../data/freebies/catalog.snapshot.json'), 'utf8')).generated_at);

  const seenIds = new Set();
  const seenSlugs = new Set();
  const seenUrls = new Set();
  const journeySet = new Set();
  let multiJourneyCount = 0;
  let phoneNoGpuCount = 0;
  let aiVideoCount = 0;

  for (const { filename, data: res } of resources) {
    assert.equal(filename, `${res.slug}.json`, `Filename ${filename} must match slug ${res.slug}`);

    const schemaErrs = validateAgainstSchema(res, resEntry.schema, schemaIndex, filename, resEntry.dir);
    assert.deepEqual(schemaErrs, [], `Schema errors in ${filename}: ${schemaErrs.join('; ')}`);

    assert.equal(seenIds.has(res.stable_id), false, `Duplicate stable_id: ${res.stable_id}`);
    seenIds.add(res.stable_id);

    assert.equal(seenSlugs.has(res.slug), false, `Duplicate slug: ${res.slug}`);
    seenSlugs.add(res.slug);

    assert.equal(seenUrls.has(res.canonical_url), false, `Duplicate canonical_url: ${res.canonical_url}`);
    seenUrls.add(res.canonical_url);

    assert.equal(isPublicEligible(res, evalNow), res.status === "active", res.slug);
    assert.equal(isDefaultCatalogVisible(res, evalNow), res.status === "active", res.slug);
    assert.equal(isSafePublicHttpsUrl(res.canonical_url), true);
    assert.equal(isSafePublicHttpsUrl(res.contributor.url), true);
    assert.equal(isSafePublicHttpsUrl(res.access.evidence_url), true);
    assert.equal(isSafePublicHttpsUrl(res.license.evidence_url), true);
    assert.ok(res.verification.evidence_urls.every((u) => isSafePublicHttpsUrl(u)));

    const src = sourceMap.get(res.source_id);
    assert.ok(src, `${res.slug} references unknown source_id "${res.source_id}"`);
    const canonicalHost = new URL(res.canonical_url).hostname.toLowerCase();
    assert.ok(
      src.allowed_hosts.includes(canonicalHost),
      `${res.slug} host "${canonicalHost}" not in ${res.source_id}.allowed_hosts`
    );

    assert.notEqual(res.verification.level, 'hands_on_tested', `${res.slug} must not claim hands_on_tested`);
    assert.deepEqual(scanNoPlaceholders(res, res.slug), []);

    for (const k of res.related.kits) {
      assert.ok(kitSlugs.has(k), `${res.slug} references unknown related kit "${k}"`);
    }
    for (const t of res.related.tracks) {
      assert.ok(trackSlugs.has(t), `${res.slug} references unknown related track "${t}"`);
    }
    for (const l of res.related.lab) {
      assert.ok(VALID_LAB_SLUGS.has(l), `${res.slug} references unknown lab tool "${l}"`);
    }

    for (const j of res.journeys) journeySet.add(j);
    if (res.journeys.length >= 2) multiJourneyCount += 1;
    if (res.requirements.phone_friendly === true && res.requirements.gpu_required === false) phoneNoGpuCount += 1;
    if (res.categories.includes('ai-video') || res.tags.includes('ai-video')) aiVideoCount += 1;
  }

  assert.deepEqual([...journeySet].sort(), ['build', 'connect', 'create', 'earn', 'learn']);
  assert.ok(multiJourneyCount >= 30, `Expected meaningful multi-journey overlap, got ${multiJourneyCount}`);
  assert.ok(phoneNoGpuCount >= 25, `Expected >=25 phone-friendly & no-GPU resources, got ${phoneNoGpuCount}`);
  assert.ok(aiVideoCount >= 10, `Expected prominent AI video coverage (>=10), got ${aiVideoCount}`);
});

test('kits/*.json: exactly 6 schema-valid kits with valid resource_stable_ids and Filipino Starter Path constraints', () => {
  assert.equal(kits.length, 6, 'Expected exactly 6 outcome kits');
  const kitEntry = schemaIndex.byFile.get('kit.schema.json');

  for (const { filename, data: kit } of kits) {
    assert.equal(filename, `${kit.slug}.json`);
    const errs = validateAgainstSchema(kit, kitEntry.schema, schemaIndex, filename, kitEntry.dir);
    assert.deepEqual(errs, [], `Kit errors in ${filename}: ${errs.join('; ')}`);
    assert.deepEqual(scanNoPlaceholders(kit, filename), []);

    for (const rc of kit.resource_choices) {
      assert.ok(resourceById.has(rc.stable_id), `${filename} resource_choice ${rc.stable_id} missing`);
      assert.ok(
        resourceById.get(rc.stable_id).related.kits.includes(kit.slug),
        `${filename} resource_choice ${rc.stable_id} missing reciprocal related.kits entry "${kit.slug}"`
      );
      if (rc.fallback_alternative) {
        assert.ok(resourceById.has(rc.fallback_alternative), `${filename} fallback ${rc.fallback_alternative} missing`);
      }
    }
    for (const step of kit.steps) {
      assert.ok(step.resource_stable_ids.length >= 1, `${filename} step ${step.step_number} needs >=1 resource`);
      for (const sid of step.resource_stable_ids) {
        assert.ok(resourceById.has(sid), `${filename} step ${step.step_number} unknown stable_id ${sid}`);
        assert.ok(
          resourceById.get(sid).related.kits.includes(kit.slug),
          `${filename} step ${step.step_number} ${sid} missing reciprocal related.kits entry "${kit.slug}"`
        );
      }
    }
    for (const alt of kit.alternatives) {
      if (alt.stable_id) {
        assert.ok(resourceById.has(alt.stable_id), `${filename} alt unknown stable_id ${alt.stable_id}`);
        assert.ok(
          resourceById.get(alt.stable_id).related.kits.includes(kit.slug),
          `${filename} alt ${alt.stable_id} missing reciprocal related.kits entry "${kit.slug}"`
        );
      }
    }
    for (const ph of kit.phone_no_gpu_options) {
      if (ph.stable_id) {
        assert.ok(resourceById.has(ph.stable_id), `${filename} phone option unknown stable_id ${ph.stable_id}`);
        assert.ok(
          resourceById.get(ph.stable_id).related.kits.includes(kit.slug),
          `${filename} phone option ${ph.stable_id} missing reciprocal related.kits entry "${kit.slug}"`
        );
      }
    }
    if (Array.isArray(kit.related_lab_tools)) {
      for (const l of kit.related_lab_tools) {
        assert.ok(VALID_LAB_SLUGS.has(l), `${filename} unknown lab tool ${l}`);
      }
    }
  }

  // Specific C6 checks on filipino-starter-path.json
  const fsp = kits.find((k) => k.data.slug === 'filipino-starter-path')?.data;
  assert.ok(fsp, 'filipino-starter-path.json must exist');
  assert.equal(fsp.steps.length, 5, 'Filipino Starter Path must have 5 stages');
  for (const step of fsp.steps) {
    assert.ok(step.resource_stable_ids.length <= 3, `Stage ${step.step_number} must have <=3 resource_stable_ids`);
    assert.ok(typeof step.phone_no_gpu_alternative === 'string' && step.phone_no_gpu_alternative.length >= 10);
  }
  const fspJson = JSON.stringify(fsp);
  assert.ok(fspJson.includes('https://remotejobs-ph.pages.dev/'), 'Filipino Starter Path must link to VAFH');
  assert.doesNotMatch(fspJson, /\bguaranteed?\s+(?:income|job|salary|placement|earnings)\b/i);
});

test('tracks/*.json: exactly 3 schema-valid learning tracks referencing real active resources', () => {
  assert.equal(tracks.length, 3, 'Expected exactly 3 learning tracks');
  const trackEntry = schemaIndex.byFile.get('track.schema.json');

  for (const { filename, data: track } of tracks) {
    assert.equal(filename, `${track.slug}.json`);
    const errs = validateAgainstSchema(track, trackEntry.schema, schemaIndex, filename, trackEntry.dir);
    assert.deepEqual(errs, [], `Track errors in ${filename}: ${errs.join('; ')}`);
    assert.deepEqual(scanNoPlaceholders(track, filename), []);

    for (const lesson of track.lessons) {
      assert.ok(lesson.resource_stable_ids.length >= 1);
      for (const sid of lesson.resource_stable_ids) {
        assert.ok(resourceById.has(sid), `${filename} lesson ${lesson.lesson_number} unknown stable_id ${sid}`);
        assert.ok(
          resourceById.get(sid).related.tracks.includes(track.slug),
          `${filename} lesson ${lesson.lesson_number} ${sid} missing reciprocal related.tracks entry "${track.slug}"`
        );
      }
      for (const src of lesson.official_sources) {
        assert.equal(isSafePublicHttpsUrl(src.url), true);
      }
    }
    for (const src of track.official_sources) {
      assert.equal(isSafePublicHttpsUrl(src.url), true);
    }
  }
});

test('VALID_LAB_SLUGS matches canonical M5 routes in src/freebies/lab/pages.cjs', () => {
  const labPages = require('../../../src/freebies/lab/pages.cjs');
  const m5ToolSlugs = new Set(
    labPages
      .map((p) => p.path)
      .filter((p) => p.startsWith('/freebies/lab/') && p !== '/freebies/lab/')
      .map((p) => p.slice('/freebies/lab/'.length, -1))
  );
  assert.deepEqual([...VALID_LAB_SLUGS].sort(), [...m5ToolSlugs].sort());
});

test('journeys.json, synonyms.json, and templates/: complete guidance, intent coverage, and owner-approval-pending notices', () => {
  const journeysDoc = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'journeys.json'), 'utf8'));
  assert.equal(journeysDoc.journeys.length, 5);
  assert.deepEqual(
    journeysDoc.journeys.map((j) => j.slug).sort(),
    ['build', 'connect', 'create', 'earn', 'learn']
  );

  for (const j of journeysDoc.journeys) {
    assert.ok(trackSlugs.has(j.featured_track), `Journey ${j.slug} invalid featured_track ${j.featured_track}`);
    assert.ok(kitSlugs.has(j.featured_kit), `Journey ${j.slug} invalid featured_kit ${j.featured_kit}`);
    for (const step of j.guided_steps) {
      assert.ok(step.recommendations.length >= 1 && step.recommendations.length <= 3, `${j.slug} step ${step.step_number} must have 1..3 recommendations`);
      for (const rec of step.recommendations) {
        assert.ok(resourceById.has(rec.stable_id), `${j.slug} unknown stable_id ${rec.stable_id}`);
        assert.ok(typeof rec.reason === 'string' && rec.reason.trim().length >= 10, `${j.slug} recommendation reason too short`);
      }
    }
  }

  for (const role of ['student', 'virtual_assistant', 'creator', 'engineer', 'founder', 'educator']) {
    const entry = journeysDoc.starter_outcomes_c9[role];
    assert.ok(entry, `Missing C9 role ${role}`);
    assert.ok(resourceById.has(entry.primary_stable_id), `C9 role ${role} invalid primary_stable_id`);
  }

  const synonymsDoc = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'synonyms.json'), 'utf8'));
  const phrases = new Set(synonymsDoc.outcome_intents.map((i) => i.phrase));
  for (const reqPhrase of [
    'remove background noise',
    'make product videos',
    'AI video on my phone',
    'no GPU',
    'free alternatives to paid tools'
  ]) {
    assert.ok(phrases.has(reqPhrase), `Missing required outcome_intent phrase "${reqPhrase}"`);
  }
  for (const intent of synonymsDoc.outcome_intents) {
    for (const sid of intent.recommended_stable_ids) {
      assert.ok(resourceById.has(sid), `synonyms.json unknown stable_id ${sid}`);
    }
  }

  const templatesDir = path.join(CONTENT_DIR, 'templates');
  const expectedTemplates = [
    'README.md',
    'cinematic-video-prompt-pack.md',
    'ai-filmmaking-shot-list.json',
    'va-ai-workflow-checklist.md',
    'mcp-agent-starter-prompts.md',
    'filipino-va-sample-portfolio-brief.txt'
  ];
  for (const tf of expectedTemplates) {
    const raw = fs.readFileSync(path.join(templatesDir, tf), 'utf8');
    assert.ok(raw.includes('1.0.0'), `${tf} missing version 1.0.0`);
    assert.ok(raw.includes('2026-11-28'), `${tf} missing date 2026-11-28`);
    assert.ok(raw.includes('owner-approved'), `${tf} missing owner-approved license notice`);
  }
});
