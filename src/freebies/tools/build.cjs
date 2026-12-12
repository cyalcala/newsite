'use strict';

// Emits River Tools browser assets into build/freebies/tools/:
//   app.mjs, runtime.mjs, worker.mjs, passport.mjs, tools.js, tools.css, sw.js,
//   engine/{core,compose}.mjs, engine/ops/*.mjs, engine/vendor/pdf-lib.mjs (+ licence),
//   manifest.json (contracts without code), offline-cache.json.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { loadManifest } = require('./page.cjs');

const src = __dirname;
const repo = path.resolve(__dirname, '..', '..', '..');

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function emitTools(buildRoot) {
  const out = path.join(buildRoot, 'freebies', 'tools');
  fs.mkdirSync(out, { recursive: true });
  for (const name of fs.readdirSync(path.join(src, 'public'))) {
    if (name === 'sw.js') continue;
    copy(path.join(src, 'public', name), path.join(out, name));
  }
  for (const name of ['core.mjs', 'compose.mjs']) copy(path.join(src, 'engine', name), path.join(out, 'engine', name));
  for (const name of fs.readdirSync(path.join(src, 'engine', 'ops'))) {
    if (name.endsWith('.mjs')) copy(path.join(src, 'engine', 'ops', name), path.join(out, 'engine', 'ops', name));
  }
  const pdfLib = path.join(repo, 'node_modules', 'pdf-lib', 'dist', 'pdf-lib.esm.min.js');
  if (fs.existsSync(pdfLib)) {
    const pkg = JSON.parse(fs.readFileSync(path.join(repo, 'node_modules', 'pdf-lib', 'package.json'), 'utf8'));
    if (pkg.version !== '1.17.1') throw new Error(`pdf-lib ${pkg.version} is not the reviewed 1.17.1`);
    copy(pdfLib, path.join(out, 'engine', 'vendor', 'pdf-lib.mjs'));
    copy(path.join(repo, 'node_modules', 'pdf-lib', 'LICENSE.md'), path.join(out, 'engine', 'vendor', 'pdf-lib.LICENSE.txt'));
  }
  const manifest = loadManifest();
  const doc = {
    name: 'River Tools', contractVersion: manifest.contractVersion, generated: 'build',
    privacy: 'Every tool runs in the visitor’s browser. No tool performs network requests with user input; network is false for every contract.',
    counts: { tools: manifest.tools.length, workflows: manifest.workflows.length },
    types: ['none', 'text', 'file', 'image', 'pdf', 'audio', 'T[] (list)'], subtyping: 'image, pdf, audio <: file; lists are covariant',
    composition: 'See /freebies/tools/workflows/ and engine/compose.mjs: seq, each (bounded concurrency), all, branch, repeat (bounded), verify.',
    tools: manifest.tools.map((t) => ({ ...t, url: '/freebies/tools/' + t.slug + '/' })),
    workflows: manifest.workflows,
  };
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(doc));
  require('./compass.cjs').emitCompassData(buildRoot);
}

/** Opt-in offline cache for River Pocket: engine, UI, every tool page. Never user files. */
function emitOfflineManifest(buildRoot) {
  const root = path.resolve(buildRoot);
  const dir = path.join(root, 'freebies', 'tools');
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir, { recursive: true })
    .map((n) => n.split(path.sep).join('/'))
    .filter((n) => fs.statSync(path.join(dir, n)).isFile() && !['sw.js', 'offline-cache.json'].includes(n) && !n.endsWith('.LICENSE.txt'))
    .map((n) => '/freebies/tools/' + n.replace(/index\.html$/, ''));
  files.push('/freebies/river.css', '/freebies/river.js', '/favicon.svg', '/freebies/assets/reference-river.avif', '/freebies/assets/reference-river-mobile.avif');
  const fontDir = path.join(root, 'assets', 'fonts');
  if (fs.existsSync(fontDir)) for (const f of fs.readdirSync(fontDir)) files.push('/assets/fonts/' + f);
  const available = [...new Set(files)].filter((u) => {
    const p = path.join(root, u.endsWith('/') ? u + 'index.html' : u);
    return fs.existsSync(p);
  }).sort();
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  for (const u of available) {
    const buf = fs.readFileSync(path.join(root, u.endsWith('/') ? u + 'index.html' : u));
    bytes += buf.length;
    hash.update(u).update(buf);
  }
  const version = hash.digest('hex');
  fs.writeFileSync(path.join(dir, 'offline-cache.json'), JSON.stringify({ version, bytes, files: available }));
  const worker = fs.readFileSync(path.join(src, 'public', 'sw.js'), 'utf8');
  fs.writeFileSync(path.join(dir, 'sw.js'), worker.replace('__BUILD_DIGEST__', version));
}

module.exports = { emitTools, emitOfflineManifest };
