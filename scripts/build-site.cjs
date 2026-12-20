const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
process.chdir(root);

const pages = require('../src/pages.cjs');
const contact = require('../src/contact.cjs');

const nav = [
  ['/work/', 'Work'],
  ['/services/', 'Services'],
  ['/about/', 'About'],
  ['/hire/', 'Experience']
];

const link = (url, label, current) => `<a href="${url}"${current === url ? ' aria-current="page"' : ''}>${label}</a>`;

const serviceChips = contact.services.map((s, i) =>
  `<label class="chip"><input type="radio" name="${contact.entries.service}" value="${s}"${i === 0 ? ' checked' : ''}><span>${s}</span></label>`
).join('');

const channelChips = contact.channels.map((c, i) =>
  `<label class="chip"><input type="radio" name="${contact.entries.channel}" value="${c}"${i === 0 ? ' checked' : ''}><span>${c}</span></label>`
).join('');

// Reusable Inquiry Dialog (Accessible from Canvas and Subpages)
const inquiryDialogHtml = `
<div id="inquiry-dialog" class="inquiry-dialog" role="dialog" aria-modal="true" aria-labelledby="inquiry-modal-title">
  <div class="inquiry-backdrop"></div>
  <div class="inquiry-sheet" role="document">
    <div class="inquiry-drag-handle" aria-hidden="true"></div>
    <div class="inquiry-header">
      <div class="inquiry-header-text">
        <span class="eyebrow">START A PROJECT</span>
        <h2 id="inquiry-modal-title">Tell me what you need.</h2>
      </div>
      <button type="button" class="inquiry-close-btn" aria-label="Close inquiry dialog">✕</button>
    </div>
    <div class="inquiry-body">
      <p class="inquiry-intro">Have a website or digital project in mind? Share a few details and I’ll reply directly with clear scope, ideas, and next steps.</p>
      <form class="inquiry-form" action="${contact.action}" method="POST" target="hidden_form_iframe" novalidate>
        <div class="field-honeypot" aria-hidden="true" style="display:none">
          <label for="inquiry-hp">Website</label>
          <input type="text" id="inquiry-hp" name="inquiry_hp" tabindex="-1" autocomplete="off">
        </div>
        <div class="form-row duo">
          <div class="form-field">
            <label for="inquiry-name">Your Name <span class="required" aria-hidden="true">*</span></label>
            <input type="text" id="inquiry-name" name="${contact.entries.name}" required autocomplete="name" placeholder="Name or company">
            <span class="field-error" id="err-name" aria-live="polite"></span>
          </div>
          <div class="form-field">
            <label for="inquiry-email">Email Address <span class="required" aria-hidden="true">*</span></label>
            <input type="email" id="inquiry-email" name="${contact.entries.email}" required autocomplete="email" placeholder="name@domain.com">
            <span class="field-error" id="err-email" aria-live="polite"></span>
          </div>
        </div>
        <div class="form-field">
          <label>What can I help with? <span class="required" aria-hidden="true">*</span></label>
          <div class="choice-chips" role="radiogroup" aria-label="What are you reaching out about?">
            ${serviceChips}
          </div>
        </div>
        <div class="form-field">
          <label for="inquiry-details">Tell me about the project <span class="required" aria-hidden="true">*</span></label>
          <textarea id="inquiry-details" name="${contact.entries.details}" rows="3" required placeholder="A few sentences about your business, what you'd like to build, or what needs improvement."></textarea>
          <span class="field-error" id="err-details" aria-live="polite"></span>
        </div>
        <div class="form-field">
          <label>Preferred reply channel</label>
          <div class="choice-chips" role="radiogroup" aria-label="Preferred reply channel">
            ${channelChips}
          </div>
        </div>
        <div class="form-submit-row">
          <button type="submit" class="form-button">
            <span>Send inquiry</span>
            <span aria-hidden="true">→</span>
          </button>
          <p class="form-note">Direct personal reply. No marketing spam.</p>
        </div>
        <p class="form-fallback-note">Prefer the external form? <a href="${contact.fallbackUrl}" target="_blank" rel="noopener">Open Google Forms directly ↗</a></p>
      </form>
      <iframe name="hidden_form_iframe" id="hidden_form_iframe" style="display:none" tabindex="-1" aria-hidden="true"></iframe>
      <div class="inquiry-success" id="inquiry-success" hidden aria-live="polite">
        <div class="success-box">
          <span class="eyebrow" style="color:var(--accent)">01 / INQUIRY SENT</span>
          <h3>Thanks — I have what I need to take a look.</h3>
          <p>I’ll review what you shared and reply using the contact details you provided.</p>
          <div class="actions">
            <button type="button" class="form-button form-done-btn">Done</button>
            <button type="button" class="form-button form-reset-btn" style="background:transparent;border:1px solid #443e35;color:#fff">Send another inquiry ↺</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>`;

