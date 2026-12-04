import dns from 'node:dns/promises';
import { createRequire } from 'node:module';
import { redact, redactToString } from '../shared/redact.ts';

const require = createRequire(import.meta.url);
const eligibility = require('../shared/eligibility.cjs') as {
  isSafePublicHttpsUrl: (rawUrl: string) => boolean;
};

export const isSafePublicHttpsUrl = eligibility.isSafePublicHttpsUrl;

export interface ResolvedAddress {
  address: string;
  family: number;
}

export type LookupFn = (hostname: string) => Promise<ResolvedAddress[]>;

export class SsrfBlockedError extends Error {
  readonly code: string;

  constructor(message: string, code: string = 'SSRF_BLOCKED') {
    super(redactToString(message));
    this.name = 'SsrfBlockedError';
    this.code = code;
  }
}

function expandIpv6(rawIp: string): number[] | null {
  let addr = rawIp.trim().toLowerCase();
  if (addr.startsWith('[') && addr.endsWith(']')) {
    addr = addr.slice(1, -1);
  }
  if (!addr || addr.includes('%')) return null;

  const lastColon = addr.lastIndexOf(':');
  if (lastColon !== -1 && addr.slice(lastColon + 1).includes('.')) {
    const v4Parts = addr.slice(lastColon + 1).split('.');
    if (v4Parts.length !== 4) return null;
    let v4 = 0;
    for (const p of v4Parts) {
      if (!/^(?:0|[1-9][0-9]{0,2})$/.test(p)) return null;
      const n = Number(p);
      if (!Number.isInteger(n) || n < 0 || n > 255) return null;
      v4 = ((v4 << 8) | n) >>> 0;
    }
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    addr = `${addr.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = addr.split('::');
  if (halves.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const out: number[] = [];
    for (const part of side.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      out.push(Number.parseInt(part, 16));
    }
    return out;
  };

  const left = parseSide(halves[0]);
  if (!left) return null;
  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }
  const right = parseSide(halves[1]);
  if (!right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isExtraBlockedIpv6(rawIp: string): boolean {
  const groups = expandIpv6(rawIp);
  if (!groups) return true;
  // fec0::/10 (deprecated site-local)
  if ((groups[0] & 0xffc0) === 0xfec0) return true;
  // 100::/64 (RFC 6666 discard-only)
  if (groups[0] === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return true;
  // 2001:2::/48 (RFC 5180 benchmarking)
  if (groups[0] === 0x2001 && groups[1] === 0x0002 && groups[2] === 0) return true;
  return false;
}

export function isIpAddressBlocked(ip: string): boolean {
  if (typeof ip !== 'string' || ip.trim() === '') return true;
  const trimmed = ip.trim();
  if (trimmed.includes('%')) return true; // Reject scoped link-local/interface zone IDs

  if (trimmed.includes(':')) {
    const bare =
      trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
    if (isExtraBlockedIpv6(bare)) return true;
    return !isSafePublicHttpsUrl(`https://[${bare}]/`);
  }

  return !isSafePublicHttpsUrl(`https://${trimmed}/`);
}

function isIpLiteralHostname(hostname: string): boolean {
  if (hostname.startsWith('[') && hostname.endsWith(']')) return true;
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname);
}

const defaultLookup: LookupFn = async (hostname: string) => {
  const results = await dns.lookup(hostname, { all: true, verbatim: true });
  return results.map((r) => ({ address: r.address, family: r.family }));
};

