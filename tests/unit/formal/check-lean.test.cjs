'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Test the checker itself. A fixture compiler does not establish any Lean theorem.
test('Lean verification requires a successful compiler and an axiom report for every theorem', (t) => {
  const fixture = mkdtempSync(path.join(tmpdir(), 'river-lean-check-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const compiler = `#!/usr/bin/env node
const fs = require('node:fs');
if (process.env.FIXTURE === 'crash') process.exit(1);
if (process.env.FIXTURE === 'silent') process.exit(0);
const source = fs.readFileSync(process.argv.at(-1), 'utf8');
for (const [, theorem] of source.matchAll(/^#print axioms (.+)$/gm)) {
  const axiom = process.env.FIXTURE === 'forbidden' ? 'unsound' : 'propext';
  console.log("'" + theorem + "' depends on axioms: [" + axiom + "]");
}
`;
  writeFileSync(path.join(fixture, 'lake'), compiler, { mode: 0o755 });
  for (const [scenario, expectedStatus] of [['crash', 1], ['silent', 1], ['forbidden', 1], ['safe', 0]]) {
    const result = spawnSync('bash', ['formal/check-lean.sh'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: fixture + path.delimiter + process.env.PATH, RIVER_MATHLIB_PROJECT: fixture, FIXTURE: scenario },
    });
    assert.equal(result.status, expectedStatus, scenario + '\n' + result.stdout + result.stderr);
  }
});