// Standard Subpage Footer
const footerHtml = `
<footer id="contact" class="contact">
  <div class="wrap">
    <div class="contact-top">
      <div>
        <span class="eyebrow">START A PROJECT</span>
        <h2>Have a project in mind?<br>Let's <span style="font-family:var(--font-serif);font-style:italic">talk.</span></h2>
      </div>
      <button type="button" class="form-button open-inquiry-btn">Start a project <span aria-hidden="true">↗</span></button>
    </div>
    <div class="contact-bottom">
      <div>Tell me a little about your business and what you need.<br>I’ll review what you share and get back to you with honest feedback and clear next steps.</div>
      <nav class="footer-links" aria-label="Footer navigation">
        <a href="/work/">Work ↗</a>
        <a href="/services/">Services ↗</a>
        <a href="/about/">About ↗</a>
        <a href="/hire/">Experience ↗</a>
        <a href="https://www.linkedin.com/in/cyrusalcala/" target="_blank" rel="noopener">LinkedIn ↗</a>
        <a href="https://github.com/cyalcala" target="_blank" rel="noopener">GitHub ↗</a>
        <a href="/lab/">The Lab ↗</a>
        <a href="/freebies/">AI Freebies River ↗</a>
        <a href="${contact.resumeUrl}" target="_blank" rel="noopener">Résumé ↗</a>
      </nav>
    </div>
    <div class="footer-name" aria-hidden="true">CYRUS ALCALA</div>
    <div style="font-family:var(--font-mono);font-size:11px;color:var(--rule);margin-top:24px">
      © 2026 Cyrus Alcala · Websites, content &amp; digital systems · Manila, Philippines
    </div>
  </div>
</footer>`;

const defaultRiverHeaderHtml = `
      <header class="river-header">
        <div class="river-header-inner">
          <a class="river-brand" href="/freebies/">
            <span class="river-brand-title">AI Freebies River</span>
            <span class="river-brand-byline">by Cyrus Alcala</span>
          </a>
          <nav class="river-nav" aria-label="AI Freebies River navigation">
            <a href="/freebies/">Discover</a>
            <a href="/freebies/learn/">Learn</a>
            <a href="/freebies/create/">Create</a>
            <a href="/freebies/build/">Build</a>
            <a href="/freebies/earn/">Earn</a>
            <a href="/freebies/connect/">Connect</a>
          </nav>
          <details class="river-mobile-nav">
            <summary>Menu</summary>
            <nav aria-label="Mobile River navigation">
              <a href="/freebies/">Discover</a>
              <a href="/freebies/learn/">Learn</a>
              <a href="/freebies/create/">Create</a>
              <a href="/freebies/build/">Build</a>
              <a href="/freebies/earn/">Earn</a>
              <a href="/freebies/connect/">Connect</a>
            </nav>
          </details>
        </div>
      </header>`;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function copyDirRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function copyLabStaticAssets(srcDir, destDir) {
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyLabStaticAssets(srcPath, destPath);
    } else if (
      entry.isFile() &&
      /\.(?:css|js|json|svg|png|webp|avif)$/i.test(entry.name) &&
      !/\.test\./i.test(entry.name)
    ) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

const version = '20260923';

