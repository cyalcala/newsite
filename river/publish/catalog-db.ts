import { redact, redactToString } from '../shared/redact.ts';

export type CatalogSqlArg = string | number | bigint | Uint8Array | null;

export interface CatalogSqlStatement {
  sql: string;
  args?: CatalogSqlArg[];
}

export interface CatalogQueryResult {
  rows: Array<Record<string, unknown>>;
  rowsAffected: number;
  lastInsertRowid: number | null;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[]; meta?: { changes?: number; last_row_id?: number } }>;
  run(): Promise<{ meta?: { changes?: number; last_row_id?: number } }>;
}

export interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
  batch<T = Record<string, unknown>>(
    statements: D1PreparedStatementLike[]
  ): Promise<Array<{ results?: T[]; meta?: { changes?: number; last_row_id?: number } }>>;
  exec?(sql: string): Promise<unknown>;
}

export interface CatalogDb {
  readonly driver: 'node-sqlite' | 'd1';
  execute(sql: string, args?: CatalogSqlArg[]): Promise<CatalogQueryResult>;
  executeRead(sql: string, args?: CatalogSqlArg[]): Promise<CatalogQueryResult>;
  batch(stmts: CatalogSqlStatement[]): Promise<CatalogQueryResult[]>;
  executeMultiple(sql: string): Promise<void>;
  close(): Promise<void>;
}

export const MAX_D1_BOUND_PARAMS = 100;

function stripSqlLiteralsAndComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/"(?:""|[^"])*"/g, '""');
}

export function assertD1CompatibleStatement(sql: string, args: CatalogSqlArg[] = []): void {
  const stripped = stripSqlLiteralsAndComments(sql).trim();
  if (/^(?:BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(stripped)) {
    throw new Error('Explicit SQL transaction statements are forbidden in D1; use db.batch()');
  }
  if (args.length > MAX_D1_BOUND_PARAMS) {
    throw new Error(`D1 bound parameter limit exceeded: ${args.length} > ${MAX_D1_BOUND_PARAMS}`);
  }
}

function isRowReturningSql(sql: string): boolean {
  const trimmed = stripSqlLiteralsAndComments(sql).trim();
  if (/^(?:SELECT|PRAGMA|EXPLAIN)\b/i.test(trimmed)) return true;
  if (/\bRETURNING\b/i.test(trimmed)) return true;
  if (/^WITH\b/i.test(trimmed) && !/\b(?:INSERT|UPDATE|DELETE|REPLACE)\b/i.test(trimmed)) {
    return true;
  }
  return false;
}

function normalizeRows(rows: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => (r && typeof r === 'object' ? { ...(r as Record<string, unknown>) } : { value: r }));
}

function toPath(url: string): string {
  if (url === ':memory:') return ':memory:';
  if (url.startsWith('file://')) return url.slice('file://'.length);
  if (url.startsWith('file:')) return url.slice('file:'.length);
  return url;
}

function splitSqlStatements(sql: string): string[] {
  const out: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  let beginDepth = 0;

  const upperWordBefore = (buf: string): string => {
    const m = /([A-Za-z_]+)\s*$/.exec(buf);
    return m ? m[1].toUpperCase() : '';
  };

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1] ?? '';

    if (inLineComment) {
      current += ch;
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      current += ch;
      if (ch === '*' && next === '/') {
        current += next;
        i += 1;
        inBlockComment = false;
      }
      continue;
    }
    if (inSingle) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      current += ch;
      if (ch === '"' && next === '"') {
        current += next;
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      current += ch + next;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      current += ch + next;
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      current += ch;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      current += ch;
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i + 1 < sql.length && /[A-Za-z0-9_]/.test(sql[i + 1])) {
        i += 1;
      }
      const word = sql.slice(start, i + 1);
      const upper = word.toUpperCase();
      if (upper === 'BEGIN') {
        beginDepth += 1;
      } else if (upper === 'CASE') {
        beginDepth += 1;
      } else if (upper === 'END' && beginDepth > 0) {
        beginDepth -= 1;
      }
      current += word;
      continue;
    }

    if (ch === ';' && beginDepth === 0) {
      const trimmed = current.trim();
      if (trimmed.length > 0 && upperWordBefore(trimmed) !== 'TRIGGER') {
        out.push(trimmed);
      } else if (trimmed.length > 0) {
        out.push(trimmed);
      }
      current = '';
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail.length > 0) out.push(tail);
  return out;
}

export interface OpenCatalogDbOptions {
  url?: string;
  d1?: D1DatabaseLike;
  extraSecrets?: readonly string[];
}

