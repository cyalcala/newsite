/**
 * Deterministic Outcome Search Engine for River Compass (Section 10).
 *
 * Pure ES module usable both in Node benchmarks/tests and in the browser.
 * Preserves compass-score.mjs untouched so existing Lean 4 proofs remain valid.
 *
 * Pipeline:
 *   1. Normalize spelling, common typos, punctuation, acronyms, English & Taglish phrases.
 *   2. Parse explicit hard constraints & negations ("without watermark", "walang upload",
 *      "phone lang", "no GPU", "no card", "para sa kliyente", "free certificate", "free forever").
 *   3. Apply public eligibility FIRST, hard constraints SECOND (strict positive proof!),
 *      and the interpretable 100-point relevance model THIRD:
 *        - 35: Task & output fit
 *        - 20: Verified usable allowance
 *        - 15: Evidence quality
 *        - 10: Device & setup fit
 *        - 10: Recent relevant checks
 *        - 10: Practical guide / dossier quality
 *   4. Separate unverified matches (never silently relaxing no_upload / client_use_allowed),
 *      explain top-3 fit + key limitation, assign defensible badges only when proven,
 *      apply provider diversity on close ties, and abstain honestly on zero valid matches.
 */

const DAY_MS = 86_400_000;

export const RELEVANCE_WEIGHTS = Object.freeze({
  task_fit: 35,
  usable_allowance: 20,
  evidence_quality: 15,
  device_setup_fit: 10,
  recent_checks: 10,
  guide_quality: 10
});

const TYPO_MAP = new Map([
  ['subtitl', 'subtitle'],
  ['subtitels', 'subtitles'],
  ['subtitel', 'subtitle'],
  ['transcrib', 'transcribe'],
  ['transript', 'transcript'],
  ['backround', 'background'],
  ['bakground', 'background'],
  ['wartermark', 'watermark'],
  ['watemark', 'watermark'],
  ['certifcate', 'certificate'],
  ['certficate', 'certificate'],
  ['podcats', 'podcast'],
  ['summariz', 'summarize'],
  ['sumarize', 'summarize'],
  ['proposl', 'proposal'],
  ['portfolo', 'portfolio'],
  ['automaton', 'automation'],
  ['celphone', 'cellphone'],
  ['selpon', 'cellphone'],
  ['kliyente', 'client'],
  ['kliente', 'client'],
  ['boses', 'voiceover'],
  ['tinig', 'voiceover'],
  ['larawan', 'image'],
  ['bidyo', 'video'],
  ['tunog', 'audio']
]);

const STOPWORDS = new Set([
  'a', 'an', 'the', 'for', 'to', 'of', 'in', 'on', 'with', 'and', 'or', 'is', 'are', 'i', 'need', 'want',
  'find', 'me', 'my', 'that', 'this', 'can', 'still', 'just', 'not', 'only', 'it', 'into', 'from', 'by',
  'sa', 'ng', 'na', 'ang', 'mga', 'ko', 'para', 'lang', 'pang', 'gumawa', 'yung', 'nang', 'libre', 'free',
  'using', 'use', 'tool', 'tools', 'app', 'best', 'good', 'get', 'make', 'turn', 'create', 'run', 'clean',
  'one', 'hour', 'public', 'page', 'pages', 'which', 'what', 'without', 'no', 'walang', 'hindi', 'wala',
  'forever', 'card', 'credit', 'signup', 'account', 'gpu', 'upload', 'uploading', 'sending', 'server',
  'phone', 'mobile', 'android', 'cellphone', 'laptop', 'old', 'modest', 'gb', 'ram', 'watermark', 'logo',
  'paying', 'client', 'commercial', 'certificate', 'lessons', 'paid', 'api', 'connector', 'domain',
  'buying', 'offline', 'local', 'locally', 'open', 'source', 'self', 'hosted', 'ai', 'tagalog', 'filipino',
  'language', 'confidential', 'reusable', 'still', 'download', 'export', 'extract', 'text', 'messy'
]);

