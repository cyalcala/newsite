import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  MOBILE_VIEWPORTS,
  VIEWPORT_DIMENSIONS,
  discoverLabToolLinks,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  runAxeScan,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

const toPath = (item) => {
  const raw = typeof item === 'string' ? item : (item?.href || item?.url || item?.slug || '');
  if (!raw) return '';
  if (raw.startsWith('http')) return new URL(raw).pathname;
  if (raw.startsWith('/')) return raw;
  return `/freebies/lab/${raw.replace(/^\//, '').replace(/\/$/, '')}/`;
};

const readDownloadText = async (download) => {
  const stream = await download.createReadStream();
  if (!stream) return '';
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
};

const findToolByKeyword = async (page, toolPaths, pattern) => {
  for (const p of toolPaths) {
    if (pattern.test(p)) return p;
  }
  for (const p of toolPaths) {
    await page.goto(p);
    const heading = (await page.locator('h1').first().textContent()) || '';
    if (pattern.test(heading)) return p;
  }
  return '';
};

const extractOutputText = async (page) => {
  const outputLocator = page.locator(
    'main [data-lab-output], main [data-output], main output, main pre, main textarea[readonly], main [aria-live="polite"], main .lab-output, main [data-lab-el*="total"], main [data-calc-cost]'
  );
  const count = await outputLocator.count();
  let combined = '';
  for (let i = 0; i < count; i++) {
    const el = outputLocator.nth(i);
    const tag = await el.evaluate((n) => n.tagName.toLowerCase());
    const val = tag === 'textarea' || tag === 'input'
      ? await el.inputValue()
      : (await el.textContent()) || '';
    if (val.trim()) combined += `${val.trim()}\n`;
  }
  return combined.trim();
};

const installClipboardSpy = async (page, context, varName = '__copiedText') => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.addInitScript((key) => {
    window[key] = null;
    const stubWrite = async (txt) => {
      window[key] = String(txt);
    };
    const stubRead = async () => window[key] || '';
    try {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    } catch {
      // ignore if non-configurable
    }
    try {
      if (navigator.clipboard) {
        const origWrite = navigator.clipboard.writeText?.bind(navigator.clipboard);
        try {
          Object.defineProperty(navigator.clipboard, 'writeText', {
            configurable: true,
            value: async (txt) => {
              window[key] = String(txt);
              if (origWrite) {
                try { await origWrite(txt); } catch { /* captured */ }
              }
            },
          });
          Object.defineProperty(navigator.clipboard, 'readText', {
            configurable: true,
            value: stubRead,
          });
          return;
        } catch {
          // fall through to prototype/clipboard override
        }
      }
      if (typeof Clipboard !== 'undefined' && Clipboard.prototype) {
        const protoOrig = Clipboard.prototype.writeText;
        Object.defineProperty(Clipboard.prototype, 'writeText', {
          configurable: true,
          value: async function (txt) {
            window[key] = String(txt);
            if (protoOrig) {
              try { await protoOrig.call(this, txt); } catch { /* captured */ }
            }
          },
        });
      } else {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: stubWrite, readText: stubRead },
        });
      }
    } catch {
      try {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: stubWrite, readText: stubRead },
        });
      } catch {
        // ignore
      }
    }
  }, varName);
};