// Clean ONLY generated freebies output; NEVER clean build/ (media live only in build/).
fs.rmSync('build/freebies', { recursive: true, force: true });

for (const page of pages) {
  const isHome = page.path === '/';
  const isLab = page.path === '/lab/';
  const url = isHome ? '' : page.path;
  const current = page.path.startsWith('/work/') ? '/work/' : page.path;
  const links = nav.map(([href, label]) => link(href, label, current)).join('');

  let bodyContent = '';
  if (isLab) {
    bodyContent = `
      <a class="skip" href="#main">Skip to content</a>
      ${page.body}
      ${inquiryDialogHtml}
    `;
  } else if (page.layout === 'river') {
    bodyContent = `
      <a class="skip" href="#main">Skip to content</a>
      ${page.headerHtml || defaultRiverHeaderHtml}
      <main id="main">${page.body}</main>
      ${page.footerHtml || footerHtml}
    `;
  } else {
    bodyContent = `
      <a class="skip" href="#main">Skip to content</a>
      <header class="masthead wrap">
        <a class="brand" href="/" aria-label="Cyrus Alcala home">
          cyrus alcala<span aria-hidden="true" class="accent">.</span>
          <small>WEBSITES &amp; DIGITAL PRODUCTS · MANILA</small>
        </a>
        <nav class="navlinks" aria-label="Main navigation">
          ${links}
          <button type="button" class="nav-contact open-inquiry-btn">Start a project <span aria-hidden="true">↗</span></button>
        </nav>
        <details class="mobile-nav">
          <summary>Menu <span aria-hidden="true">☰</span></summary>
          <nav aria-label="Mobile navigation">
            ${links}
            <button type="button" class="open-inquiry-btn mobile-contact-btn">Start a project ↗</button>
          </nav>
        </details>
      </header>
      <main id="main">${page.body}</main>
      ${footerHtml}
      ${inquiryDialogHtml}
    `;
  }

  const isRiver = page.layout === 'river';
  const titleSuffix = page.titleSuffix !== undefined ? page.titleSuffix : ' — Cyrus Alcala';
  const fullTitle = `${page.title}${titleSuffix}`;
  const canonicalUrl = `https://cyrusalcala.com${page.path}`;
  const ogImageUrl = page.ogImage
    ? (page.ogImage.startsWith('/') ? `https://cyrusalcala.com${page.ogImage}` : page.ogImage)
    : 'https://cyrusalcala.com/assets/social-card.png';
  const renderedTitle = isRiver ? escapeHtml(fullTitle) : fullTitle;
  const renderedOgTitle = isRiver ? escapeAttr(fullTitle) : fullTitle;
  const renderedDescription = isRiver ? escapeAttr(page.description) : page.description;
  const renderedCanonical = isRiver ? escapeAttr(canonicalUrl) : canonicalUrl;
  const renderedOgImage = isRiver ? escapeAttr(ogImageUrl) : ogImageUrl;
  const robotsTag = page.robots ? `\n  <meta name="robots" content="${escapeAttr(page.robots)}">` : '';
  const includeSiteCss = page.includeSiteCss !== false;
  const siteCssTag = includeSiteCss ? `\n  <link rel="stylesheet" href="/site.css?v=${version}">` : '';
  const extraCssTags = Array.isArray(page.css)
    ? page.css.map((href) => `\n  <link rel="stylesheet" href="${escapeAttr(href.includes('?') ? href : `${href}?v=${version}`)}">`).join('')
    : '';
  const extraJsTags = Array.isArray(page.js)
    ? page.js.map((src) => `\n  <script src="${escapeAttr(src.includes('?') ? src : `${src}?v=${version}`)}" defer></script>`).join('')
    : '';
  const headExtraTag = page.headExtra ? `\n  ${page.headExtra}` : '';
  const siteJsTag = isRiver ? '' : `\n  <script src="/site.js?v=${version}" defer></script>`;
  const defaultJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: 'Cyrus Alcala',
    url: 'https://cyrusalcala.com',
    image: 'https://cyrusalcala.com/assets/headshot-dark.webp',
    sameAs: ['https://github.com/cyalcala', 'https://www.linkedin.com/in/cyrusalcala/'],
    knowsAbout: ['Web design', 'Technical writing', 'Knowledge management', 'AI automation']
  };
  const jsonLdTag = page.jsonLd === null
    ? ''
    : `\n  <script type="application/ld+json">${JSON.stringify(page.jsonLd !== undefined ? page.jsonLd : defaultJsonLd).replace(/</g, '\\u003c')}</script>`;
  const bodyClass = page.bodyClass !== undefined
    ? page.bodyClass
    : (isRiver ? 'river-layout' : '');
  const bodyOpenTag = bodyClass ? `<body class="${escapeAttr(bodyClass)}">` : '<body>';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${renderedTitle}</title>
  <meta name="description" content="${renderedDescription}">${robotsTag}
  <link rel="canonical" href="${renderedCanonical}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${renderedOgTitle}">
  <meta property="og:description" content="${renderedDescription}">
  <meta property="og:url" content="${renderedCanonical}">
  <meta property="og:image" content="${renderedOgImage}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#ece7de">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">${siteCssTag}${extraCssTags}${siteJsTag}${extraJsTags}${headExtraTag}${jsonLdTag}