// Known explicit brand/product names: when queried directly, results must relate to that named product.
const EXPLICIT_BRANDS = new Set([
  'elevenlabs', 'comfyui', 'photopea', 'kdenlive', 'descript', 'capcut', 'zotero',
  'openrefine', 'excalidraw', 'tesseract', 'audacity', 'ollama', 'shotcut', 'davinci',
  'inkscape', 'gimp', 'libreoffice', 'n8n', 'activepieces', 'harvard', 'cs50', 'kaggle',
  'upou', 'tesda', 'cloudflare', 'netlify', 'vercel', 'aider', 'continue', 'whisper'
]);

const TASK_PATTERNS = [
  {
    id: 'offline_ocr',
    specific: true,
    re: /\b(ocr|scanned\s*pdf|scan\s*to\s*text|optical\s*character)\b/i,
    tokens: ['ocr', 'tesseract', 'scanned']
  },
  {
    id: 'voiceover_tts',
    specific: true,
    re: /\b(voiceover|voice\s*over|tts|text\s*to\s*speech|narration|narrate|speech\s*synthesis)\b/i,
    tokens: ['voiceover', 'tts', 'piper', 'kokoro', 'elevenlabs', 'narration']
  },
  {
    id: 'background_removal',
    specific: true,
    re: /\b(remove\s*background|background\s*remov\w*|cutout|alpha\s*channel)\b/i,
    tokens: ['background', 'transparent', 'png', 'cutout', 'photopea', 'gimp']
  },
  {
    id: 'video_subtitles',
    specific: true,
    re: /\b(subtitle|subtitles|caption|captions|srt|vtt|transcrib\w*|transcript)\b/i,
    tokens: ['subtitle', 'subtitles', 'caption', 'captions', 'srt', 'vtt', 'transcribe', 'transcription', 'whisper']
  },
  {
    id: 'audio_cleanup',
    specific: true,
    re: /\b(podcast|noisy|noise|denoise|audio|voice\s*clean|clean.*audio|voice\s*recording|wav)\b/i,
    tokens: ['audio', 'podcast', 'noise', 'denoise', 'wav', 'audacity', 'ffmpeg']
  },
  {
    id: 'spreadsheet_cleanup',
    specific: true,
    re: /\b(spreadsheet|csv|excel|tabular|clean\s*data|deduplicate.*(?:rows|sheet|csv)|openrefine)\b/i,
    tokens: ['spreadsheet', 'csv', 'excel', 'data-cleaning', 'openrefine', 'libreoffice']
  },
  {
    id: 'portfolio_hosting',
    specific: true,
    re: /\b(portfolio|website|static.*site|deploy.*site|hosting|subdomain|pages\.dev|github\.io)\b/i,
    tokens: ['portfolio', 'hosting', 'static', 'cloudflare-pages', 'netlify', 'vercel', 'github-pages']
  },
  {
    id: 'free_learning_certificate',
    specific: true,
    re: /\b(course|certificate|cert\b|certification|learn\s*ai|mooc|training|tesda|upou|bootcamp|harvard)\b/i,
    tokens: ['course', 'certificate', 'certification', 'elements-of-ai', 'cs50', 'kaggle', 'tesda', 'upou']
  },
  {
    id: 'automation_workflows',
    specific: true,
    re: /\b(automation|workflow\s*(?:template|automation)|connector|zapier|n8n|activepieces|webhook|no-code|automate)\b/i,
    tokens: ['automation', 'workflow', 'n8n', 'activepieces', 'windmill', 'webhook']
  },
  {
    id: 'coding_assistant',
    specific: true,
    re: /\b(coding\s*assistant|code\s*assistant|code\s*autocomplete|copilot|autocomplete|vs\s*code|ide|pair\s*program|llm\s*api)\b/i,
    tokens: ['coding', 'code', 'aider', 'continue', 'cline', 'opencode', 'ollama', 'ide']
  },
  {
    id: 'local_models',
    specific: true,
    re: /\b(open\s*model|local\s*llm|local\s*model|gguf|ollama|llama\.cpp|run.*model)\b/i,
    tokens: ['ollama', 'llama', 'gguf', 'local', 'llm', 'quantized']
  },
  {
    id: 'video_editing',
    specific: false,
    re: /\b(video\s*edit\w*|video\s*generat\w*|ai\s*video|1080p|4k\s*export|render\s*video|timeline|filmmaking|stock\s*video|b-roll|comfyui)\b/i,
    tokens: ['video', 'editor', 'kdenlive', 'shotcut', 'davinci', '1080p', 'mp4', 'ffmpeg', 'pexels', 'comfyui']
  },
  {
    id: 'creator_poster',
    specific: false,
    re: /\b(poster|flyer|social\s*post|graphic|banner|thumbnail|product\s*poster|diagram|wireframe|whiteboard|vector\s*logo)\b/i,
    tokens: ['poster', 'design', 'graphic', 'photopea', 'inkscape', 'gimp', 'excalidraw', 'diagram', 'png', 'svg']
  },
  {
    id: 'freelance_proposals',
    specific: false,
    re: /\b(proposal|client\s*notes|contract|invoice|quote|freelanc\w*|office\s*suite)\b/i,
    tokens: ['proposal', 'contract', 'invoice', 'freelance', 'office', 'libreoffice', 'ollama', 'anythingllm']
  },
  {
    id: 'pdf_documents',
    specific: false,
    re: /\b(pdf|summarize|summary|document|brief|page\s*reference|citations|bibliography|research\s*paper)\b/i,
    tokens: ['pdf', 'summarize', 'document', 'rag', 'citations', 'bibliography', 'zotero', 'anythingllm', 'gemini']
  }
];

