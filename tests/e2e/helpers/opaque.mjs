import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export const BASE_URL =
  process.env.E2E_BASE_URL ||
  (process.env.E2E_PORT ? `http://127.0.0.1:${process.env.E2E_PORT}` : 'http://127.0.0.1:4173');

export const MOBILE_VIEWPORTS = [320, 360, 390, 430];
export const DESKTOP_VIEWPORTS = [768, 1024, 1280, 1440];

export const VIEWPORT_DIMENSIONS = {
  320: { width: 320, height: 568 },
  360: { width: 360, height: 800 },
  390: { width: 390, height: 844 },
  430: { width: 430, height: 932 },
  768: { width: 768, height: 1024 },
  1024: { width: 1024, height: 768 },
  1280: { width: 1280, height: 800 },
  1440: { width: 1440, height: 900 },
};

function normalizeFreebiesPath(href, currentUrl = BASE_URL) {
  if (!href || typeof href !== 'string') return null;
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;
  try {
    const parsed = new URL(trimmed, currentUrl);
    if (parsed.origin !== new URL(currentUrl).origin) {
      return null;
    }
    let pathname = parsed.pathname;
    if (!pathname.endsWith('/')) pathname += '/';
    return pathname;
  } catch {
    return null;
  }
}

export async function fetchCatalogIndex(request) {
  const res = await request.get(`${BASE_URL}/freebies/data/catalog.json`);
  expect(res.ok(), `GET /freebies/data/catalog.json failed with ${res.status()}`).toBe(true);
  const data = await res.json();
  expect(data && typeof data === 'object', 'catalog.json must be a JSON object').toBe(true);
  expect(Array.isArray(data.resources), 'catalog.json must include resources[]').toBe(true);
  return data;
}

export async function fetchVersionJson(request) {
  const res = await request.get(`${BASE_URL}/freebies/data/version.json`);
  expect(res.ok(), `GET /freebies/data/version.json failed with ${res.status()}`).toBe(true);
  const data = await res.json();
  expect(data && typeof data === 'object', 'version.json must be a JSON object').toBe(true);
  return data;
}

function safePathname(urlStr) {
  if (!urlStr || urlStr === 'about:blank') return null;
  try {
    return new URL(urlStr).pathname;
  } catch {
    return null;
  }
}

export async function discoverJourneyLinks(page) {
  if (safePathname(page.url()) !== '/freebies/') {
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });
  }
  const hrefs = await page.locator('a[href]').evaluateAll((anchors) =>
    anchors.map((a) => a.getAttribute('href')).filter(Boolean)
  );
  const seen = new Set();
  const journeyRe = /^\/freebies\/(learn|create|build|earn|connect)\/$/;
  for (const href of hrefs) {
    const normalized = normalizeFreebiesPath(href, page.url());
    if (normalized && journeyRe.test(normalized)) {
      seen.add(normalized);
    }
  }
  return Array.from(seen);
}

export async function discoverCollectionLinks(page) {
  if (safePathname(page.url()) !== '/freebies/collections/') {
    await page.goto(`${BASE_URL}/freebies/collections/`, { waitUntil: 'domcontentloaded' });
  }
  const hrefs = await page.locator('a[href]').evaluateAll((anchors) =>
    anchors.map((a) => a.getAttribute('href')).filter(Boolean)
  );
  const seen = new Map();
  const collectionRe = /^\/freebies\/(kits|tracks)\/([a-z0-9-]+)\/$/;
  for (const href of hrefs) {
    const normalized = normalizeFreebiesPath(href, page.url());
    if (!normalized) continue;
    const match = normalized.match(collectionRe);
    if (match && !seen.has(normalized)) {
      seen.set(normalized, {
        kind: match[1],
        slug: match[2],
        path: normalized,
      });
    }
  }
  return Array.from(seen.values());
}

export async function discoverCollectionSlugs(page) {
  const links = await discoverCollectionLinks(page);
  return links.filter((item) => item.kind === 'kits').map((item) => item.slug);
}

export async function discoverTrackSlugs(page) {
  const links = await discoverCollectionLinks(page);
  return links.filter((item) => item.kind === 'tracks').map((item) => item.slug);
}

export async function discoverLabToolLinks(page) {
  if (safePathname(page.url()) !== '/freebies/lab/') {
    await page.goto(`${BASE_URL}/freebies/lab/`, { waitUntil: 'domcontentloaded' });
  }
  const hrefs = await page.locator('a[href]').evaluateAll((anchors) =>
    anchors.map((a) => a.getAttribute('href')).filter(Boolean)
  );
  const seen = new Set();
  const toolRe = /^\/freebies\/lab\/([a-z0-9-]+)\/$/;
  for (const href of hrefs) {
    const normalized = normalizeFreebiesPath(href, page.url());
    if (normalized && toolRe.test(normalized)) {
      seen.add(normalized);
    }
  }
  return Array.from(seen);
}

