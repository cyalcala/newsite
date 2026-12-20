import { createHash } from 'node:crypto';
import { safeFetch } from './ssrf.ts';
import { evaluateSourcePolicy } from './types.ts';
import type { SourceEntry } from '../shared/types.ts';

export type ResourceDomainClass =
  | 'ai_native'
  | 'ai_workflow_companion'
  | 'ordinary_utility'
  | 'learning_material';

export interface GateCheckResult {
  blocked: boolean;
  reason: string | null;
}

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'ref_src',
  'ref_url',
  'spm',
  'si'
]);

/**
 * Strips tracking parameters while preserving meaningful query params (id, v, q, course, plan, model, lang).
 */
export function normalizeCanonicalUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  parsed.hash = '';
  parsed.hostname = parsed.hostname.toLowerCase();
  const kept = new URLSearchParams();
  const entries = [...parsed.searchParams.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [key, val] of entries) {
    const lk = key.toLowerCase();
    if (TRACKING_PARAMS.has(lk) || lk.startsWith('utm_')) continue;
    kept.append(key, val);
  }
  const qs = kept.toString();
  parsed.search = qs ? `?${qs}` : '';
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  }
  return parsed.toString();
}

/**
 * Detects HTTP 200 login walls, consent gates, bot challenges, and unsupported-client interstitials
 * so they are NEVER misclassified as successful verification (Scenario F).
 */
export function detectGateOrWall(input: {
  status: number;
  contentType?: string | null;
  body: string;
  finalUrl?: string;
}): GateCheckResult {
  if (input.status === 401 || input.status === 403) {
    return { blocked: true, reason: `http_${input.status}_access_denied` };
  }
  if (input.status === 429) {
    return { blocked: true, reason: 'http_429_rate_limited' };
  }
  if (input.status < 200 || input.status >= 300) {
    return { blocked: true, reason: `http_${input.status}_non_ok` };
  }

  const body = String(input.body || '');
  const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  const visible = body
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2500);

  if (/\b(just a moment|attention required|verify you are human|are you a robot|human verification|access denied)\b/i.test(title)) {
    return { blocked: true, reason: 'http_200_bot_challenge' };
  }
  if (/\b(sign in|log in|login required|create an account to continue|unsupported client)\b/i.test(title)) {
    return { blocked: true, reason: 'http_200_login_or_client_wall' };
  }
  if (
    /(cf-challenge|turnstile|g-recaptcha|hcaptcha|verify you are human|enable cookies and javascript to continue|please update your browser)/i.test(body.slice(0, 8000)) &&
    visible.length < 1800
  ) {
    return { blocked: true, reason: 'http_200_interstitial_gate' };
  }
  if (
    /(before you continue|we use cookies|accept all cookies|manage your privacy choices)/i.test(visible) &&
    visible.length < 900
  ) {
    return { blocked: true, reason: 'http_200_consent_wall' };
  }
  if (input.finalUrl && /\/(login|signin|auth|consent|checkpoint)(\/|\?|$)/i.test(input.finalUrl)) {
    return { blocked: true, reason: 'redirected_to_login_or_consent' };
  }
  return { blocked: false, reason: null };
}

/**
 * Mass-drop guard (Scenario I): holds unexplained large source drops for editorial review
 * without silently deleting active catalog listings.
 */
export function evaluateMassDrop(
  previousCount: number,
  observedCount: number,
  confirmedExpiredCount = 0,
  dropThresholdRatio = 0.5
): { holdForReview: boolean; unexplainedDropRatio: number; reason: string } {
  if (previousCount <= 0) {
    return { holdForReview: false, unexplainedDropRatio: 0, reason: 'no_prior_baseline' };
  }
  const effectivePrevious = Math.max(0, previousCount - confirmedExpiredCount);
  if (effectivePrevious === 0) {
    return { holdForReview: false, unexplainedDropRatio: 0, reason: 'all_removals_independently_confirmed' };
  }
  const missing = Math.max(0, effectivePrevious - observedCount);
  const ratio = missing / effectivePrevious;
  if (effectivePrevious >= 4 && ratio >= dropThresholdRatio) {
    return {
      holdForReview: true,
      unexplainedDropRatio: Math.round(ratio * 1000) / 1000,
      reason: `mass_drop_held_for_review:${missing}/${effectivePrevious}`
    };
  }
  return {
    holdForReview: false,
    unexplainedDropRatio: Math.round(ratio * 1000) / 1000,
    reason: 'within_expected_variance'
  };
}

/**
 * Classifies catalog records into explicit visitor-facing domain classes so visitors
 * can filter AI-only without inflating totals with general utilities or stock libraries.
 */
