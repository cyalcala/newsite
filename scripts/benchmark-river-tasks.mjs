import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createStaticServer } from '../tests/e2e/helpers/static-server.mjs';

const [buildDir, reportPath] = process.argv.slice(2);
if (!buildDir || !reportPath) throw new Error('Usage: node scripts/benchmark-river-tasks.mjs BUILD_DIRECTORY REPORT.json');
const server = createStaticServer({ buildDir });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch();
  const samples = [];
  const hasFlow = await fs.access(path.join(buildDir, 'freebies/flow/index.html')).then(() => true, () => false);
  const tasks = [
    ['Export a square poster', '/freebies/toolkit/poster/', '#poster-title', 2, async (page) => {
      await page.locator('#poster-title').fill('Manila studio open day');
      const png = await download(page, page.locator('#poster [data-export]'));
      const meta = await sharp(png).metadata();
      if (meta.format !== 'png' || meta.width !== 1080 || meta.height !== 1080) throw new Error('Invalid poster dimensions');
    }],
    ['Find ComfyUI license evidence', '/freebies/', '#river-hero-search', 3, async (page) => {
      await page.locator('#river-hero-search').fill('ComfyUI');
      await page.locator('#river-hero-search').press('Enter');
      await page.locator('a[href="/freebies/r/comfyui/"]:visible').first().click();
      const evidence = await page.getByRole('link', { name: /license evidence/i, includeHidden: true }).getAttribute('href');
      if (!evidence?.includes('ComfyUI/blob/master/LICENSE')) throw new Error('Missing evidence link');
    }],
  ];
  if (hasFlow) {
    const jpeg = await sharp({ create: { width: 1800, height: 900, channels: 3, background: 'red' } }).jpeg().toBuffer();
    const png = await sharp({ create: { width: 100, height: 200, channels: 3, background: 'blue' } }).png().toBuffer();
    tasks.push(['Prepare two photos for submission', '/freebies/flow/', 'input[type=file]', 2, async (page) => {
      await page.locator('input[type=file]').setInputFiles([
        { name: 'first.jpg', mimeType: 'image/jpeg', buffer: jpeg },
        { name: 'second.png', mimeType: 'image/png', buffer: png },
      ]);
      const pdf = await download(page, page.getByRole('link', { name: /download PDF/i }));
      if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('Missing PDF');
    }]);
  }
  for (const [device, viewport] of Object.entries({ desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } })) {
    for (const [task, route, firstAction, interactions, execute] of tasks) {
      for (let trial = 1; trial <= 3; trial++) {
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block', hasTouch: device === 'mobile' });
        try {
          const start = performance.now();
          await page.goto(base + route, { waitUntil: 'domcontentloaded' });
          await page.locator(firstAction).waitFor({ state: 'attached' });
          const firstActionMs = Math.round(performance.now() - start);
          await execute(page);
          samples.push({ device, task, trial, firstActionMs, finishMs: Math.round(performance.now() - start), interactions });
        } finally {
          await page.close();
        }
      }
    }
  }
  await fs.writeFile(reportPath, JSON.stringify({
    browser: browser.version(), capturedAt: new Date().toISOString(), methodology:
      'Three serial fresh Chromium contexts per viewport and task on localhost. Wall times are automated lab observations with no CPU or network throttling. First action is DOM availability. Interactions count text entry, submission, file selection and download from stated entry route. No human think time or OS chooser interaction is measured.',
    hasFlow, samples,
  }, null, 2) + '\n');
} finally {
  await browser?.close();
  server.close();
}

async function download(page, control) {
  const pending = page.waitForEvent('download');
  await control.click();
  return fs.readFile(await (await pending).path());
}
