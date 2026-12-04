'use strict';

/**
 * Contract C-5: Single public eligibility predicate shared by river export-snapshot,
 * build-site, validate-freebies, catalog.json, RSS feed, detail pages, and sitemap.
 *
 * Fail-closed by design: any missing, malformed, suppressed, expired, unsafe,
 * or unevidenced field returns false.
 */

const VALID_ACCESS_CLASSES = Object.freeze([
  'osi_open_source',
  'source_available',
  'free_hosted_no_expiry',
  'free_tier_limited',
  'free_credits_expiring',
  'free_trial',
  'self_hosted_compute_cost',
  'personal_noncommercial',
  'genuinely_free_membership',
  'free_public_with_optional_paid',
  'application_gated_free',
  'freemium',
  'time_limited_event',
  'paid_only',
  'expired',
  'unknown'
]);

const EXCLUDED_ACCESS_CLASSES = new Set([
  'paid_only',
  'expired',
  'unknown'
]);

const ELIGIBLE_ACCESS_CLASSES = new Set(
  VALID_ACCESS_CLASSES.filter((c) => !EXCLUDED_ACCESS_CLASSES.has(c))
);

const REVIEW_TTL_DAYS = Object.freeze({
  free_tier_limited: 30,
  freemium: 30,
  free_credits_expiring: 30,
  free_trial: 30,
  application_gated_free: 30,
  time_limited_event: 30,
  free_public_with_optional_paid: 30,
  osi_open_source: 90,
  source_available: 90,
  personal_noncommercial: 90,
  free_hosted_no_expiry: 90,
  genuinely_free_membership: 90,
  self_hosted_compute_cost: 90
});

const REVIEW_TTL_MS_PER_DAY = 86_400_000;

const VALID_VERIFICATION_LEVELS = Object.freeze([
  'discovered',
  'source_verified',
  'editorially_curated',
  'hands_on_tested'
]);

const VALID_VERIFICATION_LEVEL_SET = new Set(VALID_VERIFICATION_LEVELS);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback'
]);

const BLOCKED_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.home.arpa'
];

