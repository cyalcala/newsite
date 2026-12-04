'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { loadFreebiesData } = require('../../../src/freebies/data.cjs');
const { buildFreebiesPages } = require('../../../src/freebies/pages.cjs');
const { evaluateRule, validateRule, describeRule } = require('../../../src/freebies/rules.cjs');
const m2lib = require('../../../src/freebies/m2.cjs');
const River = require('../../../src/freebies/river.js');
const { validateFreebies } = require('../../../scripts/validate-freebies.cjs');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const data = loadFreebiesData({ rootDir: ROOT });
const m2 = data.m2;

// ---- rules engine ---------------------------------------------------------

test('rules: unknown/null values never satisfy positive predicates or not-wrapped unknowns', () => {
  const r = { requirements: { phone_friendly: null }, access: { account_required: null, registration_required: null, cost_notes: null } };
  assert.equal(evaluateRule(r, { field: 'requirements.phone_friendly', op: 'is_true' }), false);
  assert.equal(evaluateRule(r, { field: 'requirements.phone_friendly', op: 'is_false' }), false);
  assert.equal(evaluateRule(r, { field: 'access.account_required', op: 'eq', value: false }), false);
  assert.equal(evaluateRule(r, { field: 'access.account_required', op: 'not_in', value: ['x'] }), false);
  assert.equal(evaluateRule({}, { field: 'requirements.phone_friendly', op: 'is_true' }), false);
  assert.equal(evaluateRule(r, { not: { field: 'access.registration_required', op: 'is_true' } }), false);
  assert.equal(evaluateRule(r, { field: 'access.cost_notes', op: 'not_contains', value: 'not offer' }), false);
  let deep = { field: 'access.class', op: 'eq', value: 'freemium' };
  for (let i = 0; i < 10; i += 1) deep = { not: deep };
  assert.equal(evaluateRule({ access: { class: 'osi_open_source' } }, deep), false);
});

test('rules: combinators, contains, not_contains, includes_any and fail-closed on malformed rules', () => {
  const r = { access: { cost_notes: 'No Credit Card required', class: 'osi_open_source' }, resource_type: 'tool' };
  assert.equal(evaluateRule(r, { field: 'access.cost_notes', op: 'contains', value: 'no credit card' }), true);
  assert.equal(evaluateRule(r, { field: 'access.cost_notes', op: 'not_contains', value: 'not offer no credit card' }), true);
  assert.equal(evaluateRule({ access: { cost_notes: 'Does not offer no credit card tier' } }, {
    all: [
      { field: 'access.cost_notes', op: 'contains', value: 'no credit card' },
      { field: 'access.cost_notes', op: 'not_contains', value: 'not offer no credit card' }
    ]
  }), false);
  assert.equal(evaluateRule(r, { all: [{ field: 'resource_type', op: 'eq', value: 'tool' }, { not: { field: 'access.class', op: 'eq', value: 'freemium' } }] }), true);
  assert.equal(evaluateRule(r, { any: [] }), false);
  assert.equal(evaluateRule(r, { all: [] }), false);
  assert.equal(evaluateRule(r, { field: 'effort', op: 'includes_any', value: ['instant'] }, { effort: ['instant'] }), true);
  assert.equal(evaluateRule(r, { field: 'effort', op: 'includes_any', value: ['instant'] }, { effort: [] }), false);
  assert.equal(evaluateRule(r, { field: 'access.class', op: 'bogus' }), false);
  assert.equal(evaluateRule(r, null), false);
});

test('rules: field access is whitelisted so prototype keys cannot be probed', () => {
  assert.equal(evaluateRule({ constructor: 'x' }, { field: 'constructor', op: 'not_null' }), false);
  assert.equal(evaluateRule({}, { field: '__proto__.polluted', op: 'not_null' }), false);
});

test('rules: validateRule flags unknown field, op, mixed combinators and empty value lists', () => {
  const issues = [];
  validateRule({ field: 'nope', op: 'eq', value: 1 }, 'a', issues);
  validateRule({ field: 'resource_type', op: 'zzz' }, 'b', issues);
  validateRule({ all: [], any: [] }, 'c', issues);
  validateRule({ field: 'resource_type', op: 'in', value: [] }, 'd', issues);
  assert.equal(issues.length, 4, issues.join('\n'));
  const ok = [];
  validateRule({ all: [{ field: 'resource_type', op: 'in', value: ['tool'] }] }, 'e', ok);
  assert.deepEqual(ok, []);
});