export function normalizeQueryText(raw) {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\p{L}\p{N}\s.+#-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter(Boolean).map((w) => TYPO_MAP.get(w) || w);
  return words.join(' ');
}

export function parseOutcomeQuery(rawQuery, explicitReq = {}) {
  const normalized = normalizeQueryText(rawQuery);
  const constraints = {
    no_watermark: Boolean(explicitReq.noWatermark),
    no_upload: Boolean(explicitReq.noUpload),
    no_card: Boolean(explicitReq.noCard),
    no_signup: Boolean(explicitReq.noAccount || explicitReq.noSignup),
    works_on_android: Boolean(explicitReq.phone),
    works_without_gpu: Boolean(explicitReq.noGpu),
    client_use_allowed: Boolean(explicitReq.commercial),
    free_certificate: Boolean(explicitReq.freeCertificate),
    filipino_taglish_processing: Boolean(explicitReq.filipino),
    works_offline: Boolean(explicitReq.offline),
    recurring_free: Boolean(explicitReq.recurringFree),
    export_format: explicitReq.exportFormat || null,
    ai_only: Boolean(explicitReq.aiOnly),
    open_only: Boolean(explicitReq.open)
  };
  const notices = [];

  const isSavedChangesIntent =
    /\b(what\s+changed|changes|updated|expired|anong\s+nagbago)\b/i.test(normalized) &&
    /\b(saved|bookmarks|my\s+tools|tools\s+i\s+saved|this\s+week|last\s+visit|since)\b/i.test(normalized);

  if (/\b(without\s+(?:a\s+)?watermark|no\s+watermark|walang\s+watermark|no\s+logo|without\s+(?:a\s+)?logo|watermark-free)\b/i.test(normalized)) {
    constraints.no_watermark = true;
  }
  if (/\b(no\s+upload|without\s+upload\w*|walang\s+upload|hindi\s+iuupload|without\s+sending.*server|stays?\s+on\s+device|locally|never\s+leaves?\s+device)\b/i.test(normalized)) {
    constraints.no_upload = true;
  }
  if (/\b(no\s+credit\s+card|no\s+card|walang\s+card|without\s+(?:a\s+)?card|no\s+paid\s+api|without\s+paid\s+api|no\s+paid\s+connector|without\s+buying\s+(?:a\s+)?domain)\b/i.test(normalized)) {
    constraints.no_card = true;
  }
  if (/\b(no\s+signup|no\s+sign\s*up|no\s+account|no\s+login|walang\s+signup|walang\s+account|anonymous)\b/i.test(normalized)) {
    constraints.no_signup = true;
  }
  if (/\b(phone\s+lang|on\s+(?:a\s+|my\s+)?(?:android|phone|mobile)|mobile\s+phone|android|cellphone|mobile\s+only|phone\s+only|sa\s+cellphone|sa\s+phone|cp\s+lang|\bphone\b)\b/i.test(normalized)) {
    constraints.works_on_android = true;
  }
  if (/\b(no\s+gpu|without\s+(?:a\s+)?gpu|cpu\s+only|old\s+laptop|low\s+ram|8\s*gb\s*ram|4\s*gb\s*ram|modest\s+laptop|walang\s+gpu)\b/i.test(normalized)) {
    constraints.works_without_gpu = true;
  }
  if (/\b(commercial|paying\s+client|for\s+(?:a\s+)?client|client\s+(?:work|delivery|site|portfolio|proposal|sheet|pdf|workflow)|para\s+sa\s+client|sa\s+client)\b/i.test(normalized)) {
    constraints.client_use_allowed = true;
  }
  if (/\b(free\s+(?:\w+\s+){0,2}certificate|with\s+(?:a\s+)?(?:free\s+)?certificate|libreng\s+certificate|certificate\s+free)\b/i.test(normalized)) {
    constraints.free_certificate = true;
  }
  if (/\b(tagalog|filipino\s+language|filipino\s+speech|taglish)\b/i.test(normalized)) {
    constraints.filipino_taglish_processing = true;
  }
  if (/\b(offline|no\s+internet|walang\s+internet)\b/i.test(normalized)) {
    constraints.works_offline = true;
  }
  if (/\b(open\s+source|open-source)\b/i.test(normalized)) {
    constraints.open_only = true;
  }
  if (/\b(free\s+forever|habambuhay\s+na\s+libre)\b/i.test(normalized)) {
    constraints.recurring_free = true;
    notices.push('"Free forever" is not a binding provider guarantee. Showing recurring free access with no published end date.');
  }
  if (/\b(download\s+srt|export\s+srt|\bsrt\b)\b/i.test(normalized)) {
    constraints.export_format = 'srt';
  } else if (/\b(transparent\s+png|export\s+png)\b/i.test(normalized)) {
    constraints.export_format = 'png';
  }
  if (/\b(ai\s+only|ai-only|ai\s+video\s+generat\w*)\b/i.test(normalized)) {
    constraints.ai_only = true;
  }

  let matchedTasks = [];
  for (const tp of TASK_PATTERNS) {
    if (tp.re.test(normalized)) matchedTasks.push(tp.id);
  }
  // If a highly specific task matched (e.g., offline_ocr), drop broader overlapping containers (e.g., pdf_documents)
  if (matchedTasks.includes('offline_ocr')) {
    matchedTasks = matchedTasks.filter((t) => t !== 'pdf_documents');
  }
  if (matchedTasks.includes('background_removal')) {
    matchedTasks = matchedTasks.filter((t) => t !== 'creator_poster');
  }
  if (matchedTasks.includes('free_learning_certificate') && matchedTasks.includes('coding_assistant') && /\bcourse\b/i.test(normalized)) {
    matchedTasks = matchedTasks.filter((t) => t !== 'coding_assistant');
  }

  const allWords = normalized.split(/\s+/).filter(Boolean);
  const explicitBrands = allWords.filter((w) => EXPLICIT_BRANDS.has(w));
  const contentTokens = allWords
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
    .slice(0, 14);

  return {
    raw: String(rawQuery || ''),
    normalized,
    isSavedChangesIntent,
    matchedTasks,
    explicitBrands,
    contentTokens,
    constraints,
    notices
  };
}

