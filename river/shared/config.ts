import path from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT_DIR = path.resolve(THIS_DIR, '..', '..');

export interface RiverConfig {
  rootDir: string;
  contentDir: string;
  schemasDir: string;
  lakeUrl: string | null;
  lakeAuthToken: string | null;
  githubToken: string | null;
  githubApiBaseUrl: string;
  policyVersion: string;
  fetchMaxBytes: number;
  fetchTtlDays: number;
  leaseTtlSeconds: number;
  replayBatchSize: number;
}

export interface RiverConfigOverrides {
  rootDir?: string;
  contentDir?: string;
  schemasDir?: string;
  lakeUrl?: string | null;
  lakeAuthToken?: string | null;
  githubToken?: string | null;
  githubApiBaseUrl?: string;
  policyVersion?: string;
  fetchMaxBytes?: number;
  fetchTtlDays?: number;
  leaseTtlSeconds?: number;
  replayBatchSize?: number;
}

interface RiverConfigBound {
  readonly env: string;
  readonly min: number;
  readonly max: number;
  readonly default: number;
}

const RIVER_CONFIG_BOUNDS_BASE: Record<string, RiverConfigBound> = {
  fetchMaxBytes: {
    env: 'RIVER_FETCH_MAX_BYTES',
    min: 1024,
    max: 1048576,
    default: 65536
  },
  fetchTtlDays: {
    env: 'RIVER_FETCH_TTL_DAYS',
    min: 1,
    max: 365,
    default: 30
  },
  leaseTtlSeconds: {
    env: 'RIVER_LEASE_TTL_SECONDS',
    min: 30,
    max: 3600,
    default: 300
  },
  replayBatchSize: {
    env: 'RIVER_REPLAY_BATCH_SIZE',
    min: 1,
    max: 1000,
    default: 100
  }
};

for (const bound of Object.values(RIVER_CONFIG_BOUNDS_BASE)) {
  Object.freeze(bound);
}

export const RIVER_CONFIG_BOUNDS: Readonly<Record<string, RiverConfigBound>> = Object.freeze(
  Object.assign({}, RIVER_CONFIG_BOUNDS_BASE, {
    RIVER_FETCH_MAX_BYTES: RIVER_CONFIG_BOUNDS_BASE.fetchMaxBytes,
    RIVER_FETCH_TTL_DAYS: RIVER_CONFIG_BOUNDS_BASE.fetchTtlDays,
    RIVER_LEASE_TTL_SECONDS: RIVER_CONFIG_BOUNDS_BASE.leaseTtlSeconds,
    RIVER_REPLAY_BATCH_SIZE: RIVER_CONFIG_BOUNDS_BASE.replayBatchSize
  })
);

function invalidConfig(name: string, bound: RiverConfigBound): Error {
  return new Error(
    `Invalid River config: ${name} must be an integer in ${bound.min}..${bound.max}`
  );
}

function parseBoundedInt(
  name: string,
  raw: string | undefined,
  bound: RiverConfigBound
): number {
  if (raw === undefined || raw === '') return bound.default;
  if (!/^[0-9]+$/.test(raw)) throw invalidConfig(name, bound);
  const n = Number(raw);
  if (!Number.isInteger(n) || n < bound.min || n > bound.max) {
    throw invalidConfig(name, bound);
  }
  return n;
}

function resolveBoundedInt(
  field: string,
  override: number | undefined
): number {
  const bound = RIVER_CONFIG_BOUNDS_BASE[field];
  if (override !== undefined) {
    if (!Number.isInteger(override) || override < bound.min || override > bound.max) {
      throw invalidConfig(field, bound);
    }
    return override;
  }
  return parseBoundedInt(bound.env, process.env[bound.env], bound);
}

export function getRiverConfig(overrides: RiverConfigOverrides = {}): RiverConfig {
  const rootDir = overrides.rootDir ?? process.env.RIVER_ROOT_DIR ?? DEFAULT_ROOT_DIR;
  const contentDir =
    overrides.contentDir ??
    process.env.RIVER_CONTENT_DIR ??
    path.join(rootDir, 'content', 'freebies');
  const schemasDir =
    overrides.schemasDir ??
    process.env.RIVER_SCHEMAS_DIR ??
    path.join(rootDir, 'docs', 'freebies', 'schemas');

  const lakeUrl =
    overrides.lakeUrl !== undefined
      ? overrides.lakeUrl
      : process.env.RIVER_LAKE_URL ?? process.env.TURSO_DATABASE_URL ?? null;

  const lakeAuthToken =
    overrides.lakeAuthToken !== undefined
      ? overrides.lakeAuthToken
      : process.env.RIVER_LAKE_AUTH_TOKEN ?? process.env.TURSO_AUTH_TOKEN ?? null;

  const githubToken =
    overrides.githubToken !== undefined
      ? overrides.githubToken
      : process.env.GITHUB_TOKEN ?? null;

  return {
    rootDir,
    contentDir,
    schemasDir,
    lakeUrl: lakeUrl && lakeUrl.trim() !== '' ? lakeUrl.trim() : null,
    lakeAuthToken: lakeAuthToken && lakeAuthToken.trim() !== '' ? lakeAuthToken.trim() : null,
    githubToken: githubToken && githubToken.trim() !== '' ? githubToken.trim() : null,
    githubApiBaseUrl:
      overrides.githubApiBaseUrl ??
      process.env.RIVER_GITHUB_API_URL ??
      'https://api.github.com',
    policyVersion: overrides.policyVersion ?? process.env.RIVER_POLICY_VERSION ?? 'policy_v1',
    fetchMaxBytes: resolveBoundedInt('fetchMaxBytes', overrides.fetchMaxBytes),
    fetchTtlDays: resolveBoundedInt('fetchTtlDays', overrides.fetchTtlDays),
    leaseTtlSeconds: resolveBoundedInt('leaseTtlSeconds', overrides.leaseTtlSeconds),
    replayBatchSize: resolveBoundedInt('replayBatchSize', overrides.replayBatchSize)
  };
}
