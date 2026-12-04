// Rebuild the downloadable editions after changing the guide. Requires Playwright Chromium and zip.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const guide = require('../src/freebies/pocket/page.cjs');
const folder = path.resolve(__dirname, '../assets/freebies-sharing/pocket');
const css = fs.readFileSync(path.join(folder, 'guide.css'), 'utf8');
const js = fs.readFileSync(path.join(folder, 'guide.js'), 'utf8');
const standalone = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${guide.title} · AI Freebies River</title>
<style>${css}</style></head><body><a class="skip" href="#main">Skip to content</a><main id="main">${guide.body(true)}</main>${guide.footer}
<script>${js}</script></body></html>`;

async function run() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pocket-guide-'));
  const browser = await chromium.launch();
  try {
    const name = 'AI Pocket Guide.html';
    fs.writeFileSync(path.join(tmp, name), standalone);
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.setContent(standalone);
    const pdf = path.join(folder, 'ai-pocket-guide.pdf');
    await page.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true, tagged: true });
    fs.copyFileSync(pdf, path.join(tmp, 'AI Pocket Guide.pdf'));
    execFileSync('zip', ['-X', '-q', path.join(tmp, 'guide.zip'), name, 'AI Pocket Guide.pdf'], { cwd: tmp });
    fs.copyFileSync(path.join(tmp, 'guide.zip'), path.join(folder, 'ai-pocket-guide.zip'));
    await page.addStyleTag({ content: 'body{padding:60px 0}main{width:1050px}.cover{padding:55px}.cover h1{font-size:100px}.cover > p{font-size:23px}.cover .imprint{font-size:17px}.cards,footer{display:none}.moves{padding-top:24px;gap:12px}.moves a{font-size:19px;padding:12px 24px}' });
    await page.screenshot({path: path.join(folder, 'pocket-guide.png')});
  } finally {
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