</head>
${bodyOpenTag}
  ${bodyContent}
</body>
</html>`;

  const out = isHome ? 'build/index.html' : `build${page.path}index.html`;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const isNewRiverPage = isRiver || page.bodyClass === 'river-case';
  fs.writeFileSync(out, isNewRiverPage ? html.replace(/^[\t ]+$/gm, '') : html);
}

fs.writeFileSync('build/site.css', fs.readFileSync('src/fonts.css', 'utf8') + '\n' + fs.readFileSync('src/site.css', 'utf8'));
fs.copyFileSync('src/site.js', 'build/site.js');

for (const stylesheet of ['river.css', 'home.css', 'library.css']) {
  const source = `src/freebies/${stylesheet}`;
  if (fs.existsSync(source)) {
    fs.mkdirSync('build/freebies', { recursive: true });
    fs.copyFileSync(source, `build/freebies/${stylesheet}`);
  }
}
if (fs.existsSync('src/freebies/river.js')) {
  fs.mkdirSync('build/freebies', { recursive: true });
  fs.copyFileSync('src/freebies/river.js', 'build/freebies/river.js');
}
if (fs.existsSync('src/freebies/case.css')) {
  fs.mkdirSync('build/freebies/sharing', { recursive: true });
  fs.copyFileSync('src/freebies/case.css', 'build/freebies/sharing/case.css');
}
if (fs.existsSync('src/freebies/lab')) {
  copyLabStaticAssets('src/freebies/lab', 'build/freebies/lab');
}
if (fs.existsSync('assets/freebies')) {
  copyDirRecursive('assets/freebies', 'build/freebies/assets');
}
const hasFlow = fs.existsSync('src/freebies/flow/page.cjs');
if (hasFlow) {
  copyDirRecursive('src/freebies/flow/public', 'build/freebies/flow');
  copyDirRecursive('src/freebies/flow/engine', 'build/freebies/flow/engine');
}
if (fs.existsSync('src/freebies/tools/page.cjs')) {
  require('../src/freebies/tools/build.cjs').emitTools(path.resolve('build'));
}
const toolkitHeaders = [];
if (fs.existsSync('src/freebies/toolkit/build.cjs')) {
  require('../src/freebies/toolkit/build.cjs')(root);
  for (const item of require('../src/freebies/toolkit/pages.cjs').items) {
    toolkitHeaders.push(`/freebies/toolkit/downloads/${item.id}.txt`, `  Content-Disposition: attachment; filename="${item.id}.html"`);
  }
}
if (fs.existsSync('assets/freebies-sharing')) {
  copyDirRecursive('assets/freebies-sharing', 'build/freebies/sharing');
}
if (fs.existsSync('src/freebies/assets.cjs')) {
  const freebiesAssets = require('../src/freebies/assets.cjs');
  if (typeof freebiesAssets === 'function') {
    freebiesAssets(root);
  } else if (freebiesAssets && typeof freebiesAssets.emitStaticArtifacts === 'function') {
    freebiesAssets.emitStaticArtifacts(root);
  }
  if (fs.existsSync('build/freebies/llms.txt')) {
    fs.copyFileSync('build/freebies/llms.txt', 'build/llms.txt');
  }
}

fs.writeFileSync('build/robots.txt', 'User-agent: *\nAllow: /\nSitemap: https://cyrusalcala.com/sitemap.xml\n');
fs.writeFileSync(
  'build/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    pages
      .filter((p) => p.path != '/404/' && !(p.robots && /\bnoindex\b/i.test(p.robots)))
      .map((p) => `<url><loc>https://cyrusalcala.com${p.path}</loc></url>`)
      .join('') +
    '</urlset>'
);
fs.writeFileSync('build/favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="#ece7de"/><text x="12" y="48" font-family="Georgia" font-size="55" fill="#141312">c</text><circle cx="50" cy="46" r="5" fill="#0c30ff"/></svg>');

