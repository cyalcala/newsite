import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CatalogDb } from './catalog-db.ts';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CATALOG_MIGRATIONS_DIR = path.resolve(THIS_DIR, '..', 'migrations', 'catalog');

export interface CatalogMigrationResult {
  applied: string[];
  skipped: string[];
}

export async function migrateCatalogDb(
  db: CatalogDb,
  migrationsDir: string = DEFAULT_CATALOG_MIGRATIONS_DIR,
  nowIso: string = new Date().toISOString()
): Promise<CatalogMigrationResult> {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Catalog migrations directory does not exist: ${migrationsDir}`);
  }

  await db.execute(
    `CREATE TABLE IF NOT EXISTS catalog_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )`
  );

  const existing = await db.executeRead('SELECT id FROM catalog_migrations ORDER BY id ASC');
  const appliedSet = new Set(existing.rows.map((r) => String(r.id)));

  const files = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    if (appliedSet.has(file)) {
      skipped.push(file);
      continue;
    }
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await db.executeMultiple(sql);
    await db.execute(
      'INSERT OR IGNORE INTO catalog_migrations (id, applied_at) VALUES (?, ?)',
      [file, nowIso]
    );
    applied.push(file);
  }

  return { applied, skipped };
}