test('rules: describeRule produces human text from the rule itself', () => {
  const text = describeRule({ all: [{ field: 'requirements.phone_friendly', op: 'is_true' }, { field: 'access.class', op: 'in', value: ['osi_open_source', 'freemium'] }] });
  assert.match(text, /phone friendly is recorded as yes AND access class is osi open source or freemium/);
});

// ---- effort modes -----------------------------------------------------------

test('effort: five modes exist, each maps to real eligible catalog resources', () => {
  assert.deepEqual(m2.modes.map((m) => m.slug), ['instant', 'five-minute', 'hour', 'weekend', 'project-agent']);
  for (const mode of m2.modes) {
    const list = m2.effort.members.get(mode.slug);
    assert.ok(list.length > 0, `${mode.slug} is empty`);
    for (const r of list) {
      assert.ok(data.eligibleById.has(r.stable_id), `${r.stable_id} not eligible`);
      assert.ok(evaluateRule(r, mode.rule), `${r.stable_id} does not satisfy ${mode.slug}`);
    }
  }
});

test('effort: instant never includes a resource with unknown or required account', () => {
  for (const r of m2.effort.members.get('instant')) {
    assert.strictEqual(r.access.account_required, false, r.stable_id);
    assert.strictEqual(r.access.registration_required, false, r.stable_id);
  }
});

test('effort: hour mode requires GPU to be recorded as not required (unknown excluded)', () => {
  for (const r of m2.effort.members.get('hour')) assert.strictEqual(r.requirements.gpu_required, false, r.stable_id);
});

test('effort: members are ordered by rank score then slug, deterministically', () => {
  for (const list of m2.effort.members.values()) {
    for (let i = 1; i < list.length; i += 1) {
      const a = list[i - 1].rank.score;
      const b = list[i].rank.score;
      assert.ok(a > b || (a === b && list[i - 1].slug.localeCompare(list[i].slug) < 0));
    }
  }
  const again = loadFreebiesData({ rootDir: ROOT }).m2;
  assert.deepEqual(
    [...again.effort.members.entries()].map(([k, v]) => [k, v.map((r) => r.stable_id)]),
    [...m2.effort.members.entries()].map(([k, v]) => [k, v.map((r) => r.stable_id)])
  );
});

test('effort: catalog index carries effort tags that agree with mode membership', () => {
  for (const mode of m2.modes) {
    const ids = new Set(m2.effort.members.get(mode.slug).map((r) => r.stable_id));
    const tagged = data.catalogIndex.filter((e) => e.effort.includes(mode.slug)).map((e) => e.stable_id);
    assert.equal(tagged.length, ids.size);
    for (const id of tagged) assert.ok(ids.has(id));
  }
});

test('effort: client filter and query parsing honour the effort param', () => {
  const st = River.parseCatalogQuery('?effort=instant');
  assert.equal(st.effort, 'instant');
  assert.equal(River.parseCatalogQuery('?effort=<script>').effort, '');
  assert.match(River.serializeCatalogQuery({ effort: 'five-minute' }), /effort=five-minute/);
  const filtered = River.filterCatalogItems(data.catalogIndex.filter((e) => e.default_visible), { effort: 'weekend' }, Object.create(null));
  assert.ok(filtered.length > 0);
  assert.ok(filtered.every((e) => e.effort.includes('weekend')));
});

// ---- quick-win collections ---------------------------------------------------

