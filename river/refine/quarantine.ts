import { isSafePublicHttpsUrl } from '../adapters/ssrf.ts';
import type { RawCandidateInput } from '../shared/types.ts';

const SCAM_SPAM_RE =
  /\b(?:guaranteed\s+income|get\s+rich\s+quick|crypto\s+airdrop|free\s+bitcoin|keygen|crack\s+download|warez|bypass\s+paywall|credential\s+stealer|phishing\s+kit)\b/i;

export interface QuarantineEvaluation {
  action: 'pass' | 'quarantine' | 'reject';
  triggers: string[];
  auditReason: string;
}

export interface EvaluateQuarantineOptions {
  titleUsedFallback?: boolean;
}

export function evaluateQuarantine(
  candidate: RawCandidateInput,
  now: Date | string = new Date(),
  injectionSignals: readonly string[] = [],
  options: EvaluateQuarantineOptions = {}
): QuarantineEvaluation {
  const quarantineTriggers: string[] = [];
  const rejectTriggers: string[] = [];

  const textCorpus = `${candidate.title ?? ''} ${candidate.summary ?? ''}`;
  if (SCAM_SPAM_RE.test(textCorpus)) {
    rejectTriggers.push('spam_or_scam_signal');
  }

  if (candidate.access?.class === 'paid_only') {
    rejectTriggers.push('paid_only');
  }

  if (candidate.access?.class === 'expired') {
    rejectTriggers.push('expired_access_class');
  }

  const nowMs = typeof now === 'string' ? Date.parse(now) : now.getTime();

  if (candidate.event && candidate.event.ends_at != null) {
    const endsMs = Date.parse(candidate.event.ends_at);
    if (!Number.isFinite(endsMs) || !Number.isFinite(nowMs) || endsMs <= nowMs) {
      rejectTriggers.push('event_expired');
    }
  }

  if (Array.isArray(candidate.safety_flags) && candidate.safety_flags.length > 0) {
    quarantineTriggers.push(`safety_flags:${candidate.safety_flags.join(',')}`);
  }

  if (Array.isArray(candidate.conflicts) && candidate.conflicts.length > 0) {
    quarantineTriggers.push(`conflicting_claims:${candidate.conflicts.join(',')}`);
  }

  if (!isSafePublicHttpsUrl(candidate.canonical_url)) {
    quarantineTriggers.push('unsafe_canonical_url');
  }

  if (!candidate.contributor || !isSafePublicHttpsUrl(candidate.contributor.url)) {
    quarantineTriggers.push('unsafe_contributor_url');
  }

  if (!candidate.access?.class || candidate.access.class === 'unknown') {
    quarantineTriggers.push('unknown_free_access');
  }

  if (!candidate.access?.evidence_url || !isSafePublicHttpsUrl(candidate.access.evidence_url)) {
    quarantineTriggers.push('unsafe_or_missing_access_evidence_url');
  }

  if (!candidate.license?.evidence_url || !isSafePublicHttpsUrl(candidate.license.evidence_url)) {
    quarantineTriggers.push('unsafe_or_missing_license_evidence_url');
  }

  if (candidate.metrics?.archived === true) {
    quarantineTriggers.push('upstream_archived');
  }

  const lastVerifiedAt = candidate.verification?.last_verified_at;
  if (typeof lastVerifiedAt !== 'string' || Number.isNaN(Date.parse(lastVerifiedAt))) {
    quarantineTriggers.push('missing_or_invalid_verification_timestamp');
  } else if (Number.isFinite(nowMs) && Date.parse(lastVerifiedAt) > nowMs + 86_400_000) {
    quarantineTriggers.push('future_verification_timestamp');
  }

  if (
    injectionSignals.length > 0 &&
    (options.titleUsedFallback === true || !candidate.title || candidate.title.trim().length < 2)
  ) {
    quarantineTriggers.push('prompt_injection_corrupted_identity');
  }

  if (rejectTriggers.length > 0) {
    return {
      action: 'reject',
      triggers: [...rejectTriggers, ...quarantineTriggers],
      auditReason: rejectTriggers.join(';')
    };
  }

  if (quarantineTriggers.length > 0) {
    return {
      action: 'quarantine',
      triggers: quarantineTriggers,
      auditReason: quarantineTriggers.join(';')
    };
  }

  return {
    action: 'pass',
    triggers: [],
    auditReason: 'passed_quarantine_checks'
  };
}
