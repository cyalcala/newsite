import { createClient } from '@libsql/client';
import { redact, redactToString } from '../shared/redact.ts';

export type SqlArg = string | number | bigint | Uint8Array | null;
export type SqlArgs = SqlArg[] | Record<string, SqlArg>;

export interface SqlStatement {
  sql: string;
  args?: SqlArgs;
}

export interface QueryResult {
  rows: Array<Record<string, unknown>>;
  columns: string[];
  rowsAffected: number;
  lastInsertRowid: bigint | undefined;
}

export interface LakeTx {
  execute(sql: string, args?: SqlArgs): Promise<QueryResult>;
}

export interface LakeDb {
  readonly driver: 'libsql' | 'node-sqlite';
  execute(sql: string, args?: SqlArgs): Promise<QueryResult>;
  executeRead(sql: string, args?: SqlArgs): Promise<QueryResult>;
  batch(stmts: SqlStatement[], mode?: 'write' | 'read'): Promise<QueryResult[]>;
  transaction<T>(fn: (tx: LakeTx) => Promise<T>): Promise<T>;
  executeMultiple(sql: string): Promise<void>;
  close(): Promise<void>;
}

export interface LibsqlLikeTransaction {
  execute(stmt: string | { sql: string; args?: SqlArgs }): Promise<{
    rows: Array<Record<string, unknown>>;
    columns?: string[];
    rowsAffected: number;
    lastInsertRowid?: bigint;
  }>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(): void;
}

export interface LibsqlLikeClient {
  execute(stmt: string | { sql: string; args?: SqlArgs }): Promise<{
    rows: Array<Record<string, unknown>>;
    columns?: string[];
    rowsAffected: number;
    lastInsertRowid?: bigint;
  }>;
  batch(
    stmts: Array<string | { sql: string; args?: SqlArgs }>,
    mode?: 'write' | 'read' | 'deferred'
  ): Promise<
    Array<{
      rows: Array<Record<string, unknown>>;
      columns?: string[];
      rowsAffected: number;
      lastInsertRowid?: bigint;
    }>
  >;
  transaction(mode?: 'write' | 'read' | 'deferred'): Promise<LibsqlLikeTransaction>;
  executeMultiple(sql: string): Promise<void>;
  close(): void;
}

export interface OpenLakeDbOptions {
  url?: string;
  authToken?: string | null;
  driver?: 'libsql' | 'node-sqlite';
  maxReadRetries?: number;
  retryDelayMs?: number;
  client?: LibsqlLikeClient;
  logger?: (level: 'warn' | 'error', message: string) => void;
}

const TRANSIENT_ERROR_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'EAI_AGAIN',
  'ENOTFOUND',
  'EPIPE',
  'SQLITE_BUSY',
  'SQLITE_LOCKED',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
  'HTTP_429',
  'HTTP_502',
  'HTTP_503',
  'HTTP_504'
]);

const TRANSIENT_HTTP_STATUSES = new Set([429, 502, 503, 504]);
const TRANSIENT_ERROR_NAMES = new Set(['TimeoutError', 'AbortError']);

export function isTransientError(err: unknown, depth = 0): boolean {
  if (!err || typeof err !== 'object' || depth > 4) return false;
  const record = err as Record<string, unknown>;

  if (typeof record.code === 'string' && TRANSIENT_ERROR_CODES.has(record.code.toUpperCase())) {
    return true;
  }
  const status =
    typeof record.status === 'number'
      ? record.status
      : typeof record.statusCode === 'number'
        ? record.statusCode
        : null;
  if (status !== null && TRANSIENT_HTTP_STATUSES.has(status)) {
    return true;
  }
  if (typeof record.name === 'string' && TRANSIENT_ERROR_NAMES.has(record.name)) {
    return true;
  }
  if (record.cause !== undefined && isTransientError(record.cause, depth + 1)) {
    return true;
  }
  return false;
}

function stripSqlLiteralsAndComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/"(?:""|[^"])*"/g, '""');
}

export function isReadOnlySql(sql: string): boolean {
  const trimmed = stripSqlLiteralsAndComments(sql).trim();
  if (/^(?:SELECT|EXPLAIN)\b/i.test(trimmed)) {
    return true;
  }
  if (/^PRAGMA\b/i.test(trimmed) && !trimmed.includes('=')) {
    return true;
  }
  if (/^WITH\b/i.test(trimmed) && !/\b(?:INSERT|UPDATE|DELETE|REPLACE)\b/i.test(trimmed)) {
    return true;
  }
  return false;
}

