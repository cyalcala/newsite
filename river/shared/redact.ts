const SENSITIVE_KEY_RE =
  /^(?:authorization|auth[_-]?token|token|password|passwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|cookie|set-cookie)$/i;

const URL_CREDENTIALS_RE =
  /\b(libsql|https?|wss?|postgres(?:ql)?):\/\/([^:/\s@]+(?::[^@/\s]*)?|:[^@/\s]+)@/gi;
const BEARER_RE = /\b(Bearer)\s+\S+/gi;
const BASIC_RE = /\b(Basic)\s+\S+/gi;
const GITHUB_TOKEN_RE = /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{8,}|\bgithub_pat_[A-Za-z0-9_]{10,}/g;
const QUERY_PARAM_SECRET_RE =
  /((?:[?&]|%3[fF]|%26)(?:authToken|auth[_-]?token|token|password|passwd|secret|key|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key)(?:=|%3[dD]))((?:(?!%26|%23)[^&#\s"'`])+)/gi;
const KV_SECRET_RE =
  /\b(authToken|auth[_-]?token|token|password|passwd|secret|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key)\s*([:=])\s*(['"]?)(?!\[REDACTED(?:_[A-Z0-9_]+)?\])([^'",;\s)}\]]+)\3/gi;
const AUTH_HEADER_LINE_RE =
  /\b(Authorization\s*:[ \t]*)(?![ \t]*(?:Bearer|Basic)\b)([^\r\n]+)/gi;

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getEnvSecrets(extraSecrets?: readonly string[]): string[] {
  const candidates: string[] = [];
  const envKeys = ['GITHUB_TOKEN', 'TURSO_AUTH_TOKEN', 'RIVER_LAKE_AUTH_TOKEN'];
  for (const k of envKeys) {
    const val = process.env[k];
    if (typeof val === 'string' && val.length > 0) {
      candidates.push(val);
    }
  }
  if (extraSecrets) {
    for (const s of extraSecrets) {
      if (typeof s === 'string' && s.length > 0) {
        candidates.push(s);
      }
    }
  }
  // Longest first so partial overlaps do not leave suffix fragments.
  return [...new Set(candidates)].sort((a, b) => b.length - a.length);
}

export function redactString(input: string, extraSecrets?: readonly string[]): string {
  let out = input;

  for (const secret of getEnvSecrets(extraSecrets)) {
    out = out.replace(new RegExp(escapeRegExp(secret), 'g'), '[REDACTED]');
  }

  out = out.replace(URL_CREDENTIALS_RE, (_m, scheme: string, creds: string) =>
    creds.includes(':') ? `${scheme}://[REDACTED]:[REDACTED]@` : `${scheme}://[REDACTED]@`
  );
  out = out.replace(GITHUB_TOKEN_RE, '[REDACTED_GITHUB_TOKEN]');
  out = out.replace(BEARER_RE, '$1 [REDACTED]');
  out = out.replace(BASIC_RE, '$1 [REDACTED]');
  out = out.replace(AUTH_HEADER_LINE_RE, '$1[REDACTED]');
  out = out.replace(QUERY_PARAM_SECRET_RE, '$1[REDACTED]');
  out = out.replace(KV_SECRET_RE, (_m, k: string, sep: string, quote: string) => {
    return `${k}${sep}${quote}[REDACTED]${quote}`;
  });

  return out;
}

function redactInternal(
  value: unknown,
  extraSecrets: readonly string[] | undefined,
  seenNormal: WeakMap<object, unknown>,
  seenSensitive: WeakMap<object, unknown>,
  inSensitivePath: boolean
): unknown {
  if (value === null || value === undefined) return value;
  if (inSensitivePath && typeof value !== 'object') {
    return '[REDACTED]';
  }
  if (typeof value === 'string') return redactString(value, extraSecrets);
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return value;
  }
  if (typeof value === 'symbol') {
    return redactString(String(value), extraSecrets);
  }
  if (typeof value !== 'object') {
    return redactString(String(value), extraSecrets);
  }

  const seen = inSensitivePath ? seenSensitive : seenNormal;
  if (seen.has(value)) {
    return seen.get(value);
  }

  if (value instanceof Date) {
    return inSensitivePath ? '[REDACTED]' : new Date(value.getTime());
  }

  if (value instanceof AggregateError) {
    const redactedAgg = new AggregateError([], redactString(value.message, extraSecrets));
    seen.set(value, redactedAgg);
    redactedAgg.name = redactString(value.name || 'AggregateError', extraSecrets);
    if (typeof value.stack === 'string') {
      redactedAgg.stack = redactString(value.stack, extraSecrets);
    }
    const errRecord = value as unknown as Record<string, unknown>;
    const outRecord = redactedAgg as unknown as Record<string, unknown>;
    if (errRecord.cause !== undefined) {
      outRecord.cause = redactInternal(
        errRecord.cause,
        extraSecrets,
        seenNormal,
        seenSensitive,
        inSensitivePath
      );
    }
    redactedAgg.errors = redactInternal(
      value.errors,
      extraSecrets,
      seenNormal,
      seenSensitive,
      inSensitivePath
    ) as unknown[];
    for (const key of Object.keys(errRecord)) {
      if (key === 'name' || key === 'message' || key === 'stack' || key === 'cause' || key === 'errors') {
        continue;
      }
      const nextSensitive = inSensitivePath || SENSITIVE_KEY_RE.test(key);
      const val = errRecord[key];
      if (nextSensitive && (val === null || val === undefined)) {
        outRecord[key] = val;
      } else if (nextSensitive && typeof val !== 'object') {
        outRecord[key] = '[REDACTED]';
      } else {
        outRecord[key] = redactInternal(val, extraSecrets, seenNormal, seenSensitive, nextSensitive);
      }
    }
    return redactedAgg;
  }

  if (value instanceof Error) {
    const redactedErr = new Error(redactString(value.message, extraSecrets));
    seen.set(value, redactedErr);
    redactedErr.name = redactString(value.name || 'Error', extraSecrets);
    if (typeof value.stack === 'string') {
      redactedErr.stack = redactString(value.stack, extraSecrets);
    }
    const errRecord = value as unknown as Record<string, unknown>;
    const outRecord = redactedErr as unknown as Record<string, unknown>;
    if (errRecord.cause !== undefined) {
      outRecord.cause = redactInternal(
        errRecord.cause,
        extraSecrets,
        seenNormal,
        seenSensitive,
        inSensitivePath
      );
    }
    for (const key of Object.keys(errRecord)) {
      if (key === 'name' || key === 'message' || key === 'stack' || key === 'cause') continue;
      const nextSensitive = inSensitivePath || SENSITIVE_KEY_RE.test(key);
      const val = errRecord[key];
      if (nextSensitive && (val === null || val === undefined)) {
        outRecord[key] = val;
      } else if (nextSensitive && typeof val !== 'object') {
        outRecord[key] = '[REDACTED]';
      } else {
        outRecord[key] = redactInternal(val, extraSecrets, seenNormal, seenSensitive, nextSensitive);
      }
    }
    return redactedErr;
  }

  if (Array.isArray(value)) {
    const out: unknown[] = [];
    seen.set(value, out);
    for (const item of value) {
      out.push(redactInternal(item, extraSecrets, seenNormal, seenSensitive, inSensitivePath));
    }
    return out;
  }

  const out: Record<string, unknown> = {};
  seen.set(value, out);
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const nextSensitive = inSensitivePath || SENSITIVE_KEY_RE.test(k);
    if (nextSensitive) {
      if (v === null || v === undefined) {
        out[k] = v;
      } else if (typeof v === 'object') {
        out[k] = redactInternal(v, extraSecrets, seenNormal, seenSensitive, true);
      } else {
        out[k] = '[REDACTED]';
      }
    } else {
      out[k] = redactInternal(v, extraSecrets, seenNormal, seenSensitive, false);
    }
  }
  return out;
}

export function redact<T>(input: T, extraSecrets?: readonly string[]): T {
  const seenNormal = new WeakMap<object, unknown>();
  const seenSensitive = new WeakMap<object, unknown>();
  return redactInternal(input, extraSecrets, seenNormal, seenSensitive, false) as T;
}

export function redactToString(input: unknown, extraSecrets?: readonly string[]): string {
  const cleaned = redact(input, extraSecrets);
  if (typeof cleaned === 'string') return cleaned;
  if (cleaned instanceof Error) {
    return `${cleaned.name}: ${cleaned.message}`;
  }
  try {
    return JSON.stringify(cleaned);
  } catch {
    return redactString(String(input), extraSecrets);
  }
}
