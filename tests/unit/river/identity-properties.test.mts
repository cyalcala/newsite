import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { canonicalizeUrl } from '../../../river/refine/canonicalize.ts';
import { resolveIdentity } from '../../../river/refine/identity.ts';
import { computeCanonicalUrlHash } from '../../../river/shared/hash.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const RESOURCE_DIR = join(ROOT, 'content/freebies/resources');
const SNAPSHOT_PATH = join(ROOT, 'data/freebies/catalog.snapshot.json');

interface ResourceFile {
  file: string;
  data: {
    stable_id: string;
    source_id: string;
    canonical_url: string;
    [key: string]: unknown;
  };
}

interface Snapshot {
  resources: Array<{ stable_id: string; canonical_url: string; status?: string }>;
  unavailable: Array<{ stable_id: string }>;
  changes: Array<{ stable_id: string; action: string; [key: string]: unknown }>;
}

const resourceFiles: ResourceFile[] = readdirSync(RESOURCE_DIR)
  .filter((name) => name.endsWith('.json'))
  .sort()
  .map((file) => ({
    file,
    data: JSON.parse(readFileSync(join(RESOURCE_DIR, file), 'utf8')) as ResourceFile['data']
  }));

const snapshot = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8')) as Snapshot;

const SEED = 0x1d3e71;
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(SEED);
const randInt = (min: number, max: number): number => Math.floor(rng() * (max - min + 1)) + min;
const pick = <T>(values: readonly T[]): T => values[Math.floor(rng() * values.length)];

function shuffle<T>(values: readonly T[]): T[] {
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function mixCase(value: string): string {
  return [...value]
    .map((char) => (rng() < 0.5 ? char.toUpperCase() : char.toLowerCase()))
    .join('');
}

const HOST_LABELS = [
  'alpha',
  'bravo',
  'charlie',
  'delta',
  'echo',
  'foxtrot',
  'golf',
  'hotel',
  'india',
  'juliet',
  'kilo',
  'lima',
  'mike',
  'november',
  'oscar',
  'papa'
] as const;
const TLDS = ['com', 'org', 'net', 'io', 'dev', 'app', 'ai', 'co'] as const;
const PATH_SEGMENTS = [
  'docs',
  'guide',
  'api',
  'v1',
  'v2',
  'reference',
  'getting-started',
  'tools',
  'free',
  'pricing',
  'blog',
  'posts',
  'about',
  'resources'
] as const;
const ORDINARY_PARAMS = [
  'page',
  'sort',
  'q',
  'lang',
  'id',
  'tag',
  'filter',
  'limit',
  'offset',
  'view',
  'type',
  'region',
  'locale',
  'mode'
] as const;
const TRACKING_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'yclid',
  'msclkid',
  'ref',
  'ref_src'
] as const;
const PARAM_VALUES = [
  'alpha',
  'beta',
  '2026',
  'hello world',
  'a+b',
  'x/y',
  'foo.bar',
  'UPPER',
  'café',
  'a=b',
  '100%',
  'under_score'
] as const;

function randomHostname(): string {
  const subdomain = rng() < 0.35 ? `${pick(HOST_LABELS)}.` : '';
  const domain = pick(HOST_LABELS);
  const tld = pick(TLDS);
  return mixCase(`${subdomain}${domain}.${tld}`);
}

function randomPath(): string {
  const count = randInt(0, 4);
  if (count === 0) return rng() < 0.5 ? '' : '/';
  const segments: string[] = [];
  for (let i = 0; i < count; i++) segments.push(pick(PATH_SEGMENTS));
  return `/${segments.join('/')}${rng() < 0.25 ? '/' : ''}`;
}

function randomOrdinaryParams(min: number, max: number): Array<[string, string]> {
  const count = randInt(min, Math.min(max, ORDINARY_PARAMS.length));
  const names = shuffle(ORDINARY_PARAMS).slice(0, count);
  return names.map((name) => [name, pick(PARAM_VALUES)]);
}

function randomTrackingParams(min: number, max: number): Array<[string, string]> {
  const count = randInt(min, Math.min(max, TRACKING_PARAMS.length));
  const names = shuffle(TRACKING_PARAMS).slice(0, count);
  return names.map((name) => [name, pick(PARAM_VALUES)]);
}

interface UrlParts {
  host: string;
  path: string;
  params: Array<[string, string]>;
  fragment?: string;
}

function buildUrl({ host, path, params, fragment }: UrlParts): string {
  const query = params.length > 0 ? `?${new URLSearchParams(params).toString()}` : '';
  const hash = fragment === undefined ? '' : `#${fragment}`;
  return `https://${host}${path}${query}${hash}`;
}

function randomUrl(): string {
  let host = randomHostname();
  if (rng() < 0.4) host += '.';
  if (rng() < 0.4) host += ':443';
  const params = [...randomOrdinaryParams(0, 5), ...randomTrackingParams(0, 3)];
  return buildUrl({
    host,
    path: randomPath(),
    params: shuffle(params),
    fragment: rng() < 0.35 ? `section-${randInt(1, 9999)}` : undefined
  });
}

test('canonicalizeUrl is idempotent on real and generated URLs', () => {
  const realUrls = [
    ...resourceFiles.map(({ data }) => data.canonical_url),
    ...snapshot.resources.map((resource) => resource.canonical_url)
  ];

  for (const url of realUrls) {
    const once = canonicalizeUrl(url);
    const twice = canonicalizeUrl(once);
    assert.equal(twice, once, `real URL not idempotent: ${url}`);
  }

  for (let i = 0; i < 2000; i++) {
    const url = randomUrl();
    const once = canonicalizeUrl(url);
    const twice = canonicalizeUrl(once);
    assert.equal(twice, once, `generated URL not idempotent (iteration ${i}): ${url}`);
  }
});