function getClaimTriState(item, claim) {
  const c = item.claims || {};
  if (Object.prototype.hasOwnProperty.call(c, claim)) return c[claim];
  if (claim === 'no_signup') {
    if (item.factors?.friction === 1) return true;
    if (item.factors?.friction !== null && item.factors?.friction !== undefined && item.factors.friction < 1) return false;
  }
  if (claim === 'works_on_android') return typeof item.phone_friendly === 'boolean' ? item.phone_friendly : null;
  if (claim === 'works_without_gpu') return typeof item.gpu_required === 'boolean' ? !item.gpu_required : null;
  if (claim === 'client_use_allowed') {
    if (item.commercial_use === 'allowed') return true;
    if (item.commercial_use === 'restricted' || item.commercial_use === 'noncommercial_only') return false;
  }
  return null;
}

function checkConstraintsForItem(item, constraints) {
  const failed = [];
  const unknown = [];
  const confirmed = [];

  if (constraints.ai_only && item.domain_class !== 'ai_native') {
    failed.push('ai_only');
  }
  if (constraints.open_only && !(item.factors?.openness >= 0.7)) {
    failed.push('open_only');
  }

  const boolClaims = [
    'no_watermark',
    'no_upload',
    'no_card',
    'no_signup',
    'works_on_android',
    'works_without_gpu',
    'client_use_allowed',
    'free_certificate',
    'filipino_taglish_processing',
    'works_offline',
    'recurring_free'
  ];

  for (const key of boolClaims) {
    if (!constraints[key]) continue;
    const val = getClaimTriState(item, key);
    if (val === true) confirmed.push(key);
    else if (val === false) failed.push(key);
    else unknown.push(key);
  }

  if (constraints.export_format) {
    const want = String(constraints.export_format).toLowerCase();
    const formats = Array.isArray(item.export_formats) ? item.export_formats.map((f) => String(f).toLowerCase()) : [];
    const freeExport = getClaimTriState(item, 'free_export');
    if (freeExport === false) failed.push(`export_format:${want}`);
    else if (formats.includes(want) && freeExport === true) confirmed.push(`export_format:${want}`);
    else if (formats.length > 0 && !formats.includes(want)) failed.push(`export_format:${want}`);
    else unknown.push(`export_format:${want}`);
  }

  const verdict = failed.length > 0 ? 'disqualified' : unknown.length > 0 ? 'unverified' : 'confirmed';
  return { verdict, confirmed, unknown, failed };
}