const baseHeaders = '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: SAMEORIGIN\n/site.css\n  Cache-Control: public, max-age=0, must-revalidate\n/site.js\n  Cache-Control: public, max-age=0, must-revalidate\n/assets/*\n  Cache-Control: public, max-age=86400\n/assets/Cyrus-Alcala-Resume-2026.pdf\n  Content-Type: application/pdf\n  Content-Disposition: inline; filename="Cyrus-Alcala-Resume-2026.pdf"\n  Cache-Control: public, max-age=3600\n/llms.txt\n  Content-Type: text/plain; charset=utf-8\n  Cache-Control: public, max-age=300, must-revalidate\n';
const freebiesHeaders = [
  '/freebies/*',
  "  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
  '/freebies/toolkit/sw.js',
  '  Cache-Control: no-cache',
  '/freebies/tools/sw.js',
  '  Cache-Control: no-cache',
  '/freebies/tools/manifest.json',
  '  Cache-Control: public, max-age=300, must-revalidate',
  '/freebies/toolkit/*.webmanifest',
  '  Content-Type: application/manifest+json',
  ...toolkitHeaders,
  '/freebies/llms.txt',
  '  Content-Type: text/plain; charset=utf-8',
  '  Cache-Control: public, max-age=300, must-revalidate',
  '/freebies/data/*.json',
  '  Cache-Control: public, max-age=300, must-revalidate',
  '/freebies/data/version.json',
  '  ! Cache-Control',
  '  Cache-Control: public, max-age=60, must-revalidate',
  '/freebies/feed.xml',
  '  Content-Type: application/rss+xml; charset=utf-8',
  '  Cache-Control: public, max-age=300',
  '/freebies/assets/*',
  '  Cache-Control: public, max-age=86400',
  '/freebies/og/*',
  '  Cache-Control: public, max-age=86400',
  ''
].join('\n');
fs.writeFileSync('build/_headers', baseHeaders + freebiesHeaders);

fs.writeFileSync('build/_redirects', `/resume ${contact.resumeUrl} 302\n/resume/ ${contact.resumeUrl} 302\n`);
fs.mkdirSync('build/resume', { recursive: true });
fs.writeFileSync('build/resume/index.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cyrus Alcala — Résumé</title><meta http-equiv="refresh" content="0; url=${contact.resumeUrl}"><link rel="canonical" href="https://cyrusalcala.com${contact.resumeUrl}"><script>window.location.replace("${contact.resumeUrl}");</script></head><body><p>Opening Cyrus Alcala's résumé... If it does not open automatically, <a href="${contact.resumeUrl}">click here to view and download the PDF</a>.</p></body></html>`);
fs.copyFileSync('build/404/index.html', 'build/404.html');

if (hasFlow) require('../src/freebies/flow/page.cjs').emitOfflineManifest(path.resolve('build'));
if (fs.existsSync('src/freebies/tools/build.cjs')) require('../src/freebies/tools/build.cjs').emitOfflineManifest(path.resolve('build'));

console.log(`Built ${pages.length} static pages with shared assets.`);
