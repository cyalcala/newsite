import { isSafePublicHttpsUrl, safeFetch, SsrfBlockedError } from '../adapters/ssrf.ts';
import type { SafeFetchOptions } from '../adapters/ssrf.ts';
import { computeCanonicalUrlHash } from '../shared/hash.ts';

const TRACKING_PARAM_EXACT = new Set([
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
  'igshid',
  'yclid',
  'msclkid'
]);

function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith('utm_')) return true;
  return TRACKING_PARAM_EXACT.has(lower);
}

export function canonicalizeUrl(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    throw new SsrfBlockedError('URL must be a string', 'CANONICALIZE_INVALID_TYPE');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new SsrfBlockedError('URL must not be empty', 'CANONICALIZE_EMPTY');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SsrfBlockedError('Malformed URL', 'CANONICALIZE_MALFORMED');
  }

  if (parsed.protocol.toLowerCase() !== 'https:') {
    throw new SsrfBlockedError('Only https:// URLs are permitted', 'CANONICALIZE_NON_HTTPS');
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new SsrfBlockedError('Embedded URL credentials are forbidden', 'CANONICALIZE_CREDENTIALS');
  }

  parsed.protocol = 'https:';
  parsed.hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (parsed.port === '443') {
    parsed.port = '';
  }
  parsed.hash = '';

  const keptParams: Array<[string, string]> = [];
  for (const [k, v] of parsed.searchParams.entries()) {
    if (!isTrackingParam(k)) {
      keptParams.push([k, v]);
    }
  }
  keptParams.sort((a, b) => {
    if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
    if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
    return 0;
  });

  parsed.search = '';
  for (const [k, v] of keptParams) {
    parsed.searchParams.append(k, v);
  }

  // Normalize trailing slash: strip on non-root paths, keep '/' on root.
  if (parsed.pathname.length > 1) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  } else if (parsed.pathname === '') {
    parsed.pathname = '/';
  }

  const normalized = parsed.toString();
  if (!isSafePublicHttpsUrl(normalized)) {
    throw new SsrfBlockedError(`Canonicalized URL failed public HTTPS safety check`, 'CANONICALIZE_UNSAFE');
  }

  return normalized;
}

export type TryCanonicalizeResult =
  | { ok: true; url: string; hash: string }
  | { ok: false; error: string };

export function tryCanonicalizeUrl(rawUrl: string): TryCanonicalizeResult {
  try {
    const url = canonicalizeUrl(rawUrl);
    return { ok: true, url, hash: computeCanonicalUrlHash(url) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function canonicalizeWithRedirectCheck(
  rawUrl: string,
  fetchOptions: SafeFetchOptions = {}
): Promise<{ url: string; hash: string; redirected: boolean; status: number }> {
  const initialUrl = canonicalizeUrl(rawUrl);
  const res = await safeFetch(initialUrl, {
    ...fetchOptions,
    method: fetchOptions.method ?? 'HEAD'
  });
  const finalRaw = res.url && res.url.trim() !== '' ? res.url : initialUrl;
  const finalUrl = canonicalizeUrl(finalRaw);
  return {
    url: finalUrl,
    hash: computeCanonicalUrlHash(finalUrl),
    redirected: finalUrl !== initialUrl,
    status: res.status
  };
}
