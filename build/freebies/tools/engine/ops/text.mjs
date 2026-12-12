// Text transformations. Every tool is pure, deterministic text -> text unless declared.
import { defineTool, fail, lines, requireText } from '../core.mjs';

const t = (spec) => defineTool({ category: 'text', version: 1, permissions: [], deterministic: true, input: 'text', output: 'text', ...spec });
const L = (s) => lines(requireText(s));
const words = (s) => String(s).match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || [];
const splitWords = (s) => String(s)
  .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
  .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const cap = (w) => w.charAt(0).toLocaleUpperCase() + w.slice(1).toLocaleLowerCase();
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'per', 'the', 'to', 'vs', 'via']);
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const m = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

const MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '"': '.-..-.', '@': '.--.-.' };
const UNMORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const NATO = { a: 'Alfa', b: 'Bravo', c: 'Charlie', d: 'Delta', e: 'Echo', f: 'Foxtrot', g: 'Golf', h: 'Hotel', i: 'India', j: 'Juliett', k: 'Kilo', l: 'Lima', m: 'Mike', n: 'November', o: 'Oscar', p: 'Papa', q: 'Quebec', r: 'Romeo', s: 'Sierra', t: 'Tango', u: 'Uniform', v: 'Victor', w: 'Whiskey', x: 'X-ray', y: 'Yankee', z: 'Zulu', 0: 'Zero', 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine' };

const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt in culpa qui officia deserunt mollit anim id est laborum'.split(' ');

/** Line-oriented diff using an LCS table (bounded to keep memory predictable). */
export function lineDiff(a, b) {
  const x = lines(a), y = lines(b);
  if (x.length * y.length > 4_000_000) fail('LIMIT', 'Compare at most about 2,000 lines on each side.');
  const n = x.length, m = y.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { out.push('  ' + x[i]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push('- ' + x[i++]); else out.push('+ ' + y[j++]);
  }
  while (i < n) out.push('- ' + x[i++]);
  while (j < m) out.push('+ ' + y[j++]);
  return out.join('\n');
}

export const tools = [
  t({ id: 'text.uppercase', slug: 'uppercase', title: 'UPPERCASE text', summary: 'Convert every letter to capitals, respecting accented and non-Latin letters.', tags: ['case', 'capitals'],
    run: (s) => requireText(s).toLocaleUpperCase(), examples: [{ input: 'river café', output: 'RIVER CAFÉ' }] }),
  t({ id: 'text.lowercase', slug: 'lowercase', title: 'lowercase text', summary: 'Convert every letter to lower case, including accented and non-Latin letters.', tags: ['case'],
    run: (s) => requireText(s).toLocaleLowerCase(), examples: [{ input: 'ÀB C', output: 'àb c' }] }),
  t({ id: 'text.title-case', slug: 'title-case', title: 'Title Case', summary: 'Capitalise headings, keeping short joining words such as “and” or “of” lower case.', tags: ['case', 'headline'],
    run: (s) => L(s).map((line) => line.split(/(\s+)/).map((w, i, arr) => (/\s/.test(w) || !w) ? w : (i > 0 && i < arr.length - 1 && SMALL.has(w.toLowerCase())) ? w.toLowerCase() : cap(w)).join('')).join('\n'),
    examples: [{ input: 'the river of free tools', output: 'The River of Free Tools' }] }),
  t({ id: 'text.sentence-case', slug: 'sentence-case', title: 'Sentence case', summary: 'Lower-case the text and capitalise the first letter of each sentence.', tags: ['case'],
    run: (s) => requireText(s).toLocaleLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (m, p, c) => p + c.toLocaleUpperCase()),
    examples: [{ input: 'HELLO THERE. HOW ARE YOU?', output: 'Hello there. How are you?' }] }),
  t({ id: 'text.camel-case', slug: 'camel-case', title: 'camelCase', summary: 'Join words into camelCase identifiers, one identifier per line.', tags: ['case', 'developer'],
    run: (s) => L(s).map((l) => splitWords(l).map((w, i) => i ? cap(w) : w.toLowerCase()).join('')).join('\n'), examples: [{ input: 'free river tools', output: 'freeRiverTools' }] }),
  t({ id: 'text.pascal-case', slug: 'pascal-case', title: 'PascalCase', summary: 'Join words into PascalCase identifiers, one identifier per line.', tags: ['case', 'developer'],
    run: (s) => L(s).map((l) => splitWords(l).map(cap).join('')).join('\n'), examples: [{ input: 'free river tools', output: 'FreeRiverTools' }] }),
  t({ id: 'text.snake-case', slug: 'snake-case', title: 'snake_case', summary: 'Join words with underscores in lower case, one identifier per line.', tags: ['case', 'developer'],
    run: (s) => L(s).map((l) => splitWords(l).map((w) => w.toLowerCase()).join('_')).join('\n'), examples: [{ input: 'freeRiver Tools', output: 'free_river_tools' }] }),
  t({ id: 'text.kebab-case', slug: 'kebab-case', title: 'kebab-case', summary: 'Join words with hyphens in lower case, one identifier per line.', tags: ['case', 'developer', 'css'],
    run: (s) => L(s).map((l) => splitWords(l).map((w) => w.toLowerCase()).join('-')).join('\n'), examples: [{ input: 'Free River_Tools', output: 'free-river-tools' }] }),
  t({ id: 'text.constant-case', slug: 'constant-case', title: 'CONSTANT_CASE', summary: 'Join words with underscores in capitals for constants and environment variable names.', tags: ['case', 'developer'],
    run: (s) => L(s).map((l) => splitWords(l).map((w) => w.toUpperCase()).join('_')).join('\n'), examples: [{ input: 'api base url', output: 'API_BASE_URL' }] }),
  t({ id: 'text.slugify', slug: 'slugify', title: 'URL slug generator', summary: 'Turn titles into lowercase, accent-free URL slugs, one slug per line.', tags: ['seo', 'url', 'marketing'],
    params: [{ id: 'separator', label: 'Separator', kind: 'enum', default: '-', options: [{ value: '-', label: 'Hyphen' }, { value: '_', label: 'Underscore' }] }],
    run: (s, p) => L(s).map((l) => l.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, p.separator).replace(new RegExp('^' + escapeRe(p.separator) + '+|' + escapeRe(p.separator) + '+$', 'g'), '')).join('\n'),
    examples: [{ input: 'Crème Brûlée: 10 Free Tips!', output: 'creme-brulee-10-free-tips' }] }),
  t({ id: 'text.reverse', slug: 'reverse-text', title: 'Reverse text', summary: 'Reverse the order of characters, keeping emoji and accented letters intact.', tags: ['fun'],
    run: (s) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(requireText(s))].map((x) => x.segment).reverse().join(''), examples: [{ input: 'abc😀', output: '😀cba' }] }),
  t({ id: 'text.sort-lines', slug: 'sort-lines', title: 'Sort lines', summary: 'Sort lines alphabetically, naturally (2 before 10), by length, or in reverse.', tags: ['lines', 'list'],
    params: [{ id: 'order', label: 'Order', kind: 'enum', default: 'natural', options: [{ value: 'natural', label: 'Natural A→Z' }, { value: 'natural-desc', label: 'Natural Z→A' }, { value: 'length', label: 'Shortest first' }, { value: 'length-desc', label: 'Longest first' }] }],
    run: (s, p) => { const a = L(s); const by = { natural: (x, y) => collator.compare(x, y), 'natural-desc': (x, y) => collator.compare(y, x), length: (x, y) => x.length - y.length || collator.compare(x, y), 'length-desc': (x, y) => y.length - x.length || collator.compare(x, y) }[p.order]; return a.sort(by).join('\n'); },
    examples: [{ input: 'item 10\nitem 2\nItem 1', output: 'Item 1\nitem 2\nitem 10' }] }),
  t({ id: 'text.reverse-lines', slug: 'reverse-lines', title: 'Reverse line order', summary: 'Flip the order of lines so the last line comes first.', tags: ['lines'],
    run: (s) => L(s).reverse().join('\n'), examples: [{ input: 'a\nb\nc', output: 'c\nb\na' }] }),
  t({ id: 'text.shuffle-lines', slug: 'shuffle-lines', title: 'Shuffle lines', summary: 'Randomly reorder lines with a seed, so the same seed always gives the same order.', tags: ['lines', 'random', 'education'],
    params: [{ id: 'seed', label: 'Seed', kind: 'int', default: 1, min: 0, max: 4294967295 }],
    run: (s, p) => { const a = L(s); const r = mulberry32(p.seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.join('\n'); },
    examples: [{ input: 'a\nb\nc\nd', params: { seed: 7 }, check: (o) => o.split('\n').sort().join('') === 'abcd' }] }),
  t({ id: 'text.dedupe-lines', slug: 'remove-duplicate-lines', title: 'Remove duplicate lines', summary: 'Keep the first occurrence of each line, optionally ignoring case and surrounding spaces.', tags: ['lines', 'clean', 'list'],
    params: [{ id: 'ignoreCase', label: 'Ignore case', kind: 'bool', default: false }, { id: 'trim', label: 'Ignore surrounding spaces', kind: 'bool', default: true }],
    run: (s, p) => { const seen = new Set(); return L(s).filter((l) => { let k = p.trim ? l.trim() : l; if (p.ignoreCase) k = k.toLocaleLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).join('\n'); },
    examples: [{ input: 'a\nA\nb\na ', params: { ignoreCase: true }, output: 'a\nb' }] }),
  t({ id: 'text.remove-empty-lines', slug: 'remove-empty-lines', title: 'Remove empty lines', summary: 'Delete blank lines and lines containing only spaces or tabs.', tags: ['lines', 'clean'],
    run: (s) => L(s).filter((l) => l.trim()).join('\n'), examples: [{ input: 'a\n\n  \nb', output: 'a\nb' }] }),
  t({ id: 'text.trim-lines', slug: 'trim-lines', title: 'Trim lines', summary: 'Remove spaces and tabs from the start and end of every line.', tags: ['lines', 'clean', 'whitespace'],
    run: (s) => L(s).map((l) => l.trim()).join('\n'), examples: [{ input: '  a \n\tb', output: 'a\nb' }] }),
  t({ id: 'text.collapse-spaces', slug: 'remove-extra-spaces', title: 'Remove extra spaces', summary: 'Collapse runs of spaces and tabs into one space and trim each line.', tags: ['clean', 'whitespace'],
    run: (s) => L(s).map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n'), examples: [{ input: 'a   b\t\tc ', output: 'a b c' }] }),
  t({ id: 'text.join-lines', slug: 'join-lines', title: 'Join lines', summary: 'Combine lines into one line with a separator such as a comma, space or semicolon.', tags: ['lines', 'list', 'csv'],
    params: [{ id: 'separator', label: 'Separator', kind: 'string', default: ', ', maxLength: 20 }, { id: 'skipEmpty', label: 'Skip empty lines', kind: 'bool', default: true }],
    run: (s, p) => L(s).filter((l) => !p.skipEmpty || l.trim()).join(p.separator), examples: [{ input: 'a\nb\n\nc', output: 'a, b, c' }] }),
  t({ id: 'text.split-lines', slug: 'split-to-lines', title: 'Split into lines', summary: 'Split text on a separator such as commas so each item gets its own line.', tags: ['lines', 'list'],
    params: [{ id: 'separator', label: 'Separator', kind: 'string', default: ',', maxLength: 20, required: true }, { id: 'trim', label: 'Trim items', kind: 'bool', default: true }],
    run: (s, p) => requireText(s).split(p.separator).map((x) => p.trim ? x.trim() : x).join('\n'), examples: [{ input: 'a, b,c', output: 'a\nb\nc' }] }),
  t({ id: 'text.number-lines', slug: 'number-lines', title: 'Number lines', summary: 'Prefix each line with its line number and a separator of your choice.', tags: ['lines', 'list'],
    params: [{ id: 'start', label: 'Start at', kind: 'int', default: 1, min: 0, max: 1000000 }, { id: 'separator', label: 'After number', kind: 'string', default: '. ', maxLength: 10 }],
    run: (s, p) => L(s).map((l, i) => (p.start + i) + p.separator + l).join('\n'), examples: [{ input: 'a\nb', output: '1. a\n2. b' }] }),
  t({ id: 'text.affix-lines', slug: 'add-prefix-suffix', title: 'Add prefix and suffix', summary: 'Add the same text to the start and/or end of every line, for lists, quotes or code.', tags: ['lines', 'list', 'markdown'],
    params: [{ id: 'prefix', label: 'Prefix', kind: 'string', default: '- ', maxLength: 200 }, { id: 'suffix', label: 'Suffix', kind: 'string', default: '', maxLength: 200 }, { id: 'skipEmpty', label: 'Skip empty lines', kind: 'bool', default: true }],
    run: (s, p) => L(s).map((l) => (p.skipEmpty && !l.trim()) ? l : p.prefix + l + p.suffix).join('\n'), examples: [{ input: 'a\n\nb', output: '- a\n\n- b' }] }),
  t({ id: 'text.wrap', slug: 'wrap-text', title: 'Wrap text', summary: 'Hard-wrap paragraphs at a maximum line width without splitting words.', tags: ['format', 'email'],
    params: [{ id: 'width', label: 'Maximum width', kind: 'int', default: 72, min: 10, max: 400 }],
    run: (s, p) => L(s).map((line) => { const out = []; let cur = ''; for (const w of line.split(/\s+/).filter(Boolean)) { if (cur && (cur + ' ' + w).length > p.width) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; } out.push(cur); return out.join('\n'); }).join('\n'),
    examples: [{ input: 'one two three four', params: { width: 10 }, output: 'one two\nthree four' }] }),
  t({ id: 'text.unwrap', slug: 'remove-line-breaks', title: 'Remove line breaks', summary: 'Join hard-wrapped lines into flowing paragraphs, keeping blank lines between paragraphs.', tags: ['format', 'pdf', 'clean'],
    params: [{ id: 'keepParagraphs', label: 'Keep paragraph breaks', kind: 'bool', default: true }],
    run: (s, p) => p.keepParagraphs ? requireText(s).replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((x) => x.replace(/\s*\n\s*/g, ' ').trim()).join('\n\n') : requireText(s).replace(/\s*[\r\n]+\s*/g, ' ').trim(),
    examples: [{ input: 'a\nb\n\nc\nd', output: 'a b\n\nc d' }] }),
  t({ id: 'text.find-replace', slug: 'find-and-replace', title: 'Find and replace', summary: 'Replace every occurrence of a phrase, optionally ignoring case or matching whole words only.', tags: ['edit', 'replace'],
    params: [{ id: 'find', label: 'Find', kind: 'string', default: '', required: true, maxLength: 500 }, { id: 'replace', label: 'Replace with', kind: 'string', default: '', maxLength: 2000 }, { id: 'ignoreCase', label: 'Ignore case', kind: 'bool', default: false }, { id: 'wholeWord', label: 'Whole words only', kind: 'bool', default: false }],
    // Literal patterns only (escaped), so matching is linear and cannot be exploited for ReDoS.
    run: (s, p) => { const src = escapeRe(p.find); const re = new RegExp(p.wholeWord ? `(?<![\\p{L}\\p{N}_])${src}(?![\\p{L}\\p{N}_])` : src, 'gu' + (p.ignoreCase ? 'i' : '')); return requireText(s).replace(re, () => p.replace); },
    examples: [{ input: 'Cat cat catalog', params: { find: 'cat', replace: 'dog', ignoreCase: true, wholeWord: true }, output: 'dog dog catalog' }] }),
  t({ id: 'text.count', slug: 'word-counter', title: 'Word and character counter', summary: 'Count words, characters, sentences, paragraphs and estimated reading and speaking time.', tags: ['count', 'writing', 'education'],
    run: (s) => { const x = requireText(s); const w = words(x).length; const g = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(x)].length;
      const sentences = (x.match(/[^.!?]+[.!?]+(\s|$)/g) || (x.trim() ? [x] : [])).length; const paras = x.split(/\n\s*\n/).filter((p) => p.trim()).length;
      const mins = (n, wpm) => n ? Math.max(1, Math.round(n / wpm)) + ' min' : '0 min';
      return [`Words: ${w}`, `Characters: ${g}`, `Characters without spaces: ${[...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(x.replace(/\s/g, ''))].length}`, `Sentences: ${sentences}`, `Paragraphs: ${paras}`, `Lines: ${lines(x).length}`, `Reading time (238 wpm): ${mins(w, 238)}`, `Speaking time (130 wpm): ${mins(w, 130)}`].join('\n'); },
    examples: [{ input: 'Hello world. Bye!', check: (o) => o.includes('Words: 3') && o.includes('Sentences: 2') }] }),
  t({ id: 'text.word-frequency', slug: 'word-frequency', title: 'Word frequency', summary: 'List the most frequent words with counts, optionally ignoring common English stop words.', tags: ['count', 'seo', 'analysis'],
    params: [{ id: 'top', label: 'Show top', kind: 'int', default: 30, min: 1, max: 1000 }, { id: 'stop', label: 'Ignore common English words', kind: 'bool', default: true }],
    run: (s, p) => { const STOP = new Set('a an and are as at be but by for from has have he her his i in is it its of on or our she that the their them they this to was we were will with you your'.split(' ')); const m = new Map(); for (const w of words(requireText(s))) { const k = w.toLocaleLowerCase(); if (p.stop && STOP.has(k)) continue; m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || collator.compare(a[0], b[0])).slice(0, p.top).map(([k, v]) => `${v}\t${k}`).join('\n'); },
    examples: [{ input: 'the cat and the cat and a dog', output: '2\tcat\n1\tdog' }] }),
  t({ id: 'text.readability', slug: 'readability-score', title: 'Readability score', summary: 'Estimate Flesch reading ease and grade level for English text, with sentence statistics.', tags: ['writing', 'education', 'accessibility'],
    run: (s) => { const x = requireText(s); const w = words(x); if (!w.length) fail('INPUT', 'Enter some English sentences.'); const sent = Math.max(1, (x.match(/[.!?]+(\s|$)/g) || []).length); const syl = w.reduce((n, k) => n + syllables(k), 0);
      const ease = 206.835 - 1.015 * (w.length / sent) - 84.6 * (syl / w.length); const grade = 0.39 * (w.length / sent) + 11.8 * (syl / w.length) - 15.59;
      const band = ease >= 80 ? 'Easy' : ease >= 60 ? 'Plain English' : ease >= 40 ? 'Fairly difficult' : 'Difficult';
      return [`Flesch reading ease: ${ease.toFixed(1)} (${band})`, `Flesch–Kincaid grade: ${grade.toFixed(1)}`, `Words: ${w.length}`, `Sentences: ${sent}`, `Average words per sentence: ${(w.length / sent).toFixed(1)}`, `Average syllables per word: ${(syl / w.length).toFixed(2)}`, 'Formula estimate for English; it does not judge meaning or tone.'].join('\n'); },
    examples: [{ input: 'The cat sat on the mat. It was warm.', check: (o) => /reading ease: \d/.test(o) && o.includes('Sentences: 2') }] }),
  t({ id: 'text.extract-emails', slug: 'extract-emails', title: 'Extract email addresses', summary: 'Find every email address in a block of text and list each unique address once.', tags: ['extract', 'list', 'freelance'],
    run: (s) => [...new Set(requireText(s).match(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,24}/g) || [])].join('\n'), examples: [{ input: 'Mail ana@example.com or bo@test.org, ana@example.com', output: 'ana@example.com\nbo@test.org' }] }),
  t({ id: 'text.extract-urls', slug: 'extract-urls', title: 'Extract links', summary: 'Find every http and https link in text and list each unique link once.', tags: ['extract', 'url', 'list'],
    run: (s) => [...new Set((requireText(s).match(/https?:\/\/[^\s<>"'`)\]]{1,2000}/g) || []).map((u) => u.replace(/[.,;:!?]+$/, '')))].join('\n'), examples: [{ input: 'See https://a.example/x, and http://b.example.', output: 'https://a.example/x\nhttp://b.example' }] }),
  t({ id: 'text.extract-numbers', slug: 'extract-numbers', title: 'Extract numbers', summary: 'Pull every number (including decimals and negatives) out of text, one per line.', tags: ['extract', 'data'],
    run: (s) => (requireText(s).match(/-?\d+(?:[.,]\d+)*(?:\.\d+)?/g) || []).join('\n'), examples: [{ input: 'Paid 12.50 then -3 and 1,200', output: '12.50\n-3\n1,200' }] }),
  t({ id: 'text.extract-hashtags', slug: 'extract-hashtags', title: 'Extract hashtags and mentions', summary: 'List the unique #hashtags and @mentions found in social posts or captions.', tags: ['extract', 'social', 'marketing'],
    run: (s) => [...new Set(requireText(s).match(/(?<![\p{L}\p{N}_])[#@][\p{L}\p{N}_]{1,100}/gu) || [])].join('\n'), examples: [{ input: 'Hi @ana! #free #AI #free', output: '@ana\n#free\n#AI' }] }),
  t({ id: 'text.strip-html', slug: 'strip-html', title: 'Strip HTML tags', summary: 'Remove HTML tags, scripts and styles from markup and keep readable text.', tags: ['html', 'clean', 'web'],
    run: (s) => requireText(s).replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n').replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim(),
    examples: [{ input: '<p>Hi <b>there</b></p><script>x()</script>', output: 'Hi there' }] }),
  t({ id: 'text.remove-accents', slug: 'remove-accents', title: 'Remove accents', summary: 'Replace accented letters with plain ASCII letters, for file names, IDs and old systems.', tags: ['clean', 'unicode'],
    run: (s) => requireText(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/Æ/g, 'AE').replace(/ø/g, 'o').replace(/Ø/g, 'O').replace(/ł/g, 'l').replace(/Ł/g, 'L'),
    examples: [{ input: 'Ñandú café Straße', output: 'Nandu cafe Strasse' }] }),
  t({ id: 'text.normalize-unicode', slug: 'normalize-unicode', title: 'Normalise Unicode', summary: 'Convert text to NFC, NFD, NFKC or NFKD form and remove invisible zero-width characters.', tags: ['unicode', 'clean', 'developer'],
    params: [{ id: 'form', label: 'Form', kind: 'enum', default: 'NFC', options: ['NFC', 'NFD', 'NFKC', 'NFKD'].map((v) => ({ value: v, label: v })) }, { id: 'zeroWidth', label: 'Remove zero-width characters', kind: 'bool', default: true }],
    run: (s, p) => { let x = requireText(s).normalize(p.form); if (p.zeroWidth) x = x.replace(/[\u200b-\u200d\u2060\ufeff]/g, ''); return x; },
    examples: [{ input: 'ﬁ\u200bx', params: { form: 'NFKC' }, output: 'fix' }] }),
  t({ id: 'text.straight-quotes', slug: 'smart-quotes-to-straight', title: 'Straighten smart quotes', summary: 'Replace curly quotes, long dashes and ellipses with plain keyboard characters.', tags: ['clean', 'developer', 'writing'],
    run: (s) => requireText(s).replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/\u00a0/g, ' '),
    examples: [{ input: '“Hi” – it’s…', output: '"Hi" - it\'s...' }] }),
  t({ id: 'text.smart-quotes', slug: 'straight-to-smart-quotes', title: 'Typographer’s quotes', summary: 'Turn straight quotes into curly quotes and double hyphens into em dashes for polished copy.', tags: ['writing', 'typography'],
    run: (s) => requireText(s).replace(/(^|[\s([{])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s([{])'/g, '$1‘').replace(/'/g, '’').replace(/--/g, '—').replace(/\.\.\./g, '…'),
    examples: [{ input: '"It\'s here" -- now...', output: '“It’s here” — now…' }] }),
  t({ id: 'text.rot13', slug: 'rot13', title: 'ROT13', summary: 'Apply the ROT13 letter rotation used to hide spoilers and puzzle answers; running it twice restores the text.', tags: ['cipher', 'fun', 'education'],
    run: (s) => requireText(s).replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b); }), examples: [{ input: 'Hello', output: 'Uryyb' }] }),
  t({ id: 'text.morse-encode', slug: 'text-to-morse', title: 'Text to Morse code', summary: 'Translate letters, digits and common punctuation into International Morse code.', tags: ['cipher', 'education'],
    run: (s) => requireText(s).toLowerCase().split(/\s+/).filter(Boolean).map((w) => [...w].map((c) => MORSE[c]).filter(Boolean).join(' ')).join(' / '), examples: [{ input: 'SOS hi', output: '... --- ... / .... ..' }] }),
  t({ id: 'text.morse-decode', slug: 'morse-to-text', title: 'Morse code to text', summary: 'Translate International Morse code (dots, dashes, / between words) back to text.', tags: ['cipher', 'education'],
    run: (s) => requireText(s).trim().split(/\s*\/\s*|\s{3,}/).map((w) => w.split(/\s+/).filter(Boolean).map((c) => UNMORSE[c] ?? '?').join('')).join(' ').toUpperCase(), examples: [{ input: '... --- ... / .... ..', output: 'SOS HI' }] }),
  t({ id: 'text.nato', slug: 'nato-phonetic', title: 'NATO phonetic alphabet', summary: 'Spell text using the NATO phonetic alphabet, useful for reading codes over the phone.', tags: ['education', 'spelling', 'support'],
    run: (s) => [...requireText(s)].map((c) => NATO[c.toLowerCase()] ?? (c === ' ' ? '(space)' : c)).join(' '), examples: [{ input: 'AB1', output: 'Alfa Bravo One' }] }),
  t({ id: 'text.lorem-ipsum', slug: 'lorem-ipsum', title: 'Lorem ipsum generator', summary: 'Generate placeholder paragraphs of classic lorem ipsum text for mockups and layouts.', tags: ['design', 'placeholder'], input: 'none',
    params: [{ id: 'paragraphs', label: 'Paragraphs', kind: 'int', default: 3, min: 1, max: 50 }, { id: 'words', label: 'Words per paragraph', kind: 'int', default: 50, min: 5, max: 500 }],
    run: (_, p) => Array.from({ length: p.paragraphs }, (_, k) => { const w = Array.from({ length: p.words }, (_, i) => LOREM[(k * 17 + i) % LOREM.length]); w[0] = cap(w[0]); return w.join(' ') + '.'; }).join('\n\n'),
    examples: [{ input: undefined, params: { paragraphs: 2, words: 5 }, check: (o) => o.split('\n\n').length === 2 && o.startsWith('Lorem ipsum dolor sit amet.') }] }),
  t({ id: 'text.diff', slug: 'text-diff', title: 'Compare two texts', summary: 'Show which lines were added or removed between an original and a revised text.', tags: ['compare', 'diff', 'writing', 'developer'],
    params: [{ id: 'revised', label: 'Revised text', kind: 'textarea', default: '', maxLength: 2_000_000 }],
    run: (s, p) => lineDiff(requireText(s), p.revised), examples: [{ input: 'a\nb\nc', params: { revised: 'a\nc\nd' }, output: '  a\n- b\n  c\n+ d' }] }),
  t({ id: 'text.char-frequency', slug: 'character-frequency', title: 'Character frequency', summary: 'Count how often each character appears, including spaces and punctuation.', tags: ['count', 'analysis', 'education'],
    run: (s) => { const m = new Map(); for (const { segment: c } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(requireText(s))) m.set(c, (m.get(c) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || collator.compare(a[0], b[0])).map(([c, n]) => `${n}\t${c === ' ' ? '(space)' : c === '\n' ? '(newline)' : c === '\t' ? '(tab)' : c}`).join('\n'); },
    examples: [{ input: 'aab', output: '2\ta\n1\tb' }] }),
  t({ id: 'text.line-endings', slug: 'line-endings', title: 'Convert line endings', summary: 'Convert line endings between Unix (LF) and Windows (CRLF) formats.', tags: ['developer', 'whitespace'],
    params: [{ id: 'to', label: 'Convert to', kind: 'enum', default: 'lf', options: [{ value: 'lf', label: 'LF (macOS, Linux)' }, { value: 'crlf', label: 'CRLF (Windows)' }] }],
    run: (s, p) => requireText(s).replace(/\r\n|\r|\n/g, p.to === 'lf' ? '\n' : '\r\n'), examples: [{ input: 'a\r\nb\nc', params: { to: 'crlf' }, output: 'a\r\nb\r\nc' }] }),
  t({ id: 'text.tabs-spaces', slug: 'tabs-to-spaces', title: 'Tabs ↔ spaces', summary: 'Convert leading tabs to spaces or leading spaces to tabs at a chosen indent width.', tags: ['developer', 'whitespace', 'code'],
    params: [{ id: 'to', label: 'Convert to', kind: 'enum', default: 'spaces', options: [{ value: 'spaces', label: 'Spaces' }, { value: 'tabs', label: 'Tabs' }] }, { id: 'width', label: 'Indent width', kind: 'int', default: 2, min: 1, max: 8 }],
    run: (s, p) => L(s).map((l) => { const m = /^[ \t]*/.exec(l)[0]; const cols = [...m].reduce((n, c) => c === '\t' ? n + p.width : n + 1, 0); const lead = p.to === 'spaces' ? ' '.repeat(cols) : '\t'.repeat(Math.floor(cols / p.width)) + ' '.repeat(cols % p.width); return lead + l.slice(m.length); }).join('\n'),
    examples: [{ input: '\tx\n\t\ty', params: { to: 'spaces', width: 2 }, output: '  x\n    y' }] }),
  t({ id: 'text.redact', slug: 'redact-personal-data', title: 'Redact personal data', summary: 'Mask email addresses, phone numbers, card-like numbers and links before sharing text.', tags: ['privacy', 'security', 'support'],
    params: [{ id: 'emails', label: 'Emails', kind: 'bool', default: true }, { id: 'phones', label: 'Phone numbers', kind: 'bool', default: true }, { id: 'cards', label: 'Long digit sequences (cards, IDs)', kind: 'bool', default: true }, { id: 'urls', label: 'Links', kind: 'bool', default: false }],
    run: (s, p) => { let x = requireText(s);
      if (p.emails) x = x.replace(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}/g, '[email]');
      if (p.urls) x = x.replace(/https?:\/\/[^\s<>"']{1,2000}/g, '[link]');
      if (p.cards) x = x.replace(/(?<![\w+])\d(?:[ -]?\d){12,18}(?!\w)/g, '[number]');
      if (p.phones) x = x.replace(/(?<![\w])\+?\d[\d ().-]{6,18}\d(?![\w])/g, (m) => (m.replace(/\D/g, '').length >= 7 ? '[phone]' : m));
      return x; },
    examples: [{ input: 'Call +63 917 555 0199 or mail a@b.co. Card 4111 1111 1111 1111.', output: 'Call [phone] or mail [email]. Card [number].' }] }),
  t({ id: 'text.markdown-to-html', slug: 'markdown-to-html', title: 'Markdown to HTML', summary: 'Convert common Markdown (headings, lists, emphasis, links, code) into clean, escaped HTML.', tags: ['markdown', 'html', 'web', 'writing'],
    run: (s) => markdownToHtml(requireText(s)), examples: [{ input: '# Hi\n\n- **a**\n- [b](https://x.example)\n\n<script>', output: '<h1>Hi</h1>\n<ul>\n<li><strong>a</strong></li>\n<li><a href="https://x.example">b</a></li>\n</ul>\n<p>&lt;script&gt;</p>' }] }),
  t({ id: 'text.html-to-markdown', slug: 'html-to-markdown', title: 'HTML to Markdown', summary: 'Convert simple HTML (headings, paragraphs, lists, links, emphasis) into Markdown.', tags: ['markdown', 'html', 'web'],
    run: (s) => requireText(s).replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, x) => '\n' + '#'.repeat(+n) + ' ' + x.trim() + '\n')
      .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, '**$2**').replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, '*$2*').replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`')
      .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)').replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n').replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim(),
    examples: [{ input: '<h2>Title</h2><p>A <strong>bold</strong> <a href="https://x.example">link</a></p><ul><li>one</li></ul>', output: '## Title\nA **bold** [link](https://x.example)\n\n- one' }] }),
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function inline(s) {
  const codes = [];
  let x = esc(s).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  x = x.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|\/[^\s)]*|#[^\s)]*)\)/g, '<a href="$2">$1</a>');
  return x.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[+i]}</code>`);
}
/** Minimal, escape-first Markdown subset. Raw HTML is always escaped. */
export function markdownToHtml(md) {
  const out = [];
  const src = lines(md);
  let i = 0;
  while (i < src.length) {
    const l = src[i];
    if (/^```/.test(l)) { const buf = []; i++; while (i < src.length && !/^```/.test(src[i])) buf.push(src[i++]); i++; out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>'); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(l);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2].trim())}</h${h[1].length}>`); i++; continue; }
    if (/^\s*[-*+]\s+/.test(l)) { out.push('<ul>'); while (i < src.length && /^\s*[-*+]\s+/.test(src[i])) out.push('<li>' + inline(src[i++].replace(/^\s*[-*+]\s+/, '')) + '</li>'); out.push('</ul>'); continue; }
    if (/^\s*\d+[.)]\s+/.test(l)) { out.push('<ol>'); while (i < src.length && /^\s*\d+[.)]\s+/.test(src[i])) out.push('<li>' + inline(src[i++].replace(/^\s*\d+[.)]\s+/, '')) + '</li>'); out.push('</ol>'); continue; }
    if (/^>\s?/.test(l)) { const buf = []; while (i < src.length && /^>\s?/.test(src[i])) buf.push(src[i++].replace(/^>\s?/, '')); out.push('<blockquote><p>' + inline(buf.join(' ')) + '</p></blockquote>'); continue; }
    if (/^(-{3,}|\*{3,})\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (!l.trim()) { i++; continue; }
    const buf = [];
    while (i < src.length && src[i].trim() && !/^(#{1,6}\s|```|\s*[-*+]\s|\s*\d+[.)]\s|>)/.test(src[i])) buf.push(src[i++].trim());
    out.push('<p>' + inline(buf.join(' ')) + '</p>');
  }
  return out.join('\n');
}
