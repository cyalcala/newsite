'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const searchDirs = [
  path.join(root, 'tests', 'unit'),
  path.join(root, 'tests', 'contract'),
  path.join(root, 'tests', 'integration')
];

const TEST_FILE_RE = /\.test\.(?:c?js|mjs|c?ts|mts)$/;

function collectTests(dir, out) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTests(full, out);
    } else if (entry.isFile() && TEST_FILE_RE.test(entry.name)) {
      out.push(full);
    }
  }
}

const files = [];
for (const dir of searchDirs) {
  collectTests(dir, files);
}

if (files.length === 0) {
  console.error('No tests found under tests/unit, tests/contract, or tests/integration.');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  cwd: root,
  stdio: 'inherit'
});

process.exit(result.status === null ? 1 : result.status);