function computeTaskFitScore(item, parsed, synonymsMap = {}) {
  const taskFamilies = Array.isArray(item.task_families) ? item.task_families : [];
  const hay = `${item.title || ''} ${item.slug || ''} ${item.contributor || ''} ${item.summary || ''} ${item.terms || ''} ${taskFamilies.join(' ')}`.toLowerCase();

  if (parsed.matchedTasks.length === 0 && parsed.contentTokens.length === 0) {
    return { score: 25, matched: true, reason: 'General browse match' };
  }

  // If user explicitly named a product/brand (e.g. "elevenlabs", "comfyui", "harvard"), require matching it
  if (parsed.explicitBrands.length > 0) {
    const brandMatched = parsed.explicitBrands.some((b) => hay.includes(b));
    if (!brandMatched) {
      return { score: 0, matched: false, reason: 'Does not match requested brand/product' };
    }
  }

  let familyPoints = 0;
  let matchedTaskCount = 0;
  for (const tf of parsed.matchedTasks) {
    if (taskFamilies.includes(tf)) {
      matchedTaskCount += 1;
      familyPoints += 22;
    } else {
      const def = TASK_PATTERNS.find((p) => p.id === tf);
      if (def) {
        const hits = def.tokens.filter((t) => hay.includes(t)).length;
        if (hits >= 2) {
          matchedTaskCount += 1;
          familyPoints += Math.min(18, hits * 6);
        } else if (hits === 1 && !def.specific) {
          familyPoints += 6;
        }
      }
    }
  }

  let tokenHits = 0;
  const expanded = new Set(parsed.contentTokens);
  for (const tok of parsed.contentTokens) {
    const syns = synonymsMap[tok];
    if (Array.isArray(syns)) for (const s of syns.slice(0, 6)) expanded.add(String(s).toLowerCase());
  }
  for (const tok of parsed.contentTokens) {
    if (hay.includes(tok)) tokenHits += 1;
  }
  let synHits = 0;
  for (const s of expanded) {
    if (!parsed.contentTokens.includes(s) && hay.includes(s)) synHits += 1;
  }

  // Strong bonus for exact content tokens (e.g., "bibliography", "office", "contract", "proposal", "diagram")
  const tokenRatio = parsed.contentTokens.length > 0 ? tokenHits / parsed.contentTokens.length : 0;
  const tokenPoints = Math.round(tokenRatio * 18 + Math.min(5, synHits * 2));
  const rawScore = Math.min(35, familyPoints + tokenPoints);

  // Specific tasks MUST match via task_family or >=2 domain tokens (never loose unrelated matches)
  const hasSpecificTask = parsed.matchedTasks.some((id) => TASK_PATTERNS.find((p) => p.id === id)?.specific);
  const matched =
    (parsed.matchedTasks.length > 0 && (matchedTaskCount > 0 || (!hasSpecificTask && familyPoints >= 14))) ||
    (parsed.matchedTasks.length === 0 && (tokenHits > 0 || synHits > 0));

  return {
    score: rawScore,
    matched,
    reason: matchedTaskCount > 0
      ? `Matches ${parsed.matchedTasks.join(', ')} task requirements`
      : tokenHits > 0
        ? `Matches query keywords (${tokenHits}/${parsed.contentTokens.length})`
        : 'Partial synonym match'
  };
}

