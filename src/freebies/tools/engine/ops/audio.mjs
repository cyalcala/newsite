// Audio tools. The WAV toolkit (parseWav/encodeWav + DSP helpers) is pure and Node-tested; the
// `window-audio` tools additionally decode any browser-supported format (MP3, Ogg, M4A, FLAC, WAV)
// with the Web Audio API on the main thread and then reuse the same pure DSP. Nothing is uploaded.
// Audio values passed between helpers are `{ sampleRate, channels: Float32Array[] }` with samples
// in [-1, 1]. Integer PCM uses the symmetric scale x = v / 2^(n-1), so 16/24-bit round-trips exactly.
import { defineTool, fail, file, renameExt, DEFAULT_LIMITS, sniff, formatBytes } from '../core.mjs';

/** 30 minutes per channel at 48 kHz — the decoded-length guard for every audio tool. */
export const MAX_FRAMES = 30 * 60 * 48000;
export const MAX_DECODE_INPUT = 200 * 1024 * 1024;
const MAX_CHANNELS = 32;
const MAX_OUT = DEFAULT_LIMITS.maxOutputBytes;
const MAX_PARTS = 200;
const PERMS = ['read-selected-files', 'local-memory'];
const WAV_ACCEPT = 'audio/wav,audio/x-wav,audio/wave,.wav';
const ANY_ACCEPT = 'audio/*,.mp3,.wav,.ogg,.oga,.opus,.m4a,.aac,.flac';

const a = (spec) => defineTool({ category: 'audio', version: 1, permissions: PERMS, deterministic: true, runtime: 'any', input: 'audio', output: 'audio', accept: WAV_ACCEPT, ...spec });
const w = (spec) => defineTool({ category: 'audio', version: 1, permissions: [...PERMS, 'audio-decode'], deterministic: false, runtime: 'window-audio', input: 'audio', output: 'audio', accept: ANY_ACCEPT, ...spec });

const fourcc = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
const baseName = (name) => String(name || 'audio').replace(/\.[A-Za-z0-9]{1,8}$/, '');
const outName = (name, suffix) => renameExt(suffix ? `${baseName(name)}-${suffix}` : baseName(name), 'wav');

// ---------------------------------------------------------------------------------------
// WAV parsing and encoding

/** Read RIFF/WAVE structure without decoding samples. Throws INPUT/UNSUPPORTED/LIMIT. */
export function readWavHeader(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : fail('INPUT', 'Choose a WAV file.');
  if (b.length < 12 || fourcc(b, 0) !== 'RIFF' || fourcc(b, 8) !== 'WAVE') fail('INPUT', 'This is not a WAV file. Use “Convert audio to WAV” for MP3, Ogg, M4A or FLAC.');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const riff = dv.getUint32(4, true);
  let end;
  if (riff === 0 || riff === 0xffffffff) end = b.length; // streamed writer that never patched the size
  else if (riff + 8 > b.length) fail('INPUT', 'The WAV file is truncated (its RIFF size is larger than the file). Re-export it from the original app.');
  else end = riff + 8;
  let fmt = null, data = null, pos = 12, chunks = 0;
  while (pos + 8 <= end) {
    if (++chunks > 10000) fail('INPUT', 'The WAV file has too many chunks.');
    const id = fourcc(b, pos); let size = dv.getUint32(pos + 4, true); const body = pos + 8;
    if (id === 'data' && body + size > end) {
      if ((size === 0 || size === 0xffffffff) && fmt) size = end - body; // streamed data chunk
      else fail('INPUT', 'The WAV data chunk is truncated. Re-export the file from the original app.');
    }
    if (body + size > end) fail('INPUT', `The WAV “${id.replace(/[^\x20-\x7e]/g, '?')}” chunk is larger than the file.`);
    if (id === 'fmt ') {
      if (fmt) fail('INPUT', 'The WAV file has more than one format chunk.');
      if (size < 16) fail('INPUT', 'The WAV format chunk is too short.');
      let code = dv.getUint16(body, true);
      const channels = dv.getUint16(body + 2, true), sampleRate = dv.getUint32(body + 4, true), blockAlign = dv.getUint16(body + 12, true), bitDepth = dv.getUint16(body + 14, true);
      if (code === 0xfffe) {
        if (size < 40) fail('INPUT', 'The WAV extensible format chunk is too short.');
        code = dv.getUint16(body + 24, true);
      }
      fmt = { code, channels, sampleRate, blockAlign, bitDepth };
    } else if (id === 'data') {
      if (!fmt) fail('INPUT', 'The WAV data chunk comes before the format chunk.');
      data = { offset: body, size };
      break;
    }
    pos = body + size + (size & 1);
  }
  if (!fmt) fail('INPUT', 'The WAV file has no format chunk.');
  if (!data) fail('INPUT', 'The WAV file has no audio data chunk.');
  const { code, channels, sampleRate, blockAlign, bitDepth } = fmt;
  let format;
  if (code === 1 && [8, 16, 24, 32].includes(bitDepth)) format = 'pcm';
  else if (code === 3 && (bitDepth === 32 || bitDepth === 64)) format = 'float';
  else if (code === 1 || code === 3) fail('UNSUPPORTED', `${bitDepth}-bit ${code === 3 ? 'floating-point' : 'integer'} WAV is not supported. Use 8, 16, 24 or 32-bit.`);
  else fail('UNSUPPORTED', `This WAV uses a compressed or uncommon encoding (format 0x${code.toString(16).padStart(4, '0')}). Use “Convert audio to WAV”, which decodes it in your browser.`);
  if (channels < 1 || channels > MAX_CHANNELS) fail('INPUT', `The WAV declares ${channels} channels; 1 to ${MAX_CHANNELS} are supported.`);
  if (sampleRate < 1 || sampleRate > 1_000_000) fail('INPUT', 'The WAV declares an invalid sample rate.');
  if (blockAlign !== channels * bitDepth / 8) fail('INPUT', 'The WAV block alignment does not match its channels and bit depth.');
  const frames = Math.floor(data.size / blockAlign);
  if (frames > MAX_FRAMES) fail('LIMIT', 'The audio is longer than 30 minutes at 48 kHz per channel.');
  return { format, bitDepth, channels, sampleRate, blockAlign, frames, dataOffset: data.offset, dataSize: data.size };
}