export async function assertResolvedIpsPublic(
  hostname: string,
  lookupFn: LookupFn = defaultLookup
): Promise<ResolvedAddress[]> {
  const normalized = hostname.toLowerCase().replace(/\.$/, '');
  if (!normalized) {
    throw new SsrfBlockedError('Empty hostname rejected', 'SSRF_EMPTY_HOST');
  }

  if (isIpLiteralHostname(normalized)) {
    if (isIpAddressBlocked(normalized)) {
      throw new SsrfBlockedError(`Blocked IP literal: ${normalized}`, 'SSRF_BLOCKED_IP');
    }
    return [{ address: normalized.replace(/^\[|\]$/g, ''), family: normalized.includes(':') ? 6 : 4 }];
  }

  let resolved: ResolvedAddress[];
  try {
    resolved = await lookupFn(normalized);
  } catch (err) {
    throw new SsrfBlockedError(
      `DNS lookup failed for ${normalized}: ${redactToString(err)}`,
      'SSRF_DNS_FAILED'
    );
  }

  if (!Array.isArray(resolved) || resolved.length === 0) {
    throw new SsrfBlockedError(`DNS lookup returned no addresses for ${normalized}`, 'SSRF_DNS_EMPTY');
  }

  for (const entry of resolved) {
    if (!entry || isIpAddressBlocked(entry.address)) {
      throw new SsrfBlockedError(
        `DNS resolution for ${normalized} returned blocked IP ${entry?.address ?? 'unknown'}`,
        'SSRF_DNS_REBINDING_BLOCKED'
      );
    }
  }

  return resolved;
}

export interface ValidateAdapterUrlOptions {
  allowedHosts?: readonly string[];
  allowedEndpoints?: readonly string[];
  lookupFn?: LookupFn;
  skipDns?: boolean;
}

export interface ValidatedAdapterUrl {
  url: string;
  parsed: URL;
  hostname: string;
}

function hasDotSegmentsInRawPath(rawUrl: string): boolean {
  const afterScheme = rawUrl.slice('https://'.length);
  const qIdx = afterScheme.indexOf('?');
  const beforeQuery = qIdx === -1 ? afterScheme : afterScheme.slice(0, qIdx);
  const slashIdx = beforeQuery.indexOf('/');
  if (slashIdx === -1) return false;
  const rawPath = beforeQuery.slice(slashIdx + 1);
  for (const seg of rawPath.split(/[/\\]/)) {
    const decodedDots = seg.replace(/%2e/gi, '.');
    if (decodedDots === '.' || decodedDots === '..') {
      return true;
    }
  }
  return false;
}

function matchesAllowedEndpoint(parsedUrl: URL, allowedPrefix: string): boolean {
  let allowedParsed: URL;
  try {
    allowedParsed = new URL(allowedPrefix);
  } catch {
    return false;
  }
  const normalizedUrl = parsedUrl.toString();
  const normalizedPrefix = allowedParsed.toString();
  if (normalizedUrl === normalizedPrefix) return true;
  if (!normalizedUrl.startsWith(normalizedPrefix)) return false;
  if (normalizedPrefix.endsWith('/')) return true;
  const nextChar = normalizedUrl[normalizedPrefix.length];
  return nextChar === '/' || nextChar === '?';
}

export async function validateAdapterUrl(
  rawUrl: string,
  options: ValidateAdapterUrlOptions = {}
): Promise<ValidatedAdapterUrl> {
  if (!isSafePublicHttpsUrl(rawUrl)) {
    throw new SsrfBlockedError(`Unsafe or non-public HTTPS URL rejected: ${rawUrl}`, 'SSRF_UNSAFE_URL');
  }

  if (hasDotSegmentsInRawPath(rawUrl)) {
    throw new SsrfBlockedError(
      'Path traversal dot-segments are rejected in adapter URLs',
      'SSRF_PATH_TRAVERSAL'
    );
  }

  const parsed = new URL(rawUrl);
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');

  if (isIpLiteralHostname(hostname) && isIpAddressBlocked(hostname)) {
    throw new SsrfBlockedError(`Blocked IP literal: ${hostname}`, 'SSRF_BLOCKED_IP');
  }

  if (options.allowedHosts && options.allowedHosts.length > 0) {
    const allowedSet = new Set(options.allowedHosts.map((h) => h.toLowerCase().replace(/\.$/, '')));
    if (!allowedSet.has(hostname)) {
      throw new SsrfBlockedError(
        `Host "${hostname}" is not in source allowed_hosts`,
        'SSRF_HOST_NOT_ALLOWLISTED'
      );
    }
  }

  if (options.allowedEndpoints && options.allowedEndpoints.length > 0) {
    const matched = options.allowedEndpoints.some((prefix) => matchesAllowedEndpoint(parsed, prefix));
    if (!matched) {
      throw new SsrfBlockedError(
        `Endpoint is not in source allowed_endpoints`,
        'SSRF_ENDPOINT_NOT_ALLOWLISTED'
      );
    }
  }

  if (!options.skipDns) {
    await assertResolvedIpsPublic(hostname, options.lookupFn);
  }

  return { url: parsed.toString(), parsed, hostname };
}

