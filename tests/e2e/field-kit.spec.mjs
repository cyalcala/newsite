import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const root='/freebies/toolkit/';
const ids=['action-brief','message','study','poster','compare'];
async function download(page,selector){
  const waiting=page.waitForEvent('download');
  await page.locator(selector).click();
  const file=await waiting;
  return {name:file.suggestedFilename(),bytes:await readFile(await file.path())};
}

test('five field tools edit, validate, export and preserve source facts',async({page})=>{
  await page.goto(root);
  await page.locator('#notice').fill('Submit by Monday.\nThe room is unknown.');
  await page.locator('#notice').press('Tab');
  await page.getByLabel('Brief wording for line 1').fill('Submit by Monday afternoon? Confirm the exact time.');
  const brief=await download(page,'#action-brief [data-export]');
  expect(brief.bytes.toString()).toContain('[1] Submit by Monday.');
  expect(brief.bytes.toString()).toContain('Confirm the exact time.');
  await page.locator('.tabs a[href="#message"]').click();
  await page.locator('#ask').fill('Can you confirm the meeting room?');await page.locator('#draft').click();
  expect((await download(page,'#message [data-export]')).bytes.toString()).toContain('confirm the meeting room');
  await page.locator('.tabs a[href="#study"]').click();
  await page.locator('#pairs').fill('Hidden? | <script>alert(1)</script>');
  await page.locator('#practice summary').click();
  await expect(page.locator('#practice details p')).toHaveText('<script>alert(1)</script>');
  expect((await download(page,'#study [data-export]')).bytes.toString()).toContain('&lt;script&gt;');
  await page.locator('.tabs a[href="#poster"]').click();
  await page.locator('#poster-title').fill('A different workshop');
  const poster=await download(page,'#poster [data-export]');
  expect(poster.bytes.toString('ascii',1,4)).toBe('PNG');
  expect(poster.bytes.readUInt32BE(16)).toBe(1080);
  await page.locator('.tabs a[href="#compare"]').click();
  await expect(page.locator('#comparison')).toContainText('67 units');
  await page.locator('#units').fill('60');
  expect((await download(page,'#compare [data-export]')).bytes.toString()).toContain('Offer A saves');
  await page.locator('#units').fill('0');
  await expect(page.locator('#comparison')).toContainText('whole quantity');
});

test('each field app has its own install identity and downloadable offline edition',async({page,request})=>{
  for(const id of ['river-field-kit', ...ids]){
    const url=id==='river-field-kit'?root:root+id+'/';
    await page.goto(url);
    const manifest=await (await request.get(url+'app.webmanifest')).json();
    expect(manifest.id).toBe(url);
    expect(manifest.start_url).toBe(url);
    expect(manifest.icons.map(i=>i.sizes)).toEqual(['192x192','512x512']);
    const file=await download(page,'.keep a[download]');
    expect(file.name).toBe(id+'.html');
    expect(file.bytes.toString()).toContain('data:image/webp;base64,');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});

test('installed field kit reopens all tools and exports without a connection',async({page,context,browserName})=>{
  test.skip(browserName!=='chromium','Offline service worker lifecycle is exercised in Chromium.');
  await page.goto(root);
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  await context.setOffline(true);
  for(const id of ids){
    await page.goto(root+id+'/');
    await expect(page.locator('section[data-tool]')).toHaveAttribute('id',id);
    await expect(page.locator('[data-export]')).toBeVisible();
  }
  await expect(page.locator('#comparison')).toContainText('Offer B saves');
  expect((await download(page,'#compare [data-export]')).bytes.length).toBeGreaterThan(0);
});
