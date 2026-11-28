import test from 'node:test';
import assert from 'node:assert/strict';
import { getRiverConfig } from '../../../river/shared/config.ts';
import {
  computeCanonicalUrlHash,
  computeIntentKey,
  sha256Hex
} from '../../../river/shared/hash.ts';
import { redact, redactString, redactToString } from '../../../river/shared/redact.ts';

test('redact: scrubs libsql/https credentials, Bearer, GitHub PATs, headers, query params, and env GITHUB_TOKEN', () => {
  const prevToken = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = 'env_synthetic_gh_secret_value_999';
  try {
    const raw =
      'Failed connecting to libsql://admin:supersecretpass@db.turso.io/lake?authToken=tok_abc123&mode=rw ' +
      'with https://user:pw42@api.github.com/repos?access_token=acctok_777&token=t1\n' +
      'Authorization: CustomSecretHeader\n' +
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig ' +
      'ghp_1234567890abcdef github_pat_11ABC_xyz987654321 ' +
      'password=my_pw secret=shhh api_key=key_val_1 ' +
      'env=env_synthetic_gh_secret_value_999';

    const cleaned = redactString(raw);
    for (const leaked of [
      'supersecretpass',
      'pw42',
      'tok_abc123',
      'acctok_777',
      'CustomSecretHeader',
      'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      'ghp_1234567890abcdef',
      'github_pat_11ABC_xyz987654321',
      'my_pw',
      'shhh',
      'key_val_1',
      'env_synthetic_gh_secret_value_999'
    ]) {
      assert.equal(cleaned.includes(leaked), false, `expected secret scrubbed: ${leaked}`);
    }
    assert.ok(cleaned.includes('libsql://[REDACTED]:[REDACTED]@db.turso.io/lake'));
    assert.ok(cleaned.includes('Authorization: [REDACTED]'));
    assert.ok(cleaned.includes('Bearer [REDACTED]'));
    assert.ok(cleaned.includes('[REDACTED_GITHUB_TOKEN]'));
  } finally {
    if (prevToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = prevToken;
  }
});

test('redact: handles Error objects (message, stack, cause) and cyclic nested objects/arrays', () => {
  const causeErr = new Error('upstream auth failed: Bearer topsecret_bearer_token');
  const topErr = new Error('request failed for https://u:p123@github.com/x?token=q999');
  (topErr as Error & { cause?: unknown; headers?: unknown }).cause = causeErr;
  (topErr as Error & { cause?: unknown; headers?: unknown }).headers = {
    Authorization: 'Bearer header_secret_xyz',
    safeField: 'visible'
  };

  const cyclicObj: Record<string, unknown> = {
    authToken: 'secret_obj_token',
    nested: ['ghp_nestedsecret12345', 'safe']
  };
  cyclicObj.self = cyclicObj;

  const redactedErr = redact(topErr);
  assert.ok(redactedErr instanceof Error);
  assert.equal(redactedErr.message.includes('p123'), false);
  assert.equal(redactedErr.message.includes('q999'), false);
  assert.equal((redactedErr.stack ?? '').includes('p123'), false);
  assert.equal(((redactedErr.cause as Error).message ?? '').includes('topsecret_bearer_token'), false);
  assert.equal(
    ((redactedErr as unknown as { headers: { Authorization: string } }).headers.Authorization).includes(
      'header_secret_xyz'
    ),
    false
  );
  assert.equal(
    (redactedErr as unknown as { headers: { safeField: string } }).headers.safeField,
    'visible'
  );

  const redactedCyclic = redact(cyclicObj);
  assert.equal(redactedCyclic.authToken, '[REDACTED]');
  assert.equal((redactedCyclic.nested as string[])[0], '[REDACTED_GITHUB_TOKEN]');
  assert.equal((redactedCyclic.nested as string[])[1], 'safe');
  assert.equal(redactedCyclic.self, redactedCyclic);

  const errStr = redactToString(topErr);
  assert.equal(errStr.includes('p123'), false);
});

test('hash: computes deterministic SHA-256 hex, canonical URL hash, and intent key', () => {
  assert.equal(sha256Hex('abc').length, 64);
  assert.equal(
    computeCanonicalUrlHash('https://github.com/pytorch/pytorch'),
    sha256Hex('https://github.com/pytorch/pytorch')
  );
  const k1 = computeIntentKey('github:repo:123', 1, 'publish', 'policy_v1');
  const k2 = computeIntentKey('github:repo:123', 1, 'publish', 'policy_v1');
  const k3 = computeIntentKey('github:repo:123', 2, 'publish', 'policy_v1');
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.equal(k1, sha256Hex('github:repo:123|1|publish|policy_v1'));
});

test('config: getRiverConfig returns deterministic defaults and applies overrides', () => {
  const cfg = getRiverConfig({
    lakeUrl: 'file:/tmp/test.db',
    policyVersion: 'policy_v2',
    fetchMaxBytes: 1024
  });
  assert.equal(cfg.lakeUrl, 'file:/tmp/test.db');
  assert.equal(cfg.policyVersion, 'policy_v2');
  assert.equal(cfg.fetchMaxBytes, 1024);
  assert.equal(cfg.fetchTtlDays, 30);
});

test('redact: regression coverage for KV bracket bug, short/punctuated auth headers, userinfo-only URLs, nested sensitive objects, URL-encoded query secrets, and AggregateError', () => {
  const queryAndKv = redactString(
    'GET https://example.com/cb?token=abc123&refresh_token=ref_1&client_secret=cs_1&private_key=pk_1&api-key=ak_1'
  );
  assert.equal(queryAndKv.includes('abc123'), false);
  assert.equal(queryAndKv.includes('[REDACTED]]'), false, 'KV_SECRET_RE must not leave trailing ]');
  assert.ok(queryAndKv.includes('?token=[REDACTED]&refresh_token=[REDACTED]&client_secret=[REDACTED]&private_key=[REDACTED]&api-key=[REDACTED]'));

  const encodedQuery = redactString(
    'redirect=https%3A%2F%2Fapp.example.com%2Fauth%3Frefresh_token%3Dencoded_ref_99%26client_secret%3Dencoded_cs_88%26ok%3D1'
  );
  assert.equal(encodedQuery.includes('encoded_ref_99'), false);
  assert.equal(encodedQuery.includes('encoded_cs_88'), false);
  assert.ok(encodedQuery.includes('%3Frefresh_token%3D[REDACTED]%26client_secret%3D[REDACTED]%26ok%3D1'));

  const shortAuth = redactString(
    'Authorization: Bearer abc\nAuthorization: Bearer tok:secret_part\nAuthorization: Basic x1!'
  );
  assert.equal(shortAuth.includes('abc'), false);
  assert.equal(shortAuth.includes('tok:secret_part'), false);
  assert.equal(shortAuth.includes('x1!'), false);
  assert.ok(shortAuth.includes('Bearer [REDACTED]'));
  assert.ok(shortAuth.includes('Basic [REDACTED]'));

  const userinfoOnly = redactString(
    'git=https://my_secret_token@github.com/org/repo db=libsql://token_only_val@turso.io/db'
  );
  assert.equal(userinfoOnly.includes('my_secret_token'), false);
  assert.equal(userinfoOnly.includes('token_only_val'), false);
  assert.ok(userinfoOnly.includes('https://[REDACTED]@github.com/org/repo'));
  assert.ok(userinfoOnly.includes('libsql://[REDACTED]@turso.io/db'));

  const kvExtra = redactString(
    'refresh_token=rt_123 client_secret=cs_456 private_key=pk_789 api-key=ak_000'
  );
  for (const s of ['rt_123', 'cs_456', 'pk_789', 'ak_000']) {
    assert.equal(kvExtra.includes(s), false);
  }

  const nestedSensitive = redact({
    token: { raw: 'nested_secret_val', count: 42, arr: ['a', 'b'] },
    safe: 'visible'
  });
  assert.equal(nestedSensitive.token.raw, '[REDACTED]');
  assert.equal(nestedSensitive.token.count, '[REDACTED]' as unknown as number);
  assert.deepEqual(nestedSensitive.token.arr, ['[REDACTED]', '[REDACTED]']);
  assert.equal(nestedSensitive.safe, 'visible');

  const agg = new AggregateError(
    [
      new Error('inner 1 Bearer short_tok'),
      new Error('inner 2 https://onlyuser@example.com/a')
    ],
    'outer Bearer outer_tok'
  );
  const redactedAgg = redact(agg);
  assert.ok(redactedAgg instanceof AggregateError);
  assert.equal(redactedAgg.message.includes('outer_tok'), false);
  assert.equal(redactedAgg.errors.length, 2);
  assert.equal((redactedAgg.errors[0] as Error).message.includes('short_tok'), false);
  assert.equal((redactedAgg.errors[1] as Error).message.includes('onlyuser'), false);
});