/** Decode a PCM (8/16/24/32-bit int) or IEEE float (32/64-bit) WAV into per-channel Float32Arrays. */
export function parseWav(bytes) {
  const h = readWavHeader(bytes);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = Array.from({ length: h.channels }, () => new Float32Array(h.frames));
  const bps = h.bitDepth / 8;
  for (let i = 0, off = h.dataOffset; i < h.frames; i++) {
    for (let c = 0; c < h.channels; c++, off += bps) {
      let v;
      if (h.format === 'float') v = h.bitDepth === 32 ? dv.getFloat32(off, true) : dv.getFloat64(off, true);
      else if (h.bitDepth === 8) v = (bytes[off] - 128) / 128;
      else if (h.bitDepth === 16) v = dv.getInt16(off, true) / 32768;
      else if (h.bitDepth === 24) { let x = bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16); if (x & 0x800000) x -= 0x1000000; v = x / 8388608; }
      else v = dv.getInt32(off, true) / 2147483648;
      out[c][i] = Number.isFinite(v) ? v : 0;
    }
  }
  return { ...h, duration: h.frames / h.sampleRate, channelData: out };
}

/**
 * Encode channels as a WAV file. bitDepth 8/16/24/32 integer PCM, or 32 with format 'float'.
 * Values are clamped to [-1, 1]; no dither is applied (deterministic output).
 */
export function encodeWav(channels, sampleRate, bitDepth = 16, format = 'pcm') {
  if (!Array.isArray(channels) || !channels.length || channels.length > MAX_CHANNELS || !channels.every((c) => c instanceof Float32Array)) fail('INPUT', `Audio must have 1 to ${MAX_CHANNELS} channels.`);
  const frames = channels[0].length;
  if (!channels.every((c) => c.length === frames)) fail('INPUT', 'All channels must have the same length.');
  if (!Number.isInteger(sampleRate) || sampleRate < 1 || sampleRate > 1_000_000) fail('PARAM', 'Sample rate must be a whole number of Hz.');
  if (format === 'float' ? bitDepth !== 32 : ![8, 16, 24, 32].includes(bitDepth)) fail('PARAM', 'Bit depth must be 8, 16, 24 or 32 (or 32-bit float).');
  const nc = channels.length, bps = bitDepth / 8, block = nc * bps, dataSize = frames * block;
  const extensible = format === 'pcm' && nc > 2;
  const fmtSize = extensible ? 40 : format === 'float' ? 18 : 16;
  const header = 12 + 8 + fmtSize + (format === 'float' ? 12 : 0) + 8;
  const total = header + dataSize + (dataSize & 1);
  if (total > MAX_OUT || total - 8 > 0xffffffff) fail('LIMIT', `The WAV result would be larger than ${formatBytes(MAX_OUT)}.`);
  const out = new Uint8Array(total); const dv = new DataView(out.buffer);
  const str = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); dv.setUint32(4, total - 8, true); str(8, 'WAVE'); str(12, 'fmt '); dv.setUint32(16, fmtSize, true);
  dv.setUint16(20, extensible ? 0xfffe : format === 'float' ? 3 : 1, true); dv.setUint16(22, nc, true); dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * block, true); dv.setUint16(32, block, true); dv.setUint16(34, bitDepth, true);
  let o = 36;
  if (extensible) { dv.setUint16(36, 22, true); dv.setUint16(38, bitDepth, true); dv.setUint32(40, 0, true); // cbSize, valid bits, channel mask (unassigned)
    const guid = [0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71]; out.set(guid, 44); o = 60; }
  else if (format === 'float') { dv.setUint16(36, 0, true); o = 38; str(o, 'fact'); dv.setUint32(o + 4, 4, true); dv.setUint32(o + 8, frames, true); o += 12; }
  str(o, 'data'); dv.setUint32(o + 4, dataSize, true); o += 8;
  const max = 2 ** (bitDepth - 1);
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nc; c++, o += bps) {
      let x = channels[c][i]; x = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
      if (format === 'float') { dv.setFloat32(o, x, true); continue; }
      const v = Math.max(-max, Math.min(max - 1, Math.round(x * max)));
      if (bitDepth === 8) out[o] = v + 128;
      else if (bitDepth === 16) dv.setInt16(o, v, true);
      else if (bitDepth === 24) { out[o] = v & 0xff; out[o + 1] = (v >> 8) & 0xff; out[o + 2] = (v >> 16) & 0xff; }
      else dv.setInt32(o, v, true);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// Pure DSP helpers on { sampleRate, channels }

const frameCount = (au) => au.channels[0].length;
const mapCh = (au, fn) => ({ sampleRate: au.sampleRate, channels: au.channels.map(fn) });
export const dbToGain = (db) => 10 ** (db / 20);
export const gainToDb = (g) => 20 * Math.log10(g);

export function peak(au) { let m = 0; for (const c of au.channels) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > m) m = v; } return m; }

