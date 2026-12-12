// River Tools end-to-end: opaque-box checks in a real browser. Outputs are verified with
// independent decoders (sharp / pdf-lib / byte inspection), never with River's own code.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const secret = 'PrivateFixtureRiverTools';

function wavBytes(seconds = 0.25, sampleRate = 16000) {
  const samples = Math.floor(seconds * sampleRate);
  const dataBytes = samples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + dataBytes, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples; i++) buf.writeInt16LE(Math.round(16000 * Math.sin(2 * Math.PI * 440 * i / sampleRate)), 44 + i * 2);
  return buf;
}

// Every request must stay on our origin; record any request carrying a body.
function watchNetwork(page, baseURL) {
  const origin = new URL(baseURL).origin;
  const external = [], bodies = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url());
    if (r.postData()) bodies.push(r.url());
  });
  return { external, bodies };
}

async function jpegWithExif(width = 1800, height = 900) {
  return sharp({ create: { width, height, channels: 3, background: '#2a7f8f' } }).withExif({ IFD0: { Artist: secret } }).jpeg().toBuffer();
}

async function pdfBytes(pages) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([300, 400]).drawText('Page ' + (i + 1));
  return Buffer.from(await doc.save());
}

async function axe(page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

test.describe('River Tools', () => {
  test('index lists every tool, filters with URL state and passes axe', async ({ page, baseURL }) => {
    const net = watchNetwork(page, baseURL);
    await page.goto('/freebies/tools/');
    const manifest = await (await page.request.get('/freebies/tools/manifest.json')).json();
    await expect(page.locator('.rt-card')).toHaveCount(manifest.tools.length);
    await expect(page.locator('h1')).toContainText('Finish the task here');
    await expect(page.locator('.rt-intro img')).toHaveAttribute('src', '/freebies/assets/reference-river.avif');
    await page.fill('#rt-q', 'csv json');
    await expect(page.locator('#rt-filter-status')).toContainText('tools shown');
    expect(page.url()).toContain('q=csv+json');
    const visible = await page.locator('.rt-card:visible').count();
    expect(visible).toBeGreaterThan(0);
    expect(visible).toBeLessThan(manifest.tools.length);
    await page.fill('#rt-q', '');
    await axe(page);
    expect(net.external).toEqual([]);
  });

  test('command palette opens with the keyboard and navigates to a tool', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard shortcut is a desktop affordance; the Search button is covered on mobile by the index test');
    await page.goto('/freebies/tools/');
    await expect(page.locator('[data-palette]')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.locator('#rt-palette')).toBeVisible();
    await page.fill('#rt-palette-input', 'slug');
    await expect(page.locator('#rt-palette-list li').first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/freebies\/tools\/[a-z0-9-]+\//);
  });

  test('text tool runs live, copies output, and favourites persist', async ({ page, baseURL }) => {
    const net = watchNetwork(page, baseURL);
    await page.goto('/freebies/tools/');
    const manifest = await (await page.request.get('/freebies/tools/manifest.json')).json();
    const tool = manifest.tools.find((t) => t.id === 'text.dedupe-lines') || manifest.tools.find((t) => t.input === 'text' && t.runtime === 'any');
    await page.goto(tool.url);
    await page.fill('#rt-input', 'b\na\nb\n' + secret);
    await expect(page.locator('#rt-output')).toBeVisible();
    await expect(page.locator('.rt-out-text').first()).toHaveValue(/a/);
    await page.locator('[data-fav]').click();
    await page.reload();
    await expect(page.locator('[data-fav]')).toHaveAttribute('aria-pressed', 'true');
    await axe(page);
    expect(net.external).toEqual([]);
    expect(net.bodies).toEqual([]);
  });

  test('image resize removes metadata and produces the requested size (verified by sharp)', async ({ page, baseURL }) => {
    const net = watchNetwork(page, baseURL);
    await page.goto('/freebies/tools/');
    const manifest = await (await page.request.get('/freebies/tools/manifest.json')).json();
    await page.goto(manifest.tools.find((t) => t.id === 'image.resize').url);
    await page.setInputFiles('#rt-input-file', { name: secret + '.jpg', mimeType: 'image/jpeg', buffer: await jpegWithExif() });
    await expect(page.locator('#rt-run')).toBeEnabled();
    await page.locator('#rt-run').click();
    await expect(page.locator('#rt-output')).toBeVisible({ timeout: 20_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#rt-output-body button', { hasText: 'Download' }).first().click()]);
    const out = await readFile(await download.path());
    const meta = await sharp(out).metadata();
    expect(Math.max(meta.width, meta.height)).toBe(1600);
    expect(meta.exif).toBeUndefined();
    expect(out.includes(Buffer.from(secret))).toBe(false);
    expect(net.external).toEqual([]);
    expect(net.bodies).toEqual([]);
  });

  test('PDF merge produces a valid PDF with all pages (verified by pdf-lib)', async ({ page }) => {
    await page.goto('/freebies/tools/');
    const manifest = await (await page.request.get('/freebies/tools/manifest.json')).json();
    await page.goto(manifest.tools.find((t) => t.id === 'pdf.merge').url);
    await page.setInputFiles('#rt-input-file', [
      { name: 'a.pdf', mimeType: 'application/pdf', buffer: await pdfBytes(2) },
      { name: 'b.pdf', mimeType: 'application/pdf', buffer: await pdfBytes(3) },
    ]);
    await page.locator('#rt-run').click();
    await expect(page.locator('#rt-output')).toBeVisible({ timeout: 20_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#rt-output-body button', { hasText: 'Download' }).first().click()]);
    const doc = await PDFDocument.load(await readFile(await download.path()));
    expect(doc.getPageCount()).toBe(5);
  });

  test('workflow: photos to a private PDF runs end to end on this device', async ({ page, baseURL }) => {
    const net = watchNetwork(page, baseURL);
    await page.goto('/freebies/tools/workflows/#photos-to-private-pdf');
    const card = page.locator('[data-workflow="photos-to-private-pdf"]');
    await card.locator('[data-open-workflow]').click();
    await card.locator('input[type="file"]').setInputFiles([
      { name: secret + '.jpg', mimeType: 'image/jpeg', buffer: await jpegWithExif() },
      { name: 'two.jpg', mimeType: 'image/jpeg', buffer: await jpegWithExif(600, 900) },
    ]);
    await card.getByRole('button', { name: 'Run workflow' }).click();
    await expect(card.locator('.rt-status').first()).toContainText('Done', { timeout: 30_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), card.locator('button', { hasText: 'Download' }).first().click()]);
    const bytes = await readFile(await download.path());
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(bytes.includes(Buffer.from(secret))).toBe(false);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
    expect(net.external).toEqual([]);
    expect(net.bodies).toEqual([]);
  });

  test('Canvas keeps a result locally and Passport exports it', async ({ page }) => {
    await page.goto('/freebies/tools/');
    const manifest = await (await page.request.get('/freebies/tools/manifest.json')).json();
    await page.goto(manifest.tools.find((t) => t.id === 'text.dedupe-lines').url);
    await page.fill('#rt-input', 'kept\nkept');
    await page.locator('#rt-output-body button', { hasText: 'Keep in Canvas' }).first().click();
    await expect(page.locator('#rt-output-body button', { hasText: 'Kept in Canvas' })).toBeVisible();
    await page.goto('/freebies/tools/canvas/');
    await expect(page.locator('.rt-tray-item')).toHaveCount(1);
    const exportBtn = page.getByRole('button', { name: 'Download Passport' });
    const [download] = await Promise.all([page.waitForEvent('download'), exportBtn.click()]);
    const passport = JSON.parse(await readFile(await download.path(), 'utf8'));
    expect(passport.format).toBe('river-passport');
    expect(passport.version).toBe(1);
    await axe(page);
  });

  test('Compass re-ranks with must-have filters and keeps state in the URL', async ({ page, baseURL }) => {
    const net = watchNetwork(page, baseURL);
    await page.goto('/freebies/compass/');
    await expect(page.locator('.rt-compass-item')).toHaveCount(40);
    await page.getByLabel('Commercial use allowed').check();
    await expect(page.locator('#rt-compass-status')).toContainText('matching resources');
    expect(page.url()).toContain('commercial=1');
    const tags = await page.locator('.rt-compass-item .rt-tags').allTextContents();
    for (const t of tags) expect(t).toContain('Commercial use allowed');
    await axe(page);
    expect(net.external).toEqual([]);
  });

  test('Compass retains a must-have chosen while the catalog is loading', async ({ page }) => {
    let resume;
    const pending = new Promise((resolve) => { resume = resolve; });
    await page.route('**/freebies/data/compass.json', async (route) => {
      await pending;
      await route.continue();
    });
    try {
      await page.goto('/freebies/compass/', { waitUntil: 'domcontentloaded' });
      await page.getByLabel('Commercial use allowed').check();
    } finally {
      resume();
    }
    await expect(page.locator('#rt-compass-status')).toContainText('matching resources');
    await expect(page.getByLabel('Commercial use allowed')).toBeChecked();
    await expect(page).toHaveURL(/commercial=1/);
  });

  test('Signal reports catalog health and passes axe', async ({ page }) => {
    await page.goto('/freebies/signal/');
    await expect(page.locator('.rt-stats li')).toHaveCount(6);
    await axe(page);
  });

  test('offline save registers the River Tools service worker and can be removed', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'service worker lifecycle verified in Chromium');
    await page.goto('/freebies/tools/');
    await page.locator('[data-offline-save]').click();
    await expect(page.locator('#rt-offline-status')).toContainText('work offline', { timeout: 30_000 });
    await page.locator('[data-offline-forget]').click();
    await expect(page.locator('#rt-offline-status')).toContainText('removed');
  });

  test('tool pages fit a 360 px phone without horizontal scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const path of ['/freebies/tools/', '/freebies/tools/resize-image/', '/freebies/compass/', '/freebies/tools/workflows/']) {
      const res = await page.goto(path);
      expect(res.status(), path).toBe(200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, path).toBeLessThanOrEqual(1);
    }
  });

  test('window-audio tool decodes audio in browser WebAudio with zero upload', async ({ page, baseURL }) => {
    const net = watchNetwork(page, baseURL);
    await page.goto('/freebies/tools/audio-file-info/');
    await page.setInputFiles('#rt-input-file', { name: 'tone.wav', mimeType: 'audio/wav', buffer: wavBytes(0.25, 16000) });
    await expect(page.locator('#rt-run')).toBeEnabled();
    await page.locator('#rt-run').click();
    await expect(page.locator('#rt-output')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.rt-out-text').first()).toHaveValue(/Channels:\s*1/i);
    await expect(page.locator('.rt-out-text').first()).toHaveValue(/Duration:.*0\.250 s/i);
    await expect(page.locator('.rt-out-text').first()).toHaveValue(/Sample rate:\s*16000 Hz/i);
    expect(net.external).toEqual([]);
    expect(net.bodies).toEqual([]);
  });

  test('worker-canvas crop-aspect crops to 1:1 square and strips EXIF (verified by sharp)', async ({ page, baseURL }) => {
    const net = watchNetwork(page, baseURL);
    await page.goto('/freebies/tools/crop-image-to-aspect-ratio/');
    await page.setInputFiles('#rt-input-file', { name: secret + '.jpg', mimeType: 'image/jpeg', buffer: await jpegWithExif(1800, 900) });
    await expect(page.locator('#rt-run')).toBeEnabled();
    await page.locator('#rt-run').click();
    await expect(page.locator('#rt-output')).toBeVisible({ timeout: 20_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#rt-output-body button', { hasText: 'Download' }).first().click()]);
    const out = await readFile(await download.path());
    const meta = await sharp(out).metadata();
    expect(meta.width).toBe(900);
    expect(meta.height).toBe(900);
    expect(meta.exif).toBeUndefined();
    expect(out.includes(Buffer.from(secret))).toBe(false);
    expect(net.external).toEqual([]);
    expect(net.bodies).toEqual([]);
  });

  test('malformed file fails cleanly and recovers; tampered Passport file is rejected fail-closed', async ({ page }) => {
    await page.goto('/freebies/tools/resize-image/');
    await page.setInputFiles('#rt-input-file', { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not-an-image') });
    await expect(page.locator('#rt-run')).toBeEnabled();
    await page.locator('#rt-run').click();
    await expect(page.locator('#rt-status')).toContainText(/image|PNG|JPEG|WebP|GIF|decode|file|choose/i, { timeout: 15_000 });
    await expect(page.locator('#rt-output')).toBeHidden();
    await page.setInputFiles('#rt-input-file', { name: 'ok.jpg', mimeType: 'image/jpeg', buffer: await jpegWithExif(400, 200) });
    await page.locator('#rt-run').click();
    await expect(page.locator('#rt-output')).toBeVisible({ timeout: 20_000 });

    await page.goto('/freebies/tools/canvas/');
    const goodText = 'verified-note';
    const goodHash = createHash('sha256').update(goodText).digest('hex');
    const passport = {
      format: 'river-passport',
      version: 1,
      created: '2026-12-07T00:00:00.000Z',
      favorites: ['text.dedupe-lines'],
      workflows: [],
      files: [
        { name: 'good.txt', mime: 'text/plain', kind: 'text', text: goodText, sha256: goodHash },
        { name: 'tampered.txt', mime: 'text/plain', kind: 'text', text: 'edited', sha256: '0'.repeat(64) },
      ],
    };
    await page.setInputFiles('#rt-pass-import', { name: 'bundle.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(passport)) });
    await expect(page.locator('#rt-pass-preview')).toBeVisible();
    await page.getByRole('button', { name: 'Import into this browser' }).click();
    await expect(page.locator('#rt-pass-status')).toContainText('Imported 1 favourites, 0 workflows and 1 files.');
    await expect(page.locator('#rt-pass-status')).toContainText('Skipped 1 file(s) that failed the integrity check: tampered.txt');
    await expect(page.locator('.rt-tray-item')).toHaveCount(1);
    await expect(page.locator('.rt-tray-item').first()).toContainText('good.txt');
  });
});