export async function assertNoHorizontalOverflow(page) {
  await page.evaluate(() => document.fonts.ready);
  const metrics = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const docOverflow = document.documentElement.scrollWidth - vw;

    const offenders = [];
    const elements = document.querySelectorAll('body *');
    for (const el of elements) {
      const tag = el.tagName.toLowerCase();
      if (el.closest('svg') && tag !== 'svg') {
        continue;
      }

      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.position === 'fixed') {
        continue;
      }
      if (el.closest('.sr-only, .skip, .visually-hidden')) {
        continue;
      }
      const closedDetails = el.closest('details:not([open])');
      if (closedDetails && !el.closest('summary')) {
        continue;
      }
      if (
        typeof el.checkVisibility === 'function' &&
        !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      ) {
        continue;
      }

      // Skip elements inside ancestors with overflow-x: hidden | clip | auto | scroll
      let clippedByAncestor = false;
      let parent = el.parentElement;
      while (parent && parent !== document.documentElement) {
        const pStyle = window.getComputedStyle(parent);
        if (
          pStyle.overflowX === 'hidden' ||
          pStyle.overflowX === 'clip' ||
          pStyle.overflowX === 'auto' ||
          pStyle.overflowX === 'scroll'
        ) {
          clippedByAncestor = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (clippedByAncestor) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.width <= 1 && rect.height <= 1) continue;
      if (rect.left < -1000) continue;

      if (rect.right > vw + 1 || rect.left < -1) {
        offenders.push({
          tag,
          id: el.id || null,
          className: typeof el.className === 'string' ? el.className.slice(0, 60) : '',
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          vw,
        });
        if (offenders.length >= 5) break;
      }
    }

    return { vw, docOverflow, offenders };
  });

  expect(
    metrics.docOverflow,
    `Document scrollWidth exceeds clientWidth (${metrics.vw}px) by ${metrics.docOverflow}px`
  ).toBeLessThanOrEqual(0);
  expect(
    metrics.offenders,
    `Visible element(s) extend outside viewport (${metrics.vw}px): ${JSON.stringify(metrics.offenders)}`
  ).toEqual([]);
}

export async function assertMinimumTapTargets(page, selector, minPx = 24) {
  await page.evaluate(() => document.fonts.ready);
  const failures = await page.locator(selector).evaluateAll(
    (elements, minSize) => {
      const bad = [];
      for (const el of elements) {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          continue;
        }
        if (el.closest('.sr-only, .skip, .visually-hidden')) {
          continue;
        }
        const closedDetails = el.closest('details:not([open])');
        if (closedDetails && !el.closest('summary')) {
          continue;
        }
        if (
          typeof el.checkVisibility === 'function' &&
          !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        ) {
          continue;
        }

        // Skip elements with hidden or collapsed ancestors
        let hiddenAncestor = false;
        let parent = el.parentElement;
        while (parent && parent !== document.documentElement) {
          const pStyle = window.getComputedStyle(parent);
          if (
            pStyle.display === 'none' ||
            pStyle.visibility === 'hidden' ||
            pStyle.opacity === '0' ||
            (pStyle.maxHeight === '0px' && (pStyle.overflow === 'hidden' || pStyle.overflowY === 'hidden'))
          ) {
            hiddenAncestor = true;
            break;
          }
          parent = parent.parentElement;
        }
        if (hiddenAncestor) continue;

        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        if (rect.width <= 1 && rect.height <= 1) continue;
        if (rect.left < -1000) continue;

        // WCAG 2.2 SC 2.5.8 inline exception: inline prose <a> inside <p>/<li> prose
        if (el.tagName.toLowerCase() === 'a' && style.display === 'inline') {
          const inNavOrControlGroup = Boolean(
            el.closest('nav, header, [role="navigation"], [role="menubar"], [role="tablist"]')
          );
          if (!inNavOrControlGroup) {
            const proseParent = el.closest('p, li');
            if (proseParent) {
              if (proseParent.tagName.toLowerCase() === 'p') continue;
              const parentText = (proseParent.textContent || '').trim();
              const linkText = (el.textContent || '').trim();
              if (parentText.length > linkText.length + 2) continue;
            }
          }
        }

        if (rect.width < minSize || rect.height < minSize) {
          bad.push({
            tag: el.tagName.toLowerCase(),
            text: (el.textContent || '').trim().slice(0, 40),
            ariaLabel: el.getAttribute('aria-label') || null,
            width: Math.round(rect.width * 10) / 10,
            height: Math.round(rect.height * 10) / 10,
          });
        }
      }
      return bad;
    },
    minPx
  );

  expect(
    failures,
    `Tap targets smaller than ${minPx}x${minPx}px for "${selector}": ${JSON.stringify(failures)}`
  ).toEqual([]);
}

export async function assertSingleH1AndMainLandmark(page) {
  const h1 = page.locator('h1');
  await expect(h1, 'Page must contain exactly one <h1>').toHaveCount(1);
  await expect(h1, 'Page <h1> must be visible').toBeVisible();
  const main = page.locator('main#main');
  await expect(main, 'Page must contain exactly one <main id="main">').toHaveCount(1);
}

