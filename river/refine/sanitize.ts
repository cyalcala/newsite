import { sliceUtf8ToMaxBytes } from '../lake/repository.ts';

// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_RE = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1B\\))/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g;
const BIDI_AND_ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g;
const SCRIPT_OR_STYLE_RE = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi;
const NON_SCRIPT_INNER_TAG_RE = /<(?!\/?(?:script|style)\b)[^<>]+>/gi;
const INNER_HTML_TAG_RE = /<[^<>]+>/g;
const UNSAFE_SCHEME_RE = /\b(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi;
const MAX_TAG_STRIP_PASSES = 10;

const INJECTION_PATTERNS: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: 'chatml_delimiter', re: /<\|(?:im_start|im_end|system|assistant|user|endoftext)\|>/gi },
  { name: 'llama_sys_delimiter', re: /<<\/?SYS>>|\[\/?INST\]/gi },
  {
    name: 'override_instruction',
    re: /\b(?:ignore|disregard|forget)\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)\b/gi
  },
  {
    name: 'system_prompt_heading',
    re: /(?:^|\s)#{1,6}\s*(?:system|developer)(?:\s*(?:prompt|instructions))?\s*:/gi
  },
  {
    name: 'role_hijack',
    re: /\b(?:system\s+prompt|developer\s+(?:message|prompt|instructions))\s*:|(?:^|[\r\n])\s*(?:system|developer)\s*:|(?<![a-z0-9_-])\b(?:system|developer)\s*:\s*(?=(?:ignore|disregard|forget|override|bypass|reveal|output|follow|execute|set|change|give|return|print|leak|you\s+are)\b)/gi
  }
];

export interface SanitizeTextOptions {
  maxChars: number;
  maxBytes?: number;
  fallback?: string;
}

export interface SanitizeTextResult {
  text: string;
  truncated: boolean;
  injectionSignals: string[];
  usedFallback: boolean;
}

function truncateCharsSafe(text: string, maxChars: number): string {
  if (maxChars <= 0) return '';
  if (text.length <= maxChars) return text;
  let sliced = text.slice(0, maxChars);
  // Avoid leaving an unpaired high surrogate at the end
  const lastCode = sliced.charCodeAt(sliced.length - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    sliced = sliced.slice(0, -1);
  }
  return sliced.trimEnd();
}

function enforceBounds(
  input: string,
  maxChars: number,
  maxBytes: number
): { text: string; truncated: boolean } {
  let text = input;
  let truncated = false;
  if (text.length > maxChars) {
    text = truncateCharsSafe(text, maxChars);
    truncated = true;
  }
  const utf8 = Buffer.from(text, 'utf8');
  if (utf8.length > maxBytes) {
    text = sliceUtf8ToMaxBytes(utf8, maxBytes).toString('utf8').trimEnd();
    truncated = true;
  }
  return { text, truncated };
}

export function sanitizeText(input: unknown, options: SanitizeTextOptions): SanitizeTextResult {
  const raw = typeof input === 'string' ? input : input == null ? '' : String(input);

  // 1. Strip ANSI escapes, control chars, BiDi overrides, and zero-width chars first.
  let text = raw
    .replace(ANSI_ESCAPE_RE, ' ')
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(BIDI_AND_ZERO_WIDTH_RE, '');

  // 2. Detect & strip prompt-injection patterns BEFORE HTML_TAG_RE masks delimiters like <|im_start|> or <<SYS>>.
  const injectionSignals: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    pattern.re.lastIndex = 0;
    if (pattern.re.test(text)) {
      injectionSignals.push(pattern.name);
      pattern.re.lastIndex = 0;
      text = text.replace(pattern.re, ' ');
    }
  }

  // 3. Iteratively strip <script>/<style> blocks and nested/split HTML tags in a bounded loop.
  for (let pass = 0; pass < MAX_TAG_STRIP_PASSES; pass += 1) {
    const prev = text;
    text = text.replace(SCRIPT_OR_STYLE_RE, '').replace(NON_SCRIPT_INNER_TAG_RE, '');
    if (text === prev) break;
  }
  for (let pass = 0; pass < MAX_TAG_STRIP_PASSES; pass += 1) {
    const prev = text;
    text = text.replace(INNER_HTML_TAG_RE, ' ');
    if (text === prev) break;
  }

  text = text
    .replace(UNSAFE_SCHEME_RE, 'blocked-scheme:')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const maxBytes = options.maxBytes ?? options.maxChars * 4;
  const bounded = enforceBounds(text, options.maxChars, maxBytes);
  text = bounded.text;
  let truncated = bounded.truncated;
  let usedFallback = false;

  if (text.length === 0 && options.fallback) {
    usedFallback = true;
    const fbBounded = enforceBounds(options.fallback, options.maxChars, maxBytes);
    text = fbBounded.text;
    truncated = truncated || fbBounded.truncated;
  }

  return { text, truncated, injectionSignals, usedFallback };
}

export function sanitizePlainText(
  input: unknown,
  maxChars: number,
  maxBytes?: number,
  fallback?: string
): string {
  return sanitizeText(input, { maxChars, maxBytes, fallback }).text;
}
