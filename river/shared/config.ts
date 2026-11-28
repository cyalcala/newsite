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

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isInteger(n) && n > 0 ? n : fallback;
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
    fetchMaxBytes:
      overrides.fetchMaxBytes ?? parsePositiveInt(process.env.RIVER_FETCH_MAX_BYTES, 65536),
    fetchTtlDays:
      overrides.fetchTtlDays ?? parsePositiveInt(process.env.RIVER_FETCH_TTL_DAYS, 30),
    leaseTtlSeconds:
      overrides.leaseTtlSeconds ?? parsePositiveInt(process.env.RIVER_LEASE_TTL_SECONDS, 300),
    replayBatchSize:
      overrides.replayBatchSize ?? parsePositiveInt(process.env.RIVER_REPLAY_BATCH_SIZE, 100)
  };
}