export function classifyResourceDomain(resource: {
  resource_type?: string;
  categories?: string[];
  tags?: string[];
  title?: string;
  summary?: string;
}): ResourceDomainClass {
  const rt = resource.resource_type || '';
  if (
    ['public_course', 'free_guide', 'tutorial', 'free_certification_opportunity', 'professional_pathway'].includes(rt)
  ) {
    return 'learning_material';
  }
  const blob = [
    resource.title || '',
    resource.summary || '',
    ...(resource.categories || []),
    ...(resource.tags || [])
  ]
    .join(' ')
    .toLowerCase();

  if (
    rt === 'model' ||
    rt === 'prompt' ||
    /\b(llm|diffusion|whisper|mcp|agent|comfyui|ollama|llama\.cpp|rag|fine-tun|openrouter|gemini|claude|openai|tts|voice synthesis|generative ai|ai-video|ai-audio|ai-agents)\b/.test(blob)
  ) {
    return 'ai_native';
  }
  if (
    rt === 'workflow' ||
    /\b(kdenlive|audacity|ffmpeg|subtitle|n8n|activepieces|windmill|pexels|mixkit|freesound|obs|shotcut|davinci|photopea|inkscape|krita|gimp|openrefine|excalidraw|tesseract|ocr|automation|workflow)\b/.test(blob)
  ) {
    return 'ai_workflow_companion';
  }
  return 'ordinary_utility';
}

export interface ChannelCandidate {
  channel: 'structured_release' | 'official_learning_feed' | 'manual_hosted_review';
  source_id: string;
  provider: string;
  product: string;
  model: string | null;
  plan: string | null;
  deployment_mode: 'hosted' | 'local_desktop' | 'local_cli' | 'browser_local' | 'self_hosted' | 'course';
  version: string | null;
  canonical_url: string;
  title: string;
  summary: string;
  observed_at: string;
  evidence_url: string;
  evidence_sha256: string;
  domain_class: ResourceDomainClass;
  near_match_of: string | null;
  disposition: 'candidate_new' | 'candidate_update' | 'duplicate_alias' | 'near_match_review' | 'rejected';
  disposition_reason: string;
}

export interface SourceYieldMetrics {
  source_id: string;
  channel: string;
  requests_used: number;
  newly_eligible: number;
  useful_corrections: number;
  duplicates: number;
  failures: number;
  unresolved_items: number;
  last_productive_review_at: string | null;
  skipped_reason: string | null;
  future_disposition: string | null;
}

export interface BoundedHttpBudget {
  maxRequests: number;
  used: number;
  perHostLastMs: Map<string, number>;
  retries: number;
  redirects: number;
  policyFetches: number;
}

export function createRequestBudget(maxRequests = 40): BoundedHttpBudget {
  return {
    maxRequests: Math.max(1, Math.min(200, Math.floor(maxRequests))),
    used: 0,
    perHostLastMs: new Map(),
    retries: 0,
    redirects: 0,
    policyFetches: 0
  };
}

export function consumeRequestSlot(
  budget: BoundedHttpBudget,
  kind: 'fetch' | 'retry' | 'redirect' | 'policy' = 'fetch'
): boolean {
  if (budget.used >= budget.maxRequests) return false;
  budget.used += 1;
  if (kind === 'retry') budget.retries += 1;
  if (kind === 'redirect') budget.redirects += 1;
  if (kind === 'policy') budget.policyFetches += 1;
  return true;
}

/**
 * Parses an Atom or RSS XML feed (official releases or learning feeds) into metadata candidates
 * without executing scripts or following unsafe links.
 */