/** Keep [startSec, endSec); endSec <= 0 means "to the end". */
export function trimAudio(au, startSec, endSec = 0) {
  const n = frameCount(au); const dur = n / au.sampleRate;
  if (!(startSec >= 0)) fail('PARAM', 'Start must be zero or more seconds.');
  const s = Math.round(startSec * au.sampleRate); const e = endSec > 0 ? Math.min(n, Math.round(endSec * au.sampleRate)) : n;
  if (s >= n) fail('PARAM', `Start is past the end of the audio (${dur.toFixed(3)} s long).`);
  if (e <= s) fail('PARAM', 'End must be after start.');
  return mapCh(au, (c) => c.slice(s, e));
}

/** Linear fade-in from silence and fade-out to silence. */
export function fadeAudio(au, inSec, outSec) {
  const n = frameCount(au); const fi = Math.min(n, Math.round(Math.max(0, inSec) * au.sampleRate)); const fo = Math.min(n, Math.round(Math.max(0, outSec) * au.sampleRate));
  return mapCh(au, (c) => { const x = c.slice(); for (let i = 0; i < fi; i++) x[i] *= i / fi; for (let k = 0; k < fo; k++) x[n - 1 - k] *= k / fo; return x; });
}

/** Scale so the absolute peak equals `dbfs`. Silent audio is returned unchanged. */
export function normalizePeak(au, dbfs = -1) {
  const pk = peak(au); if (pk === 0) return mapCh(au, (c) => c.slice());
  return applyGain(au, gainToDb(dbToGain(dbfs) / pk));
}

export function applyGain(au, db) { const g = dbToGain(db); return mapCh(au, (c) => { const x = new Float32Array(c.length); for (let i = 0; i < c.length; i++) x[i] = c[i] * g; return x; }); }
export function reverseAudio(au) { return mapCh(au, (c) => c.slice().reverse()); }

export function mixdownMono(au) {
  const n = frameCount(au), k = au.channels.length, x = new Float32Array(n);
  for (const c of au.channels) for (let i = 0; i < n; i++) x[i] += c[i] / k;
  return { sampleRate: au.sampleRate, channels: [x] };
}

/** Basic linear-interpolation resampler (no anti-alias filter: downsampling can alias). */
export function resampleLinear(au, to) {
  if (!Number.isInteger(to) || to < 1 || to > 1_000_000) fail('PARAM', 'Target sample rate must be a whole number of Hz.');
  if (to === au.sampleRate) return mapCh(au, (c) => c.slice());
  const n = frameCount(au); const m = Math.max(1, Math.round(n * to / au.sampleRate));
  if (m > MAX_FRAMES) fail('LIMIT', 'The resampled audio would be longer than the 30-minute (48 kHz) limit.');
  const ratio = au.sampleRate / to;
  return { sampleRate: to, channels: au.channels.map((c) => { const x = new Float32Array(m); for (let i = 0; i < m; i++) { const p = i * ratio; const i0 = Math.min(n - 1, Math.floor(p)); const i1 = Math.min(n - 1, i0 + 1); const f = p - Math.floor(p); x[i] = c[i0] * (1 - f) + c[i1] * f; } return x; }) };
}

/** Silent regions (all channels at or below thresholdDb) lasting at least minSec, as frame ranges. */
export function detectSilence(au, thresholdDb = -50, minSec = 0.5) {
  const n = frameCount(au), thr = dbToGain(thresholdDb), minF = Math.max(1, Math.round(minSec * au.sampleRate)), out = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    let silent = i < n;
    if (silent) for (const c of au.channels) if (Math.abs(c[i]) > thr) { silent = false; break; }
    if (silent && start < 0) start = i;
    else if (!silent && start >= 0) { if (i - start >= minF) out.push({ start, end: i }); start = -1; }
  }
  return out;
}

/** Remove leading and trailing silence, keeping `padSec` of it at each edge. */
export function trimSilence(au, thresholdDb = -50, padSec = 0.05) {
  const n = frameCount(au), thr = dbToGain(thresholdDb), loud = (i) => au.channels.some((c) => Math.abs(c[i]) > thr);
  let s = 0; while (s < n && !loud(s)) s++;
  if (s === n) fail('INPUT', 'The whole file is below the silence threshold. Lower the threshold or check the recording.');
  let e = n - 1; while (e > s && !loud(e)) e--;
  const pad = Math.round(Math.max(0, padSec) * au.sampleRate);
  const a0 = Math.max(0, s - pad), a1 = Math.min(n, e + 1 + pad);
  return mapCh(au, (c) => c.slice(a0, a1));
}

