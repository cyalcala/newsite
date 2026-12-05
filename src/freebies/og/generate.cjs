'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const sharp = require('sharp');
const { escapeXml } = require('../escape.cjs');
const { SLUG_RE } = require('../data.cjs');

function wrapLines(text, maxChars, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let current = '';
  let truncated = false;
  for (const word of words) {
    const safeWord = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
    const candidate = current ? `${current} ${safeWord}` : safeWord;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else if (lines.length + 1 < maxLines) {
      if (current) lines.push(current);
      current = safeWord;
    } else {
      truncated = true;
      break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (truncated && lines.length > 0) {
    const idx = lines.length - 1;
    const last = lines[idx];
    if (!last.endsWith('…')) {
      lines[idx] = last.length >= maxChars ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
    }
  }
  return lines;
}

function buildOgSvg({ kicker, title, subtitle, badge }) {
  const titleLines = wrapLines(title, 34, 2);
  const subLines = wrapLines(subtitle, 62, 2);

  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="72" y="${250 + idx * 64}" font-family="sans-serif" font-size="52" font-weight="700" fill="#0b4f8a">${escapeXml(line)}</text>`
    )
    .join('\n  ');

  const subStartY = titleLines.length > 1 ? 390 : 340;
  const subSvg = subLines
    .map(
      (line, idx) =>
        `<text x="72" y="${subStartY + idx * 34}" font-family="sans-serif" font-size="24" font-weight="400" fill="#475463">${escapeXml(line)}</text>`
    )
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
  <defs>
    <linearGradient id="ogBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#cce8ff"/>
      <stop offset="55%" stop-color="#e8f4ff"/>
      <stop offset="100%" stop-color="#fcfaf5"/>
    </linearGradient>
    <linearGradient id="ogWave" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#0d8a94"/>
      <stop offset="100%" stop-color="#0b4f8a"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#ogBg)"/>
  <path d="M0 490 Q300 440 600 488 T1200 470 L1200 630 L0 630 Z" fill="#bfeef3" opacity="0.55"/>
  <path d="M0 535 Q360 495 720 532 T1200 518 L1200 630 L0 630 Z" fill="#8adce6" opacity="0.45"/>
  <rect x="44" y="44" width="1112" height="542" rx="24" fill="#ffffff" fill-opacity="0.92" stroke="#0b4f8a" stroke-opacity="0.14" stroke-width="2"/>
  <rect x="72" y="88" width="10" height="36" rx="5" fill="url(#ogWave)"/>
  <text x="96" y="114" font-family="sans-serif" font-size="22" font-weight="700" fill="#0d8a94">${escapeXml(kicker)}</text>
  ${badge ? `<rect x="860" y="82" width="260" height="44" rx="22" fill="#e6f5ef" stroke="#0f6b4e" stroke-opacity="0.3"/><text x="990" y="111" text-anchor="middle" font-family="sans-serif" font-size="19" font-weight="700" fill="#0f6b4e">${escapeXml(badge)}</text>` : ''}
  ${titleSvg}
  ${subSvg}
  <line x1="72" y1="504" x2="1128" y2="504" stroke="#14191f" stroke-opacity="0.12" stroke-width="2"/>
  <text x="72" y="544" font-family="sans-serif" font-size="22" font-weight="600" fill="#0b4f8a">AI Freebies River · by Cyrus Alcala</text>
  <text x="1128" y="544" text-anchor="end" font-family="sans-serif" font-size="21" font-weight="500" fill="#5c6875">cyrusalcala.com/freebies</text>
</svg>`;
}

async function writeOgPng(outFile, spec) {
  const svg = buildOgSvg(spec);
  // Keep the approved artwork when every byte of its SVG input matches.
  const fingerprint = createHash('sha256').update(svg).digest('hex');
  const original = path.join(__dirname, 'originals', fingerprint + '.png');
  if (fs.existsSync(original)) {
    await fs.promises.copyFile(original, outFile);
    return;
  }
  await sharp(Buffer.from(svg, 'utf8')).resize(1200, 630).png({ compressionLevel: 9 }).toFile(outFile);
}

async function generateOgImages(data, outDir, options = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const maxResources = typeof options.maxResources === 'number' ? options.maxResources : 40;
  const targets = [
    {
      filename: 'home.png',
      kicker: 'DIGITAL PARADISE · FREE AI DIRECTORY',
      title: 'AI Freebies River',
      subtitle: 'Verified free AI tools, courses, repositories, and workflows with honest access terms.',
      badge: `${data.activeResources.length} Active Freebies`
    },
    {
      filename: 'catalog.png',
      kicker: 'DISCOVER · SEARCH & FILTERS',
      title: 'Full AI Freebies Catalog',
      subtitle: 'Search by outcome, access class, skill level, phone-friendly, and no-GPU requirements.',
      badge: 'Free & Open'
    }
  ];

  for (const journey of data.journeys) {
    if (!journey || typeof journey.id !== 'string' || !SLUG_RE.test(journey.id)) continue;
    targets.push({
      filename: `journey-${journey.id}.png`,
      kicker: `JOURNEY · ${journey.title.toUpperCase()}`,
      title: `${journey.title}: ${journey.subtitle}`,
      subtitle: journey.description,
      badge: 'Guided Path'
    });
  }

  for (const kit of data.kits) {
    if (!kit || typeof kit.slug !== 'string' || !SLUG_RE.test(kit.slug)) continue;
    targets.push({
      filename: `kit-${kit.slug}.png`,
      kicker: 'OUTCOME KIT',
      title: kit.title,
      subtitle: kit.summary,
      badge: `${kit.steps.length} Steps`
    });
  }

  for (const track of data.tracks) {
    if (!track || typeof track.slug !== 'string' || !SLUG_RE.test(track.slug)) continue;
    targets.push({
      filename: `track-${track.slug}.png`,
      kicker: 'LEARNING TRACK',
      title: track.title,
      subtitle: track.summary,
      badge: `${track.lessons.length} Lessons`
    });
  }

  for (const res of data.activeResources.slice(0, maxResources)) {
    if (!res || typeof res.slug !== 'string' || !SLUG_RE.test(res.slug)) continue;
    targets.push({
      filename: `resource-${res.slug}.png`,
      kicker: `RESOURCE · ${String(res.resource_type).toUpperCase().replace(/_/g, ' ')}`,
      title: res.title,
      subtitle: res.summary,
      badge: res.access && res.access.class ? String(res.access.class).replace(/_/g, ' ') : 'Verified'
    });
  }

  const resolvedOutDir = path.resolve(outDir);
  const emitted = [];
  for (const target of targets) {
    const outPath = path.resolve(resolvedOutDir, target.filename);
    if (!outPath.startsWith(resolvedOutDir + path.sep)) {
      throw new Error(`Refusing to write OG image outside outDir: ${outPath}`);
    }
    await writeOgPng(outPath, target);
    emitted.push(outPath);
  }
  return emitted;
}

module.exports = {
  wrapLines,
  buildOgSvg,
  writeOgPng,
  generateOgImages
};