test('quick wins: collections only contain resources that positively satisfy the recorded facts', () => {
  const get = (slug) => m2.collectionMembers.get(slug);
  for (const r of get('works-on-a-phone')) {
    assert.strictEqual(r.requirements.phone_friendly, true);
    assert.ok(r.requirements.os.some((o) => ['android', 'ios', 'web', 'browser', 'cross_platform'].includes(o)), r.slug);
  }
  for (const r of get('no-signup')) {
    assert.strictEqual(r.access.registration_required, false);
    assert.strictEqual(r.access.account_required, false);
    assert.ok(['web_browser', 'web browser', 'web_docs', 'desktop_or_mobile_app'].includes(r.requirements.setup), r.slug);
    assert.doesNotMatch([r.access.cost_notes, r.access.limits, r.access.upsell].join(' '), /api key/i, r.slug);
  }
  for (const r of get('commercial-use-allowed')) assert.equal(r.license.commercial_use, 'allowed');
  for (const r of get('phone-no-signup')) {
    assert.strictEqual(r.requirements.phone_friendly, true);
    assert.strictEqual(r.access.account_required, false);
    assert.ok(r.requirements.os.some((o) => ['android', 'ios', 'web', 'browser', 'cross_platform'].includes(o)), r.slug);
  }
  assert.ok(get('no-credit-card').length >= 1);
  for (const r of get('no-credit-card')) assert.match(r.access.cost_notes, /no credit card/i);
});

test('quick wins: nothing with null phone_friendly or unknown commercial use leaks in', () => {
  const phoneIds = new Set(m2.collectionMembers.get('works-on-a-phone').map((r) => r.stable_id));
  const commIds = new Set(m2.collectionMembers.get('commercial-use-allowed').map((r) => r.stable_id));
  for (const r of data.defaultVisibleResources) {
    if (r.requirements.phone_friendly !== true) assert.ok(!phoneIds.has(r.stable_id));
    if (r.license.commercial_use !== 'allowed') assert.ok(!commIds.has(r.stable_id));
  }
});

test('quick wins: under-5-minutes equals the union of instant and 5-minute', () => {
  const union = new Set([...m2.effort.members.get('instant'), ...m2.effort.members.get('five-minute')].map((r) => r.stable_id));
  const got = new Set(m2.collectionMembers.get('under-5-minutes').map((r) => r.stable_id));
  assert.deepEqual([...got].sort(), [...union].sort());
});

// ---- alternatives ----------------------------------------------------------

test('alternatives: options resolve to eligible resources and tradeoffs mirror catalog fields', () => {
  assert.ok(m2.resolvedAlternatives.length >= 15);
  for (const alt of m2.resolvedAlternatives) {
    for (const o of alt.resolvedOptions) {
      const r = data.eligibleBySlug.get(o.resource.slug);
      assert.ok(r);
      assert.equal(o.tradeoffs.limits, r.access.limits || 'Unknown');
      assert.equal(o.tradeoffs.upsell, r.access.upsell || 'None recorded');
    }
  }
});

test('alternatives: deriveTradeoffs keeps unknowns as "Unknown" and never guesses', () => {
  const t = m2lib.deriveTradeoffs({ access: { class: 'osi_open_source', registration_required: null, account_required: null }, requirements: { phone_friendly: null, gpu_required: null }, license: { commercial_use: 'unknown' } });
  assert.equal(t.signup, 'Unknown');
  assert.equal(t.phone, 'Unknown');
  assert.equal(t.gpu, 'Unknown');
  assert.equal(t.commercial, 'Unknown');
  assert.equal(t.hardware, 'Unknown');
  assert.equal(t.license, 'Unknown');
  assert.equal(t.limits, 'Unknown');
});

test('alternatives: options pointing at non-eligible resources are omitted, not invented', () => {
  const res = m2lib.resolveAlternatives(
    [{ slug: 'x', paid_tool: 'X', job: 'j', aliases: ['x'], options: [{ resource: 'does-not-exist' }] }],
    data.eligibleBySlug
  );
  assert.deepEqual(res, []);
});