/** Split at silent regions, dropping the silence but keeping `padSec` of it around each part. */
export function splitAtSilence(au, thresholdDb = -50, minSec = 0.5, padSec = 0.1) {
  const n = frameCount(au), pad = Math.round(Math.max(0, padSec) * au.sampleRate), parts = [];
  let from = 0;
  for (const r of [...detectSilence(au, thresholdDb, minSec), { start: n, end: n }]) {
    if (r.start > from) parts.push([Math.max(0, from - (from === 0 ? 0 : pad)), Math.min(n, r.start + pad)]);
    from = r.end;
    if (parts.length > MAX_PARTS) fail('LIMIT', `That would create more than ${MAX_PARTS} parts. Raise the minimum silence length.`);
  }
  if (!parts.length) fail('INPUT', 'The whole file is below the silence threshold. Lower the threshold or check the recording.');
  return parts.map(([s, e]) => mapCh(au, (c) => c.slice(s, e)));
}

export function concatAudio(list) {
  if (!list.length) fail('INPUT', 'Choose at least one WAV file.');
  const { sampleRate } = list[0], nc = list[0].channels.length;
  for (const au of list) {
    if (au.sampleRate !== sampleRate) fail('INPUT', `All files must share one sample rate (found ${sampleRate} Hz and ${au.sampleRate} Hz). Use “Change WAV sample rate” first.`);
    if (au.channels.length !== nc) fail('INPUT', 'All files must have the same number of channels. Convert them to mono first or use matching files.');
  }
  const total = list.reduce((s, au) => s + frameCount(au), 0);
  if (total > MAX_FRAMES) fail('LIMIT', 'The joined audio would be longer than the 30-minute (48 kHz) limit.');
  return { sampleRate, channels: Array.from({ length: nc }, (_, c) => { const x = new Float32Array(total); let o = 0; for (const au of list) { x.set(au.channels[c], o); o += au.channels[c].length; } return x; }) };
}

// ---------------------------------------------------------------------------------------
// Browser decoding (window-audio runtime)

/** Best-effort source sample rate from container headers (WAV, FLAC, MP3, Ogg Vorbis/Opus); null if unknown. */
export function sniffSampleRate(bytes) {
  const b = bytes;
  if (!(b instanceof Uint8Array) || b.length < 12) return null;
  try {
    if (fourcc(b, 0) === 'RIFF' && fourcc(b, 8) === 'WAVE') return readWavHeader(b).sampleRate;
  } catch { /* fall through */ }
  if (fourcc(b, 0) === 'fLaC' && b.length >= 22 && (b[4] & 0x7f) === 0) { const sr = (b[18] << 12) | (b[19] << 4) | (b[20] >> 4); return sr || null; }
  if (fourcc(b, 0) === 'OggS' && b.length > 28) {
    const p = 27 + b[26];
    if (b.length >= p + 16 && b[p] === 1 && String.fromCharCode(...b.subarray(p + 1, p + 7)) === 'vorbis') return new DataView(b.buffer, b.byteOffset).getUint32(p + 12, true) || null;
    if (b.length >= p + 8 && String.fromCharCode(...b.subarray(p, p + 8)) === 'OpusHead') return 48000; // Opus always decodes at 48 kHz
    return null;
  }
  let off = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33 && b.length >= 10) off = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f)) + (b[5] & 0x10 ? 10 : 0);
  const MP3 = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  for (let i = off; i < Math.min(b.length - 3, off + 4096); i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, br = b[i + 2] >> 4, sri = (b[i + 2] >> 2) & 3;
    if (ver !== 1 && layer !== 0 && br !== 15 && br !== 0 && sri !== 3) return MP3[ver][sri];
  }
  return null;
}

/** Decode any browser-supported audio into { sampleRate, channels, headerRate }. Main thread only. */
export async function decodeAudioFile(f) {
  if (f.bytes.length > MAX_DECODE_INPUT) fail('LIMIT', `Choose an audio file smaller than ${formatBytes(MAX_DECODE_INPUT)}.`);
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (typeof Ctx !== 'function') fail('UNSUPPORTED', 'This browser cannot decode audio here (Web Audio is unavailable).');
  const headerRate = sniffSampleRate(f.bytes);
  // Decode at the file's own rate when known, so decodeAudioData does not resample.
  const rate = headerRate && headerRate >= 8000 && headerRate <= 96000 ? headerRate : 44100;
  let buf;
  try { buf = await new Ctx(1, 1, rate).decodeAudioData(f.bytes.slice().buffer); }
  catch { fail('INPUT', 'Your browser could not decode this audio file. It may be damaged or use a format this browser does not support.'); }
  if (!buf || !buf.length) fail('INPUT', 'The audio file contains no samples.');
  if (buf.length > MAX_FRAMES * (buf.sampleRate / 48000)) fail('LIMIT', 'The audio is longer than 30 minutes; trim it in another app first.');
  if (buf.numberOfChannels > MAX_CHANNELS) fail('UNSUPPORTED', `Audio with more than ${MAX_CHANNELS} channels is not supported.`);
  const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => Float32Array.from(buf.getChannelData(c)));
  return { sampleRate: buf.sampleRate, channels, headerRate };
}

