'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const QRCode = require('qrcode');
const sharp = require('sharp');

const output = path.join(__dirname, '../assets/freebies-sharing/closing-slide-qr.png');
const canonical = 'https://cyrusalcala.com/freebies/';

async function generate() {
  const qr = await QRCode.toBuffer(canonical, { errorCorrectionLevel: 'M', margin: 4, scale: 16 });
  const { width } = await sharp(qr).metadata();
  const slide = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
    <rect width="1600" height="900" fill="#fcfaf5"/>
    <path d="M0 757c295-122 475 105 774 46 387-76 537-115 826-63v160H0Z" fill="#e3f6f7"/>
    <path d="M0 823c302-102 468 84 767 41 395-56 542-108 833-59v95H0Z" fill="#cce8ff"/>
    <g fill="#0b4f8a" font-family="DejaVu Sans, sans-serif">
      <text x="96" y="291" font-size="84" font-weight="bold">AI Freebies River</text>
      <text x="100" y="392" font-size="35">Free AI tools, courses and practical guides.</text>
      <text x="100" y="445" font-size="35">Explore without a River account.</text>
      <text x="100" y="568" font-size="39" font-weight="bold">cyrusalcala.com/freebies</text>
      <text x="100" y="653" font-size="26">Curated by Cyrus Alcala</text>
    </g>
  </svg>`);
  await fs.mkdir(path.dirname(output), { recursive: true });
  await sharp(slide)
    .composite([{ input: qr, left: 1600 - width - 56, top: Math.round((900 - width) / 2) }])
    .png({ palette: true })
    .toFile(output);
}

generate().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