export function scoreOutcomeItem(item, parsed, options = {}) {
  const asOfMs = Date.parse(options.asOf || new Date().toISOString());
  const taskFit = computeTaskFitScore(item, parsed, options.synonyms || {});

  let allowancePts = 0;
  const ac = item.access_class;
  if (ac === 'osi_open_source' || ac === 'free_hosted_no_expiry' || ac === 'genuinely_free_membership') allowancePts = 20;
  else if (ac === 'source_available' || ac === 'free_public_with_optional_paid' || ac === 'self_hosted_compute_cost') allowancePts = 16;
  else if (ac === 'free_tier_limited' || ac === 'personal_noncommercial') allowancePts = 12;
  else if (ac === 'freemium' || ac === 'application_gated_free') allowancePts = 9;
  else if (ac === 'free_credits_expiring') allowancePts = 4;

  let evidencePts = 3;
  const vl = item.verification_level;
  if (vl === 'hands_on_tested') evidencePts = 15;
  else if (vl === 'source_verified' && item.has_offer_profile) evidencePts = 13;
  else if (vl === 'source_verified') evidencePts = 10;
  else if (vl === 'editorially_curated' && item.has_offer_profile) evidencePts = 9;
  else if (vl === 'editorially_curated') evidencePts = 7;

  let devicePts = 0;
  if (item.gpu_required === false) devicePts += 4;
  if (item.phone_friendly === true) devicePts += 3;
  if (item.factors?.friction === 1) devicePts += 3;
  devicePts = Math.min(10, devicePts);

  let recencyPts = 0;
  const vMs = Date.parse(item.last_verified || '');
  if (Number.isFinite(vMs) && Number.isFinite(asOfMs)) {
    const ageDays = Math.max(0, (asOfMs - vMs) / DAY_MS);
    if (ageDays <= 30) recencyPts = 10;
    else if (ageDays <= 60) recencyPts = 7;
    else if (ageDays <= 90) recencyPts = 5;
    else recencyPts = 2;
  }

  const guidePts = item.has_dossier ? 10 : (item.in_kit ? 6 : 2);
  const total = Math.min(100, taskFit.score + allowancePts + evidencePts + devicePts + recencyPts + guidePts);
  return {
    total,
    matched: taskFit.matched,
    breakdown: {
      task_fit: taskFit.score,
      usable_allowance: allowancePts,
      evidence_quality: evidencePts,
      device_setup_fit: devicePts,
      recent_checks: recencyPts,
      guide_quality: guidePts
    },
    taskReason: taskFit.reason
  };
}

