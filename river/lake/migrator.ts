import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LakeDb } from './db.ts';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MIGRATIONS_DIR = path.resolve(THIS_DIR, '..', 'migrations', 'lake');

export interface ExpectedColumnSpec {
  table: string;
  column: string;
  definition: string;
}

const EXPECTED_ADDITIVE_COLUMNS: readonly ExpectedColumnSpec[] = [
  { table: 'lake_fetches', column: 'upstream_body_sha256', definition: 'TEXT' },
  { table: 'lake_fetches', column: 'truncated', definition: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'lake_fetches', column: 'expires_at', definition: 'TEXT' },
  { table: 'lake_candidates', column: 'state_reason', definition: 'TEXT' },
  { table: 'lake_candidates', column: 'first_published_at', definition: 'TEXT' },
  { table: 'lake_publication_intents', column: 'last_error_redacted', definition: 'TEXT' },
  { table: 'lake_publication_intents', column: 'catalog_version', definition: 'INTEGER' }
];

const SAFE_IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export interface MigrateLakeOptions {
  migrationsDir?: string;
  now?: string;
  expectedColumns?: readonly ExpectedColumnSpec[];
}

export interface MigrateLakeResult {
  applied: string[];
  alreadyApplied: string[];
  addedColumns: string[];
  verifiedColumns: number;
}

export async function migrateLake(
  db: LakeDb,
  options: MigrateLakeOptions = {}
): Promise<MigrateLakeResult> {
  const migrationsDir = options.migrationsDir ?? DEFAULT_MIGRATIONS_DIR;
  const nowIso = options.now ?? new Date().toISOString();
  const expectedColumns = options.expectedColumns ?? EXPECTED_ADDITIVE_COLUMNS;

  await db.executeMultiple(
    `CREATE TABLE IF NOT EXISTS lake_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );`
  );

  const existingRes = await db.executeRead('SELECT id FROM lake_migrations ORDER BY id ASC');
  const appliedSet = new Set(existingRes.rows.map((r) => String(r.id)));

  const files = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const applied: string[] = [];
  const alreadyApplied: string[] = [];

  for (const filename of files) {
    if (appliedSet.has(filename)) {
      alreadyApplied.push(filename);
      continue;
    }
    const sqlText = fs.readFileSync(path.join(migrationsDir, filename), 'utf8');
    if (filename === '0002_candidate_observations.sql') {
      // Apply the non-reentrant ALTER statements together with their ledger entry.
      await db.batch([
        ...sqlText.split(';').map((sql) => sql.trim()).filter(Boolean).map((sql) => ({ sql })),
        { sql: 'INSERT INTO lake_migrations (id, applied_at) VALUES (?, ?)', args: [filename, nowIso] }
      ]);
    } else {
      await db.executeMultiple(sqlText);
      await db.execute('INSERT INTO lake_migrations (id, applied_at) VALUES (?, ?)', [filename, nowIso]);
    }
    applied.push(filename);
  }

  // Verify additive columns via PRAGMA table_info without swallow-all try/catch.
  const addedColumns: string[] = [];
  const tableColumnsCache = new Map<string, Set<string>>();
  let verifiedColumns = 0;

  for (const spec of expectedColumns) {
    if (!SAFE_IDENT_RE.test(spec.table) || !SAFE_IDENT_RE.test(spec.column)) {
      throw new Error(`Invalid SQL identifier in column verification: ${spec.table}.${spec.column}`);
    }
    let cols = tableColumnsCache.get(spec.table);
    if (!cols) {
      const info = await db.executeRead(`PRAGMA table_info('${spec.table}')`);
      cols = new Set(info.rows.map((row) => String(row.name)));
      tableColumnsCache.set(spec.table, cols);
    }
    verifiedColumns += 1;
    if (!cols.has(spec.column)) {
      await db.execute(`ALTER TABLE ${spec.table} ADD COLUMN ${spec.column} ${spec.definition}`);
      cols.add(spec.column);
      addedColumns.push(`${spec.table}.${spec.column}`);
    }
  }

  return {
    applied,
    alreadyApplied,
    addedColumns,
    verifiedColumns
  };
}