function parseIpv4ToUint32(host) {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^(?:0|[1-9][0-9]{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    value = ((value << 8) | n) >>> 0;
  }
  return value;
}

function isBlockedIpv4Uint32(ip) {
  const a = (ip >>> 24) & 0xff;
  const b = (ip >>> 16) & 0xff;
  if (a === 0) return true; // 0.0.0.0/8 ("this" network)
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 0 && ((ip >>> 8) & 0xff) === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && ((ip >>> 8) & 0xff) === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a === 198 && b === 51 && ((ip >>> 8) & 0xff) === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && ((ip >>> 8) & 0xff) === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

function expandIpv6Groups(rawAddr) {
  let addr = rawAddr.toLowerCase();
  const zoneIdx = addr.indexOf('%');
  if (zoneIdx !== -1) addr = addr.slice(0, zoneIdx);

  // Handle embedded dotted IPv4 at end (e.g. ::ffff:127.0.0.1)
  const lastColon = addr.lastIndexOf(':');
  if (lastColon !== -1 && addr.slice(lastColon + 1).includes('.')) {
    const ipv4 = parseIpv4ToUint32(addr.slice(lastColon + 1));
    if (ipv4 === null) return null;
    const hi = ((ipv4 >>> 16) & 0xffff).toString(16);
    const lo = (ipv4 & 0xffff).toString(16);
    addr = `${addr.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = addr.split('::');
  if (halves.length > 2) return null;

  const parseSide = (side) => {
    if (!side) return [];
    const parts = side.split(':');
    const out = [];
    for (const p of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      out.push(Number.parseInt(p, 16));
    }
    return out;
  };

  const left = parseSide(halves[0]);
  if (left === null) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseSide(halves[1]);
  if (right === null) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array(missing).fill(0), ...right];
}

function isBlockedIpv6(rawBracketHost) {
  const inner = rawBracketHost.slice(1, -1);
  const groups = expandIpv6Groups(inner);
  if (!groups) return true; // Fail closed on unparseable bracketed host

  const allZero = groups.every((g) => g === 0);
  if (allZero) return true; // :: unspecified

  const isLoopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
  if (isLoopback) return true; // ::1

  if ((groups[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
  if ((groups[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
  if ((groups[0] & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true; // 2001:db8::/32 (documentation)

  // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::/96
  const isV4Mapped =
    groups.slice(0, 5).every((g) => g === 0) &&
    (groups[5] === 0xffff || groups[5] === 0x0000);
  if (isV4Mapped) {
    const ipv4 = (((groups[6] << 16) | groups[7]) >>> 0);
    if (isBlockedIpv4Uint32(ipv4)) return true;
  }

  // IPv4-translated ::ffff:0:0/96 (RFC 2765)
  const isV4Translated =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0xffff &&
    groups[5] === 0;
  if (isV4Translated) {
    const ipv4 = (((groups[6] << 16) | groups[7]) >>> 0);
    if (isBlockedIpv4Uint32(ipv4)) return true;
  }

  // NAT64 well-known prefix 64:ff9b::/96 (RFC 6052)
  const isNat64WellKnown =
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0;
  if (isNat64WellKnown) {
    const ipv4 = (((groups[6] << 16) | groups[7]) >>> 0);
    if (isBlockedIpv4Uint32(ipv4)) return true;
  }

  // NAT64 local-use prefix 64:ff9b:1::/48 (RFC 8215 — non-globally-routable)
  if (groups[0] === 0x0064 && groups[1] === 0xff9b && groups[2] === 0x0001) {
    return true;
  }

  // 6to4 2002::/16 embedding a private IPv4 address
  if (groups[0] === 0x2002) {
    const ipv4 = (((groups[1] << 16) | groups[2]) >>> 0);
    if (isBlockedIpv4Uint32(ipv4)) return true;
  }

  // Teredo 2001:0000::/32 (RFC 4380): validate server IPv4, XORed client IPv4, and raw tail IPv4
  if (groups[0] === 0x2001 && groups[1] === 0x0000) {
    const serverIpv4 = (((groups[2] << 16) | groups[3]) >>> 0);
    const xorClientIpv4 = ((((groups[6] ^ 0xffff) << 16) | (groups[7] ^ 0xffff)) >>> 0);
    const rawTailIpv4 = (((groups[6] << 16) | groups[7]) >>> 0);
    if (
      isBlockedIpv4Uint32(serverIpv4) ||
      isBlockedIpv4Uint32(xorClientIpv4) ||
      isBlockedIpv4Uint32(rawTailIpv4)
    ) {
      return true;
    }
  }

  return false;
}

function isObfuscatedNumericHost(rawHost) {
  if (!rawHost) return false;
  const h = rawHost.toLowerCase();
  // Pure decimal/hex/octal single-token host (e.g. 2130706433, 0x7f000001, 017700000001)
  if (/^(?:0x[0-9a-f]+|0[0-7]*|[1-9][0-9]*)$/.test(h)) return true;
  // Dotted numeric host with hex, octal (leading 0), or fewer than 4 octets (e.g. 0177.0.0.1, 127.1, 0x7f.1)
  const parts = h.split('.');
  if (parts.length >= 2 && parts.length <= 4 && parts.every((p) => /^(?:0x[0-9a-f]+|0[0-7]*|[1-9][0-9]*)$/.test(p))) {
    if (parts.length !== 4) return true;
    if (parts.some((p) => p.startsWith('0x') || (p.length > 1 && p.startsWith('0')))) return true;
  }
  return false;
}

function extractRawAuthorityHost(rawUrl) {
  const afterScheme = rawUrl.slice('https://'.length);
  const slashIdx = afterScheme.search(/[/?#]/);
  const authority = slashIdx === -1 ? afterScheme : afterScheme.slice(0, slashIdx);
  if (!authority) return '';
  if (authority.includes('@')) return ''; // reject embedded userinfo even if odd encoding
  if (authority.startsWith('[')) {
    const endBracket = authority.indexOf(']');
    return endBracket === -1 ? '' : authority.slice(0, endBracket + 1);
  }
  const colonIdx = authority.indexOf(':');
  return colonIdx === -1 ? authority : authority.slice(0, colonIdx);
}

/**
 * Validates that a URL is a safe, public HTTPS URL with no credentials,
 * no fragment, no localhost/internal suffixes, and no private/loopback/
 * link-local/obfuscated IP targets.
 */
function isSafePublicHttpsUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  if (rawUrl.length === 0 || rawUrl.length > 2048) return false;
  if (rawUrl.trim() !== rawUrl) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f]/.test(rawUrl)) return false;
  if (!rawUrl.startsWith('https://')) return false;
  if (rawUrl.includes('#')) return false;

  const rawHost = extractRawAuthorityHost(rawUrl);
  if (!rawHost) return false;
  if (isObfuscatedNumericHost(rawHost)) return false;

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username !== '' || parsed.password !== '') return false;
  if (parsed.hash !== '') return false;

  let host = parsed.hostname.toLowerCase();
  if (!host) return false;
  if (host.startsWith('.') || host.includes('..')) return false;
  if (host.endsWith('.')) host = host.slice(0, -1);
  if (!host || host.endsWith('.')) return false;

  if (BLOCKED_HOSTNAMES.has(host)) return false;
  for (const suffix of BLOCKED_HOST_SUFFIXES) {
    if (host.endsWith(suffix)) return false;
  }

  if (host.startsWith('[') && host.endsWith(']')) {
    return !isBlockedIpv6(host);
  }

  const ipv4 = parseIpv4ToUint32(host);
  if (ipv4 !== null) {
    return !isBlockedIpv4Uint32(ipv4);
  }

  // Must be a multi-label public domain name (no single-label intranet hostnames)
  if (!host.includes('.')) return false;
  if (host.includes('..')) return false;

  return true;
}

function parseNowMs(now) {
  if (now === undefined || now === null) return Date.now();
  if (now instanceof Date) return now.getTime();
  if (typeof now === 'number') return Number.isFinite(now) ? now : NaN;
  if (typeof now === 'string') return Date.parse(now);
  return NaN;
}

function explainEligibility(resource, now = new Date()) {
  const reasons = [];

  if (!resource || typeof resource !== 'object' || Array.isArray(resource)) {
    return { eligible: false, defaultVisible: false, reasons: ['invalid_resource_object'] };
  }

  if (typeof resource.stable_id !== 'string' || resource.stable_id.trim().length < 3) {
    reasons.push('missing_stable_id');
  }
  if (typeof resource.slug !== 'string' || resource.slug.trim().length < 2) {
    reasons.push('missing_slug');
  }
  if (typeof resource.title !== 'string' || resource.title.trim().length === 0) {
    reasons.push('missing_title');
  }

  if (resource.suppressed === true) {
    reasons.push('suppressed');
  }

  if (resource.status !== undefined && resource.status !== null && resource.status !== 'active') {
    reasons.push(`status_${String(resource.status)}`);
  }

  if (!isSafePublicHttpsUrl(resource.canonical_url)) {
    reasons.push('unsafe_canonical_url');
  }

  if (!resource.contributor || typeof resource.contributor !== 'object' || Array.isArray(resource.contributor)) {
    reasons.push('missing_contributor');
  } else if (!isSafePublicHttpsUrl(resource.contributor.url)) {
    reasons.push('unsafe_contributor_url');
  }

  if (!resource.access || typeof resource.access !== 'object' || Array.isArray(resource.access)) {
    reasons.push('missing_access');
  } else {
    if (!ELIGIBLE_ACCESS_CLASSES.has(resource.access.class)) {
      reasons.push(`ineligible_access_class_${String(resource.access.class)}`);
    }
    if (!isSafePublicHttpsUrl(resource.access.evidence_url)) {
      reasons.push('unsafe_access_evidence_url');
    }
  }

  if (!resource.license || typeof resource.license !== 'object' || Array.isArray(resource.license)) {
    reasons.push('missing_license');
  } else if (!isSafePublicHttpsUrl(resource.license.evidence_url)) {
    reasons.push('unsafe_license_evidence_url');
  }

  const nowMs = parseNowMs(now);
  if (!Number.isFinite(nowMs)) {
    reasons.push('invalid_now_timestamp');
  } else if (resource.event !== undefined && resource.event !== null) {
    if (typeof resource.event !== 'object' || Array.isArray(resource.event)) {
      reasons.push('invalid_event_object');
    } else {
      let startsMs = null;
      let endsMs = null;
      if (resource.event.starts_at != null) {
        startsMs = Date.parse(resource.event.starts_at);
        if (!Number.isFinite(startsMs)) {
          reasons.push('invalid_event_starts_at');
        }
      }
      if (resource.event.ends_at != null) {
        endsMs = Date.parse(resource.event.ends_at);
        if (!Number.isFinite(endsMs)) {
          reasons.push('invalid_event_ends_at');
        } else if (endsMs <= nowMs) {
          reasons.push('event_expired');
        }
      }
      if (
        startsMs !== null &&
        endsMs !== null &&
        Number.isFinite(startsMs) &&
        Number.isFinite(endsMs) &&
        endsMs <= startsMs
      ) {
        reasons.push('invalid_event_range');
      }
    }
  }

  if (!resource.verification || typeof resource.verification !== 'object' || Array.isArray(resource.verification)) {
    reasons.push('missing_verification');
  } else {
    if (!VALID_VERIFICATION_LEVEL_SET.has(resource.verification.level)) {
      reasons.push(`invalid_verification_level_${String(resource.verification.level)}`);
    }
    if (
      !Array.isArray(resource.verification.evidence_urls) ||
      resource.verification.evidence_urls.length === 0 ||
      !resource.verification.evidence_urls.every((u) => isSafePublicHttpsUrl(u))
    ) {
      reasons.push('unsafe_verification_evidence_urls');
    }
    if (Number.isFinite(nowMs)) {
      const lastVerifiedAt = resource.verification.last_verified_at;
      if (typeof lastVerifiedAt !== 'string' || Number.isNaN(Date.parse(lastVerifiedAt))) {
        reasons.push('missing_or_invalid_last_verified_at');
      } else if (Date.parse(lastVerifiedAt) > nowMs + REVIEW_TTL_MS_PER_DAY) {
        reasons.push('future_last_verified_at');
      }
    }
  }

  if (Array.isArray(resource.safety_flags) && resource.safety_flags.length > 0) {
    reasons.push('blocking_safety_flags');
  }

  const eligible = reasons.length === 0;
  const defaultVisible = eligible && resource.access.class !== 'free_trial';

  return { eligible, defaultVisible, reasons };
}

function isPublicEligible(resource, now = new Date()) {
  return explainEligibility(resource, now).eligible;
}

function isDefaultCatalogVisible(resource, now = new Date()) {
  return explainEligibility(resource, now).defaultVisible;
}

function reviewDueAt(resource) {
  if (!resource || typeof resource !== 'object' || Array.isArray(resource)) return null;
  const accessClass = resource.access && resource.access.class;
  if (typeof accessClass !== 'string' || !Object.prototype.hasOwnProperty.call(REVIEW_TTL_DAYS, accessClass)) {
    return null;
  }
  const verification = resource.verification;
  if (!verification || typeof verification !== 'object' || Array.isArray(verification)) return null;
  const lastVerifiedAt = verification.last_verified_at;
  if (typeof lastVerifiedAt !== 'string') return null;
  const verifiedMs = Date.parse(lastVerifiedAt);
  if (Number.isNaN(verifiedMs)) return null;
  const ttlMs = REVIEW_TTL_DAYS[accessClass] * REVIEW_TTL_MS_PER_DAY;
  return new Date(verifiedMs + ttlMs).toISOString();
}

function isReviewOverdue(resource, now = new Date()) {
  const dueAt = reviewDueAt(resource);
  if (dueAt === null) return true;
  const nowMs = parseNowMs(now);
  if (!Number.isFinite(nowMs)) return true;
  return nowMs > Date.parse(dueAt);
}

module.exports = {
  VALID_ACCESS_CLASSES,
  ELIGIBLE_ACCESS_CLASSES,
  EXCLUDED_ACCESS_CLASSES,
  VALID_VERIFICATION_LEVELS,
  REVIEW_TTL_DAYS,
  isSafePublicHttpsUrl,
  explainEligibility,
  isPublicEligible,
  isDefaultCatalogVisible,
  reviewDueAt,
  isReviewOverdue
};
