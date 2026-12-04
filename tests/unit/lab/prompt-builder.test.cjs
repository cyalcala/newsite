'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Common = require('../../../src/freebies/lab/tools/common.js');
const PromptBuilder = require('../../../src/freebies/lab/tools/prompt-builder.js');

const fixtures = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../fixtures/m5/lab-fixtures.json'), 'utf8')
);

test('prompt-builder: compiles sample prompt into Plain Text, Markdown, and JSON with all vars resolved', () => {
  const sample = PromptBuilder.getSamplePrompt();
  const compiled = PromptBuilder.compilePrompt(sample);

  assert.deepEqual(compiled.variables.defined, ['audience', 'project_name', 'focus_area']);
  assert.deepEqual(compiled.variables.resolved, ['audience', 'project_name', 'focus_area']);
  assert.deepEqual(compiled.variables.unresolved, []);
  assert.match(compiled.plainText, /ROLE:/);
  assert.match(compiled.plainText, /independent small-business owners/);
  assert.match(compiled.markdown, /# Compiled Structured Prompt/);
  assert.equal(compiled.json.tool, 'prompt-builder');
  assert.equal(compiled.json.compiled.constraints.length, 3);

  const example = PromptBuilder.getExampleOutput();
  assert.equal(example.plainText, compiled.plainText);
});

test('prompt-builder: detects unresolved and unused variables accurately', () => {
  const result = PromptBuilder.compilePrompt({
    role: 'Guide for {{learner}}',
    task: 'Explain {{topic}} clearly',
    constraints: ['Use {{tone}}', '- No jargon'],
    variables: {
      learner: 'beginners',
      topic: '   ',
      spare: 'extra value'
    }
  });

  assert.deepEqual(result.variables.defined, ['learner', 'topic', 'tone']);
  assert.deepEqual(result.variables.resolved, ['learner']);
  assert.deepEqual(result.variables.unresolved, ['topic', 'tone']);
  assert.deepEqual(result.variables.unused, ['spare']);
  assert.match(result.plainText, /Guide for beginners/);
  assert.match(result.plainText, /Explain \{\{topic\}\} clearly/);
});

test('prompt-builder: single-pass substitution never re-expands {{x}} inside substituted values', () => {
  const probe = fixtures.promptBuilder.reexpansionProbe;
  const result = PromptBuilder.compilePrompt(probe);

  assert.match(result.context, /Preparing notes for literal \{\{extra\}\} token/);
  assert.match(result.task, /Summarize literal \{\{extra\}\} token with SHOULD_NOT_REPLACE_INSIDE_TOPIC/);
  assert.equal(result.context.includes('SHOULD_NOT_REPLACE_INSIDE_TOPIC'), false);
  assert.deepEqual(result.variables.unresolved, ['source_name']);
});

test('common: URL safety, filename sanitization, and safeJsonParse guards work cleanly', () => {
  assert.equal(Common.isSafePublicHttpsUrl('https://github.com/microsoft/AI-For-Beginners'), true);
  assert.equal(Common.isSafePublicHttpsUrl('http://github.com/org/repo'), false);
  assert.equal(Common.isSafePublicHttpsUrl('javascript:alert(1)'), false);
  assert.equal(Common.isSafePublicHttpsUrl('data:text/html,hi'), false);
  assert.equal(Common.isSafePublicHttpsUrl('vbscript:msgbox'), false);
  assert.equal(Common.isSafePublicHttpsUrl('https://localhost/test'), false);
  assert.equal(Common.isSafePublicHttpsUrl('https://127.0.0.1/test'), false);
  assert.equal(Common.isSafePublicHttpsUrl('https://10.0.0.1/test'), false);
  assert.equal(Common.isSafePublicHttpsUrl('https://192.168.1.1/test'), false);
  assert.equal(Common.isSafePublicHttpsUrl('https://169.254.169.254/latest'), false);
  assert.equal(Common.isSafePublicHttpsUrl('https://[::1]/'), false);
  assert.equal(Common.isSafePublicHttpsUrl('https://svc.local/api'), false);
  assert.equal(Common.isSafePublicHttpsUrl('https://meta.internal/api'), false);
  assert.equal(Common.isSafePublicHttpsUrl('https://user:pass@github.com/'), false);

  assert.equal(Common.sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(Common.sanitizeFilename('CON.txt'), 'file-CON.txt');
  assert.equal(Common.sanitizeFilename('   ', 'fallback.json'), 'fallback.json');

  const big = '{"a":"' + 'x'.repeat(200) + '"}';
  const tooBig = Common.safeJsonParse(big, 50);
  assert.equal(tooBig.ok, false);
});
