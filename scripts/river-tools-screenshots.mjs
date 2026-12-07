// Capture River Tools screenshots (desktop 1280x800, mobile 390x844) into docs.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const root = '/home/antigravity/cyalcala/newsite';
const out = root + '/docs/freebies/river-next/screenshots';
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, ['tests/e2e/helpers/static-server.mjs'], { cwd: root, env: { ...process.env, E2E_PORT: '4191', E2E_HOST: '127.0.0.1' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const pages = [['tools-index', '/freebies/tools/'], ['tool-resize', '/freebies/tools/resize-image/'], ['tool-dedupe', '/freebies/tools/remove-duplicate-lines/'], ['workflows', '/freebies/tools/workflows/'], ['canvas', '/freebies/tools/canvas/'], ['compass', '/freebies/compass/'], ['signal', '/freebies/signal/']];
try {
  for (const [vp, opts] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
    const ctx = await browser.newContext({ ...opts, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    for (const [name, path] of pages) {
      const res = await page.goto('http://127.0.0.1:4191' + path, { waitUntil: 'networkidle' });
      if (!res.ok()) { console.log('skip', path, res.status()); continue; }
      if (name === 'tool-dedupe') { await page.fill('#rt-input', 'pear\napple\npear\nbanana'); await page.waitForSelector('#rt-output:not([hidden])'); }
      await page.screenshot({ path: `${out}/${name}-${vp}.png`, fullPage: false });
      console.log('ok', name, vp);
    }
    await ctx.close();
  }
} finally { await browser.close(); server.kill(); }