export type SafeFetchHeaders = Headers | Record<string, string> | Array<[string, string]>;

export interface SafeFetchOptions extends ValidateAdapterUrlOptions {
  method?: string;
  headers?: SafeFetchHeaders;
  body?: string | Uint8Array;
  maxRedirects?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const SENSITIVE_REDIRECT_HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie']);

function stripSensitiveRedirectHeaders(headers: SafeFetchHeaders | undefined): SafeFetchHeaders | undefined {
  if (!headers) return undefined;
  if (headers instanceof Headers) {
    const filtered = new Headers();
    headers.forEach((value, key) => {
      if (!SENSITIVE_REDIRECT_HEADERS.has(key.toLowerCase())) {
        filtered.append(key, value);
      }
    });
    return filtered;
  }
  if (Array.isArray(headers)) {
    return headers.filter(([key]) => !SENSITIVE_REDIRECT_HEADERS.has(String(key).toLowerCase()));
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!SENSITIVE_REDIRECT_HEADERS.has(key.toLowerCase())) {
      out[key] = value;
    }
  }
  return out;
}

export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<Response> {
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const fetchFn = options.fetchFn ?? globalThis.fetch;

  let currentUrl = rawUrl;
  let method = options.method ?? 'GET';
  let body: BodyInit | undefined = undefined;
  if (typeof options.body === 'string') body = options.body;
  else if (options.body) body = new Uint8Array(options.body).buffer;
  let currentHeaders = options.headers;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    await validateAdapterUrl(currentUrl, {
      allowedHosts: options.allowedHosts,
      allowedEndpoints: options.allowedEndpoints,
      lookupFn: options.lookupFn,
      skipDns: options.skipDns
    });

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

    let response: Response;
    try {
      response = await fetchFn(currentUrl, {
        method,
        headers: currentHeaders,
        body: method === 'GET' || method === 'HEAD' ? undefined : body,
        redirect: 'manual',
        signal
      });
    } catch (err) {
      if (err instanceof SsrfBlockedError) throw err;
      throw redact(err instanceof Error ? err : new Error(redactToString(err)));
    }

    if (!REDIRECT_STATUSES.has(response.status)) {
      return response;
    }

    if (hop === maxRedirects) {
      throw new SsrfBlockedError(
        `Exceeded maximum redirect hops (${maxRedirects})`,
        'SSRF_TOO_MANY_REDIRECTS'
      );
    }

    const location = response.headers.get('location');
    if (!location) {
      throw new SsrfBlockedError(
        `Redirect status ${response.status} missing Location header`,
        'SSRF_MISSING_REDIRECT_LOCATION'
      );
    }

    let nextUrl: string;
    try {
      const resolved = new URL(location, currentUrl);
      if (resolved.hash !== '') {
        throw new SsrfBlockedError('Redirect target contains fragment', 'SSRF_REDIRECT_FRAGMENT');
      }
      nextUrl = resolved.toString();
    } catch (err) {
      if (err instanceof SsrfBlockedError) throw err;
      throw new SsrfBlockedError('Malformed redirect Location header', 'SSRF_BAD_REDIRECT_URL');
    }

    if (new URL(nextUrl).origin !== new URL(currentUrl).origin) {
      currentHeaders = stripSensitiveRedirectHeaders(currentHeaders);
    }

    if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === 'POST')) {
      method = 'GET';
      body = undefined;
    }

    currentUrl = nextUrl;
  }

  throw new SsrfBlockedError('Exceeded maximum redirect hops', 'SSRF_TOO_MANY_REDIRECTS');
}
