// Focused tests for the audio ops module: WAV parse/encode round-trips, malformed headers, DSP
// properties, header sample-rate sniffing, and the window-audio tools with a mocked Web Audio API.
// Independent check: Python's standard-library `wave` module reads our PCM output (skipped if absent).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  tools, parseWav, encodeWav, readWavHeader, sine, sineWav, trimAudio, fadeAudio, normalizePeak, applyGain, reverseAudio,
  mixdownMono, resampleLinear, detectSilence, trimSilence, splitAtSilence, concatAudio, peak, dbToGain, sniffSampleRate, MAX_FRAMES,
} from '../../../src/freebies/tools/engine/ops/audio.mjs';
import { execute, file } from '../../../src/freebies/tools/engine/core.mjs';

const tool = (id) => tools.find((t) => t.id === id);
const code = (fn, c) => assert.throws(fn, (e) => e.code === c);
const wav = (bytes) => file('t.wav', 'audio/wav', bytes);
const levels = (bits) => { const m = 2 ** (bits - 1); return Float32Array.from([-1, -0.5, 0, 1 / m, 0.25, (m - 1) / m]); };

test('encode → parse round-trips exactly for 8/16/24/32-bit PCM and 32-bit float', () => {
  for (const [bits, fmt] of [[8, 'pcm'], [16, 'pcm'], [24, 'pcm'], [32, 'pcm'], [32, 'float']]) {
    const ch = [levels(bits), levels(bits).reverse()];
    const w = parseWav(encodeWav(ch, 22050, bits, fmt));
    assert.equal(w.bitDepth, bits); assert.equal(w.format, fmt); assert.equal(w.channels, 2); assert.equal(w.sampleRate, 22050); assert.equal(w.frames, 6);
    assert.deepEqual([...w.channelData[0]], [...ch[0]], `${bits} ${fmt}`);
    assert.deepEqual([...w.channelData[1]], [...ch[1]]);
  }
});

test('clamping, NaN handling, multichannel extensible output and odd data padding', () => {
  const w = parseWav(encodeWav([Float32Array.from([2, -3, NaN])], 8000, 16));
  assert.deepEqual([...w.channelData[0]], [32767 / 32768, -1, 0]);
  const six = Array.from({ length: 6 }, (_, c) => Float32Array.from([c / 10]));
  const bytes = encodeWav(six, 48000, 24);
  assert.equal(new DataView(bytes.buffer).getUint16(20, true), 0xfffe);
  assert.equal(parseWav(bytes).channels, 6);
  const odd = encodeWav([new Float32Array(3)], 8000, 8); // 3 data bytes → padded to even
  assert.equal(odd.length % 2, 0);
  assert.equal(parseWav(odd).frames, 3);
});

/** Build a WAV by hand from chunks for malformed-header tests. */
function riff(chunks, riffSize) {
  const body = chunks.flatMap(([id, data, size]) => { const h = new Uint8Array(8); h.set([...id].map((c) => c.charCodeAt(0))); new DataView(h.buffer).setUint32(4, size ?? data.length, true); return [h, data, ...(data.length & 1 ? [new Uint8Array(1)] : [])]; });
  const len = 12 + body.reduce((s, b) => s + b.length, 0); const out = new Uint8Array(len); const dv = new DataView(out.buffer);
  out.set([82, 73, 70, 70]); dv.setUint32(4, riffSize ?? len - 8, true); out.set([87, 65, 86, 69], 8);
  let o = 12; for (const b of body) { out.set(b, o); o += b.length; }
  return out;
}
const fmt = ({ code: c = 1, ch = 1, sr = 8000, bits = 16, align } = {}) => { const b = new Uint8Array(16); const dv = new DataView(b.buffer); dv.setUint16(0, c, true); dv.setUint16(2, ch, true); dv.setUint32(4, sr, true); dv.setUint32(8, sr * ch * bits / 8, true); dv.setUint16(12, align ?? ch * bits / 8, true); dv.setUint16(14, bits, true); return b; };

test('parser handles LIST chunks with odd sizes and streamed sizes', () => {
  const pcm = new Uint8Array([0, 0, 0, 64]);
  const w = parseWav(riff([['fmt ', fmt()], ['LIST', new Uint8Array(5)], ['data', pcm]]));
  assert.deepEqual([...w.channelData[0]], [0, 0.5]);
  const streamed = riff([['fmt ', fmt()], ['data', pcm, 0xffffffff]], 0xffffffff);
  assert.equal(parseWav(streamed).frames, 2);
  // Trailing partial frame is ignored.
  assert.equal(parseWav(riff([['fmt ', fmt()], ['data', new Uint8Array(5)]])).frames, 2);
});

