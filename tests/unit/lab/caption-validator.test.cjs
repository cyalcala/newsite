'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CV = require('../../../src/freebies/lab/tools/caption-validator.js');

const fixtures = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../fixtures/m5/lab-fixtures.json'), 'utf8')
);

test('caption-validator: accepts valid SRT and VTT (including MM:SS.mmm and cue settings)', () => {
  const srtRes = CV.validateCaptions(fixtures.captions.validSrt);
  assert.equal(srtRes.valid, true);
  assert.equal(srtRes.format, 'srt');
  assert.equal(srtRes.cueCount, 2);
  assert.equal(srtRes.errorCount, 0);

  const vttRes = CV.validateCaptions(fixtures.captions.validVtt);
  assert.equal(vttRes.valid, true);
  assert.equal(vttRes.format, 'vtt');
  assert.equal(vttRes.cueCount, 2);
  assert.equal(vttRes.errorCount, 0);
});

test('caption-validator: flags plain blocks without timecodes and detects invalid/overlapping/non-sequential SRT cues', () => {
  const plainRes = CV.validateCaptions(fixtures.captions.plainBlocks);
  assert.equal(plainRes.valid, false);
  assert.equal(plainRes.format, 'plain');
  assert.ok(plainRes.diagnostics.some((d) => d.code === 'missing_timecode'));

  const badRes = CV.validateCaptions(fixtures.captions.badSrt);
  assert.equal(badRes.valid, false);
  const codes = badRes.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('non_positive_duration'));
  assert.ok(codes.includes('non_sequential_index'));
  assert.ok(codes.includes('out_of_order'));
  assert.ok(codes.includes('line_too_long'));
  assert.ok(codes.includes('invalid_timecode'));
});

test('caption-validator: sample captions expose overlap + skipped index + long line and formatCaptions fixes sequence & wrapping', () => {
  const sample = CV.getSampleCaptions();
  const val = CV.validateCaptions(sample);
  assert.equal(val.valid, false);
  const codes = val.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('non_sequential_index'));
  assert.ok(codes.includes('overlapping_cue'));
  assert.ok(codes.includes('line_too_long'));

  const formatted = CV.formatCaptions(sample, { shiftMs: 0, wrapLines: true });
  assert.equal(formatted.cues.length, 2);
  assert.equal(formatted.cues[0].index, 1);
  assert.equal(formatted.cues[1].index, 2);
  assert.match(formatted.srt, /^1\n00:00:00,500 --> 00:00:03,200/);
  assert.match(formatted.srt, /\n\n2\n00:00:02,800 --> 00:00:05,500/);
  for (const cue of formatted.cues) {
    for (const line of cue.text.split('\n')) {
      assert.ok(line.length <= CV.MAX_LINE_CHARS, `expected wrapped line <= 42 chars, got ${line.length}`);
    }
  }
});

test('caption-validator: negative time shift clamps cleanly at 00:00:00,000 with explicit warning', () => {
  const formatted = CV.formatCaptions(fixtures.captions.validSrt, { shiftMs: -1500 });
  assert.equal(formatted.cues[0].startMs, 0);
  assert.equal(formatted.cues[0].endMs, 1000);
  assert.ok(formatted.warnings.some((w) => /clamped to 00:00:00,000/i.test(w)));

  const example = CV.getExampleOutput();
  assert.ok(example.formatted.srt.length > 0);
});

test('caption-validator: warns explicitly when WEBVTT header block contains --> without a separating blank line', () => {
  const vttNoBlank = 'WEBVTT\n00:01.000 --> 00:03.000\nFirst cue without blank line';
  const res = CV.validateCaptions(vttNoBlank);
  assert.equal(res.valid, false);
  const codes = res.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('vtt_missing_header_blank_line'));
});