export async function openCatalogDb(options: OpenCatalogDbOptions = {}): Promise<CatalogDb> {
  const extraSecrets = options.extraSecrets;

  if (options.d1) {
    const d1 = options.d1;
    const bindStmt = (stmt: CatalogSqlStatement): D1PreparedStatementLike => {
      const args = (stmt.args ?? []).map((v) => (v === undefined ? null : v));
      assertD1CompatibleStatement(stmt.sql, args);
      return args.length > 0 ? d1.prepare(stmt.sql).bind(...args) : d1.prepare(stmt.sql);
    };

    const runOne = async (sql: string, args: CatalogSqlArg[] = []): Promise<CatalogQueryResult> => {
      try {
        const prepared = bindStmt({ sql, args });
        if (isRowReturningSql(sql)) {
          const res = await prepared.all();
          return {
            rows: normalizeRows(res.results),
            rowsAffected: Number(res.meta?.changes ?? 0),
            lastInsertRowid: res.meta?.last_row_id !== undefined ? Number(res.meta.last_row_id) : null
          };
        }
        const res = await prepared.run();
        return {
          rows: [],
          rowsAffected: Number(res.meta?.changes ?? 0),
          lastInsertRowid: res.meta?.last_row_id !== undefined ? Number(res.meta.last_row_id) : null
        };
      } catch (err) {
        throw redact(err instanceof Error ? err : new Error(redactToString(err, extraSecrets)), extraSecrets);
      }
    };

    return {
      driver: 'd1',
      execute: runOne,
      executeRead: runOne,
      async batch(stmts: CatalogSqlStatement[]): Promise<CatalogQueryResult[]> {
        if (stmts.length === 0) return [];
        try {
          const prepared = stmts.map(bindStmt);
          const results = await d1.batch(prepared);
          return results.map((r) => ({
            rows: normalizeRows(r.results),
            rowsAffected: Number(r.meta?.changes ?? 0),
            lastInsertRowid: r.meta?.last_row_id !== undefined ? Number(r.meta.last_row_id) : null
          }));
        } catch (err) {
          throw redact(err instanceof Error ? err : new Error(redactToString(err, extraSecrets)), extraSecrets);
        }
      },
      async executeMultiple(sql: string): Promise<void> {
        const statements = splitSqlStatements(sql);
        if (statements.length === 0) return;
        await this.batch(statements.map((s) => ({ sql: s, args: [] })));
      },
      async close(): Promise<void> {}
    };
  }

  const sqliteMod = (await import('node:sqlite')) as {
    DatabaseSync: new (path: string) => {
      exec(sql: string): void;
      prepare(sql: string): {
        all(...params: unknown[]): Array<Record<string, unknown>>;
        run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
      };
      close(): void;
    };
  };

  const dbPath = toPath(options.url ?? ':memory:');
  const rawDb = new sqliteMod.DatabaseSync(dbPath);
  rawDb.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (dbPath !== ':memory:') {
    rawDb.exec('PRAGMA journal_mode = WAL;');
  }

  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  };

  const runSync = (sql: string, args: CatalogSqlArg[] = []): CatalogQueryResult => {
    const norm = args.map((v) => (v === undefined ? null : v));
    assertD1CompatibleStatement(sql, norm);
    try {
      const stmt = rawDb.prepare(sql);
      if (isRowReturningSql(sql)) {
        const rows = normalizeRows(stmt.all(...norm));
        return { rows, rowsAffected: 0, lastInsertRowid: null };
      }
      const res = stmt.run(...norm);
      return {
        rows: [],
        rowsAffected: Number(res.changes),
        lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : null
      };
    } catch (err) {
      throw redact(err instanceof Error ? err : new Error(redactToString(err, extraSecrets)), extraSecrets);
    }
  };

  return {
    driver: 'node-sqlite',
    execute(sql: string, args: CatalogSqlArg[] = []): Promise<CatalogQueryResult> {
      return enqueue(async () => runSync(sql, args));
    },
    executeRead(sql: string, args: CatalogSqlArg[] = []): Promise<CatalogQueryResult> {
      return enqueue(async () => runSync(sql, args));
    },
    batch(stmts: CatalogSqlStatement[]): Promise<CatalogQueryResult[]> {
      return enqueue(async () => {
        if (stmts.length === 0) return [];
        for (const s of stmts) {
          assertD1CompatibleStatement(s.sql, s.args ?? []);
        }
        rawDb.exec('BEGIN IMMEDIATE');
        try {
          const out: CatalogQueryResult[] = [];
          for (const s of stmts) {
            out.push(runSync(s.sql, s.args ?? []));
          }
          rawDb.exec('COMMIT');
          return out;
        } catch (err) {
          try {
            rawDb.exec('ROLLBACK');
          } catch {
            // ignore rollback errors
          }
          throw redact(err instanceof Error ? err : new Error(redactToString(err, extraSecrets)), extraSecrets);
        }
      });
    },
    executeMultiple(sql: string): Promise<void> {
      return enqueue(async () => {
        const statements = splitSqlStatements(sql);
        for (const s of statements) {
          assertD1CompatibleStatement(s, []);
          rawDb.exec(s);
        }
      });
    },
    close(): Promise<void> {
      return enqueue(async () => {
        rawDb.close();
      });
    }
  };
}