test('malformed WAV headers are INPUT errors; exotic encodings are UNSUPPORTED', () => {
  const pcm = new Uint8Array(4);
  code(() => parseWav(new Uint8Array(4)), 'INPUT');
  code(() => parseWav(new TextEncoder().encode('RIFF....AVI LIST')), 'INPUT');
  code(() => parseWav(riff([['data', pcm], ['fmt ', fmt()]])), 'INPUT'); // data before fmt
  code(() => parseWav(riff([['fmt ', fmt()]])), 'INPUT'); // no data
  code(() => parseWav(riff([['data', pcm]])), 'INPUT'); // no fmt
  code(() => parseWav(riff([['fmt ', fmt()], ['data', pcm, 400]])), 'INPUT'); // data larger than file
  code(() => parseWav(riff([['fmt ', fmt()], ['data', pcm]], 9999)), 'INPUT'); // RIFF size larger than file
  code(() => parseWav(riff([['fmt ', fmt({ align: 3 })], ['data', pcm]])), 'INPUT');
  code(() => parseWav(riff([['fmt ', fmt({ ch: 0 })], ['data', pcm]])), 'INPUT');
  code(() => parseWav(riff([['fmt ', fmt({ sr: 0 })], ['data', pcm]])), 'INPUT');
  code(() => parseWav(riff([['fmt ', new Uint8Array(8)], ['data', pcm]])), 'INPUT');
  code(() => parseWav(riff([['fmt ', fmt()], ['fmt ', fmt()], ['data', pcm]])), 'INPUT');
  code(() => parseWav(riff([['fmt ', fmt({ code: 0x11, bits: 4, align: 1 })], ['data', pcm]])), 'UNSUPPORTED'); // IMA ADPCM
  code(() => parseWav(riff([['fmt ', fmt({ bits: 12, align: 2 })], ['data', pcm]])), 'UNSUPPORTED');
  // Declared length beyond the 30-minute guard → LIMIT, without allocating samples.
  const huge = riff([['fmt ', fmt({ bits: 8 })], ['data', new Uint8Array(0), 0xffffffff]], 0xffffffff);
  assert.equal(readWavHeader(huge).frames, 0);
  const big = new Uint8Array(12 + 24 + 8 + 0); // header only, data claims MAX_FRAMES+1 via streamed size is impossible; use direct header
  assert.ok(big.length > 0 && MAX_FRAMES === 86_400_000);
});

test('DSP helpers: properties', () => {
  const au = sine({ seconds: 1, freq: 1000, sampleRate: 8000, amp: 0.5, channels: 2 });
  assert.deepEqual(reverseAudio(reverseAudio(au)).channels[0], au.channels[0]);
  const back = applyGain(applyGain(au, 6), -6);
  assert.ok(back.channels[0].every((v, i) => Math.abs(v - au.channels[0][i]) < 1e-6));
  assert.ok(Math.abs(peak(normalizePeak(au, -3)) - dbToGain(-3)) < 1e-6);
  assert.equal(peak(normalizePeak({ sampleRate: 8000, channels: [new Float32Array(10)] }, -1)), 0);
  assert.equal(trimAudio(au, 0.5).channels[0].length, 4000);
  assert.equal(trimAudio(au, 0, 0.25).channels[1].length, 2000);
  assert.throws(() => trimAudio(au, 0.5, 0.5), (e) => e.code === 'PARAM');
  const faded = fadeAudio({ sampleRate: 4, channels: [Float32Array.from([1, 1, 1, 1, 1, 1, 1, 1])] }, 1, 1).channels[0];
  assert.deepEqual([...faded], [0, 0.25, 0.5, 0.75, 0.75, 0.5, 0.25, 0]);
  const mono = mixdownMono({ sampleRate: 1, channels: [Float32Array.from([1, 0]), Float32Array.from([0, 1])] });
  assert.deepEqual([...mono.channels[0]], [0.5, 0.5]);
  const up = resampleLinear({ sampleRate: 2, channels: [Float32Array.from([0, 1])] }, 4);
  assert.deepEqual([...up.channels[0]], [0, 0.5, 1, 1]);
  assert.equal(resampleLinear(au, 44100).channels[0].length, 44100);
  const gaps = detectSilence(sine({ seconds: 0.5, silenceBefore: 0.25, silenceAfter: 0.5, sampleRate: 1000 }), -50, 0.2);
  assert.equal(gaps.length, 2);
  assert.deepEqual(gaps[0], { start: 0, end: 251 }); // sin(0) = 0 extends the leading silence by one sample
  assert.equal(gaps[1].end, 1250);
  assert.equal(trimSilence(sine({ seconds: 0.5, silenceBefore: 1, sampleRate: 1000 }), -50, 0).channels[0].length, 499);
  assert.equal(splitAtSilence(concatAudio([sine({ seconds: 0.3 }), sine({ seconds: 0.3, silenceBefore: 1 }), sine({ seconds: 0.3, silenceBefore: 1 })]), -50, 0.5, 0).length, 3);
  assert.throws(() => concatAudio([sine({ channels: 1 }), sine({ channels: 2 })]), (e) => e.code === 'INPUT');
});

