'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const decode = require('jsqr');
const sharp = require('sharp');

test('the presentation slide encodes the canonical River URL at presentation and reduced sizes', async () => {
  const slide = path.join(__dirname, '../../../assets/freebies-sharing/closing-slide-qr.png');
  for (const width of [1600, 640]) {
    const { data, info } = await sharp(slide).resize({ width }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
    const qr = decode(pixels, info.width, info.height, { inversionAttempts: 'dontInvert' });
    assert.equal(qr?.data, 'https://cyrusalcala.com/freebies/', `QR decode at ${width}px`);
  }
});
