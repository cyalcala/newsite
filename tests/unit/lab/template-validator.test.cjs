'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const TV = require('../../../src/freebies/lab/tools/template-validator.js');

const fixtures = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../fixtures/m5/lab-fixtures.json'), 'utf8')
);

test('template-validator: extracts variables, detects missing/unused, and uses single-pass substitution', () => {
  const f = fixtures.templateValidator;
  const res = TV.testTemplate(f.template, f.variablesJson);

  assert.equal(res.valid, false);
  assert.deepEqual(res.templateVariables, ['name', 'workspace', 'role']);
  assert.deepEqual(res.resolvedVariables, ['name', 'workspace']);
  assert.deepEqual(res.missingVariables, ['role']);
  assert.deepEqual(res.unusedVariables, ['unused']);
  assert.equal(res.rendered, 'Hello Ana, welcome to River Lab ({{role}}).');

  const noReexpand = TV.testTemplate('A={{a}}, B={{b}}', { a: '{{b}}', b: 'EXPANDED' });
  assert.equal(noReexpand.rendered, 'A={{b}}, B=EXPANDED');
});

test('template-validator: validates valid and invalid JSON Schema cases accurately', () => {
  const f = fixtures.templateValidator;
  const okRes = TV.validateJsonSchema(f.validDataJson, f.schemaJson);
  assert.equal(okRes.valid, true);
  assert.deepEqual(okRes.errors, []);

  const badRes = TV.validateJsonSchema(f.invalidDataJson, f.schemaJson);
  assert.equal(badRes.valid, false);
  const keywords = badRes.errors.map((e) => e.keyword);
  assert.ok(keywords.includes('minLength'));
  assert.ok(keywords.includes('type'));
  assert.ok(keywords.includes('uniqueItems'));
  assert.ok(keywords.includes('additionalProperties'));
});

test('template-validator: supports union types, combinators (anyOf/oneOf/allOf), numeric bounds, and min/maxProperties', () => {
  const schema = {
    type: 'object',
    minProperties: 2,
    maxProperties: 4,
    properties: {
      nullableText: { type: ['string', 'null'] },
      stepNum: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 1, multipleOf: 0.1 },
      choice: { oneOf: [{ type: 'integer', minimum: 10 }, { type: 'string', const: 'auto' }] },
      flex: { anyOf: [{ type: 'boolean' }, { enum: ['yes', 'no'] }] },
      combined: { allOf: [{ type: 'string', minLength: 2 }, { pattern: '^[a-z]+$' }] }
    }
  };

  const pass = TV.validateJsonSchema(
    { nullableText: null, stepNum: 0.3, choice: 'auto', combined: 'ok' },
    schema
  );
  assert.equal(pass.valid, true, JSON.stringify(pass.errors));

  const fail = TV.validateJsonSchema(
    { nullableText: 123, stepNum: 0.35, choice: 5, flex: 'maybe' },
    schema
  );
  assert.equal(fail.valid, false);
  const kws = fail.errors.map((e) => e.keyword);
  assert.ok(kws.includes('type'));
  assert.ok(kws.includes('multipleOf'));
  assert.ok(kws.includes('oneOf'));
  assert.ok(kws.includes('anyOf'));
});

test('template-validator: blocks prototype pollution keys (__proto__, constructor, prototype)', () => {
  const maliciousPayload = '{"__proto__":{"polluted":true},"constructor":{"prototype":{"hacked":true}},"title":"Safe"}';
  const schema = '{"type":"object","properties":{"title":{"type":"string"}}}';

  const res = TV.validateJsonSchema(maliciousPayload, schema);
  assert.equal(({}).polluted, undefined);
  assert.equal(({}).hacked, undefined);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.keyword === 'prototypePollution'));

  const tplRes = TV.testTemplate('Hi {{name}}', '{"__proto__":{"polluted":true},"name":"Sam"}');
  assert.equal(({}).polluted, undefined);
  assert.equal(tplRes.valid, false);
  assert.ok(tplRes.errors.some((e) => e.keyword === 'prototypePollution'));
});