test('tracking params, fragments, host case, trailing dot, and :443 are canonicalization-invariant', () => {
  for (let i = 0; i < 500; i++) {
    const host = randomHostname();
    const path = randomPath();
    const ordinary = randomOrdinaryParams(1, 4);
    const base = buildUrl({ host, path, params: ordinary });
    const canonical = canonicalizeUrl(base);

    const tracking = buildUrl({
      host,
      path,
      params: [...ordinary, ...randomTrackingParams(1, 3)]
    });
    assert.equal(canonicalizeUrl(tracking), canonical, `tracking params changed URL (iteration ${i}): ${tracking}`);

    const fragment = buildUrl({ host, path, params: ordinary, fragment: `section-${i}` });
    assert.equal(canonicalizeUrl(fragment), canonical, `fragment changed URL (iteration ${i}): ${fragment}`);

    const upperHost = buildUrl({ host: host.toUpperCase(), path, params: ordinary });
    assert.equal(canonicalizeUrl(upperHost), canonical, `host case changed URL (iteration ${i}): ${upperHost}`);

    const trailingDot = buildUrl({ host: `${host}.`, path, params: ordinary });
    assert.equal(
      canonicalizeUrl(trailingDot),
      canonical,
      `trailing dot changed URL (iteration ${i}): ${trailingDot}`
    );

    const explicitPort = buildUrl({ host: `${host}:443`, path, params: ordinary });
    assert.equal(
      canonicalizeUrl(explicitPort),
      canonical,
      `explicit :443 changed URL (iteration ${i}): ${explicitPort}`
    );

    const combined = buildUrl({
      host: `${host.toUpperCase()}.:443`,
      path,
      params: [...randomTrackingParams(1, 3), ...ordinary],
      fragment: `section-${i}`
    });
    assert.equal(canonicalizeUrl(combined), canonical, `combined variants changed URL (iteration ${i}): ${combined}`);
  }
});

test('ordinary query parameter order is invariant while ordinary values are significant', () => {
  for (let i = 0; i < 500; i++) {
    const host = randomHostname();
    const path = randomPath();
    const params = randomOrdinaryParams(1, 5);
    const canonical = canonicalizeUrl(buildUrl({ host, path, params }));

    const permuted = shuffle(params);
    assert.equal(
      canonicalizeUrl(buildUrl({ host, path, params: permuted })),
      canonical,
      `permuted ordinary params changed URL (iteration ${i}): ${JSON.stringify(params)}`
    );

    const index = randInt(0, params.length - 1);
    const changed = params.map(([name, value], position) =>
      position === index ? [name, `${value}-changed-${i}`] : [name, value]
    ) as Array<[string, string]>;
    assert.notEqual(
      canonicalizeUrl(buildUrl({ host, path, params: changed })),
      canonical,
      `changed ordinary param value did not change URL (iteration ${i}): ${JSON.stringify(changed)}`
    );
  }
});

test('real resource stable_ids never share a canonical URL hash', () => {
  const stableIdsByHash = new Map<string, Set<string>>();

  for (const { data } of resourceFiles) {
    const canonical = canonicalizeUrl(data.canonical_url);
    const hash = computeCanonicalUrlHash(canonical);
    const ids = stableIdsByHash.get(hash) ?? new Set<string>();
    ids.add(data.stable_id);
    stableIdsByHash.set(hash, ids);
  }

  const collisions = [...stableIdsByHash.entries()]
    .filter(([, ids]) => ids.size > 1)
    .map(([hash, ids]) => ({ hash, stable_ids: [...ids] }));
  assert.deepEqual(collisions, [], `different stable_ids share a canonical URL hash: ${JSON.stringify(collisions)}`);

  const distinctStableIds = new Set(resourceFiles.map(({ data }) => data.stable_id));
  assert.equal(
    stableIdsByHash.size,
    distinctStableIds.size,
    `expected ${distinctStableIds.size} distinct canonical URL hashes, got ${stableIdsByHash.size}`
  );
});

test('resolveIdentity is deterministic and matches stored stable_id for every resource', () => {
  for (const { file, data } of resourceFiles) {
    // Resource files do not carry upstream_id, but stable_id, source_id, and canonical_url
    // are all present, so resolveIdentity's valid-stable_id branch is fully determined.
    const input = {
      stable_id: data.stable_id,
      source_id: data.source_id,
      canonical_url: data.canonical_url
    };

    const first = resolveIdentity(input);
    const second = resolveIdentity(input);
    assert.equal(first.stableId, second.stableId, `resolveIdentity is nondeterministic for ${file}`);
    assert.equal(first.stableId, data.stable_id, `derived stable_id does not match stored stable_id for ${file}`);
    assert.equal(
      first.canonicalUrlHash,
      computeCanonicalUrlHash(canonicalizeUrl(data.canonical_url)),
      `canonical URL hash mismatch for ${file}`
    );
  }
});

test('catalog change history has no dangling stable_id references', () => {
  const active = new Set(snapshot.resources.map((resource) => resource.stable_id));
  const unavailable = new Set(snapshot.unavailable.map((resource) => resource.stable_id));

  const dangling = snapshot.changes.filter(
    (change) => !active.has(change.stable_id) && !unavailable.has(change.stable_id)
  );
  assert.deepEqual(dangling, [], `changes reference unknown stable_ids: ${JSON.stringify(dangling)}`);
});