test('alternatives: synonym search terms include paid-tool name, job and aliases', () => {
  const page = buildFreebiesPages({ data }).find((p) => p.path === '/freebies/alternatives/');
  assert.ok(page.body.includes('data-alt-search'));
  assert.match(page.body, /data-alt-terms="[^"]*photoshop[^"]*gimp|data-alt-terms="[^"]*photoshop/i);
  assert.match(page.body, /feature parity/);
});

// ---- validation ------------------------------------------------------------

test('validateM2Content passes on shipped content and fails on broken content', () => {
  assert.deepEqual(m2lib.validateM2Content(m2, data.eligibleBySlug), []);
  const broken = JSON.parse(JSON.stringify({
    modes: m2.modes, collections: m2.collections, alternatives: m2.alternatives, ranking: m2.ranking
  }));
  broken.modes[0].rule = { field: 'nope', op: 'eq', value: 1 };
  broken.collections[0].rule = { field: 'effort', op: 'includes_any', value: ['ghost-mode'] };
  broken.alternatives[0].options.push({ resource: 'not-a-real-resource' });
  broken.alternatives[1].slug = broken.alternatives[0].slug;
  broken.ranking.rubric_components[0].max = 99;
  broken.ranking.verification_bonus.discovered = -5;
  broken.ranking.trial_penalty.points = 20;
  broken.ranking.momentum.max_points = 999;
  const issues = m2lib.validateM2Content(broken, data.eligibleBySlug);
  assert.ok(issues.some((i) => /unknown field/.test(i)));
  assert.ok(issues.some((i) => /unknown effort mode "ghost-mode"/.test(i)));
  assert.ok(issues.some((i) => /not-a-real-resource/.test(i)));
  assert.ok(issues.some((i) => /duplicate slug/.test(i)));
  assert.ok(issues.some((i) => /sum to/.test(i)));
  assert.ok(issues.some((i) => /verification_bonus\.discovered/.test(i)));
  assert.ok(issues.some((i) => /trial_penalty\.points/.test(i)));
  assert.ok(issues.some((i) => /momentum\.max_points/.test(i)));
});

test('validate-freebies reports M2 content problems from a copied content tree', () => {
  const tmp = fs.mkdtempSync(path.join(ROOT, 'tests', 'fixtures', '.m2-validate-'));
  try {
    fs.cpSync(path.join(ROOT, 'docs'), path.join(tmp, 'docs'), { recursive: true });
    fs.cpSync(path.join(ROOT, 'data'), path.join(tmp, 'data'), { recursive: true });
    fs.cpSync(path.join(ROOT, 'content'), path.join(tmp, 'content'), { recursive: true });
    const good = validateFreebies(tmp);
    assert.deepEqual(good.issues.filter((i) => /effort|quick|alternatives|ranking|M2/i.test(i)), []);
    const file = path.join(tmp, 'content', 'freebies', 'effort-modes.json');
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    doc.modes[0].rule = { field: 'bogus.field', op: 'eq', value: 1 };
    delete doc.modes[1].caveat;
    fs.writeFileSync(file, JSON.stringify(doc));
    const bad = validateFreebies(tmp);
    assert.ok(bad.issues.some((i) => /unknown field "bogus.field"/.test(i)), bad.issues.join('\n'));
    assert.ok(bad.issues.some((i) => /caveat/.test(i)));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ---- pages: no fabricated social proof ---------------------------------------

test('M2 pages exist, are indexable, and contain no fabricated ratings or trending claims', () => {
  const pages = buildFreebiesPages({ data });
  const paths = new Set(pages.map((p) => p.path));
  for (const p of ['/freebies/effort/', '/freebies/quick-wins/', '/freebies/alternatives/', '/freebies/ranking/']) assert.ok(paths.has(p), p);
  for (const m of m2.modes) assert.ok(paths.has(`/freebies/effort/${m.slug}/`));
  for (const c of m2.collections) assert.ok(paths.has(`/freebies/quick-wins/${c.slug}/`));
  for (const a of m2.resolvedAlternatives) assert.ok(paths.has(`/freebies/alternatives/${a.slug}/`));
  const m2pages = pages.filter((p) => /^\/freebies\/(effort|quick-wins|alternatives|ranking)\//.test(p.path));
  assert.ok(m2pages.length >= 30);
  for (const p of m2pages) {
    // The ranking page legitimately names 'Hot'/'Trending' inside its "never used" list.
    const re = p.path === '/freebies/ranking/' ? /★|5m ago/ : /★|\bHot\b|5m ago|\bTrending\b/;
    assert.doesNotMatch(p.body, re, p.path);
    assert.ok(!p.robots || !/noindex/.test(p.robots), p.path);
  }
});

test('ranking page publishes the weights from the config and the never-used signals', () => {
  const page = buildFreebiesPages({ data }).find((p) => p.path === '/freebies/ranking/');
  assert.ok(page.body.includes(String(m2.ranking.rubric_weight)));
  for (const item of m2.ranking.never_used) assert.ok(page.body.includes(item.replace(/'/g, '&#39;')) || page.body.includes(item), item);
  assert.ok(page.body.includes(m2.ranking.version));
});