function buildItemLimitation(item) {
  const parts = [];
  if (item.first_paywall) parts.push(item.first_paywall);
  else if (item.limits) parts.push(item.limits);
  if (item.phone_friendly === false) parts.push('Desktop/laptop only (not phone-native)');
  if (item.gpu_required === true) parts.push('Requires a dedicated GPU');
  if (item.commercial_use === 'noncommercial_only') parts.push('Non-commercial use only on free tier');
  else if (item.commercial_use === 'restricted') parts.push('Commercial use restricted');
  else if (item.commercial_use === 'unknown') parts.push('Commercial-use terms unverified');
  if (item.claims?.no_upload === false) parts.push('Uploads files to external servers');
  return parts[0] || 'Check official upstream terms before critical client work.';
}

function assignDefensibleBadges(topResults) {
  const badges = new Map();
  if (topResults.length === 0) return badges;

  const quick = topResults.find((r) => getClaimTriState(r.item, 'no_signup') === true && r.item.gpu_required === false && (r.item.phone_friendly === true || r.item.setup === 'web_browser'));
  if (quick) badges.set(quick.item.slug, 'Best quick start');

  const priv = topResults.find((r) => !badges.has(r.item.slug) && getClaimTriState(r.item, 'no_upload') === true);
  if (priv) badges.set(priv.item.slug, 'Best privacy fit');

  const rep = topResults.find(
    (r) => !badges.has(r.item.slug) && (r.item.access_class === 'osi_open_source' || r.item.access_class === 'free_hosted_no_expiry')
  );
  if (rep) badges.set(rep.item.slug, 'Best repeatable option');

  return badges;
}

function applyProviderDiversity(ranked) {
  if (ranked.length <= 2) return ranked;
  const out = [...ranked];
  const seenProviders = new Set();
  for (let i = 0; i < Math.min(3, out.length); i += 1) {
    const prov = String(out[i].item.contributor || out[i].item.slug).toLowerCase();
    if (!seenProviders.has(prov)) {
      seenProviders.add(prov);
      continue;
    }
    const swapIdx = out.findIndex(
      (cand, idx) =>
        idx > i &&
        out[i].score - cand.score <= 4 &&
        !seenProviders.has(String(cand.item.contributor || cand.item.slug).toLowerCase())
    );
    if (swapIdx !== -1) {
      const [picked] = out.splice(swapIdx, 1);
      out.splice(i, 0, picked);
      seenProviders.add(String(picked.item.contributor || picked.item.slug).toLowerCase());
    }
  }
  return out;
}

const SENSITIVE_CONSTRAINTS = new Set(['no_upload', 'client_use_allowed']);