export function parseOfficialFeedXml(
  xml: string,
  options: {
    source_id: string;
    provider: string;
    channel: 'structured_release' | 'official_learning_feed';
    observed_at: string;
    deployment_mode: ChannelCandidate['deployment_mode'];
    existingUrls: ReadonlySet<string>;
    existingTitles: ReadonlyMap<string, string>;
  }
): ChannelCandidate[] {
  const out: ChannelCandidate[] = [];
  const hash = createHash('sha256').update(xml).digest('hex');

  // Support both Atom <entry> and RSS <item>
  const blockRe = /<(entry|item)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  for (const m of xml.matchAll(blockRe)) {
    const block = m[2];
    const titleM = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkHrefM = block.match(/<link[^>]*\shref=["'](https:\/\/[^"']+)["']/i);
    const linkTextM = block.match(/<link[^>]*>(https:\/\/[^<\s]+)<\/link>/i);
    const summaryM = block.match(/<(?:summary|description)[^>]*>([\s\S]*?)<\/(?:summary|description)>/i);
    const title = titleM ? titleM[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').trim() : '';
    const rawLink = linkHrefM?.[1] || linkTextM?.[1] || '';
    if (!title || !rawLink.startsWith('https://')) continue;

    let canonical: string;
    try {
      canonical = normalizeCanonicalUrl(rawLink);
    } catch {
      continue;
    }

    const summary = summaryM
      ? summaryM[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320)
      : `${options.provider} release or learning update: ${title}`;

    const normTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const isExactUrl = options.existingUrls.has(canonical);
    const nearMatch = !isExactUrl ? (options.existingTitles.get(normTitle) ?? null) : null;

    out.push({
      channel: options.channel,
      source_id: options.source_id,
      provider: options.provider,
      product: title.slice(0, 80),
      model: null,
      plan: null,
      deployment_mode: options.deployment_mode,
      version: title.match(/\bv?\d+\.\d+(?:\.\d+)?\b/i)?.[0] ?? null,
      canonical_url: canonical,
      title: title.slice(0, 140),
      summary,
      observed_at: options.observed_at,
      evidence_url: canonical,
      evidence_sha256: hash,
      domain_class: options.channel === 'official_learning_feed' ? 'learning_material' : 'ai_workflow_companion',
      near_match_of: nearMatch,
      disposition: isExactUrl ? 'duplicate_alias' : nearMatch ? 'near_match_review' : 'candidate_new',
      disposition_reason: isExactUrl
        ? 'canonical_url_already_cataloged'
        : nearMatch
          ? `title_near_match_of_${nearMatch}`
          : 'new_official_feed_candidate'
    });
    if (out.length >= 25) break;
  }
  return out;
}

/**
 * Evaluates a bounded live fetch against a registered source with SSRF, policy,
 * budget, size bound, and HTTP 200 login-wall defense.
 */
export async function fetchPermittedFeed(
  source: SourceEntry,
  url: string,
  budget: BoundedHttpBudget,
  options: { now?: Date; etag?: string | null; maxBytes?: number; fetchImpl?: typeof safeFetch } = {}
): Promise<{
  ok: boolean;
  status: number | null;
  notModified: boolean;
  body: string | null;
  etag: string | null;
  reason: string;
}> {
  const policy = evaluateSourcePolicy(source, options.now ?? new Date());
  if (!policy.collectionAllowed) {
    return { ok: false, status: null, notModified: false, body: null, etag: null, reason: `policy_blocked:${policy.reasons.join(',')}` };
  }
  if (!consumeRequestSlot(budget, 'fetch')) {
    return { ok: false, status: null, notModified: false, body: null, etag: null, reason: 'request_budget_exhausted' };
  }

  const headers: Record<string, string> = {
    'User-Agent': 'AI-Freebies-River/1.0 (+https://cyrusalcala.com/freebies/about/)'
  };
  if (options.etag) headers['If-None-Match'] = options.etag;

  const fetcher = options.fetchImpl ?? safeFetch;
  try {
    const res = await fetcher(url, {
      allowedHosts: source.allowed_hosts,
      allowedEndpoints: [url],
      maxRedirects: 0,
      timeoutMs: 10000,
      headers
    });
    if (res.status === 304) {
      await res.body?.cancel();
      return { ok: true, status: 304, notModified: true, body: null, etag: res.headers.get('etag') ?? options.etag ?? null, reason: 'http_304_not_modified' };
    }
    const maxBytes = options.maxBytes ?? 512 * 1024;
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (res.body) {
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          return { ok: false, status: res.status, notModified: false, body: null, etag: null, reason: 'response_exceeded_byte_budget' };
        }
        chunks.push(value);
      }
    }
    const body = Buffer.concat(chunks).toString('utf8');
    const gate = detectGateOrWall({
      status: res.status,
      contentType: res.headers.get('content-type'),
      body,
      finalUrl: res.url
    });
    if (gate.blocked) {
      return { ok: false, status: res.status, notModified: false, body: null, etag: null, reason: gate.reason ?? 'blocked_gate' };
    }
    return {
      ok: true,
      status: res.status,
      notModified: false,
      body,
      etag: res.headers.get('etag'),
      reason: 'ok'
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      notModified: false,
      body: null,
      etag: null,
      reason: `fetch_error:${err instanceof Error ? err.message : String(err)}`
    };
  }
}

/**
 * Fair starvation-free scheduler across heterogeneous sources (Scenario T).
 * Guarantees smaller sources receive slots even when one high-volume directory has hundreds of candidates.
 */
export function scheduleFairSourceQueue<T extends { source_id: string; priority?: number }>(
  items: readonly T[],
  maxItems: number
): { selected: T[]; deferred: T[]; perSourceSelected: Record<string, number> } {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    if (!buckets.has(item.source_id)) buckets.set(item.source_id, []);
    buckets.get(item.source_id)!.push(item);
  }
  const sourceOrder = [...buckets.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const s of sourceOrder) {
    buckets.get(s)!.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  }

  const selected: T[] = [];
  const perSourceSelected: Record<string, number> = {};
  let progress = true;
  while (selected.length < maxItems && progress) {
    progress = false;
    for (const s of sourceOrder) {
      if (selected.length >= maxItems) break;
      const list = buckets.get(s)!;
      if (list.length > 0) {
        selected.push(list.shift()!);
        perSourceSelected[s] = (perSourceSelected[s] || 0) + 1;
        progress = true;
      }
    }
  }

  const deferred: T[] = [];
  for (const s of sourceOrder) deferred.push(...buckets.get(s)!);
  return { selected, deferred, perSourceSelected };
}
