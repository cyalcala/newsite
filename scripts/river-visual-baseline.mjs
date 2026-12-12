import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createStaticServer } from '../tests/e2e/helpers/static-server.mjs';

const [mode, baselineDir, target] = process.argv.slice(2);
if (!['capture', 'compare'].includes(mode) || !baselineDir || !target) {
  throw new Error('Usage: node scripts/river-visual-baseline.mjs capture BASELINE_BUILD OUTPUT_DIR | compare BASELINE_BUILD CANDIDATE_BUILD');
}
const viewports = {
  desktop: { viewport: { width: 1280, height: 800 } },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const fullPages = [
  '/', '/about/', '/work/ai-freebies-river/', '/freebies/', '/freebies/about/',
  '/freebies/catalog/', '/freebies/r/comfyui/', '/freebies/library/', '/freebies/lab/',
  '/freebies/toolkit/', '/freebies/toolkit/poster/', '/freebies/lab/prompt-builder/pocket-guide/',
];
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const actualRoutes = (await readdir(baselineDir, { recursive: true }))
  .filter((name) => name.endsWith('.html') && name !== 'resume/index.html')
  .sort()
  .map((name) => '/' + name.replace(/index\.html$/, ''));
const states = [
  ['catalog-filtered', '/freebies/catalog/?q=video'],
  ['catalog-empty', '/freebies/catalog/?q=unlikely-matching-goal-028'],
  ['catalog-filters-open', '/freebies/catalog/', async (page) => {
    await page.locator('details').filter({ hasText: 'Filters' }).first().locator('summary').click();
  }],
  ['catalog-stale', '/freebies/catalog/', null, 'stale'],
  ['catalog-error', '/freebies/catalog/', null, 'error'],
  ['catalog-update', '/freebies/catalog/', null, 'update'],
  ['saved-empty', '/freebies/saved/'],
  ['hero-motion', '/freebies/'],
  ['contact-focus', '/hire/', async (page) => {
    await page.locator('.open-inquiry-btn').first().focus();
  }],
];
const jobs = (mode === 'capture' ? actualRoutes : fullPages.filter((route) =>
  actualRoutes.includes(route)))
  .map((route) => ({ name: route, route }));
for (const [name, route, act, version] of states) jobs.push({ name, route, act, version });

async function host(buildDir) {
  const server = createStaticServer({ buildDir });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}
const baseline = await host(baselineDir);
const candidate = mode === 'compare' ? await host(target) : null;
let browser;
try {
  if (mode === 'capture') await mkdir(target, { recursive: true });
  browser = await chromium.launch();
  const records = await Promise.all(Object.entries(viewports).map(async ([device, settings]) => {
    const page = await browser.newPage({
      ...settings, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'reduce', serviceWorkers: 'block',
    });
    await page.clock.setFixedTime(new Date('2026-12-05T07:17:09Z'));
    const rows = [];
    for (const job of jobs) {
      const first = await screenshot(page, baseline.url, job, device);
      if (mode === 'compare') {
        const second = await screenshot(page, candidate.url, job, device);
        if (first.hash !== second.hash) throw new Error(`${device} ${job.name}: protected pixels changed`);
      } else {
        const file = `${device}-${String(rows.length).padStart(3, '0')}.webp`;
        await sharp(first.png).webp({ quality: 85 }).toFile(path.join(target, file));
        rows.push({ route: job.route, state: job.name, file, width: first.width, height: first.height, pixelSha256: first.hash });
      }
    }
    if (mode === 'capture') {
      const menu = await screenshot(page, baseline.url, {
        route: '/freebies/', name: 'open-menu',
        act: (page) => page.locator(device === 'mobile' ? '.river-mobile-summary' : '.river-home-more summary').press('Enter'),
      }, device);
      const file = `${device}-open-menu.webp`;
      await sharp(menu.png).webp({ quality: 85 }).toFile(path.join(target, file));
      rows.push({ route: '/freebies/', state: 'open-menu', file, width: menu.width, height: menu.height, pixelSha256: menu.hash });
    } else {
      const menu = async (origin) => {
        await page.goto(origin + '/freebies/');
        await page.locator(device === 'mobile' ? '.river-mobile-summary' : '.river-home-more summary').press('Enter');
        const nav = page.getByRole('navigation', { name: device === 'mobile' ? 'Mobile River navigation' : 'More River pages' });
        return nav.getByRole('link').evaluateAll((links) => links.map((link) => [link.textContent, link.getAttribute('href')]));
      };
      const before = await menu(baseline.url);
      const after = await menu(candidate.url);
      const expected = path.resolve(baselineDir) === path.resolve(target) ? before : [...before, ['River Flow', '/freebies/flow/']];
      if (JSON.stringify(after) !== JSON.stringify(expected)) {
        throw new Error(`${device} home menu was changed beyond the approved append`);
      }
    }
    console.log(`${device}: ${jobs.length + 1} captures or menu states ${mode === 'capture' ? 'saved' : 'verified'}`);
    return [device, rows];
  }));
  if (mode === 'capture') {
    await writeFile(path.join(target, 'screenshots.json'), JSON.stringify({
      chromium: browser.version(), viewports, captures: Object.fromEntries(records),
    }, null, 2) + '\n');
  }
} finally {
  await browser?.close();
  baseline.server.close();
  candidate?.server.close();
}

async function screenshot(page, origin, job, device) {
  const versionGlob = '**/freebies/data/version.json';
  await page.unroute(versionGlob);
  if (job.version) {
    await page.route(versionGlob, async (route) => {
      if (job.version === 'error') return route.fulfill({ status: 503, body: 'Unavailable' });
      const json = await readFile(path.join(baselineDir, 'freebies/data/version.json'), 'utf8').then(JSON.parse);
      if (job.version === 'stale') json.pipeline_status = 'stale';
      if (job.version === 'update') json.catalog_version += 1;
      return route.fulfill({ json });
    });
  }
  await page.emulateMedia({ reducedMotion: job.name === 'hero-motion' ? 'no-preference' : 'reduce' });
  const response = await page.goto(origin + job.route, { waitUntil: 'load' });
  if (!response?.ok()) throw new Error(`${device} failed to load ${job.route}`);
  if (job.act) await job.act(page);
  if (job.version) {
    await page.getByText({
      stale: 'Catalog snapshot is stale.',
      error: 'Retry update check',
      update: 'New discoveries available',
    }[job.version], { exact: false }).first().waitFor();
  }
  const fullPage = fullPages.includes(job.route) && job.name === job.route;
  await page.evaluate(async (fullPage) => {
    if (fullPage) for (const image of document.images) image.loading = 'eager';
    await Promise.allSettled([...document.images].filter((image) => fullPage || image.complete).map((image) => image.decode()));
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, fullPage);
  const png = await page.screenshot({ fullPage, animations: 'disabled' });
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { png, hash: sha256(data), width: info.width, height: info.height };
}
