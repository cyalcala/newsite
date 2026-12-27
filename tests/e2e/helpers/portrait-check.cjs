'use strict';

/*
  Optional Playwright helper for the original Cyrus Alcala portrait.
  Keep this in test code. No dependencies, network or writes.
  Node: node portrait-check.cjs --self-test
  Playwright: const { checkPortrait } = require('./portrait-check.cjs');
  const metrics = await checkPortrait(page.locator('img[data-portrait="profile"]:visible'));
  console.log(metrics);
  Requires a unique locator for each profile portrait, including on /about/.
  Use separate screenshot review for ancestor clipping, real image identity and visual finish.
*/
const assert = require('node:assert/strict');

function calculate({ W, H, w, h, x, y, hair = 123 / 1365 }) {
  for (const v of [W, H, w, h]) assert(Number.isFinite(v) && v > 0, 'Expected positive image dimensions');
  for (const v of [x, y, hair]) assert(Number.isFinite(v) && v >= 0 && v <= 1, 'Expected a 0 to 1 fraction');
  const scale = Math.max(w / W, h / H);
  const visibleH = h / scale;
  const topLoss = Math.max(0, H - visibleH) * y;
  const headroom = (H * hair - topLoss) / visibleH;
  return {
    ...{ W, H, w, h, x, y },
    topLostSourcePx: +topLoss.toFixed(2),
    topLostOriginalPx: +(1365 * topLoss / H).toFixed(2),
    headroomPct: +(headroom * 100).toFixed(2),
    frameRatio: +(w / h).toFixed(5),
    pass: Math.abs(w / h - 0.8) <= 0.012 && Math.abs(x - 0.5) <= 0.01 &&
      headroom >= 0.06 && headroom <= 0.10
  };
}

function parseFraction(token, axis) {
  if (token === 'center') return 0.5;
  if (token === (axis === 'x' ? 'left' : 'top')) return 0;
  if (token === (axis === 'x' ? 'right' : 'bottom')) return 1;
  assert(/^([0-9]+(?:\.[0-9]+)?|\.[0-9]+)%$/.test(token),
    'Unsupported object-position. Inspect the layout manually or provide percentage values.');
  return parseFloat(token) / 100;
}

async function checkPortrait(locator) {
  await locator.first().waitFor({ state: 'visible', timeout: 10000 });
  assert.equal(await locator.count(), 1, 'Choose one visible profile image, excluding the before/after example.');
  const state = await locator.evaluate(async img => {
    if (!(img instanceof HTMLImageElement)) throw new Error('Expected an img element');
    await img.decode();
    if (document.fonts) await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const css = getComputedStyle(img);
    const box = img.getBoundingClientRect();
    const inset = edges => edges.reduce((sum, side) =>
      sum + parseFloat(css['padding' + side]) + parseFloat(css['border' + side + 'Width']), 0);
    return {
      W: img.naturalWidth, H: img.naturalHeight,
      w: box.width - inset(['Left', 'Right']), h: box.height - inset(['Top', 'Bottom']),
      objectFit: css.objectFit, position: css.objectPosition, transform: css.transform
    };
  });
  assert.equal(state.objectFit, 'cover', 'Unexpected object-fit. Review the crop manually.');
  assert.equal(state.transform, 'none', 'An image transform may change the visible framing.');
  assert(Math.abs(state.W / state.H - 768 / 1365) < 0.006,
    'This photo has a different intrinsic ratio. Recheck input and recalibrate before using this test.');
  const pos = state.position.trim().split(/\s+/);
  assert.equal(pos.length, 2, 'Use a two-component object-position or verify manually.');
  const result = calculate({...state, x: parseFraction(pos[0], 'x'), y: parseFraction(pos[1], 'y')});
  assert(result.pass, 'Portrait outside target. ' + JSON.stringify(result));
  return result;
}

function selfTest() {
  const base = { W: 768, H: 1365, x: 0.5 };
  const before = calculate({ ...base, w: 400, h: 440, y: 0.34 });
  const after = calculate({ ...base, w: 400, h: 500, y: 0.12 });
  assert(!before.pass && before.headroomPct < 0 && before.topLostOriginalPx === 176.87);
  assert(after.pass && after.headroomPct === 7.75 && after.topLostOriginalPx === 48.6);
  for (const w of [88, 96, 120, 160, 184, 264, 446]) {
    assert(calculate({ ...base, w, h: w * 1.25, y: 0.12 }).pass);
    assert(!calculate({ ...base, w, h: w * 1.25, y: 0.34 }).pass);
  }
  assert(calculate({ ...base, W:384, H:682.5, w:120, h:150, y:0.12 }).pass);
  assert(!calculate({ ...base, w:120, h:150, x:0.25, y:0.12 }).pass);
  assert.throws(() => calculate({ ...base, w:0, h:150, y:0.12 }));
  assert.equal(parseFraction('12%', 'y'), 0.12);
  assert.equal(parseFraction('center', 'x'), 0.5);
  assert.throws(() => parseFraction('12px', 'y'));
  console.log('Portrait geometry self-test passed. No live site or browser test performed.');
  console.log(JSON.stringify({before, after}, null, 2));
}
module.exports = { calculate, checkPortrait };
if (require.main === module) {
  if (process.argv[2] === '--self-test') selfTest();
  else console.log('Run node portrait-check.cjs --self-test, or import checkPortrait in Playwright.');
}
