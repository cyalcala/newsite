// River Tools end-to-end: opaque-box checks in a real browser. Outputs are verified with
// independent decoders (sharp / pdf-lib / byte inspection), never with River's own code.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { readFile } from 'node:fs/promises';

const secret = 'PrivateFixtureRiverTools';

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
});
