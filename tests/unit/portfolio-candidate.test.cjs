'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { calculate } = require('../e2e/helpers/portrait-check.cjs');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'build-portfolio-candidate');

function ensureBuilt() {
  if (!fs.existsSync(path.join(OUT, 'index.html'))) {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-portfolio-candidate.cjs')], { cwd: ROOT });
  }
}

const FORBIDDEN_IDENTITY = [
  /creative\s+director/i,
  /film\s+director/i,
  /\bfilmmaker\b/i,
  /\bproducer\b/i,
  /agency\s+founder/i,
  /production\s+studio/i,
  /paid[- ]ads\s+specialist/i,
  /director\s*&\s*editor/i,
  /the\s+director['’]s\s+portfolio/i
];

function collectHtmlFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectHtmlFiles(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

test('portrait-check geometry formula rejects old 4:4.4/34% crop and passes 4:5/12% crop', () => {
  const before = calculate({ W: 768, H: 1365, w: 400, h: 440, x: 0.5, y: 0.34 });
  const after = calculate({ W: 768, H: 1365, w: 400, h: 500, x: 0.5, y: 0.12 });
  assert.equal(before.pass, false);
  assert.equal(before.headroomPct, -6.38);
  assert.equal(after.pass, true);
  assert.equal(after.headroomPct, 7.75);
});

test('portfolio candidate builds all required public routes, PDFs, local fonts and media', () => {
  ensureBuilt();
  const required = [
    'index.html',
    'about/index.html',
    'contact/index.html',
    'hire/index.html',
    'work/index.html',
    'work/skincare-study/index.html',
    'work/coffee-study/index.html',
    'work/still-to-story/index.html',
    'work/techwriter-bot/index.html',
    'work/va-freelance-hub/index.html',
    'work/hvac-ad-crew/index.html',
    'work/cyrusalcala/index.html',
    'work/video/index.html',
    'services/index.html',
    'industries/index.html',
    'video-ads/index.html',
    'lab/index.html',
    'lab/projects/index.html',
    'lab/services/index.html',
    'lab/lighting/index.html',
    'useful-stuff/index.html',
    'useful-stuff/website-clarity-check/index.html',
    'resume/index.html',
    '404.html',
    'sitemap.xml',
    'robots.txt',
    '_redirects',
    '_headers',
    'fonts.css',
    'site.css',
    'site.js',
    'assets/social-card-cyrus.png',
    'assets/Cyrus-Alcala-Resume-2026.pdf',
    'assets/Google-AI-Professional-Certificate.pdf',
    'assets/frame/cyrus-black-sweater.webp',
    'assets/frame/serum-packshot.webp',
    'assets/frame/coffee-study.webp',
    'assets/frame/from-still-to-story.webp',
    'assets/frame/still-source-preview.webp',
    'assets/frame/still-source.png',
    'assets/frame/skincare-study.mp4',
    'assets/frame/coffee-study.mp4',
    'assets/frame/from-still-to-story.mp4'
  ];
  for (const rel of required) {
    const full = path.join(OUT, rel);
    assert.ok(fs.existsSync(full), `Missing candidate output: ${rel}`);
    assert.ok(fs.statSync(full).size > 0, `Empty candidate output: ${rel}`);
  }
  const repoPdf = fs.readFileSync(path.join(ROOT, 'assets/Cyrus-Alcala-Resume-2026.pdf'));
  const outPdf = fs.readFileSync(path.join(OUT, 'assets/Cyrus-Alcala-Resume-2026.pdf'));
  assert.equal(outPdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(
    crypto.createHash('sha256').update(outPdf).digest('hex'),
    crypto.createHash('sha256').update(repoPdf).digest('hex')
  );
});

test('every candidate HTML page has one H1, local fonts only, and zero unsupported identity claims', () => {
  ensureBuilt();
  const files = collectHtmlFiles(OUT);
  assert.ok(files.length >= 24);
  for (const file of files) {
    const rel = path.relative(OUT, file);
    const html = fs.readFileSync(file, 'utf8');
    const h1Count = (html.match(/<h1\b/gi) || []).length;
    assert.equal(h1Count, 1, `${rel} must have exactly one H1 (found ${h1Count})`);
    assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/i, `${rel} must not load third-party font tracking URLs`);
    for (const pattern of FORBIDDEN_IDENTITY) {
      assert.doesNotMatch(html, pattern, `${rel} matched forbidden identity claim ${pattern}`);
    }
    // Never expose personal phone number from résumé PDF on public HTML pages
    assert.doesNotMatch(html, /\+63\s*969\s*482\s*0607/, `${rel} must not expose private phone number`);
  }
});

test('Home and About contain verbatim owner positioning, writing sample and contact copy', () => {
  ensureBuilt();
  const home = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
  const about = fs.readFileSync(path.join(OUT, 'about/index.html'), 'utf8');

  assert.match(home, /<title>Cyrus Alcala \| Technical Writing &amp; Customer Service<\/title>/);
  assert.ok(home.includes('I write guides people can follow and help customers solve problems. I also build websites and edit videos.'));
  assert.ok(home.includes('Your original photo is intact. The page hides the top to fit a shorter frame. You don’t need to upload a new photo. I’ll adjust the framing and check it on mobile and desktop.'));
  assert.ok(home.includes('Keep the top of a portrait in view'));
  assert.ok(home.includes('Open the original photo. If you can see all your hair, you can keep the file.'));
  assert.ok(home.includes('The portrait is tall, but the page uses a shorter frame. Set the portrait to 4:5 and anchor it near the top. Check the same component on Home and About. Keep the change separate from the video thumbnails.'));
  assert.ok(home.includes('What would you like help with?'));
  assert.ok(home.includes('Send me the question, document, website or video you’re working on and tell me what you want people to understand.'));
  assert.equal((home.match(/data-portrait="profile"/g) || []).length, 1, 'Home must mark only the active profile portrait with data-portrait="profile"');

  assert.ok(about.includes('I work in technical writing and customer service. When the same question keeps coming up, I look for the step that needs a clearer explanation.'));
  assert.ok(about.includes('I also build websites and edit videos. Sometimes a short walkthrough is the easiest way to show someone what to do.'));
  assert.ok(about.includes('At Insight Direct, I worked with subject experts to turn procedures into searchable articles and technical guides.'));
  assert.ok(about.includes('At IntouchCX and SYKES, I helped customers resolve issues, documented cases and shared escalation details.'));
  assert.equal((about.match(/data-portrait="profile"/g) || []).length, 1, 'About must mark only the active profile portrait with data-portrait="profile"');
});

test('scoped live-portrait-patch.css targets only founder/profile portraits without global img rules', () => {
  const css = fs.readFileSync(path.join(ROOT, 'portfolio-candidate/live-portrait-patch.css'), 'utf8');
  assert.match(css, /\.cinema-founder\s+figure\s*>\s*img/);
  assert.match(css, /aspect-ratio:\s*4\s*\/\s*5/);
  assert.match(css, /object-position:\s*50%\s+12%/);
  assert.match(css, /max-height:\s*none/);
  assert.doesNotMatch(css, /^\s*(?:img|figure)\s*\{/m, 'Must not apply global img/figure cropping');
});