// ---------------------------------------------------------------------------------------
// Shared tool plumbing

const loadWav = (f) => { const w = parseWav(f.bytes); return { au: { sampleRate: w.sampleRate, channels: w.channelData }, meta: w }; };
const emit = (name, au, bitDepth = 16, format = 'pcm') => file(name, 'audio/wav', encodeWav(au.channels, au.sampleRate, bitDepth, format));
const keep = (f, suffix, fn) => { const { au, meta } = loadWav(f); return emit(outName(f.name, suffix), fn(au), meta.bitDepth === 64 ? 32 : meta.bitDepth, meta.format); };
const fmtDb = (g) => g > 0 ? `${gainToDb(g).toFixed(2)} dBFS` : 'silent (−∞ dBFS)';
const fmtTime = (s) => { const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(3).padStart(6, '0')}`; };
const DEPTHS = [{ value: '16', label: '16-bit PCM' }, { value: '24', label: '24-bit PCM' }, { value: '8', label: '8-bit PCM' }, { value: '32', label: '32-bit PCM' }, { value: '32f', label: '32-bit float' }];
const depth = (v) => (v === '32f' ? [32, 'float'] : [Number(v), 'pcm']);

// Fixtures: synthesized sine waves (no binary blobs in source).
export function sine({ seconds = 0.1, freq = 440, sampleRate = 8000, amp = 0.5, channels = 1, silenceAfter = 0, silenceBefore = 0 } = {}) {
  const n = Math.round(seconds * sampleRate), pre = Math.round(silenceBefore * sampleRate), post = Math.round(silenceAfter * sampleRate);
  return { sampleRate, channels: Array.from({ length: channels }, (_, c) => { const x = new Float32Array(pre + n + post); for (let i = 0; i < n; i++) x[pre + i] = amp * Math.sin(2 * Math.PI * freq * i / sampleRate + c * 0.5); return x; }) };
}
export const sineWav = (opts = {}, name = 'tone.wav', bitDepth = 16, format = 'pcm') => { const au = sine(opts); return file(name, 'audio/wav', encodeWav(au.channels, au.sampleRate, bitDepth, format)); };
const fx = (opts, name, bd, fmt) => async () => sineWav(opts, name, bd, fmt);
const wavOf = (o) => parseWav(o.bytes);
const near = (x, y, eps = 1e-3) => Math.abs(x - y) <= eps;
const badWav = async () => { const b = sineWav().bytes.slice(); new DataView(b.buffer).setUint32(4, b.length * 2, true); return file('broken.wav', 'audio/wav', b); };

export const tools = [
  a({ id: 'audio.wav-info', slug: 'wav-info', title: 'WAV file info', summary: 'Show a WAV file’s encoding, channels, sample rate, duration, peak and RMS level, and full-scale sample count.', tags: ['inspect', 'audio', 'podcast'],
    output: 'text',
    run: (f) => {
      const w = parseWav(f.bytes); const au = { channels: w.channelData };
      const rms = au.channels.map((c) => { let s = 0; for (let i = 0; i < c.length; i++) s += c[i] * c[i]; return c.length ? Math.sqrt(s / c.length) : 0; });
      let full = 0; for (const c of au.channels) for (let i = 0; i < c.length; i++) if (Math.abs(c[i]) >= (w.format === 'float' ? 1 : 1 - 1 / 2 ** (w.bitDepth - 1))) full++;
      return [
        `Encoding: ${w.bitDepth}-bit ${w.format === 'float' ? 'floating point' : 'integer PCM'}`, `Channels: ${w.channels}`, `Sample rate: ${w.sampleRate} Hz`,
        `Frames: ${w.frames}`, `Duration: ${fmtTime(w.duration)} (${w.duration.toFixed(3)} s)`, `Audio data: ${formatBytes(w.frames * w.blockAlign)}`,
        `Peak: ${fmtDb(peak({ channels: au.channels }))}`, ...rms.map((r, c) => `RMS channel ${c + 1}: ${fmtDb(r)}`), `Samples at or near full scale: ${full}`,
      ].join('\n');
    },
    examples: [
      { input: fx({ seconds: 0.5, sampleRate: 8000, amp: 0.5, channels: 2 }), check: (o) => o.includes('Encoding: 16-bit integer PCM') && o.includes('Channels: 2') && o.includes('Frames: 4000') && o.includes('Duration: 0:00.500') && o.includes('Peak: -6.02 dBFS') && o.includes('RMS channel 1: -9.03 dBFS') },
      { input: badWav, error: 'INPUT' },
      { input: async () => file('x.wav', 'audio/wav', new Uint8Array([82, 73, 70, 70, 4, 0, 0, 0, 87, 65, 86, 69])), error: 'INPUT' },
    ] }),

  a({ id: 'audio.wav-trim', slug: 'trim-wav', title: 'Trim WAV', summary: 'Cut a WAV file down to the part between a start and end time in seconds, keeping its format.', tags: ['edit', 'cut', 'podcast'],
    params: [{ id: 'start', label: 'Start (seconds)', kind: 'number', default: 0, min: 0, max: 100000, step: 0.001 }, { id: 'end', label: 'End (seconds, 0 = end of file)', kind: 'number', default: 0, min: 0, max: 100000, step: 0.001 }],
    run: (f, p) => keep(f, 'trimmed', (au) => trimAudio(au, p.start, p.end)),
    examples: [
      { input: fx({ seconds: 1 }), params: { start: 0.25, end: 0.75 }, check: (o) => wavOf(o).frames === 4000 && o.name === 'tone-trimmed.wav' },
      { input: fx({ seconds: 1 }), params: { start: 2 }, error: 'PARAM' },
    ] }),

  a({ id: 'audio.wav-fade', slug: 'fade-wav', title: 'Fade WAV in or out', summary: 'Apply a linear fade-in from silence and/or fade-out to silence over chosen durations.', tags: ['edit', 'fade', 'music'],
    params: [{ id: 'fadeIn', label: 'Fade in (seconds)', kind: 'number', default: 1, min: 0, max: 600, step: 0.01 }, { id: 'fadeOut', label: 'Fade out (seconds)', kind: 'number', default: 1, min: 0, max: 600, step: 0.01 }],
    run: (f, p) => { if (!p.fadeIn && !p.fadeOut) fail('PARAM', 'Set a fade-in or fade-out length.'); return keep(f, 'faded', (au) => fadeAudio(au, p.fadeIn, p.fadeOut)); },
    examples: [{ input: fx({ seconds: 1, freq: 1000 }), params: { fadeIn: 0.5, fadeOut: 0 }, check: (o) => { const c = wavOf(o).channelData[0]; let early = 0, late = 0; for (let i = 0; i < 400; i++) { early = Math.max(early, Math.abs(c[i])); late = Math.max(late, Math.abs(c[7000 + i])); } return c[0] === 0 && early < 0.051 && near(late, 0.5, 0.01); } }] }),

  a({ id: 'audio.wav-normalize', slug: 'normalize-wav', title: 'Normalize WAV peak', summary: 'Raise or lower a WAV file so its loudest sample hits a chosen peak level in dBFS (peak, not loudness, normalization).', tags: ['volume', 'level', 'podcast'],
    params: [{ id: 'peak', label: 'Target peak (dBFS)', kind: 'number', default: -1, min: -60, max: 0, step: 0.1 }],
    run: (f, p) => keep(f, 'normalized', (au) => normalizePeak(au, p.peak)),
    examples: [{ input: fx({ amp: 0.25 }, 'tone.wav', 24), params: { peak: -1 }, check: (o) => { const w = wavOf(o); return w.bitDepth === 24 && near(peak({ channels: w.channelData }), dbToGain(-1), 1e-4); } }] }),

  a({ id: 'audio.wav-gain', slug: 'change-wav-volume', title: 'Change WAV volume', summary: 'Make a WAV file louder or quieter by a fixed number of decibels; samples beyond full scale are clipped.', tags: ['volume', 'gain', 'level'],
    params: [{ id: 'gain', label: 'Gain (dB)', kind: 'number', default: -6, min: -60, max: 40, step: 0.1 }],
    run: (f, p) => keep(f, 'gain', (au) => applyGain(au, p.gain)),
    examples: [{ input: fx({ amp: 0.5 }), params: { gain: -6.0206 }, check: (o) => near(peak({ channels: wavOf(o).channelData }), 0.25, 1e-3) }] }),

  a({ id: 'audio.wav-reverse', slug: 'reverse-wav', title: 'Reverse WAV', summary: 'Play a WAV file backwards by reversing the order of its samples in every channel.', tags: ['edit', 'effect', 'music'],
    run: (f) => keep(f, 'reversed', reverseAudio),
    examples: [{ input: fx({ seconds: 0.1, silenceAfter: 0.1 }), check: (o) => { const c = wavOf(o).channelData[0]; return c.length === 1600 && c.subarray(0, 800).every((v) => v === 0) && c.subarray(800).some((v) => v !== 0); } }] }),

  a({ id: 'audio.wav-mono', slug: 'wav-to-mono', title: 'Convert WAV to mono', summary: 'Mix every channel of a stereo or multichannel WAV down to a single mono channel by averaging.', tags: ['channels', 'podcast', 'voice'],
    run: (f) => keep(f, 'mono', mixdownMono),
    examples: [{ input: fx({ channels: 2 }), check: (o) => wavOf(o).channels === 1 && wavOf(o).frames === 800 }] }),

  a({ id: 'audio.wav-bit-depth', slug: 'wav-bit-depth', title: 'Change WAV bit depth', summary: 'Re-encode a WAV as 8, 16, 24 or 32-bit integer PCM or 32-bit float, without dither.', tags: ['format', 'convert', 'music'],
    params: [{ id: 'depth', label: 'Bit depth', kind: 'enum', default: '16', options: DEPTHS }],
    run: (f, p) => { const { au } = loadWav(f); const [bd, fmt] = depth(p.depth); return emit(outName(f.name, `${p.depth}bit`), au, bd, fmt); },
    examples: [
      { input: fx({}, 'tone.wav', 16), params: { depth: '24' }, check: (o) => { const w = wavOf(o); return w.bitDepth === 24 && w.format === 'pcm' && w.channelData[0].every((v, i) => v === parseWav(sineWav().bytes).channelData[0][i]); } },
      { input: fx({}, 'tone.wav', 16), params: { depth: '32f' }, check: (o) => wavOf(o).format === 'float' && o.name === 'tone-32fbit.wav' },
      { input: fx({}, 'tone.wav', 16), params: { depth: '8' }, check: (o) => wavOf(o).bitDepth === 8 && wavOf(o).blockAlign === 1 },
    ] }),

  a({ id: 'audio.wav-concat', slug: 'join-wav', title: 'Join WAV files', summary: 'Join several WAV files end to end in the order chosen. Files must share sample rate and channel count.', tags: ['edit', 'combine', 'podcast'],
    input: 'audio[]',
    run: (files) => {
      if (files.length < 2) fail('INPUT', 'Choose at least two WAV files to join.');
      const loaded = files.map(loadWav); const m = loaded[0].meta;
      return emit(outName(files[0].name, 'joined'), concatAudio(loaded.map((l) => l.au)), m.bitDepth === 64 ? 32 : m.bitDepth, m.format);
    },
    examples: [
      { input: async () => [sineWav({ seconds: 0.1 }, 'a.wav'), sineWav({ seconds: 0.25 }, 'b.wav')], check: (o) => wavOf(o).frames === 2800 && o.name === 'a-joined.wav' },
      { input: async () => [sineWav({ sampleRate: 8000 }), sineWav({ sampleRate: 16000 })], error: 'INPUT' },
    ] }),

  a({ id: 'audio.wav-silence', slug: 'wav-silence-report', title: 'Find silence in WAV', summary: 'List the silent gaps in a WAV file with start, end and length, using a level threshold and minimum length.', tags: ['inspect', 'podcast', 'edit'],
    output: 'text',
    params: [{ id: 'threshold', label: 'Silence threshold (dBFS)', kind: 'number', default: -50, min: -120, max: -1, step: 1 }, { id: 'minLength', label: 'Minimum silence (seconds)', kind: 'number', default: 0.5, min: 0.01, max: 600, step: 0.01 }],
    run: (f, p) => {
      const { au, meta } = loadWav(f); const regions = detectSilence(au, p.threshold, p.minLength); const sr = au.sampleRate;
      const total = regions.reduce((s, r) => s + r.end - r.start, 0) / sr;
      return [`Silent gaps (≤ ${p.threshold} dBFS for ≥ ${p.minLength} s): ${regions.length}`, `Total silence: ${total.toFixed(3)} s of ${meta.duration.toFixed(3)} s`,
        ...regions.slice(0, 1000).map((r, i) => `${i + 1}. ${fmtTime(r.start / sr)} – ${fmtTime(r.end / sr)} (${((r.end - r.start) / sr).toFixed(3)} s)`), ...(regions.length > 1000 ? [`…and ${regions.length - 1000} more`] : [])].join('\n');
    },
    examples: [{ input: fx({ seconds: 1, silenceBefore: 0.5, silenceAfter: 1 }), check: (o) => o.includes('Silent gaps (≤ -50 dBFS for ≥ 0.5 s): 2') && o.includes('1. 0:00.000 – 0:00.500 (0.500 s)') && o.includes('2. 0:01.500 – 0:02.500 (1.000 s)') }] }),

  a({ id: 'audio.wav-trim-silence', slug: 'trim-wav-silence', title: 'Trim silence from WAV', summary: 'Remove silence from the start and end of a WAV file, keeping a short pad so sounds are not clipped.', tags: ['edit', 'podcast', 'voice'],
    params: [{ id: 'threshold', label: 'Silence threshold (dBFS)', kind: 'number', default: -50, min: -120, max: -1, step: 1 }, { id: 'pad', label: 'Keep padding (seconds)', kind: 'number', default: 0.05, min: 0, max: 10, step: 0.01 }],
    run: (f, p) => keep(f, 'trimmed', (au) => trimSilence(au, p.threshold, p.pad)),
    examples: [
      { input: fx({ seconds: 0.5, silenceBefore: 1, silenceAfter: 2 }), params: { pad: 0 }, check: (o) => { const n = wavOf(o).frames; return n >= 3990 && n <= 4000; } },
      { input: async () => file('quiet.wav', 'audio/wav', encodeWav([new Float32Array(800)], 8000)), error: 'INPUT' },
    ] }),

  a({ id: 'audio.wav-split-silence', slug: 'split-wav-at-silence', title: 'Split WAV at silence', summary: 'Cut a WAV recording into separate files wherever there is a silent gap of at least the chosen length.', tags: ['edit', 'split', 'podcast'],
    output: 'audio[]',
    params: [{ id: 'threshold', label: 'Silence threshold (dBFS)', kind: 'number', default: -50, min: -120, max: -1, step: 1 }, { id: 'minLength', label: 'Minimum gap (seconds)', kind: 'number', default: 1, min: 0.05, max: 600, step: 0.05 }, { id: 'pad', label: 'Keep padding (seconds)', kind: 'number', default: 0.1, min: 0, max: 5, step: 0.01 }],
    run: (f, p) => { const { au, meta } = loadWav(f); const parts = splitAtSilence(au, p.threshold, p.minLength, p.pad); const width = String(parts.length).length;
      return parts.map((part, i) => emit(outName(f.name, `part${String(i + 1).padStart(width, '0')}`), part, meta.bitDepth === 64 ? 32 : meta.bitDepth, meta.format)); },
    examples: [{ input: async () => { const x = sine({ seconds: 0.5 }), y = sine({ seconds: 0.25, silenceBefore: 1.5 }); const au = concatAudio([x, y]); return file('talk.wav', 'audio/wav', encodeWav(au.channels, au.sampleRate)); }, params: { pad: 0 },
      check: (o) => o.length === 2 && o[0].name === 'talk-part1.wav' && Math.abs(wavOf(o[0]).frames - 4000) <= 2 && Math.abs(wavOf(o[1]).frames - 2000) <= 2 }] }),

  a({ id: 'audio.wav-resample', slug: 'resample-wav', title: 'Change WAV sample rate (basic)', summary: 'Convert a WAV to another sample rate with basic linear interpolation. No anti-alias filter, so downsampling may add artefacts.', tags: ['format', 'convert', 'voice'],
    params: [{ id: 'rate', label: 'New sample rate', kind: 'enum', default: '44100', options: ['8000', '11025', '16000', '22050', '24000', '32000', '44100', '48000', '96000'].map((v) => ({ value: v, label: `${Number(v).toLocaleString('en-US')} Hz` })) }],
    run: (f, p) => keep(f, `${Number(p.rate) / 1000}k`, (au) => resampleLinear(au, Number(p.rate))),
    examples: [{ input: fx({ seconds: 0.5, sampleRate: 8000 }), params: { rate: '16000' }, check: (o) => { const w = wavOf(o); return w.sampleRate === 16000 && w.frames === 8000 && o.name === 'tone-16k.wav'; } }] }),

  // ---- Any browser-supported format (main thread, Web Audio decoding) ----
  w({ id: 'audio.to-wav', slug: 'convert-audio-to-wav', title: 'Convert audio to WAV', summary: 'Decode MP3, Ogg, M4A, FLAC or WAV in your browser and save it as an uncompressed WAV file.', tags: ['convert', 'mp3', 'format'],
    params: [{ id: 'depth', label: 'Bit depth', kind: 'enum', default: '16', options: DEPTHS }, { id: 'mono', label: 'Mix down to mono', kind: 'bool', default: false }],
    run: async (f, p) => { const au = await decodeAudioFile(f); const [bd, fmt] = depth(p.depth); return emit(outName(f.name), p.mono ? mixdownMono(au) : au, bd, fmt); } }),

  w({ id: 'audio.info', slug: 'audio-file-info', title: 'Audio file info', summary: 'Decode an audio file in your browser and report its duration, channels, sample rate and peak level.', tags: ['inspect', 'mp3', 'audio'],
    output: 'text',
    run: async (f) => {
      const au = await decodeAudioFile(f); const n = au.channels[0].length; const dur = n / au.sampleRate;
      return [`File: ${f.name.length > 60 ? f.name.slice(0, 57) + '…' : f.name}`, `Container: ${sniff(f.bytes).mime}`, `Size: ${formatBytes(f.bytes.length)}`,
        `Duration: ${fmtTime(dur)} (${dur.toFixed(3)} s)`, `Channels: ${au.channels.length}`,
        `Sample rate: ${au.headerRate ? `${au.headerRate} Hz (from file header)` : `Unknown (decoded at ${au.sampleRate} Hz by the browser)`}`,
        `Peak (decoded): ${fmtDb(peak(au))}`, 'Bitrate and codec details are not read; durations of some VBR MP3s can differ slightly between players.'].join('\n');
    } }),

  w({ id: 'audio.trim-any', slug: 'trim-audio-file', title: 'Trim audio file to WAV', summary: 'Decode MP3, Ogg, M4A, FLAC or WAV in your browser, keep the part between two times and save it as WAV.', tags: ['edit', 'cut', 'mp3'],
    params: [{ id: 'start', label: 'Start (seconds)', kind: 'number', default: 0, min: 0, max: 100000, step: 0.001 }, { id: 'end', label: 'End (seconds, 0 = end of file)', kind: 'number', default: 0, min: 0, max: 100000, step: 0.001 }, { id: 'depth', label: 'Bit depth', kind: 'enum', default: '16', options: DEPTHS }],
    run: async (f, p) => { const au = await decodeAudioFile(f); const [bd, fmt] = depth(p.depth); return emit(outName(f.name, 'trimmed'), trimAudio(au, p.start, p.end), bd, fmt); } }),
];