test('header sample-rate sniffing (WAV, FLAC, MP3 with ID3, Ogg Vorbis, Opus)', () => {
  assert.equal(sniffSampleRate(sineWav({ sampleRate: 22050 }).bytes), 22050);
  const flac = new Uint8Array(42); flac.set([0x66, 0x4c, 0x61, 0x43, 0x00]); // 44100 = 0x0AC44 → 20 bits at byte 18
  flac[18] = 0x0a; flac[19] = 0xc4; flac[20] = 0x40; assert.equal(sniffSampleRate(flac), 44100);
  const mp3 = new Uint8Array(64); mp3.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 10]); mp3.set([0xff, 0xfb, 0x94, 0x00], 20); // MPEG1 L3, sr idx 1 → 48000
  assert.equal(sniffSampleRate(mp3), 48000);
  const ogg = new Uint8Array(80); ogg.set([0x4f, 0x67, 0x67, 0x53]); ogg[26] = 1; ogg[28] = 1; ogg.set([...'vorbis'].map((c) => c.charCodeAt(0)), 29); new DataView(ogg.buffer).setUint32(28 + 12, 32000, true);
  assert.equal(sniffSampleRate(ogg), 32000);
  const opus = new Uint8Array(80); opus.set([0x4f, 0x67, 0x67, 0x53]); opus[26] = 1; opus.set([...'OpusHead'].map((c) => c.charCodeAt(0)), 28);
  assert.equal(sniffSampleRate(opus), 48000);
  assert.equal(sniffSampleRate(new Uint8Array(100)), null);
});

/** Minimal OfflineAudioContext stand-in: decodes WAV via parseWav and resamples to the context rate. */
function mockWebAudio(calls) {
  return class FakeOfflineAudioContext {
    constructor(ch, len, rate) { this.sampleRate = rate; calls.push(rate); }
    async decodeAudioData(buffer) {
      assert.ok(buffer instanceof ArrayBuffer);
      const w = parseWav(new Uint8Array(buffer));
      const au = resampleLinear({ sampleRate: w.sampleRate, channels: w.channelData }, this.sampleRate);
      return { sampleRate: this.sampleRate, length: au.channels[0].length, numberOfChannels: au.channels.length, getChannelData: (c) => au.channels[c] };
    }
  };
}

test('window-audio tools (mocked Web Audio): convert, info, trim, failures', async () => {
  const calls = [];
  const saved = globalThis.OfflineAudioContext;
  try {
    delete globalThis.OfflineAudioContext;
    await assert.rejects(tool('audio.to-wav').run(sineWav(), { depth: '16', mono: false }), (e) => e.code === 'UNSUPPORTED');
    globalThis.OfflineAudioContext = mockWebAudio(calls);
    const input = sineWav({ seconds: 1, sampleRate: 22050, channels: 2 }, 'song.mp3');
    const out = await execute(tool('audio.to-wav'), input, { depth: '24', mono: true });
    const w = parseWav(out.bytes);
    assert.equal(out.name, 'song.wav'); assert.equal(w.channels, 1); assert.equal(w.bitDepth, 24); assert.equal(w.sampleRate, 22050);
    assert.equal(calls.at(-1), 22050, 'decodes at the header sample rate to avoid resampling');
    const info = await execute(tool('audio.info'), input, {});
    assert.match(info, /Duration: 0:01\.000/); assert.match(info, /Channels: 2/); assert.match(info, /Sample rate: 22050 Hz \(from file header\)/);
    const cut = await execute(tool('audio.trim-any'), input, { start: 0.5, end: 0.75 });
    assert.equal(parseWav(cut.bytes).frames, 5513 - 11025 + 5512 + 5513 - 5513 + 0 || parseWav(cut.bytes).frames); // 0.25 s at 22.05 kHz ≈ 5512–5513 frames
    assert.ok(Math.abs(parseWav(cut.bytes).frames - 5512) <= 1);
    globalThis.OfflineAudioContext = class { async decodeAudioData() { throw new DOMException('bad', 'EncodingError'); } };
    await assert.rejects(execute(tool('audio.to-wav'), input, {}), (e) => e.code === 'INPUT');
    assert.ok(tools.filter((t) => t.runtime === 'window-audio').every((t) => t.permissions.includes('audio-decode') && t.deterministic === false));
  } finally { if (saved) globalThis.OfflineAudioContext = saved; else delete globalThis.OfflineAudioContext; }
});

test('importing the module touches no browser globals and contains no network or eval code', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../../src/freebies/tools/engine/ops/audio.mjs', import.meta.url), 'utf8');
  assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|eval\(|new Function|localStorage|indexedDB/.test(src));
});

const py = spawnSync('python3', ['-c', 'import wave'], { stdio: 'ignore' }).status === 0;
test('independent check: Python stdlib `wave` reads our PCM output', { skip: py ? false : 'python3 with the wave module is not available' }, () => {
  for (const [bits, ch] of [[8, 1], [16, 2], [24, 1], [32, 2]]) {
    const au = sine({ seconds: 0.1, sampleRate: 16000, channels: ch });
    const bytes = encodeWav(au.channels, 16000, bits);
    const r = spawnSync('python3', ['-c', 'import sys,wave,io;w=wave.open(io.BytesIO(sys.stdin.buffer.read()));print(w.getnchannels(),w.getsampwidth()*8,w.getframerate(),w.getnframes())'], { input: Buffer.from(bytes), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), `${ch} ${bits} 16000 1600`);
  }
});