test.describe('Tier 1 — AI Lab L0–L6 Core Happy Paths', () => {
  test('L0 Lab Hub discovery & 6-tool inventory', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/');

    let labLink = page.locator('a[href*="/freebies/lab"]:visible').first();
    if ((await labLink.count()) === 0) {
      const menuToggle = page.locator('header button[aria-label*="menu" i], header summary, header button:has-text("Menu")').first();
      await expect(menuToggle).toBeVisible();
      await menuToggle.click();
      labLink = page.locator('a[href*="/freebies/lab"]:visible').first();
    }
    await expect(labLink).toBeVisible();
    await labLink.click();
    await expect(page).toHaveURL(/\/freebies\/lab\/?/);

    await assertSingleH1AndMainLandmark(page);
    await assertNoForbiddenMockupArtifacts(page);

    const rawLinks = await discoverLabToolLinks(page);
    const toolPaths = [...new Set(rawLinks.map(toPath).filter(Boolean))];
    expect(toolPaths.length).toBe(6);

    for (const toolPath of toolPaths) {
      const response = await page.goto(toolPath);
      expect(response?.status()).toBe(200);
      await assertSingleH1AndMainLandmark(page);
      await assertNoForbiddenMockupArtifacts(page);
    }

    await checkErrors();
  });

  test('Zero-LLM / zero-API / zero-server-upload execution across all 6 tools (incl. L1 & L2)', async ({ page, context }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await installClipboardSpy(page, context, '__labCopied');
    const baseOrigin = new URL(BASE_URL).origin;
    const forbiddenRequests = [];

    page.on('request', (req) => {
      const url = req.url();
      const method = req.method().toUpperCase();
      const isLocalOrBlob =
        url.startsWith(baseOrigin) || url.startsWith('data:') || url.startsWith('blob:');
      if (!isLocalOrBlob) {
        forbiddenRequests.push(`external:${method}:${url}`);
      }
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        forbiddenRequests.push(`mutation:${method}:${url}`);
      }
    });

    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toPath).filter(Boolean))];
    expect(toolPaths.length).toBe(6);

    for (const toolPath of toolPaths) {
      await page.goto(toolPath);
      const interactiveControls = page.locator('main input, main textarea:not([readonly]), main select');
      expect(await interactiveControls.count(), `${toolPath} must render interactive inputs`).toBeGreaterThan(0);

      const sampleBtn = page.getByRole('button', { name: /sample|example|load|preset/i }).first();
      await expect(sampleBtn, `${toolPath} must expose a sample/example button`).toBeVisible();
      await sampleBtn.click();

      const runBtn = page.getByRole('button', { name: /run|validate|format|generate|build|match|calculate/i }).first();
      if ((await runBtn.count()) > 0 && (await runBtn.isVisible())) {
        await runBtn.click();
      }

      const out = await extractOutputText(page);
      expect(out.length, `${toolPath} must generate deterministic local output`).toBeGreaterThan(5);

      const copyBtn = page.getByRole('button', { name: /copy/i }).first();
      await expect(copyBtn, `${toolPath} must expose a copy button`).toBeVisible();
      await copyBtn.click();
    }

    // L1 Structured Prompt Builder specific controls & output check
    const promptPath = await findToolByKeyword(page, toolPaths, /structured[- ]prompt|prompt[- ]builder/i);
    expect(promptPath).toBeTruthy();
    await page.goto(promptPath);
    const l1Inputs = page.locator('main input:not([readonly]), main textarea:not([readonly]), main select');
    expect(await l1Inputs.count()).toBeGreaterThanOrEqual(2);
    await page.getByRole('button', { name: /sample|example|load|preset/i }).first().click();
    const l1Run = page.getByRole('button', { name: /run|generate|build/i }).first();
    if ((await l1Run.count()) > 0 && (await l1Run.isVisible())) await l1Run.click();
    const l1Out = await extractOutputText(page);
    expect(l1Out).toMatch(/role|context|constraint|output/i);

    // L2 Cinematic Shot-List Composer specific controls & output check
    const shotPath = await findToolByKeyword(page, toolPaths, /shot[- ]list|cinematic/i);
    expect(shotPath).toBeTruthy();
    await page.goto(shotPath);
    const l2Controls = page.locator('main input:not([readonly]), main textarea:not([readonly]), main select');
    expect(await l2Controls.count()).toBeGreaterThanOrEqual(2);
    await page.getByRole('button', { name: /sample|example|load|preset/i }).first().click();
    const l2Run = page.getByRole('button', { name: /run|generate|build|compose/i }).first();
    if ((await l2Run.count()) > 0 && (await l2Run.isVisible())) await l2Run.click();
    const l2Out = await extractOutputText(page);
    expect(l2Out).toMatch(/shot|light|camera|ratio|16:9|9:16|lens|style/i);

    expect(forbiddenRequests).toEqual([]);
    await checkErrors();
  });

  test('Sample input -> deterministic output -> Copy (aria-live) -> Export download across tools', async ({ page, context }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await installClipboardSpy(page, context, '__copiedText');

    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toPath).filter(Boolean))];
    expect(toolPaths.length).toBe(6);

    for (const toolPath of toolPaths) {
      await page.goto(toolPath);

      const sampleBtn = page.getByRole('button', { name: /sample|example|load|preset/i }).first();
      await expect(sampleBtn).toBeVisible();
      await sampleBtn.click();

      const runBtn = page.getByRole('button', { name: /run|validate|format|generate|build|match|calculate/i }).first();
      if ((await runBtn.count()) > 0 && (await runBtn.isVisible())) {
        await runBtn.click();
      }

      const out1 = await extractOutputText(page);
      expect(out1.length).toBeGreaterThan(5);

      // Re-run with identical sample input to verify determinism
      await page.goto(toolPath);
      await page.getByRole('button', { name: /sample|example|load|preset/i }).first().click();
      if ((await runBtn.count()) > 0 && (await runBtn.isVisible())) {
        await runBtn.click();
      }
      const out2 = await extractOutputText(page);
      expect(out2).toBe(out1);

      const copyBtn = page.getByRole('button', { name: /copy/i }).first();
      await expect(copyBtn).toBeVisible();
      await page.evaluate(() => { window.__copiedText = null; });
      await copyBtn.click();

      const liveStatus = page.locator('[aria-live], [role="status"]').filter({ hasText: /copied|copy/i }).first();
      await expect(liveStatus).toBeVisible();
      const copied = await page.evaluate(() => window.__copiedText);
      expect((copied || '').trim().length).toBeGreaterThan(0);

      if (!toolPath.includes('stack-matcher')) {
        const exportBtn = page.getByRole('button', { name: /export|download/i }).first();
        const exportLink = page.locator('a[download]').first();
        const exportTrigger = (await exportBtn.count()) > 0 ? exportBtn : exportLink;
        await expect(exportTrigger).toBeVisible();

        const [download] = await Promise.all([
          page.waitForEvent('download'),
          exportTrigger.click(),
        ]);
        const downloaded = await readDownloadText(download);
        expect(downloaded.trim().length).toBeGreaterThan(5);
      } else {
        const shareLinkBtn = page.getByRole('button', { name: /copy shareable link|shareable link|copy link/i }).first();
        const shareTrigger = (await shareLinkBtn.count()) > 0 ? shareLinkBtn : copyBtn;
        await expect(shareTrigger).toBeVisible();
        await page.evaluate(() => { window.__copiedText = null; });
        await shareTrigger.click();
        await expect(liveStatus).toBeVisible();
        const sharedUrl = await page.evaluate(() => window.__copiedText);
        expect(sharedUrl || '').toMatch(/\/freebies\/lab\/stack-matcher\//);
      }
    }

    await checkErrors();
  });

  test('L4 AI Stack Matcher deterministic filtering + shareable URL state', async ({ page, browser }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toPath).filter(Boolean))];
    expect(toolPaths.length).toBe(6);

    const matcherPath = await findToolByKeyword(page, toolPaths, /stack|matcher/i);
    expect(matcherPath).toBeTruthy();

    await page.goto(matcherPath);
    const selects = page.locator('main select');
    const selectCount = await selects.count();
    expect(selectCount).toBeGreaterThan(0);

    const resultLinks = page.locator('main a[href*="/freebies/r/"], main a[href^="https://"]');
    const initialCount = await resultLinks.count();
    expect(initialCount).toBeGreaterThan(0);

    const firstSelect = selects.first();
    expect(await firstSelect.locator('option').count()).toBeGreaterThan(1);
    await firstSelect.selectOption({ index: 1 });

    const filteredCount = await resultLinks.count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThanOrEqual(initialCount);

    const firstResultHref = await resultLinks.first().getAttribute('href');
    expect(firstResultHref).toBeTruthy();

    const currentUrl = page.url();
    expect(new URL(currentUrl).search.length).toBeGreaterThan(1);

    const coldContext = await browser.newContext({ baseURL: BASE_URL });
    const coldPage = await coldContext.newPage();
    try {
      const res = await coldPage.goto(currentUrl);
      expect(res?.status()).toBe(200);
      await expect(coldPage.getByText(/sign in|log in|create account/i)).toHaveCount(0);
      const coldLinks = coldPage.locator('main a[href*="/freebies/r/"], main a[href^="https://"]');
      expect(await coldLinks.count()).toBe(filteredCount);
      expect(await coldLinks.first().getAttribute('href')).toBe(firstResultHref);
    } finally {
      await coldContext.close();
    }

    await checkErrors();
  });

  test('Keyboard-only workflow & Reset restoration', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toPath).filter(Boolean))];
    expect(toolPaths.length).toBe(6);

    await page.goto(toolPaths[0]);

    const firstInput = page.locator('main input:not([readonly]), main textarea:not([readonly]), main select').first();
    await expect(firstInput).toBeVisible();
    const initialInputValue = await firstInput.inputValue();

    const sampleBtn = page.getByRole('button', { name: /sample|example|load|preset/i }).first();
    await sampleBtn.focus();
    await page.keyboard.press('Enter');

    const typedValue = 'Keyboard verification sample';
    const tagName = await firstInput.evaluate((el) => el.tagName.toLowerCase());
    if (tagName !== 'select') {
      await firstInput.focus();
      await page.keyboard.press('Control+a');
      await page.keyboard.type(typedValue);
    }

    const runBtn = page.getByRole('button', { name: /run|validate|format|generate|build|match|calculate/i }).first();
    if ((await runBtn.count()) > 0 && (await runBtn.isVisible())) {
      await runBtn.focus();
      await page.keyboard.press('Enter');
    }

    const populatedOutput = await extractOutputText(page);
    expect(populatedOutput.length).toBeGreaterThan(5);

    const resetBtn = page.getByRole('button', { name: /reset|clear/i }).first();
    await expect(resetBtn).toBeVisible();
    await resetBtn.focus();
    await page.keyboard.press('Enter');

    const afterResetValue = await firstInput.inputValue();
    if (tagName !== 'select') {
      expect(afterResetValue).not.toBe(typedValue);
    }
    expect(afterResetValue === '' || afterResetValue === initialInputValue).toBe(true);
    const afterResetOut = await extractOutputText(page);
    expect(afterResetOut).not.toBe(populatedOutput);

    await checkErrors();
  });
});