export function runOutcomeSearch(items, rawQuery, options = {}) {
  const parsed = parseOutcomeQuery(rawQuery, options.req || {});
  const journey = options.journey || '';

  if (parsed.isSavedChangesIntent) {
    return {
      mode: 'saved_changes_route',
      parsed,
      notices: ['Showing your saved-item change tracker and River Signal feed.'],
      results: [],
      unverified: [],
      abstention: null,
      redirect_hint: '/freebies/signal/#saved-impact'
    };
  }

  const uniqueById = new Map();
  for (const it of items) {
    const key = it.stable_id || it.slug;
    if (!uniqueById.has(key)) uniqueById.set(key, it);
  }
  const deduped = [...uniqueById.values()];

  const confirmed = [];
  const unverified = [];
  const failHistogram = {};
  const unknownHistogram = {};

  for (const item of deduped) {
    if (item.eligible === false) continue;
    if (journey && Array.isArray(item.journeys) && !item.journeys.includes(journey)) continue;

    const scored = scoreOutcomeItem(item, parsed, { asOf: options.asOf, synonyms: options.synonyms });
    if (!scored.matched) continue;

    const check = checkConstraintsForItem(item, parsed.constraints);
    if (check.verdict === 'confirmed') {
      confirmed.push({ item, score: scored.total, breakdown: scored.breakdown, taskReason: scored.taskReason, check });
    } else if (check.verdict === 'unverified') {
      unverified.push({ item, score: scored.total, breakdown: scored.breakdown, taskReason: scored.taskReason, check });
      for (const u of check.unknown) unknownHistogram[u] = (unknownHistogram[u] || 0) + 1;
    } else {
      for (const f of check.failed) failHistogram[f] = (failHistogram[f] || 0) + 1;
    }
  }

  const sortFn = (a, b) =>
    b.score - a.score ||
    b.breakdown.task_fit - a.breakdown.task_fit ||
    String(a.item.stable_id || a.item.slug).localeCompare(String(b.item.stable_id || b.item.slug));
  confirmed.sort(sortFn);
  unverified.sort(sortFn);

  const diversified = applyProviderDiversity(confirmed);
  const top3Badges = assignDefensibleBadges(diversified.slice(0, 3));

  const enrichedResults = diversified.map((entry, idx) => ({
    ...entry.item,
    relevance_score: entry.score,
    relevance_breakdown: entry.breakdown,
    badge: idx < 3 ? (top3Badges.get(entry.item.slug) || null) : null,
    fit_explanation: idx < 3
      ? `${entry.taskReason}. ${entry.check.confirmed.length ? `Verified: ${entry.check.confirmed.join(', ')}.` : ''}`.trim()
      : entry.taskReason,
    key_limitation: buildItemLimitation(entry.item)
  }));

  const enrichedUnverified = unverified.slice(0, 12).map((entry) => ({
    ...entry.item,
    relevance_score: entry.score,
    missing_proof: entry.check.unknown,
    key_limitation: `Unverified for requested requirement(s): ${entry.check.unknown.join(', ')}.`
  }));

  let abstention = null;
  if (enrichedResults.length === 0) {
    const activeConstraints = Object.entries(parsed.constraints)
      .filter(([, v]) => Boolean(v))
      .map(([k, v]) => (typeof v === 'string' ? `${k}:${v}` : k));
    const obstacleReasons = [
      ...Object.entries(failHistogram).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} failed on ${n} task match(es)`),
      ...Object.entries(unknownHistogram).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} lacks positive proof on ${n} match(es)`)
    ];
    const relaxable = activeConstraints.filter((c) => !SENSITIVE_CONSTRAINTS.has(c.split(':')[0]));
    const nonNegotiable = activeConstraints.filter((c) => SENSITIVE_CONSTRAINTS.has(c.split(':')[0]));

    abstention = {
      status: 'no_confirmed_match',
      message: activeConstraints.length > 0
        ? `No catalog resource has positive proof satisfying every requested requirement (${activeConstraints.join(', ')}).`
        : 'No verified catalog resources matched this task query.',
      obstacles: obstacleReasons.length > 0 ? obstacleReasons : ['No active resource matches all query terms.'],
      relaxable_constraints: relaxable,
      protected_constraints: nonNegotiable,
      protected_note: nonNegotiable.length > 0
        ? `River never silently relaxes ${nonNegotiable.join(' or ')}.`
        : null,
      fallback_suggestion: parsed.matchedTasks.includes('creator_poster') || parsed.matchedTasks.includes('background_removal')
        ? { label: 'Try River Field Kit Poster Maker (local, zero upload, Android-friendly)', href: '/freebies/toolkit/poster/' }
        : parsed.matchedTasks.includes('video_subtitles')
          ? { label: 'Inspect desktop offline caption workflow (Subtitle Edit + whisper.cpp + River SRT tools)', href: '/freebies/paths/#path-subtitles-vertical' }
          : { label: 'Browse local zero-upload River Tools', href: '/freebies/tools/' }
    };
  }

  return {
    mode: enrichedResults.length > 0 ? 'confirmed_matches' : 'abstained',
    parsed,
    notices: parsed.notices,
    results: enrichedResults,
    unverified: enrichedUnverified,
    abstention,
    redirect_hint: null
  };
}
