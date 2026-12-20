#!/usr/bin/env node
/**
 * Applies strictly evidence-backed December 20, 2026 first-party verifications
 * and 5 gap-filling primary-source resource additions based on
 * docs/freebies/reports/first-party-checks-2026-12-20.json.
 *
 * Never fabricates terms or touches unchecked resources (e.g. tesda-ph returned HTTP 403
 * and is intentionally left untouched at its prior last_verified_at timestamp).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const VERIFIED_AT = '2026-12-20T05:40:15.000Z';

const checks = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs/freebies/reports/first-party-checks-2026-12-20.json'), 'utf8')
);
const ghByRepo = new Map(checks.github.map((g) => [g.repo, g]));

// 1. Add upou_model source to sources.registry.json if not present
const regPath = path.join(ROOT, 'content/freebies/sources.registry.json');
const registry = JSON.parse(fs.readFileSync(regPath, 'utf8'));
if (!registry.sources.some((s) => s.source_id === 'upou_model')) {
  registry.sources.push({
    source_id: 'upou_model',
    name: 'UPOU MODeL (UP Open University Massive Open Distance eLearning)',
    kind: 'university_course',
    allowed_hosts: ['model.upou.edu.ph'],
    terms_evidence: {
      url: 'https://model.upou.edu.ph/',
      sha256: 'cdb7720fda0076cc37cea115191142c1ccf5e456244e73bc1f707f164df081ea',
      captured_at: VERIFIED_AT,
      robots_checked: true,
      notes: 'Official MOOC platform of University of the Philippines Open University; robots.txt returned 404 (no disallow); metadata-only link-out.'
    },
    collection_allowed: true,
    publication_allowed: true,
    compliance_state: 'allowed',
    operational_state: 'active',
    content_scope: 'metadata_only',
    rate_budget: {
      requests_per_hour: 10,
      requests_per_run: 5,
      min_interval_seconds: 2
    },
    cadence: 'weekly',
    kill_switch: false,
    lease_expires_at: '2027-06-18T00:00:00Z'
  });
  registry.updated_at = VERIFIED_AT;
  fs.writeFileSync(regPath, `${JSON.stringify(registry, null, 2)}\n`);
}

// 2. Five verified gap-filling resources
function makeGhMetrics(repo) {
  const g = ghByRepo.get(repo);
  if (!g || g.status !== 'ok') throw new Error(`Missing verified GitHub evidence for ${repo}`);
  return {
    github_stars: g.stargazers_count,
    forks: g.forks_count,
    archived: g.archived,
    last_push_at: g.pushed_at
  };
}

const newResources = [
  {
    stable_id: 'github:SubtitleEdit/subtitleedit',
    slug: 'subtitle-edit',
    title: 'Subtitle Edit',
    summary: 'MIT-licensed desktop subtitle editor with waveform sync, SRT/VTT export, and offline Whisper or Vosk speech-to-text caption generation.',
    canonical_url: 'https://github.com/SubtitleEdit/subtitleedit',
    source_id: 'github_api',
    contributor: { name: 'SubtitleEdit', url: 'https://github.com/SubtitleEdit' },
    resource_type: 'tool',
    journeys: ['create', 'earn'],
    categories: ['transcription', 'video-editing', 'offline-ai'],
    tags: ['subtitles', 'srt', 'vtt', 'captions', 'whisper', 'offline', 'mit'],
    use_cases: [
      'Generate and sync SRT/VTT captions offline without watermarks',
      'Fix subtitle timing, line length, and mixed English/Tagalog names before export'
    ],
    skill_level: 'beginner',
    audience: ['creators', 'freelancers', 'educators', 'filmmakers'],
    access: {
      class: 'osi_open_source',
      limits: 'Free open-source desktop editor; offline Whisper models download locally with zero export watermark or minute caps.',
      registration_required: false,
      account_required: false,
      cost_notes: 'No software fee; runs on local PC hardware (CPU supported, GPU optional for faster Whisper inference).',
      region: 'Global (local open-source software)',
      free_portion: 'Full MIT-licensed subtitle editor, waveform sync, SRT/VTT/ASS export, and local speech-to-text engines.',
      upsell: null,
      evidence_url: 'https://github.com/SubtitleEdit/subtitleedit/blob/main/LICENSE.txt'
    },
    license: {
      spdx: 'MIT',
      code: 'MIT',
      weights: null,
      content: null,
      commercial_use: 'allowed',
      evidence_url: 'https://github.com/SubtitleEdit/subtitleedit/blob/main/LICENSE.txt'
    },
    requirements: {
      os: ['windows', 'linux'],
      hardware: 'Standard PC (4–8 GB RAM; GPU optional)',
      gpu_required: false,
      phone_friendly: false,
      setup: 'desktop_installer'
    },
    event: null,
    verification: {
      level: 'source_verified',
      last_verified_at: VERIFIED_AT,
      evidence_urls: [
        'https://github.com/SubtitleEdit/subtitleedit',
        'https://github.com/SubtitleEdit/subtitleedit/blob/main/LICENSE.txt'
      ]
    },
    first_discovered_at: VERIFIED_AT,
    upstream_updated_at: ghByRepo.get('SubtitleEdit/subtitleedit').pushed_at,
    first_published_at: VERIFIED_AT,
    updated_at: VERIFIED_AT,
    metrics: makeGhMetrics('SubtitleEdit/subtitleedit'),
    rank: {
      score: 91,
      reasons: [
        'Verified MIT license via GitHub API (2026-12-20)',
        'Active non-archived desktop caption editor filling offline SRT gap',
        'No account, no card, no watermark, local processing'
      ]
    },
    related: { kits: ['ai-filmmaking-on-a-budget'], tracks: ['ai-filmmaking'], lab: ['caption-validator'] },
    status: 'active',
    suppressed: false,
    content_version: 1,
    safety_flags: []
  },
  {
    stable_id: 'github:tesseract-ocr/tesseract',
    slug: 'tesseract-ocr',
    title: 'Tesseract OCR',
    summary: 'Apache-2.0 open-source offline OCR engine supporting 100+ languages (including English and Tagalog traineddata) for local scanned image and PDF text extraction with zero uploads.',
    canonical_url: 'https://github.com/tesseract-ocr/tesseract',
    source_id: 'github_api',
    contributor: { name: 'tesseract-ocr', url: 'https://github.com/tesseract-ocr' },
    resource_type: 'tool',
    journeys: ['build', 'earn'],
    categories: ['offline-ai', 'document-tools'],
    tags: ['ocr', 'pdf', 'scanned-pdf', 'offline', 'no-upload', 'apache-2.0', 'tagalog'],
    use_cases: [
      'Extract text from scanned PDFs and receipts locally without uploading confidential client files',
      'Batch OCR documents offline in English or Tagalog on CPU'
    ],
    skill_level: 'intermediate',
    audience: ['freelancers', 'developers', 'researchers', 'va'],
    access: {
      class: 'osi_open_source',
      limits: 'No page caps, no account, and no cloud upload; runs locally on CPU.',
      registration_required: false,
      account_required: false,
      cost_notes: 'No software fee; runs locally on user hardware.',
      region: 'Global (local open-source software)',
      free_portion: 'Complete Apache-2.0 OCR engine and open language traineddata packs.',
      upsell: null,
      evidence_url: 'https://github.com/tesseract-ocr/tesseract/blob/main/LICENSE'
    },
    license: {
      spdx: 'Apache-2.0',
      code: 'Apache-2.0',
      weights: 'Apache-2.0 (tessdata language models)',
      content: null,
      commercial_use: 'allowed',
      evidence_url: 'https://github.com/tesseract-ocr/tesseract/blob/main/LICENSE'
    },
    requirements: {
      os: ['linux', 'macos', 'windows'],
      hardware: 'Standard CPU laptop/desktop (4 GB RAM)',
      gpu_required: false,
      phone_friendly: false,
      setup: 'local_cli'
    },
    event: null,
    verification: {
      level: 'source_verified',
      last_verified_at: VERIFIED_AT,
      evidence_urls: [
        'https://github.com/tesseract-ocr/tesseract',
        'https://github.com/tesseract-ocr/tesseract/blob/main/LICENSE'
      ]
    },
    first_discovered_at: VERIFIED_AT,
    upstream_updated_at: ghByRepo.get('tesseract-ocr/tesseract').pushed_at,
    first_published_at: VERIFIED_AT,
    updated_at: VERIFIED_AT,
    metrics: makeGhMetrics('tesseract-ocr/tesseract'),
    rank: {
      score: 90,
      reasons: [
        'Verified Apache-2.0 license via GitHub API (2026-12-20)',
        'Zero-upload offline OCR with CPU support and Tagalog language pack',
        'Active non-archived repository'
      ]
    },
    related: { kits: ['ai-powered-va-workflow'], tracks: ['practical-ai-for-va'], lab: [] },
    status: 'active',
    suppressed: false,
    content_version: 1,
    safety_flags: []
  },
  {
    stable_id: 'github:excalidraw/excalidraw',
    slug: 'excalidraw',
    title: 'Excalidraw',
    summary: 'MIT-licensed browser-local hand-drawn diagram and wireframe whiteboard with zero signup, no watermark, and direct PNG/SVG export.',
    canonical_url: 'https://github.com/excalidraw/excalidraw',
    source_id: 'github_api',
    contributor: { name: 'excalidraw', url: 'https://github.com/excalidraw' },
    resource_type: 'tool',
    journeys: ['create', 'build', 'earn'],
    categories: ['design', 'productivity'],
    tags: ['diagrams', 'whiteboard', 'wireframes', 'svg', 'png', 'no-signup', 'mit', 'phone-friendly'],
    use_cases: [
      'Sketch system architectures, client workflows, and slide visuals locally in the browser',
      'Export clean transparent PNG or SVG diagrams without watermarks or sign-in'
    ],
    skill_level: 'beginner',
    audience: ['creators', 'developers', 'freelancers', 'students'],
    access: {
      class: 'osi_open_source',
      limits: 'Core open-source browser whiteboard at excalidraw.com is free with no account; optional hosted Excalidraw+ workspace is paid.',
      registration_required: false,
      account_required: false,
      cost_notes: 'Free in browser or self-hosted under MIT; paid Excalidraw+ adds cloud teams/folders.',
      region: 'Global (browser-local and open-source)',
      free_portion: 'Unlimited local canvas editing and PNG/SVG/.excalidraw export without login.',
      upsell: 'Optional Excalidraw+ hosted cloud workspace.',
      evidence_url: 'https://github.com/excalidraw/excalidraw/blob/master/LICENSE'
    },
    license: {
      spdx: 'MIT',
      code: 'MIT',
      weights: null,
      content: null,
      commercial_use: 'allowed',
      evidence_url: 'https://github.com/excalidraw/excalidraw/blob/master/LICENSE'
    },
    requirements: {
      os: ['web', 'android', 'ios', 'linux', 'macos', 'windows'],
      hardware: 'Any modern phone or laptop browser',
      gpu_required: false,
      phone_friendly: true,
      setup: 'web_browser'
    },
    event: null,
    verification: {
      level: 'source_verified',
      last_verified_at: VERIFIED_AT,
      evidence_urls: [
        'https://github.com/excalidraw/excalidraw',
        'https://github.com/excalidraw/excalidraw/blob/master/LICENSE'
      ]
    },
    first_discovered_at: VERIFIED_AT,
    upstream_updated_at: ghByRepo.get('excalidraw/excalidraw').pushed_at,
    first_published_at: VERIFIED_AT,
    updated_at: VERIFIED_AT,
    metrics: makeGhMetrics('excalidraw/excalidraw'),
    rank: {
      score: 90,
      reasons: [
        'Verified MIT license via GitHub API (2026-12-20)',
        'Browser-local diagramming with zero signup and clean PNG/SVG export',
        'Reconciled from Exa useful-websites research backlog'
      ]
    },
    related: { kits: ['ai-powered-va-workflow'], tracks: [], lab: [] },
    status: 'active',
    suppressed: false,
    content_version: 1,
    safety_flags: []
  },
  {
    stable_id: 'github:OpenRefine/OpenRefine',
    slug: 'openrefine',
    title: 'OpenRefine',
    summary: 'BSD-3-Clause local desktop workbench for cleaning messy spreadsheets, clustering near-duplicate labels, and exporting repeatable CSV/JSON transformations without cloud uploads.',
    canonical_url: 'https://github.com/OpenRefine/OpenRefine',
    source_id: 'github_api',
    contributor: { name: 'OpenRefine', url: 'https://github.com/OpenRefine' },
    resource_type: 'tool',
    journeys: ['earn', 'build'],
    categories: ['data-cleaning', 'productivity'],
    tags: ['spreadsheets', 'csv', 'data-cleaning', 'offline', 'no-upload', 'bsd-3-clause'],
    use_cases: [
      'Clean messy client CSV/Excel exports locally with reproducible JSON operation history',
      'Deduplicate inconsistent names, currencies, and dates without uploading client sheets'
    ],
    skill_level: 'beginner',
    audience: ['freelancers', 'va', 'analysts', 'researchers'],
    access: {
      class: 'osi_open_source',
      limits: 'Free local desktop app with no row paywalls or account requirement; bounded only by local RAM.',
      registration_required: false,
      account_required: false,
      cost_notes: 'No software fee; runs locally on desktop browser UI via localhost.',
      region: 'Global (local open-source software)',
      free_portion: 'Full BSD-3-Clause data cleaning, faceting, clustering, and operation-history replay.',
      upsell: null,
      evidence_url: 'https://github.com/OpenRefine/OpenRefine/blob/master/LICENSE.txt'
    },
    license: {
      spdx: 'BSD-3-Clause',
      code: 'BSD-3-Clause',
      weights: null,
      content: null,
      commercial_use: 'allowed',
      evidence_url: 'https://github.com/OpenRefine/OpenRefine/blob/master/LICENSE.txt'
    },
    requirements: {
      os: ['linux', 'macos', 'windows'],
      hardware: 'Standard laptop/desktop (4–8 GB RAM)',
      gpu_required: false,
      phone_friendly: false,
      setup: 'desktop_installer'
    },
    event: null,
    verification: {
      level: 'source_verified',
      last_verified_at: VERIFIED_AT,
      evidence_urls: [
        'https://github.com/OpenRefine/OpenRefine',
        'https://github.com/OpenRefine/OpenRefine/blob/master/LICENSE.txt'
      ]
    },
    first_discovered_at: VERIFIED_AT,
    upstream_updated_at: ghByRepo.get('OpenRefine/OpenRefine').pushed_at,
    first_published_at: VERIFIED_AT,
    updated_at: VERIFIED_AT,
    metrics: makeGhMetrics('OpenRefine/OpenRefine'),
    rank: {
      score: 88,
      reasons: [
        'Verified BSD-3-Clause license via GitHub API (2026-12-20)',
        'Local-only repeatable spreadsheet cleanup with no cloud upload',
        'Reconciled from Exa useful-websites research backlog'
      ]
    },
    related: { kits: ['ai-powered-va-workflow'], tracks: ['practical-ai-for-va'], lab: [] },
    status: 'active',
    suppressed: false,
    content_version: 1,
    safety_flags: []
  },
  {
    stable_id: 'curated:upou-model',
    slug: 'upou-model',
    title: 'UPOU MODeL (UP Open University MOOCs)',
    summary: 'Official Massive Open Online Course platform of the University of the Philippines Open University offering free, self-paced Open Educational Resources courses in educational media, technology, and digital skills.',
    canonical_url: 'https://model.upou.edu.ph/',
    source_id: 'upou_model',
    contributor: { name: 'University of the Philippines Open University', url: 'https://model.upou.edu.ph/' },
    resource_type: 'public_course',
    journeys: ['learn', 'earn'],
    categories: ['filipino-learning', 'education'],
    tags: ['philippines', 'upou', 'mooc', 'free-course', 'oer', 'certificate', 'phone-friendly'],
    use_cases: [
      'Complete free self-paced Philippine public university courses in digital literacy and media production',
      'Earn verifiable UPOU MODeL MOOC e-certificates where offered on eligible courses'
    ],
    skill_level: 'beginner',
    audience: ['filipino-learners', 'students', 'educators', 'freelancers'],
    access: {
      class: 'free_hosted_no_expiry',
      limits: 'Free account registration required to enroll in MOOCs; individual course schedules and certificate eligibility vary by offering.',
      registration_required: true,
      account_required: true,
      cost_notes: 'Free self-paced MOOC enrollment using Open Educational Resources; confirm per-course e-certificate criteria on the course page.',
      region: 'Global (Philippines-hosted by UP Open University)',
      free_portion: 'Open self-paced MOOC lessons and OER materials on UPOU MODeL.',
      upsell: null,
      evidence_url: 'https://model.upou.edu.ph/'
    },
    license: {
      spdx: null,
      code: null,
      weights: null,
      content: 'UPOU MOOCs use Open Educational Resources (OERs); individual course reuse licenses vary per course page.',
      commercial_use: 'unknown',
      evidence_url: 'https://model.upou.edu.ph/'
    },
    requirements: {
      os: ['web', 'android', 'ios'],
      hardware: 'Any modern phone or laptop browser',
      gpu_required: false,
      phone_friendly: true,
      setup: 'web_browser'
    },
    event: null,
    verification: {
      level: 'source_verified',
      last_verified_at: VERIFIED_AT,
      evidence_urls: ['https://model.upou.edu.ph/']
    },
    first_discovered_at: VERIFIED_AT,
    upstream_updated_at: null,
    first_published_at: VERIFIED_AT,
    updated_at: VERIFIED_AT,
    metrics: null,
    rank: {
      score: 86,
      reasons: [
        'Verified HTTP 200 official UP Open University MOOC platform (2026-12-20)',
        'Directly serves Filipino learners and VAs with public university OERs',
        'Clear disclosure of account registration requirement'
      ]
    },
    related: { kits: ['filipino-starter-path'], tracks: ['practical-ai-for-va'], lab: [] },
    status: 'active',
    suppressed: false,
    content_version: 1,
    safety_flags: []
  }
];

const resDir = path.join(ROOT, 'content/freebies/resources');
const added = [];
for (const r of newResources) {
  const target = path.join(resDir, `${r.slug}.json`);
  fs.writeFileSync(target, `${JSON.stringify(r, null, 2)}\n`);
  added.push(r.stable_id);
}

// 3. Apply strictly verified Dec 20 updates to 12 checked 30-day cohort services + 10 verified GitHub repos
const webUpdates = {
  'cloudflare-workers-ai-free-tier': (r) => {
    r.access.limits = '10,000 Neurons/day at no charge, resetting daily at 00:00 UTC. Requires a Cloudflare account. Exceeding the daily allocation fails until reset unless upgraded.';
    r.access.cost_notes = 'Free up to 10,000 Neurons/day; Paid Workers AI billed at $0.011 per 1,000 Neurons.';
    r.access.region = 'Global (Cloudflare edge network)';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  'cloudflare-pages': (r) => {
    r.access.limits = 'Free tier includes 500 builds/month, 1 concurrent build, 20-minute build timeout, unlimited static requests, and up to 100 custom domains per project.';
    r.access.region = 'Global (Cloudflare edge network)';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  'github-pages': (r) => {
    r.access.limits = 'Free for public repositories: 1 GB published site limit, 100 GB/month soft bandwidth limit, 10 builds/hour. Not permitted for e-commerce, commercial transactions, or SaaS hosting.';
    r.access.region = 'Global';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  zotero: (r) => {
    r.access.limits = 'Unlimited local library storage; 300 MB free Zotero online sync storage. Paid sync tiers: 2 GB ($20/yr), 6 GB ($60/yr), Unlimited ($120/yr).';
    r.access.region = 'Global (local app + optional cloud sync)';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  elevenlabs: (r) => {
    r.access.limits = 'Free ($0/mo): 10,000 credits/month, 3 Studio projects, attribution required, NO commercial license. Commercial license begins on paid Starter plan ($6/mo standard).';
    r.access.cost_notes = 'Free tier is strictly non-commercial with attribution; commercial voiceovers require Starter+ paid subscription.';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  descript: (r) => {
    r.access.limits = 'Free ($0/mo): 60 media minutes (1 hr)/month per editor; 720p watermarked exports on restricted features. Paid Hobbyist plan unlocks 10 media hours/month and 1080p watermark-free export.';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  'openrouter-free-models': (r) => {
    r.canonical_url = 'https://openrouter.ai/docs/api_reference/limits';
    r.access.evidence_url = 'https://openrouter.ai/docs/api_reference/limits';
    if (!r.verification.evidence_urls.includes('https://openrouter.ai/docs/api_reference/limits')) {
      r.verification.evidence_urls[0] = 'https://openrouter.ai/docs/api_reference/limits';
    }
    r.verification.last_verified_at = VERIFIED_AT;
  },
  'gemini-api-free-tier': (r) => {
    r.canonical_url = 'https://aistudio.google.com/docs/pricing';
    r.access.evidence_url = 'https://aistudio.google.com/docs/pricing';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  'elements-of-ai': (r) => {
    r.access.region = 'Global (multi-language online course)';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  'cs50-ai': (r) => {
    r.access.region = 'Global (Harvard OpenCourseWare)';
    r.access.cost_notes = 'Free OpenCourseWare lessons and free CS50 certificate path; optional edX Verified Certificate is paid.';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  photopea: (r) => {
    r.access.region = 'Global (browser-local web app)';
    r.access.cost_notes = 'Free ad-supported browser editor processing files locally on device; optional Premium removes ads and adds cloud storage.';
    r.verification.last_verified_at = VERIFIED_AT;
  },
  'davinci-resolve-free': (r) => {
    r.access.region = 'Global (local desktop installer)';
    r.access.limits = 'Free desktop version exports up to 4K 60fps with no watermark; DaVinci Resolve Studio (one-time paid) adds Neural Engine AI effects, noise reduction, and 10-bit HDR.';
    r.verification.last_verified_at = VERIFIED_AT;
  }
};

const ghUpdates = {
  kdenlive: 'KDE/kdenlive',
  audacity: 'audacity/audacity',
  'whisper-cpp': 'ggml-org/whisper.cpp',
  'faster-whisper': 'SYSTRAN/faster-whisper',
  'llama-cpp': 'ggml-org/llama.cpp',
  ollama: 'ollama/ollama',
  comfyui: 'Comfy-Org/ComfyUI',
  n8n: 'n8n-io/n8n',
  activepieces: 'activepieces/activepieces',
  'anthropic-prompt-tutorial': 'anthropics/prompt-eng-interactive-tutorial'
};

const updated = [];
for (const [slug, fn] of Object.entries(webUpdates)) {
  const fp = path.join(resDir, `${slug}.json`);
  if (!fs.existsSync(fp)) continue;
  const r = JSON.parse(fs.readFileSync(fp, 'utf8'));
  fn(r);
  r.updated_at = VERIFIED_AT;
  fs.writeFileSync(fp, `${JSON.stringify(r, null, 2)}\n`);
  updated.push(r.stable_id);
}

for (const [slug, repo] of Object.entries(ghUpdates)) {
  const fp = path.join(resDir, `${slug}.json`);
  const g = ghByRepo.get(repo);
  if (!fs.existsSync(fp) || !g || g.status !== 'ok') continue;
  const r = JSON.parse(fs.readFileSync(fp, 'utf8'));
  r.metrics = {
    ...(r.metrics || {}),
    github_stars: g.stargazers_count,
    forks: g.forks_count,
    archived: g.archived,
    last_push_at: g.pushed_at
  };
  r.upstream_updated_at = g.pushed_at;
  if (!r.access.region) r.access.region = 'Global (local open-source software)';
  r.verification.last_verified_at = VERIFIED_AT;
  r.updated_at = VERIFIED_AT;
  fs.writeFileSync(fp, `${JSON.stringify(r, null, 2)}\n`);
  updated.push(r.stable_id);
}

console.log(JSON.stringify({ addedCount: added.length, added, updatedCount: updated.length, updated }, null, 2));
