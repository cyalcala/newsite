// Subtitle tools (SRT and WebVTT). Every tool is pure, deterministic text -> text.
// Timestamps are integer milliseconds. Parsers fail with INPUT errors that name the cue and line.
import { defineTool, fail, lines, requireText } from '../core.mjs';

const t = (spec) => defineTool({ category: 'subtitles', version: 1, permissions: [], deterministic: true, input: 'text', output: 'text', ...spec });
const MAX_CUES = 100_000;
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const glen = (s) => { let n = 0; for (const _ of segmenter.segment(s)) n++; return n; };

// ---------------------------------------------------------------------------------------
// Timestamps

/** Parse `HH:MM:SS,mmm`, `HH:MM:SS.mmm` or `MM:SS.mmm` into integer milliseconds (null if invalid). */
export function parseTime(s) {
  const m = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})$/.exec(String(s).trim());
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0, min = Number(m[2]), sec = Number(m[3]);
  if (min > 59 || sec > 59) return null;
  return ((h * 60 + min) * 60 + sec) * 1000 + Number((m[4] + '00').slice(0, 3));
}

/** Format milliseconds as `HH:MM:SS,mmm` (SRT) or `HH:MM:SS.mmm` (VTT). Negative values clamp to 0. */
export function formatTime(ms, sep = ',') {
  const v = Math.max(0, Math.round(ms));
  const h = Math.floor(v / 3600000), m = Math.floor(v / 60000) % 60, s = Math.floor(v / 1000) % 60, x = v % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(x).padStart(3, '0')}`;
}

// Split a timing line without regex backtracking: `start --> end [settings]`.
function parseTiming(line) {
  const k = line.indexOf('-->');
  if (k < 0) return null;
  const start = parseTime(line.slice(0, k));
  const rest = line.slice(k + 3).trim();
  const sp = rest.search(/\s/);
  const end = parseTime(sp < 0 ? rest : rest.slice(0, sp));
  if (start === null || end === null) return null;
  return { start, end, settings: sp < 0 ? '' : rest.slice(sp).trim() };
}

function blocks(text) {
  const src = lines(text.replace(/^\uFEFF/, ''));
  const out = [];
  let cur = null;
  for (let i = 0; i < src.length; i++) {
    if (src[i].trim() === '') { if (cur) { out.push(cur); cur = null; } continue; }
    if (!cur) cur = { line: i + 1, lines: [] };
    cur.lines.push(src[i]);
  }
  if (cur) out.push(cur);
  return out;
}

const badCue = (n, line, what) => fail('INPUT', `Cue ${n} (line ${line}): ${what}`, { cue: n, line });
const isNum = (l) => /^\d{1,9}$/.test(l.trim());

// ---------------------------------------------------------------------------------------
// Parsers and serialisers

/** Parse SubRip text into cues `{ index, start, end, text }`. Tolerates a missing blank line between cues. */
export function parseSrt(input) {
  const text = requireText(input);
  const cues = [];
  for (const b of blocks(text)) {
    const L = b.lines;
    let i = 0;
    while (i < L.length) {
      const n = cues.length + 1;
      if (n > MAX_CUES) fail('LIMIT', `Subtitle files with more than ${MAX_CUES} cues are not supported.`);
      let index = null;
      if (isNum(L[i])) { index = Number(L[i].trim()); i++; if (i >= L.length) badCue(n, b.line + i - 1, 'has a number but no timing line.'); }
      const tm = parseTiming(L[i]);
      if (!tm) badCue(n, b.line + i, 'expected a timing line like 00:00:01,000 --> 00:00:02,500.');
      i++;
      const body = [];
      while (i < L.length) {
        if (L[i].includes('-->') && parseTiming(L[i])) { if (body.length && isNum(body[body.length - 1])) { body.pop(); i--; } break; }
        body.push(L[i]); i++;
      }
      cues.push({ index, start: tm.start, end: tm.end, text: body.join('\n') });
    }
  }
  if (!cues.length) fail('INPUT', 'No subtitle cues found. Paste the contents of an .srt file.');
  return cues;
}

/** Parse WebVTT into `{ cues, preamble }`. NOTE comments are dropped; STYLE/REGION blocks before the first cue are kept raw. */
export function parseVttDoc(input) {
  const text = requireText(input).replace(/^\uFEFF/, '');
  if (!/^WEBVTT(?:[ \t\r\n]|$)/.test(text)) fail('INPUT', 'Line 1: a WebVTT file must start with “WEBVTT”.', { cue: 0, line: 1 });
  const bs = blocks(text);
  const head = bs.shift();
  const k = head.lines.findIndex((l) => l.includes('-->'));
  if (k > 0) bs.unshift({ line: head.line + k, lines: head.lines.slice(k) });
  const cues = [], preamble = [];
  for (const b of bs) {
    const L = b.lines;
    if (/^NOTE(?:\s|$)/.test(L[0])) continue;
    if (/^(?:STYLE|REGION)\s*$/.test(L[0])) { if (!cues.length) preamble.push(L.join('\n')); continue; }
    let i = 0;
    while (i < L.length) {
      const n = cues.length + 1;
      if (n > MAX_CUES) fail('LIMIT', `Subtitle files with more than ${MAX_CUES} cues are not supported.`);
      let id = null;
      if (!L[i].includes('-->')) { id = L[i]; i++; if (i >= L.length) badCue(n, b.line + i - 1, 'has an identifier but no timing line.'); }
      const tm = parseTiming(L[i]);
      if (!tm) badCue(n, b.line + i, 'expected a timing line like 00:00:01.000 --> 00:00:02.500.');
      i++;
      const body = [];
      while (i < L.length && !(L[i].includes('-->') && parseTiming(L[i]))) body.push(L[i++]);
      cues.push({ id, start: tm.start, end: tm.end, settings: tm.settings, text: body.join('\n') });
    }
  }
  if (!cues.length) fail('INPUT', 'No subtitle cues found after the WEBVTT header.');
  return { cues, preamble };
}

/** Parse WebVTT into cues `{ id, start, end, settings, text }`. */
export function parseVtt(input) { return parseVttDoc(input).cues; }

const cleanBody = (s) => String(s ?? '').split(/\r\n|\n|\r/).filter((l) => l.trim()).join('\n');

/** Serialise cues as SubRip, renumbering from 1. Blank lines inside cue text are removed so cues stay intact. */
export function toSrt(cues) {
  return cues.map((c, i) => { const body = cleanBody(c.text); return `${i + 1}\n${formatTime(c.start, ',')} --> ${formatTime(c.end, ',')}${body ? '\n' + body : ''}`; }).join('\n\n') + '\n';
}

/** Serialise cues as WebVTT. Keeps string ids and cue settings; `-->` inside text is escaped. */
export function toVtt(cues, { preamble = [] } = {}) {
  const out = ['WEBVTT', ...preamble];
  for (const c of cues) {
    const head = [];
    if (typeof c.id === 'string' && c.id.trim()) head.push(c.id.replace(/-->/g, '→').replace(/[\r\n]+/g, ' '));
    head.push(`${formatTime(c.start, '.')} --> ${formatTime(c.end, '.')}${c.settings ? ' ' + c.settings : ''}`);
    const body = cleanBody(c.text).replace(/-->/g, '--&gt;');
    out.push(head.join('\n') + (body ? '\n' + body : ''));
  }
  return out.join('\n\n') + '\n';
}

// ---------------------------------------------------------------------------------------
// Helpers shared by tools

const isVtt = (s) => /^\uFEFF?WEBVTT/.test(s);
function parseAny(s) {
  const x = requireText(s);
  if (isVtt(x)) { const d = parseVttDoc(x); return { format: 'vtt', cues: d.cues, preamble: d.preamble }; }
  return { format: 'srt', cues: parseSrt(x), preamble: [] };
}
const emit = (doc, cues) => doc.format === 'vtt' ? toVtt(cues, { preamble: doc.preamble }) : toSrt(cues);

const TAG = /<[^>\n]{0,500}>/g;
const ASS = /\{\\[^}\n]{0,500}\}/g;
function unescapeVtt(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, '\u00a0').replace(/&lrm;/g, '\u200e').replace(/&rlm;/g, '\u200f')
    .replace(/&#(\d{1,7});/g, (m, d) => (Number(d) <= 0x10ffff ? String.fromCodePoint(Number(d)) : m))
    .replace(/&#x([0-9a-fA-F]{1,6});/g, (m, h) => (parseInt(h, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(h, 16)) : m)).replace(/&amp;/g, '&');
}
/** Visible text of a cue: tags and override blocks removed, entities decoded for VTT. */
const plain = (text, format) => { const x = String(text).replace(TAG, '').replace(ASS, ''); return format === 'vtt' ? unescapeVtt(x) : x; };
const visibleChars = (text, format) => glen(plain(text, format).replace(/\n/g, ''));
const byStart = (a, b) => a.start - b.start || a.end - b.end;
const fmtMs = (ms) => formatTime(ms, '.');
const secs = (ms) => (ms / 1000).toFixed(3).replace(/\.?0+$/, '') + ' s';

const FPS = [['23.976', 24000, 1001], ['24', 24, 1], ['25', 25, 1], ['29.97', 30000, 1001], ['30', 30, 1], ['50', 50, 1], ['59.94', 60000, 1001], ['60', 60, 1]];
const fpsOptions = FPS.map(([v]) => ({ value: v, label: v + ' fps' }));
const FORMAT = { id: 'format', label: 'Output format', kind: 'enum', default: 'srt', options: [{ value: 'srt', label: 'SRT' }, { value: 'vtt', label: 'WebVTT' }] };

// SRT -> VTT: keep <b>/<i>/<u>, drop <font> and {\an8}-style overrides, escape stray & and <.
function srtTextToVtt(s) {
  return s.replace(/<\/?font\b[^>\n]{0,500}>/gi, '').replace(ASS, '')
    .replace(/&(?![a-zA-Z]{2,8};|#\d{1,7};|#x[0-9a-fA-F]{1,6};)/g, '&amp;').replace(/<(?!\/?[biu]>)/gi, '&lt;');
}
// VTT -> SRT: keep <b>/<i>/<u>, drop class/voice/lang/ruby/timestamp tags, decode entities.
function vttTextToSrt(s, voices) {
  return unescapeVtt(s.replace(TAG, (tag) => {
    if (/^<\/?[biu]>$/i.test(tag)) return tag.toLowerCase();
    const v = voices && /^<v(?:\.[^\s>]*)?[ \t]+([^>]+)>$/.exec(tag);
    return v ? v[1].trim() + ': ' : '';
  }));
}

function splitCue(c, maxChars, format) {
  const words = plain(c.text, format).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const parts = [];
  let cur = '';
  for (const w of words) { if (cur && glen(cur + ' ' + w) > maxChars) { parts.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }
  if (cur) parts.push(cur);
  if (parts.length <= 1) return [c];
  const total = parts.reduce((n, p) => n + glen(p), 0), dur = c.end - c.start;
  let acc = 0, prev = c.start;
  return parts.map((p, i) => {
    acc += glen(p);
    const end = i === parts.length - 1 ? c.end : c.start + Math.round(dur * acc / total);
    const cue = { ...c, id: c.id ? `${c.id}-${i + 1}` : c.id, start: prev, end, text: p };
    prev = end;
    return cue;
  });
}

// ---------------------------------------------------------------------------------------
// Tools

const SRT = '1\n00:00:01,000 --> 00:00:02,500\nHello <i>there</i>\n\n2\n00:00:03,000 --> 00:00:04,000\nBye & thanks\n';
const VTT = 'WEBVTT\n\nNOTE made by hand\n\nSTYLE\n::cue { color: yellow }\n\nintro\n00:00:01.000 --> 00:00:02.500 align:start\n<v Ana>Hello &amp; <c.loud>welcome</c>\n\n00:03.000 --> 00:04.000\n<b>Bye</b>\n';

export const tools = [
  t({ id: 'subtitle.srt-to-vtt', slug: 'srt-to-vtt', title: 'SRT to WebVTT', summary: 'Convert SubRip (.srt) subtitles to WebVTT (.vtt) for HTML5 video, keeping bold, italic and underline.', tags: ['srt', 'vtt', 'convert', 'video'],
    run: (s) => toVtt(parseSrt(s).map((c) => ({ start: c.start, end: c.end, text: srtTextToVtt(c.text) }))),
    examples: [
      { input: SRT, output: 'WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello <i>there</i>\n\n00:00:03.000 --> 00:00:04.000\nBye &amp; thanks\n' },
      { input: '1\n00:00:01 --> 00:00:02\nNo milliseconds', error: 'INPUT' },
    ] }),
  t({ id: 'subtitle.vtt-to-srt', slug: 'vtt-to-srt', title: 'WebVTT to SRT', summary: 'Convert WebVTT (.vtt) captions to SubRip (.srt), safely dropping NOTE, STYLE, cue settings and styling tags.', tags: ['srt', 'vtt', 'convert', 'video'],
    params: [{ id: 'voices', label: 'Prefix speaker names from <v> tags', kind: 'bool', default: false }],
    run: (s, p) => toSrt(parseVtt(s).map((c) => ({ start: c.start, end: c.end, text: vttTextToSrt(c.text, p.voices) }))),
    examples: [
      { input: VTT, output: '1\n00:00:01,000 --> 00:00:02,500\nHello & welcome\n\n2\n00:00:03,000 --> 00:00:04,000\n<b>Bye</b>\n' },
      { input: VTT, params: { voices: true }, check: (o) => o.includes('Ana: Hello & welcome') },
      { input: '00:00:01.000 --> 00:00:02.000\nNo header', error: 'INPUT' },
    ] }),
  t({ id: 'subtitle.shift', slug: 'subtitle-shift-timing', title: 'Shift subtitle timing', summary: 'Move every SRT or VTT cue earlier or later by a number of milliseconds to fix out-of-sync subtitles.', tags: ['sync', 'timing', 'srt', 'vtt'],
    params: [{ id: 'offset', label: 'Shift by (ms, negative = earlier)', kind: 'int', default: 1000, min: -86400000, max: 86400000 }],
    // Cues pushed before 00:00:00 are clamped to start at 0; cues that would end at or before 0 are removed.
    run: (s, p) => { const d = parseAny(s); const cues = d.cues.map((c) => ({ ...c, start: Math.max(0, c.start + p.offset), end: c.end + p.offset })).filter((c) => c.end > 0); if (!cues.length) fail('PARAM', 'That shift moves every cue before the start of the video.'); return emit(d, cues); },
    examples: [
      { input: SRT, params: { offset: -1500 }, output: '1\n00:00:00,000 --> 00:00:01,000\nHello <i>there</i>\n\n2\n00:00:01,500 --> 00:00:02,500\nBye & thanks\n' },
      { input: 'WEBVTT\n\n00:01.000 --> 00:02.000\nHi', params: { offset: 250 }, output: 'WEBVTT\n\n00:00:01.250 --> 00:00:02.250\nHi\n' },
    ] }),
  t({ id: 'subtitle.frame-rate', slug: 'subtitle-frame-rate', title: 'Convert subtitle frame rate', summary: 'Stretch subtitle timings between frame rates such as 23.976 and 25 fps so they match a re-timed video.', tags: ['fps', 'timing', 'pal', 'ntsc'],
    params: [{ id: 'from', label: 'Subtitles were timed for', kind: 'enum', default: '23.976', options: fpsOptions }, { id: 'to', label: 'Video plays at', kind: 'enum', default: '25', options: fpsOptions }],
    // new time = old time × (from fps ÷ to fps), using exact NTSC ratios (24000/1001 etc.), rounded to the nearest ms.
    run: (s, p) => { const d = parseAny(s); const [, an, ad] = FPS.find((f) => f[0] === p.from); const [, bn, bd] = FPS.find((f) => f[0] === p.to); const k = (an * bd) / (ad * bn); return emit(d, d.cues.map((c) => ({ ...c, start: Math.round(c.start * k), end: Math.round(c.end * k) }))); },
    examples: [{ input: '1\n00:00:25,000 --> 00:01:40,000\nHi', params: { from: '25', to: '24' }, output: '1\n00:00:26,042 --> 00:01:44,167\nHi\n' }] }),
  t({ id: 'subtitle.validate', slug: 'subtitle-validator', title: 'Subtitle checker', summary: 'Report overlaps, zero or negative durations, out-of-order cues, fast reading speed and long lines, by cue number.', tags: ['qa', 'validate', 'accessibility', 'cps'],
    params: [{ id: 'cps', label: 'Max characters per second', kind: 'number', default: 17, min: 1, max: 100, help: 'Common guideline; adjust for your platform or style guide.' },
      { id: 'maxLine', label: 'Max characters per line', kind: 'int', default: 42, min: 5, max: 500, help: 'Common guideline; adjust as needed.' },
      { id: 'maxLines', label: 'Max lines per cue', kind: 'int', default: 2, min: 1, max: 20 }],
    run: (s, p) => {
      const d = parseAny(s), issues = [];
      d.cues.forEach((c, i) => {
        const n = i + 1, dur = c.end - c.start, prev = d.cues[i - 1];
        if (dur <= 0) issues.push(`Cue ${n}: ends at or before it starts (duration ${dur} ms).`);
        if (prev && c.start < prev.start) issues.push(`Cue ${n}: starts before cue ${n - 1} (out of order).`);
        else if (prev && c.start < prev.end) issues.push(`Cue ${n}: overlaps cue ${n - 1} by ${prev.end - c.start} ms.`);
        const ls = plain(c.text, d.format).split('\n').filter((l) => l.trim());
        if (!ls.length) issues.push(`Cue ${n}: has no text.`);
        if (ls.length > p.maxLines) issues.push(`Cue ${n}: ${ls.length} lines (limit ${p.maxLines}).`);
        ls.forEach((l, j) => { const len = glen(l); if (len > p.maxLine) issues.push(`Cue ${n} line ${j + 1}: ${len} characters (limit ${p.maxLine}).`); });
        if (dur > 0) { const cps = visibleChars(c.text, d.format) / (dur / 1000); if (cps > p.cps) issues.push(`Cue ${n}: ${cps.toFixed(1)} characters per second (limit ${p.cps}).`); }
      });
      return [`Checked ${d.cues.length} cue${d.cues.length === 1 ? '' : 's'}. ${issues.length ? `Found ${issues.length} issue${issues.length === 1 ? '' : 's'}:` : 'No issues found.'}`, ...issues, '',
        `Limits used: ${p.cps} characters per second, ${p.maxLine} characters per line, ${p.maxLines} lines per cue. These are common guidelines; adjust them to your platform or style guide.`].join('\n');
    },
    examples: [
      { input: '1\n00:00:01,000 --> 00:00:03,000\nOK\n\n2\n00:00:02,500 --> 00:00:02,500\nThis line is far too long to read in no time at all, honestly\n\n3\n00:00:01,000 --> 00:00:01,500\nA\nB\nC', check: (o) => o.includes('Found 5 issues') && o.includes('Cue 2: overlaps cue 1 by 500 ms.') && o.includes('Cue 2: ends at or before it starts (duration 0 ms).') && o.includes('Cue 2 line 1: 61 characters (limit 42).') && o.includes('Cue 3: starts before cue 2 (out of order).') && o.includes('Cue 3: 3 lines (limit 2).') },
      { input: SRT, check: (o) => o.startsWith('Checked 2 cues. No issues found.') },
      { input: '1\n00:00:01,000 -> 00:00:02,000\nHi', error: 'INPUT' },
    ] }),
  t({ id: 'subtitle.renumber', slug: 'renumber-srt', title: 'Renumber SRT subtitles', summary: 'Renumber SubRip cues from 1 and tidy spacing and timestamps after cues were added, removed or merged.', tags: ['srt', 'clean'],
    run: (s) => toSrt(parseSrt(s)), examples: [{ input: '\uFEFF7\r\n0:00:01.5 --> 00:00:02,000\r\nA\r\n9\r\n00:00:03,000 --> 00:00:04,000\r\nB', output: '1\n00:00:01,500 --> 00:00:02,000\nA\n\n2\n00:00:03,000 --> 00:00:04,000\nB\n' }] }),
  t({ id: 'subtitle.strip-tags', slug: 'subtitle-strip-formatting', title: 'Strip subtitle formatting', summary: 'Remove italic, bold, colour, voice and {\\an8}-style override tags from SRT or VTT cues, keeping timing intact.', tags: ['clean', 'srt', 'vtt'],
    run: (s) => { const d = parseAny(s); return emit(d, d.cues.map((c) => ({ ...c, text: c.text.replace(TAG, '').replace(ASS, '') }))); },
    examples: [{ input: '1\n00:00:01,000 --> 00:00:02,000\n{\\an8}<font color="red"><i>Hi</i></font>', output: '1\n00:00:01,000 --> 00:00:02,000\nHi\n' }] }),
  t({ id: 'subtitle.to-transcript', slug: 'subtitles-to-transcript', title: 'Subtitles to transcript', summary: 'Turn SRT or VTT captions into a plain-text transcript, optionally with start timestamps per cue.', tags: ['transcript', 'text', 'accessibility', 'education'],
    params: [{ id: 'timestamps', label: 'Include timestamps', kind: 'bool', default: false }, { id: 'dedupe', label: 'Drop consecutive repeated lines', kind: 'bool', default: true }],
    run: (s, p) => { const d = parseAny(s); const out = []; let last = null;
      for (const c of d.cues) { const x = plain(c.text, d.format).replace(/\s+/g, ' ').trim(); if (!x || (p.dedupe && x === last)) continue; last = x; out.push(p.timestamps ? `[${formatTime(c.start, '.').slice(0, 8)}] ${x}` : x); }
      return out.join('\n'); },
    examples: [{ input: VTT, params: { timestamps: true }, output: '[00:00:01] Hello & welcome\n[00:00:03] Bye' }, { input: SRT, output: 'Hello there\nBye & thanks' }] }),
  t({ id: 'subtitle.from-text', slug: 'text-to-subtitles', title: 'Text to timed subtitles', summary: 'Create SRT or VTT subtitles from text, one cue per non-empty line, each lasting a fixed duration you choose.', tags: ['create', 'srt', 'vtt', 'transcript'],
    params: [{ id: 'duration', label: 'Duration per line (ms)', kind: 'int', default: 3000, min: 100, max: 600000 }, { id: 'gap', label: 'Gap between cues (ms)', kind: 'int', default: 0, min: 0, max: 600000 },
      { id: 'start', label: 'First cue starts at (ms)', kind: 'int', default: 0, min: 0, max: 86400000 }, FORMAT],
    run: (s, p) => { const ls = lines(requireText(s)).map((l) => l.trim()).filter(Boolean); if (!ls.length) fail('INPUT', 'Enter at least one line of text.'); if (ls.length > MAX_CUES) fail('LIMIT', `Use at most ${MAX_CUES} lines.`);
      const cues = ls.map((x, i) => { const start = p.start + i * (p.duration + p.gap); return { start, end: start + p.duration, text: x }; }); return p.format === 'vtt' ? toVtt(cues) : toSrt(cues); },
    examples: [{ input: 'Hello\n\nWorld', params: { duration: 2000, gap: 500 }, output: '1\n00:00:00,000 --> 00:00:02,000\nHello\n\n2\n00:00:02,500 --> 00:00:04,500\nWorld\n' }, { input: ' \n ', error: 'INPUT' }] }),
  t({ id: 'subtitle.merge-short', slug: 'merge-short-subtitles', title: 'Merge short subtitle cues', summary: 'Join consecutive cues that are very short and close together into one cue, within a character limit.', tags: ['clean', 'timing', 'readability'],
    params: [{ id: 'minDuration', label: 'Merge cues shorter than (ms)', kind: 'int', default: 1200, min: 1, max: 60000 }, { id: 'maxGap', label: 'Max gap between cues (ms)', kind: 'int', default: 500, min: 0, max: 60000 },
      { id: 'maxChars', label: 'Max characters in merged cue', kind: 'int', default: 84, min: 5, max: 1000 }],
    run: (s, p) => { const d = parseAny(s); const out = [];
      for (const c of d.cues) {
        const prev = out[out.length - 1];
        const short = prev && (c.end - c.start < p.minDuration || prev.end - prev.start < p.minDuration);
        if (short && c.start >= prev.end && c.start - prev.end <= p.maxGap && visibleChars(prev.text, d.format) + visibleChars(c.text, d.format) <= p.maxChars) {
          const ls = [...cleanBody(prev.text).split('\n'), ...cleanBody(c.text).split('\n')].filter(Boolean);
          out[out.length - 1] = { ...prev, end: Math.max(prev.end, c.end), text: ls.length <= 2 ? ls.join('\n') : ls.join(' ') };
        } else out.push({ ...c });
      }
      return emit(d, out); },
    examples: [{ input: '1\n00:00:01,000 --> 00:00:01,500\nYes.\n\n2\n00:00:01,600 --> 00:00:02,200\nOK.\n\n3\n00:00:05,000 --> 00:00:06,000\nLater.', output: '1\n00:00:01,000 --> 00:00:02,200\nYes.\nOK.\n\n2\n00:00:05,000 --> 00:00:06,000\nLater.\n' }] }),
  t({ id: 'subtitle.split-long', slug: 'split-long-subtitles', title: 'Split long subtitle cues', summary: 'Break cues longer than a character limit into several cues at word boundaries, sharing the time by length.', tags: ['readability', 'timing', 'accessibility'],
    params: [{ id: 'maxChars', label: 'Max characters per cue', kind: 'int', default: 42, min: 5, max: 1000 }],
    // Formatting tags are removed from split cues; time is shared in proportion to visible characters.
    run: (s, p) => { const d = parseAny(s); const out = []; for (const c of d.cues) { for (const x of (visibleChars(c.text, d.format) > p.maxChars ? splitCue(c, p.maxChars, d.format) : [c])) { out.push(x); if (out.length > MAX_CUES) fail('LIMIT', 'Splitting would create too many cues.'); } } return emit(d, out); },
    examples: [{ input: '1\n00:00:00,000 --> 00:00:04,000\naaaa bbbb cccc dddd', params: { maxChars: 9 }, output: '1\n00:00:00,000 --> 00:00:02,000\naaaa bbbb\n\n2\n00:00:02,000 --> 00:00:04,000\ncccc dddd\n' }] }),
  t({ id: 'subtitle.fix-overlaps', slug: 'fix-subtitle-overlaps', title: 'Fix overlapping subtitles', summary: 'Sort cues by start time and trim each cue so it ends a chosen gap before the next one begins.', tags: ['timing', 'clean', 'qa'],
    params: [{ id: 'gap', label: 'Minimum gap (ms)', kind: 'int', default: 0, min: 0, max: 10000 }],
    // Cues that start at (almost) the same moment as the next cue cannot be trimmed without vanishing; they are left as-is.
    run: (s, p) => { const d = parseAny(s); const cues = d.cues.map((c) => ({ ...c })).sort(byStart);
      for (let i = 0; i < cues.length - 1; i++) { const limit = cues[i + 1].start - p.gap; if (cues[i].end > limit && limit > cues[i].start) cues[i].end = limit; }
      return emit(d, cues); },
    examples: [{ input: '1\n00:00:01,000 --> 00:00:03,000\nA\n\n2\n00:00:02,000 --> 00:00:04,000\nB', params: { gap: 100 }, output: '1\n00:00:01,000 --> 00:00:01,900\nA\n\n2\n00:00:02,000 --> 00:00:04,000\nB\n' }] }),
  t({ id: 'subtitle.sort', slug: 'sort-subtitles', title: 'Sort subtitles by time', summary: 'Reorder SRT or VTT cues by start time (then end time) and renumber them, keeping their text unchanged.', tags: ['timing', 'clean'],
    run: (s) => { const d = parseAny(s); return emit(d, [...d.cues].sort(byStart)); },
    examples: [{ input: '1\n00:00:05,000 --> 00:00:06,000\nB\n\n2\n00:00:01,000 --> 00:00:02,000\nA', output: '1\n00:00:01,000 --> 00:00:02,000\nA\n\n2\n00:00:05,000 --> 00:00:06,000\nB\n' }] }),
  t({ id: 'subtitle.stats', slug: 'subtitle-stats', title: 'Subtitle statistics', summary: 'Count cues, words and characters and report total on-screen time, span and average reading speed (CPS).', tags: ['analysis', 'cps', 'qa'],
    run: (s) => { const d = parseAny(s); const cs = d.cues;
      const onScreen = cs.reduce((n, c) => n + Math.max(0, c.end - c.start), 0);
      const chars = cs.reduce((n, c) => n + visibleChars(c.text, d.format), 0);
      const words = cs.reduce((n, c) => n + (plain(c.text, d.format).match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || []).length, 0);
      const first = Math.min(...cs.map((c) => c.start)), last = Math.max(...cs.map((c) => c.end));
      let fastest = null; cs.forEach((c, i) => { const dur = c.end - c.start; if (dur > 0) { const v = visibleChars(c.text, d.format) / (dur / 1000); if (!fastest || v > fastest.v) fastest = { v, n: i + 1 }; } });
      return [`Format: ${d.format === 'vtt' ? 'WebVTT' : 'SRT'}`, `Cues: ${cs.length}`, `Words: ${words}`, `Characters (excluding line breaks and tags): ${chars}`,
        `First cue starts: ${fmtMs(first)}`, `Last cue ends: ${fmtMs(last)}`, `Span: ${secs(last - first)}`, `Total on-screen time: ${secs(onScreen)}`,
        `Average cue duration: ${secs(Math.round(onScreen / cs.length))}`, `Average reading speed: ${onScreen ? (chars / (onScreen / 1000)).toFixed(1) : 'Unknown'} characters per second`,
        `Fastest cue: ${fastest ? `cue ${fastest.n} at ${fastest.v.toFixed(1)} characters per second` : 'Unknown'}`].join('\n'); },
    examples: [{ input: SRT, output: 'Format: SRT\nCues: 2\nWords: 4\nCharacters (excluding line breaks and tags): 23\nFirst cue starts: 00:00:01.000\nLast cue ends: 00:00:04.000\nSpan: 3 s\nTotal on-screen time: 2.5 s\nAverage cue duration: 1.25 s\nAverage reading speed: 9.2 characters per second\nFastest cue: cue 2 at 12.0 characters per second' }] }),
];