test('template-validator: enforces recursion depth cap, input size cap, and safe bad-regex handling', () => {
  let deepSchema = { type: 'object', properties: { a: { type: 'string' } } };
  let deepData = { a: 'leaf' };
  for (let i = 0; i < 40; i++) {
    deepSchema = { type: 'object', properties: { nested: deepSchema } };
    deepData = { nested: deepData };
  }
  const depthRes = TV.validateJsonSchema(deepData, deepSchema);
  assert.equal(depthRes.valid, false);
  assert.ok(depthRes.errors.some((e) => e.keyword === 'maxDepth'));

  const sizeRes = TV.validateJsonSchema('{"a":"' + 'x'.repeat(500) + '"}', '{"type":"object"}', { maxBytes: 100 });
  assert.equal(sizeRes.valid, false);
  assert.ok(sizeRes.errors.some((e) => e.keyword === 'json'));

  const badRegexRes = TV.validateJsonSchema({ s: 'abc' }, { type: 'object', properties: { s: { type: 'string', pattern: '[unclosed' } } });
  assert.equal(badRegexRes.valid, false);
  assert.ok(badRegexRes.errors.some((e) => e.keyword === 'pattern'));

  const longRegexRes = TV.validateJsonSchema({ s: 'abc' }, { type: 'object', properties: { s: { type: 'string', pattern: 'a'.repeat(300) } } });
  assert.equal(longRegexRes.valid, false);
  assert.ok(longRegexRes.errors.some((e) => e.keyword === 'pattern'));

  const example = TV.getExampleOutput();
  assert.equal(example.schemaResult.valid, true);
});

test('template-validator: blocks nested, alternating, sequential, and variable-bounded ReDoS patterns in <50ms while allowing safe patterns', () => {
  const evilPatterns = [
    '((a+))+$',
    '(?:(a+))+$',
    '(a|aa)+$',
    '(a|a?)+$',
    '((a|aa))+$',
    'a++',
    '.*.*=.*',
    '.*.*.*=.*',
    'a*a*a*a*a*b',
    '((a{1,4}){1,4}){1,4}$',
    '(a{1,4})+$',
    '^(a{0,2})*$'
  ];
  const probeInput = 'a'.repeat(28) + '!';

  for (const pat of evilPatterns) {
    const start = Date.now();
    const res = TV.validateJsonSchema(
      { s: probeInput },
      { type: 'object', properties: { s: { type: 'string', pattern: pat } } }
    );
    const elapsed = Date.now() - start;
    assert.equal(res.valid, false, `Expected pattern ${pat} to be rejected`);
    assert.ok(res.errors.some((e) => e.keyword === 'pattern'), `Expected pattern error for ${pat}`);
    assert.ok(elapsed < 50, `Expected ${pat} rejection in <50ms, took ${elapsed}ms`);
  }

  const safeRegex = TV.validateJsonSchema(
    { slug: 'my-tool_1', mode: 'foo', code: 'ab-cd-12', short: 'abc' },
    {
      type: 'object',
      properties: {
        slug: { type: 'string', pattern: '^[a-z0-9_-]+$' },
        mode: { type: 'string', pattern: '^(foo|bar)$' },
        code: { type: 'string', pattern: '^(?:[a-z]{2}-){1,3}[0-9]{2}$' },
        short: { type: 'string', pattern: '^[a-z]{1,4}$' }
      }
    }
  );
  assert.equal(safeRegex.valid, true, JSON.stringify(safeRegex.errors));
});

test('template-validator: fails closed on direct JS object depth > MAX_SCHEMA_DEPTH and dangerous keys in schema.required', () => {
  let deepObj = {};
  Object.defineProperty(deepObj, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
    writable: true
  });
  for (let i = 0; i < 40; i++) {
    deepObj = { child: deepObj };
  }

  const deepDirectRes = TV.validateJsonSchema(deepObj, { type: 'object' });
  assert.equal(deepDirectRes.valid, false);
  assert.ok(deepDirectRes.errors.some((e) => e.keyword === 'maxDepth'));

  const reqProtoRes = TV.validateJsonSchema({}, { type: 'object', required: ['__proto__'] });
  assert.equal(reqProtoRes.valid, false);
  assert.ok(reqProtoRes.errors.some((e) => e.keyword === 'prototypePollution'));
});