function normalizeRows(rows: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    if (row && typeof row === 'object') {
      return { ...(row as Record<string, unknown>) };
    }
    return { value: row };
  });
}

function normalizeArgs(args?: SqlArgs): SqlArgs | undefined {
  if (args === undefined) return undefined;
  if (Array.isArray(args)) {
    return args.map((v) => (v === undefined ? null : v));
  }
  const out: Record<string, SqlArg> = {};
  for (const [k, v] of Object.entries(args)) {
    out[k] = v === undefined ? null : v;
  }
  return out;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toSafeRedactedError(err: unknown, extraSecrets?: readonly string[]): Error {
  return redact(
    err instanceof Error ? err : new Error(redactToString(err, extraSecrets)),
    extraSecrets
  );
}

function toLibsqlFilePath(url: string): string {
  if (url === ':memory:') return ':memory:';
  if (url.startsWith('file://')) return url.slice('file://'.length);
  if (url.startsWith('file:')) return url.slice('file:'.length);
  return url;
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

interface DatabaseSyncStatement {
  all(...params: unknown[]): Array<Record<string, unknown>>;
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}

interface DatabaseSyncInstance {
  exec(sql: string): void;
  prepare(sql: string): DatabaseSyncStatement;
  close(): void;
}

export async function openLakeDb(options: OpenLakeDbOptions = {}): Promise<LakeDb> {
  const driver = options.driver ?? 'libsql';
  const maxReadRetries = options.maxReadRetries ?? 3;
  const retryDelayMs = options.retryDelayMs ?? 25;
  const extraSecrets = options.authToken ? [options.authToken] : undefined;

  const log = (level: 'warn' | 'error', msg: string): void => {
    if (options.logger) {
      options.logger(level, redactToString(msg, extraSecrets));
    }
  };

  if (driver === 'node-sqlite') {
    const sqliteMod = (await import('node:sqlite')) as {
      DatabaseSync: new (path: string) => DatabaseSyncInstance;
    };
    const dbPath = toLibsqlFilePath(options.url ?? ':memory:');
    const rawDb = new sqliteMod.DatabaseSync(dbPath);
    rawDb.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    if (dbPath !== ':memory:') {
      rawDb.exec('PRAGMA journal_mode = WAL;');
    }

    let txQueue: Promise<unknown> = Promise.resolve();

    const enqueueOp = <T>(fn: () => Promise<T>): Promise<T> => {
      const next = txQueue.then(fn, fn);
      txQueue = next.then(
        () => undefined,
        () => undefined
      );
      return next;
    };

    const runSync = (sql: string, args?: SqlArgs): QueryResult => {
      try {
        const stmt = rawDb.prepare(sql);
        const norm = normalizeArgs(args);
        const paramList = Array.isArray(norm) ? norm : norm ? [norm] : [];

        if (isRowReturningSql(sql)) {
          const rows = normalizeRows(stmt.all(...paramList));
          const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
          return {
            rows,
            columns,
            rowsAffected: 0,
            lastInsertRowid: undefined
          };
        }

        const info = stmt.run(...paramList);
        return {
          rows: [],
          columns: [],
          rowsAffected: Number(info.changes),
          lastInsertRowid: BigInt(info.lastInsertRowid)
        };
      } catch (err) {
        const safeErr = toSafeRedactedError(err, extraSecrets);
        log('error', safeErr.message);
        throw safeErr;
      }
    };

    const executeRead = async (sql: string, args?: SqlArgs): Promise<QueryResult> => {
      if (!isReadOnlySql(sql)) {
        throw new Error('executeRead only accepts read-only SELECT/PRAGMA queries');
      }
      return enqueueOp(async () => {
        let attempt = 0;
        while (true) {
          try {
            return runSync(sql, args);
          } catch (err) {
            if (attempt < maxReadRetries && isTransientError(err)) {
              attempt += 1;
              log('warn', `Retrying transient read failure (attempt ${attempt})`);
              await sleep(retryDelayMs * 2 ** (attempt - 1));
              continue;
            }
            throw toSafeRedactedError(err, extraSecrets);
          }
        }
      });
    };

    const execute = async (sql: string, args?: SqlArgs): Promise<QueryResult> => {
      if (isReadOnlySql(sql)) {
        return executeRead(sql, args);
      }
      return enqueueOp(async () => runSync(sql, args));
    };

    const transaction = <T>(fn: (tx: LakeTx) => Promise<T>): Promise<T> => {
      return enqueueOp(async () => {
        let began = false;
        try {
          rawDb.exec('BEGIN IMMEDIATE');
          began = true;
          const tx: LakeTx = {
            execute: async (sql: string, args?: SqlArgs) => runSync(sql, args)
          };
          const out = await fn(tx);
          rawDb.exec('COMMIT');
          return out;
        } catch (err) {
          if (began) {
            try {
              rawDb.exec('ROLLBACK');
            } catch {
              // ignore rollback error when already rolled back
            }
          }
          throw toSafeRedactedError(err, extraSecrets);
        }
      });
    };

    const batch = async (
      stmts: SqlStatement[],
      mode: 'write' | 'read' = 'write'
    ): Promise<QueryResult[]> => {
      if (mode === 'read') {
        for (const s of stmts) {
          if (!isReadOnlySql(s.sql)) {
            throw new Error('executeRead only accepts read-only SELECT/PRAGMA queries');
          }
        }
        return enqueueOp(async () => {
          const results: QueryResult[] = [];
          for (const s of stmts) {
            let attempt = 0;
            while (true) {
              try {
                results.push(runSync(s.sql, s.args));
                break;
              } catch (err) {
                if (attempt < maxReadRetries && isTransientError(err)) {
                  attempt += 1;
                  log('warn', `Retrying transient read failure (attempt ${attempt})`);
                  await sleep(retryDelayMs * 2 ** (attempt - 1));
                  continue;
                }
                throw toSafeRedactedError(err, extraSecrets);
              }
            }
          }
          return results;
        });
      }
      return transaction(async (tx) => {
        const results: QueryResult[] = [];
        for (const s of stmts) {
          results.push(await tx.execute(s.sql, s.args));
        }
        return results;
      });
    };

    const executeMultiple = async (sql: string): Promise<void> => {
      return enqueueOp(async () => {
        try {
          rawDb.exec(sql);
        } catch (err) {
          const safeErr = toSafeRedactedError(err, extraSecrets);
          log('error', safeErr.message);
          throw safeErr;
        }
      });
    };

    const close = async (): Promise<void> => {
      await enqueueOp(async () => {
        rawDb.close();
      });
    };

    return {
      driver: 'node-sqlite',
      execute,
      executeRead,
      batch,
      transaction,
      executeMultiple,
      close
    };
  }

  // @libsql/client driver
  let client: LibsqlLikeClient;
  if (options.client) {
    client = options.client;
  } else {
    if (!options.url) {
      throw new Error('LakeDb requires url when driver is libsql');
    }
    client = createClient({
      url: options.url,
      authToken: options.authToken ?? undefined
    }) as unknown as LibsqlLikeClient;
  }

  if (!options.client && options.url && options.url.startsWith('file:')) {
    await client.executeMultiple('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  }

  let libsqlTxQueue: Promise<unknown> = Promise.resolve();

  const execRaw = async (sql: string, args?: SqlArgs): Promise<QueryResult> => {
    try {
      const norm = normalizeArgs(args);
      const res = await client.execute(norm ? { sql, args: norm } : sql);
      return {
        rows: normalizeRows(res.rows),
        columns: Array.isArray(res.columns) ? [...res.columns] : [],
        rowsAffected: Number(res.rowsAffected ?? 0),
        lastInsertRowid: res.lastInsertRowid !== undefined ? BigInt(res.lastInsertRowid) : undefined
      };
    } catch (err) {
      const safeErr = toSafeRedactedError(err, extraSecrets);
      log('error', safeErr.message);
      throw safeErr;
    }
  };

  const executeRead = async (sql: string, args?: SqlArgs): Promise<QueryResult> => {
    if (!isReadOnlySql(sql)) {
      throw new Error('executeRead only accepts read-only SELECT/PRAGMA queries');
    }
    let attempt = 0;
    while (true) {
      try {
        return await execRaw(sql, args);
      } catch (err) {
        if (attempt < maxReadRetries && isTransientError(err)) {
          attempt += 1;
          log('warn', `Retrying transient read failure (attempt ${attempt})`);
          await sleep(retryDelayMs * 2 ** (attempt - 1));
          continue;
        }
        throw toSafeRedactedError(err, extraSecrets);
      }
    }
  };

  const execute = async (sql: string, args?: SqlArgs): Promise<QueryResult> => {
    if (isReadOnlySql(sql)) {
      return executeRead(sql, args);
    }
    return execRaw(sql, args);
  };

  const batch = async (
    stmts: SqlStatement[],
    mode: 'write' | 'read' = 'write'
  ): Promise<QueryResult[]> => {
    if (mode === 'read') {
      let attempt = 0;
      while (true) {
        try {
          const mapped = stmts.map((s) => {
            const norm = normalizeArgs(s.args);
            return norm ? { sql: s.sql, args: norm } : s.sql;
          });
          const results = await client.batch(mapped, 'read');
          return results.map((res) => ({
            rows: normalizeRows(res.rows),
            columns: Array.isArray(res.columns) ? [...res.columns] : [],
            rowsAffected: Number(res.rowsAffected ?? 0),
            lastInsertRowid:
              res.lastInsertRowid !== undefined ? BigInt(res.lastInsertRowid) : undefined
          }));
        } catch (err) {
          if (attempt < maxReadRetries && isTransientError(err)) {
            attempt += 1;
            await sleep(retryDelayMs * 2 ** (attempt - 1));
            continue;
          }
          throw toSafeRedactedError(err, extraSecrets);
        }
      }
    }

    // Write batches NEVER retry automatically on ambiguous errors.
    try {
      const mapped = stmts.map((s) => {
        const norm = normalizeArgs(s.args);
        return norm ? { sql: s.sql, args: norm } : s.sql;
      });
      const results = await client.batch(mapped, 'write');
      return results.map((res) => ({
        rows: normalizeRows(res.rows),
        columns: Array.isArray(res.columns) ? [...res.columns] : [],
        rowsAffected: Number(res.rowsAffected ?? 0),
        lastInsertRowid:
          res.lastInsertRowid !== undefined ? BigInt(res.lastInsertRowid) : undefined
      }));
    } catch (err) {
      const safeErr = toSafeRedactedError(err, extraSecrets);
      log('error', safeErr.message);
      throw safeErr;
    }
  };

  const transaction = <T>(fn: (tx: LakeTx) => Promise<T>): Promise<T> => {
    const runTx = async (): Promise<T> => {
      const rawTx = await client.transaction('write').catch((err) => {
        throw toSafeRedactedError(err, extraSecrets);
      });
      try {
        const tx: LakeTx = {
          execute: async (sql: string, args?: SqlArgs) => {
            const norm = normalizeArgs(args);
            const res = await rawTx.execute(norm ? { sql, args: norm } : sql);
            return {
              rows: normalizeRows(res.rows),
              columns: Array.isArray(res.columns) ? [...res.columns] : [],
              rowsAffected: Number(res.rowsAffected ?? 0),
              lastInsertRowid:
                res.lastInsertRowid !== undefined ? BigInt(res.lastInsertRowid) : undefined
            };
          }
        };
        const out = await fn(tx);
        await rawTx.commit();
        return out;
      } catch (err) {
        try {
          await rawTx.rollback();
        } catch {
          // ignore rollback failure
        }
        const safeErr = toSafeRedactedError(err, extraSecrets);
        log('error', safeErr.message);
        throw safeErr;
      } finally {
        try {
          rawTx.close();
        } catch {
          // ignore close failure
        }
      }
    };

    const next = libsqlTxQueue.then(runTx, runTx);
    libsqlTxQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  };

  const executeMultiple = async (sql: string): Promise<void> => {
    try {
      await client.executeMultiple(sql);
    } catch (err) {
      const safeErr = toSafeRedactedError(err, extraSecrets);
      log('error', safeErr.message);
      throw safeErr;
    }
  };

  const close = async (): Promise<void> => {
    client.close();
  };

  return {
    driver: 'libsql',
    execute,
    executeRead,
    batch,
    transaction,
    executeMultiple,
    close
  };
}
