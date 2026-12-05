'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const host = 'cyrusalcala.com';
const casePath = 'work/ai-freebies-river';
const build = path.resolve(__dirname, '../build');
const release = fs.mkdtempSync(path.join(os.tmpdir(), 'river-route-'));
const assets = path.join(release, 'assets');
const sharedPath = '/freebies/portfolio-assets';
const shared = path.join(assets, sharedPath.slice(1));

for (const directory of ['freebies', casePath]) {
  fs.cpSync(path.join(build, directory), path.join(assets, directory), { recursive: true });
}

const stylesheet = fs.readFileSync(path.join(build, 'site.css'), 'utf8');
fs.mkdirSync(path.join(shared, 'fonts'), { recursive: true });
const fonts = new Set(Array.from(stylesheet.matchAll(/\/assets\/fonts\/([\w.-]+\.woff2)/g), (match) => match[1]));
for (const font of fonts) {
  fs.copyFileSync(path.join(build, 'assets/fonts', font), path.join(shared, 'fonts', font));
}
fs.writeFileSync(path.join(shared, 'site.css'), stylesheet.replaceAll('/assets/fonts/', `${sharedPath}/fonts/`));
fs.copyFileSync(path.join(build, 'site.js'), path.join(shared, 'site.js'));

for (const file of fs.readdirSync(assets, { recursive: true })) {
  if (!file.endsWith('.html')) continue;
  const destination = path.join(assets, file);
  const markup = fs.readFileSync(destination, 'utf8')
    .replaceAll('href="/site.css?', `href="${sharedPath}/site.css?`)
    .replaceAll('src="/site.js?', `src="${sharedPath}/site.js?`);
  fs.writeFileSync(destination, markup);
}

require('../src/freebies/flow/page.cjs').emitOfflineManifest(assets, { sharedBase: sharedPath });

const headers = fs.readFileSync(path.join(build, '_headers'), 'utf8').trimEnd().split(/\n(?=\/)/);
const scopedHeaders = headers.filter((rule) => rule.startsWith('/*\n') || rule.startsWith('/freebies/'));
scopedHeaders.push(`${sharedPath}/fonts/*\n  Cache-Control: public, max-age=86400`);
fs.writeFileSync(path.join(assets, '_headers'), `${scopedHeaders.join('\n')}\n`);
fs.writeFileSync(path.join(assets, '404.html'), `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page not found – AI Freebies River</title></head>
<body><main><h1>Page not found</h1><a href="/freebies/">Return to AI Freebies River</a></main></body>
</html>
`);

const sitemap = fs.readFileSync(path.join(build, 'sitemap.xml'), 'utf8');
const riverSitemap = sitemap.replace(/<url><loc>([^<]+)<\/loc><\/url>/g, (entry, url) => {
  return url.startsWith(`https://${host}/freebies/`) ? entry : '';
});
fs.writeFileSync(path.join(assets, 'freebies/sitemap.xml'), riverSitemap);

const config = {
  name: 'ai-freebies-river-static',
  compatibility_date: '2026-11-28',
  workers_dev: false,
  preview_urls: false,
  routes: ['freebies', casePath].flatMap((prefix) => [prefix, `${prefix}/*`])
    .map((prefix) => ({ pattern: `${host}/${prefix}`, zone_name: host })),
  assets: {
    directory: './assets',
    html_handling: 'auto-trailing-slash',
    not_found_handling: '404-page',
  },
};

const configPath = path.join(release, 'wrangler.json');
fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
console.log(configPath);