test.describe('Tier 2 — AI Lab Validation, Boundaries & Mobile/A11y', () => {
  test('L3 JSON / Template Schema Validator invalid input errors', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toPath).filter(Boolean))];
    const validatorPath = await findToolByKeyword(page, toolPaths, /json|schema|template/i);
    expect(validatorPath).toBeTruthy();

    await page.goto(validatorPath);
    const jsonInput = page.locator('main textarea:not([readonly])').last();
    await expect(jsonInput).toBeVisible();
    const validateBtn = page.getByRole('button', { name: /validate|run|check|test/i }).first();

    const invalidCases = [
      '{invalid json',
      '{"unexpected_only": true}',
      '',
    ];

    for (const payload of invalidCases) {
      await jsonInput.fill(payload);
      if ((await validateBtn.count()) > 0 && (await validateBtn.isVisible())) {
        await validateBtn.click();
      }
      const alertOrError = page.locator('[role="alert"], [role="status"], [data-lab-error], [data-lab-output]')
        .filter({ hasText: /error|invalid|syntax|missing|required|empty|expected|malformed/i })
        .first();
      await expect(alertOrError).toBeVisible();
      const text = ((await alertOrError.textContent()) || '').toLowerCase();
      expect(text).not.toMatch(/\b(?:0|no)\s+errors?\b|\bis\s+valid\b|^\s*valid\b/i);
    }

    await checkErrors();
  });

  test('L5 Caption/SRT Validator malformed timecodes & backwards/overlapping cues', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toPath).filter(Boolean))];
    const srtPath = await findToolByKeyword(page, toolPaths, /caption|srt/i);
    expect(srtPath).toBeTruthy();

    await page.goto(srtPath);
    const srtInput = page.locator('main textarea:not([readonly])').first();
    await expect(srtInput).toBeVisible();
    const validateBtn = page.getByRole('button', { name: /validate|format|check/i }).first();

    const badSrts = [
      '1\n00:00:99,000 --> 00:01:00,000\nInvalid seconds\n',
      '1\n00:00:05,000 --> 00:00:02,000\nBackwards timecode\n',
      '1\n00:00:01,000 --> 00:00:05,000\nFirst\n\n2\n00:00:03,000 --> 00:00:06,000\nOverlapping\n',
    ];

    for (const srt of badSrts) {
      await srtInput.fill(srt);
      if ((await validateBtn.count()) > 0 && (await validateBtn.isVisible())) {
        await validateBtn.click();
      }
      const feedback = page.locator('[role="alert"], [role="status"], [data-lab-error], [data-lab-output]')
        .filter({ hasText: /error|invalid|overlap|before|after|timecode|order|malformed/i })
        .first();
      await expect(feedback).toBeVisible();
      const text = ((await feedback.textContent()) || '').toLowerCase();
      expect(text).not.toMatch(/\b(?:0|no)\s+errors?\b|\bis\s+valid\b|order\s+ok/i);
    }

    await checkErrors();
  });

  test('L6 AI Production Budget Planner valid, boundary & invalid numeric inputs', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toPath).filter(Boolean))];
    const budgetPath = await findToolByKeyword(page, toolPaths, /budget|planner|cost/i);
    expect(budgetPath).toBeTruthy();

    await page.goto(budgetPath);
    const numInputs = page.locator('main input[type="number"]');
    expect(await numInputs.count()).toBeGreaterThan(0);

    // Valid positive numeric calculation
    await numInputs.first().fill('10');
    await numInputs.first().dispatchEvent('input');
    await numInputs.first().dispatchEvent('change');
    const out10 = await extractOutputText(page);
    await numInputs.first().fill('100');
    await numInputs.first().dispatchEvent('input');
    await numInputs.first().dispatchEvent('change');
    const out100 = await extractOutputText(page);
    expect(out100.length).toBeGreaterThan(0);
    expect(out100).not.toBe(out10);
    expect(out100).not.toMatch(/\bNaN\b|\bInfinity\b|\bundefined\b/);

    // Boundary & invalid values (0, negative, large, non-numeric 'abc', empty)
    for (const val of ['0', '-50', '999999999', 'abc', '']) {
      const inputType = await numInputs.first().getAttribute('type');
      if (inputType === 'number' && val === 'abc') {
        await numInputs.first().evaluate((el, v) => {
          el.value = v;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }, val);
      } else {
        await numInputs.first().fill(val);
        await numInputs.first().dispatchEvent('input');
        await numInputs.first().dispatchEvent('change');
      }
      const bodyText = await page.locator('main').innerText();
      expect(bodyText).not.toMatch(/\bNaN\b|\bInfinity\b|\bundefined\b/);
    }

    const mainText = await page.locator('main').innerText();
    expect(mainText).toMatch(/\b202[4-9]\b/);
    expect(await page.locator('main a[href^="https://"]').count()).toBeGreaterThan(0);

    await checkErrors();
  });

  test('L4 Stack Matcher zero-match recovery & XSS-safe query params', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toPath).filter(Boolean))];
    const matcherPath = await findToolByKeyword(page, toolPaths, /stack|matcher/i);
    expect(matcherPath).toBeTruthy();

    let dialogTriggered = false;
    page.on('dialog', () => {
      dialogTriggered = true;
    });

    const xssQuery = `${matcherPath}?q=%3Cscript%3Ewindow.__xss%3D1%3C%2Fscript%3E&goal=%22%3E%3Cimg%20src%3Dx%20onerror%3D%22window.__xss%3D2%22%3E`;
    await page.goto(xssQuery);
    expect(dialogTriggered).toBe(false);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('main script, main img[onerror], main svg[onload]')).toHaveCount(0);

    const searchInput = page.locator('main input[type="search"], main input[type="text"]').first();
    if ((await searchInput.count()) > 0 && (await searchInput.isVisible())) {
      await searchInput.fill('zzzxxyy-impossible-nonexistent-stack-99999');
    } else {
      await page.goto(`${matcherPath}?q=zzzxxyy-impossible-nonexistent-stack-99999`);
    }

    const resultItems = page.locator('main a[href*="/freebies/r/"], main a[href^="https://"], main [data-result-card]');
    const emptyRecovery = page.locator('main').getByText(/no (?:resources? )?match|no results|none found|nothing matched|broaden/i).first();
    await expect(emptyRecovery).toBeVisible();
    await expect(resultItems).toHaveCount(0);

    const resetBtn = page.getByRole('button', { name: /reset|clear/i }).first();
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();

    await expect(resultItems.first()).toBeVisible();
    expect(await resultItems.count()).toBeGreaterThan(0);
    await checkErrors();
  });

  test('Mobile viewports (320, 360, 390, 430) + tap targets + Axe WCAG 2.2 AA scan', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toPath).filter(Boolean))];
    expect(toolPaths.length).toBe(6);

    const routesToCheck = ['/freebies/lab/', toolPaths[0], toolPaths[3]];
    for (const width of MOBILE_VIEWPORTS) {
      await page.setViewportSize(VIEWPORT_DIMENSIONS[width]);
      for (const route of routesToCheck) {
        await page.goto(route);
        await assertNoHorizontalOverflow(page);
        await assertMinimumTapTargets(
          page,
          'header.river-header a, header.river-header button, main#main a, main#main button, main#main input, main#main select',
          24
        );
      }
    }

    await page.setViewportSize(VIEWPORT_DIMENSIONS[1280]);
    for (const route of ['/freebies/lab/', ...toolPaths]) {
      await page.goto(route);
      await runAxeScan(page, { tags: ['wcag2a', 'wcag2aa', 'wcag22aa'] });
    }

    await checkErrors();
  });
});