export async function runAxeScan(page, options = {}) {
  await page.evaluate(() => document.fonts.ready);
  let builder = new AxeBuilder({ page }).withTags(
    options.tags || ['wcag2a', 'wcag2aa', 'wcag22aa']
  );
  if (Array.isArray(options.exclude)) {
    for (const sel of options.exclude) {
      builder = builder.exclude(sel);
    }
  }
  const results = await builder.analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  expect(
    blocking,
    `Axe critical/serious violations: ${JSON.stringify(
      blocking.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.slice(0, 3).map((n) => n.target),
      })),
      null,
      2
    )}`
  ).toEqual([]);
  return results;
}

export async function installClipboardSpy(page, captureKey) {
  await page.addInitScript((key) => {
    window[key] = null;
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => { window[key] = String(text); } },
      configurable: true
    });
  }, captureKey);
}

export function assertNoConsoleOrPageErrors(page, options = {}) {
  const errors = [];
  const ignorePatterns = options.ignore || [];

  const matchesIgnored = (text) =>
    ignorePatterns.some((pat) => (pat instanceof RegExp ? pat.test(text) : text.includes(pat)));

  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err?.message || String(err)}`);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const rawText = msg.text();
      const text = `console.error: ${rawText}`;
      if (options.expected404?.length && /\b404\b/.test(rawText)) {
        const location = msg.location().url;
        if (location && options.expected404.some((path) => new URL(location, BASE_URL).pathname === path)) return;
      }
      if (!matchesIgnored(rawText) && !matchesIgnored(text)) errors.push(text);
    }
  });

  const check = () => {
    expect(errors, `Unexpected browser errors:\n${errors.join('\n')}`).toEqual([]);
  };
  check.assertClean = check;
  check.errors = errors;
  return check;
}

export async function assertNoForbiddenMockupArtifacts(page) {
  const findings = await page.evaluate(() => {
    const text = document.body?.innerText || '';
    const issues = [];

    if (/★\s*\d+(?:\.\d+)?/.test(text)) {
      issues.push('Found forbidden fake star rating (e.g. ★4.9)');
    }
    if (/\b(?:5m|12m|26m)\s+ago\b/i.test(text)) {
      issues.push('Found forbidden mockup minute timestamp (e.g. 5m ago)');
    }
    if (/FREE\s*[·•]\s*OPEN SOURCE\s*[·•]\s*VERIFIED\s*[·•]\s*EVER-GROWING/i.test(text)) {
      issues.push('Found forbidden blanket open-source slogan');
    }

    const forbiddenNames = ['Open Agent Framework', 'The Cinema Vault', 'Cinema Vault'];
    for (const name of forbiddenNames) {
      if (text.includes(name)) {
        issues.push(`Found invented mockup name: ${name}`);
      }
    }

    if (
      /\b(?:catalog|feed|discoveries?|river)\s+(?:is\s+)?(?:live\s+streaming|streamed\s+live|real-?time\s+stream)\b|\b(?:real-?time\s+(?:updates|feed|discovery|catalog\s+stream|river\s+stream)|updated\s+live)\b/i.test(
        text
      )
    ) {
      issues.push('Found forbidden real-time streaming claim');
    }

    // Check badge-like elements for fake "Hot" / "Trending" card badges (excluding sort/filter controls)
    const badgeCandidates = document.querySelectorAll(
      '[class*="badge" i], [class*="pill" i], [class*="chip" i], [class*="tag" i], [data-badge], small, strong, span'
    );
    for (const el of badgeCandidates) {
      if (
        el.closest(
          'select, option, [role="listbox"], [role="combobox"], [aria-label*="sort" i], [data-sort], [data-sort-control]'
        )
      ) {
        continue;
      }
      if (el.matches('option, [role="option"], button[data-sort]')) continue;

      const sortContainer = el.closest('label, fieldset, div, section');
      if (sortContainer) {
        const hasSortSelect = Boolean(sortContainer.querySelector('select[name*="sort" i], [data-sort-control]'));
        const headingOrLabel = sortContainer.querySelector(':scope > label, :scope > legend, :scope > h2, :scope > h3, :scope > h4');
        const labelText = (headingOrLabel?.textContent || '').trim();
        if (hasSortSelect && /^sort\b/i.test(labelText)) continue;
        if (/^sort(?:\s+by)?\s*:?$/i.test(labelText)) continue;
      }

      const badgeText = (el.textContent || '').trim();
      if (/^(?:🔥\s*)?Hot$/i.test(badgeText) || /^(?:★\s*)?Trending$/i.test(badgeText)) {
        issues.push(`Found forbidden fake popularity badge: "${badgeText}"`);
      }
    }

    return issues;
  });

  expect(findings, `Forbidden mockup artifacts detected: ${findings.join('; ')}`).toEqual([]);
}
