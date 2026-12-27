'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { buildAllPages } = require('../portfolio-candidate/pages.cjs');
const contact = require('../portfolio-candidate/contact.cjs');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'portfolio-candidate');
const OUT = path.join(ROOT, 'build-portfolio-candidate');

function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const srcPath = path.join(from, entry.name);
    const dstPath = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(srcPath, dstPath);
    else fs.copyFileSync(srcPath, dstPath);
  }
}

async function emitSocialCard(outPath) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <rect width="1200" height="630" fill="#F7F4EC"/>
    <line x1="72" y1="112" x2="1128" y2="112" stroke="#D1CBC0" stroke-width="1"/>
    <text x="72" y="84" font-family="Georgia, serif" font-size="34" fill="#191916">CA<tspan fill="#A13D26">.</tspan></text>
    <text x="164" y="80" font-family="monospace" font-size="16" letter-spacing="2" fill="#59564E">QUEZON CITY, PH</text>
    <text x="72" y="218" font-family="monospace" font-size="18" letter-spacing="3" fill="#A13D26">TECHNICAL WRITING  /  CUSTOMER SERVICE</text>
    <text x="72" y="330" font-family="Georgia, serif" font-size="108" fill="#191916">Cyrus <tspan font-style="italic">Alcala</tspan><tspan fill="#A13D26">.</tspan></text>
    <text x="72" y="406" font-family="sans-serif" font-size="28" fill="#3E3C36">I write guides people can follow and help customers solve problems.</text>
    <text x="72" y="448" font-family="sans-serif" font-size="28" fill="#3E3C36">I also build websites and edit videos.</text>
    <line x1="72" y1="530" x2="1128" y2="530" stroke="#D1CBC0" stroke-width="1"/>
    <text x="72" y="576" font-family="monospace" font-size="18" fill="#59564E">cyrusalcala.com</text>
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  // 1. Copy candidate CSS, JS, local OFL fonts and verified frame media
  for (const f of ['fonts.css', 'site.css', 'site.js']) {
    fs.copyFileSync(path.join(SRC, f), path.join(OUT, f));
  }
  copyDir(path.join(SRC, 'assets'), path.join(OUT, 'assets'));

  // 2. Copy shared verified public documents & project screenshots from existing repo assets
  fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
  const sharedFiles = [
    ['assets/Cyrus-Alcala-Resume-2026.pdf', 'assets/Cyrus-Alcala-Resume-2026.pdf'],
    ['build/assets/Google-AI-Professional-Certificate.pdf', 'assets/Google-AI-Professional-Certificate.pdf']
  ];
  for (const [srcRel, dstRel] of sharedFiles) {
    const srcAbs = path.join(ROOT, srcRel);
    if (fs.existsSync(srcAbs)) fs.copyFileSync(srcAbs, path.join(OUT, dstRel));
  }
  copyDir(path.join(ROOT, 'build/assets/projects'), path.join(OUT, 'assets/projects'));

  // Emit clean CA. favicon (SVG)
  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="8" fill="#F7F4EC"/>
    <text x="8" y="44" font-family="Georgia, serif" font-size="34" fill="#191916">CA<tspan fill="#A13D26">.</tspan></text>
  </svg>\n`;
  fs.writeFileSync(path.join(OUT, 'favicon.svg'), faviconSvg);

  // Generate personal social preview card (1200x630 PNG)
  await emitSocialCard(path.join(OUT, 'assets', 'social-card-cyrus.png'));

  // 3. Emit all HTML pages
  const pages = buildAllPages();
  for (const page of pages) {
    const outFile = page.route === '/'
      ? path.join(OUT, 'index.html')
      : page.route.endsWith('.html')
        ? path.join(OUT, page.route.replace(/^\//, ''))
        : path.join(OUT, page.route.replace(/^\//, ''), 'index.html');
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, page.html);
  }

  // 4. Emit sitemap.xml, robots.txt, _redirects, _headers
  const sitemapUrls = pages
    .filter((p) => !p.noindex && p.route !== '/resume/')
    .map((p) => `<url><loc>${contact.siteUrl}${p.route}</loc></url>`)
    .join('');
  fs.writeFileSync(
    path.join(OUT, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemapUrls}</urlset>\n`
  );
  fs.writeFileSync(
    path.join(OUT, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${contact.siteUrl}/sitemap.xml\n`
  );
  fs.writeFileSync(
    path.join(OUT, '_redirects'),
    `/resume ${contact.resumeUrl} 302\n/resume/ ${contact.resumeUrl} 302\n`
  );
  fs.writeFileSync(
    path.join(OUT, '_headers'),
    `/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: SAMEORIGIN\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'self'; base-uri 'self'\n/assets/*\n  Cache-Control: public, max-age=86400\n`
  );

  console.log(`Built isolated portfolio candidate: ${pages.length} HTML routes in ${path.relative(ROOT, OUT)}/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
