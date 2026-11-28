import { createHash } from 'node:crypto';

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

export function computeCanonicalUrlHash(canonicalUrl: string): string {
  return sha256Hex(canonicalUrl);
}

export function computeIntentKey(
  stableId: string,
  contentVersion: number,
  action: string,
  policyVersion: string
): string {
  return sha256Hex(`${stableId}|${contentVersion}|${action}|${policyVersion}`);
}
