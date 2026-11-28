(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./common.js'));
  } else {
    root.RiverLab = root.RiverLab || {};
    root.RiverLab.CaptionValidator = factory(root.RiverLab.Common);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Common) {
  'use strict';

  var MAX_LINE_CHARS = 42;
  var MAX_LINES_PER_CUE = 2;
  var MAX_CPS = 20;
  var MIN_DURATION_MS = 500;
  var MAX_DURATION_MS = 7000;

  var TIMECODE_FULL_RE = /^(\d{2,}):(\d{2}):(\d{2})[,.](\d{3})$/;
  var TIMECODE_SHORT_RE = /^(\d{2}):(\d{2})[,.](\d{3})$/;

  function parseTimecode(raw) {
    if (typeof raw !== 'string') {
      return { ok: false, ms: null, reason: 'Timecode is not a string.' };
    }
    var token = raw.trim();
    var mFull = TIMECODE_FULL_RE.exec(token);
    if (mFull) {
      var h = Number(mFull[1]);
      var m = Number(mFull[2]);
      var s = Number(mFull[3]);
      var ms = Number(mFull[4]);
      if (m >= 60 || s >= 60 || ms >= 1000) {
        return { ok: false, ms: null, reason: 'Out-of-range timecode "' + token + '" (MM < 60, SS < 60, mmm < 1000).' };
      }
      return { ok: true, ms: ((h * 3600) + (m * 60) + s) * 1000 + ms, reason: null };
    }
    var mShort = TIMECODE_SHORT_RE.exec(token);
    if (mShort) {
      var sm = Number(mShort[1]);
      var ss = Number(mShort[2]);
      var sms = Number(mShort[3]);
      if (sm >= 60 || ss >= 60 || sms >= 1000) {
        return { ok: false, ms: null, reason: 'Out-of-range timecode "' + token + '" (MM < 60, SS < 60, mmm < 1000).' };
      }
      return { ok: true, ms: (sm * 60 + ss) * 1000 + sms, reason: null };
    }
    return { ok: false, ms: null, reason: 'Invalid timecode syntax "' + token + '". Expected HH:MM:SS,mmm or MM:SS.mmm.' };
  }

  function pad(n, width) {
    var str = String(Math.max(0, Math.floor(n)));
    while (str.length < width) str = '0' + str;
    return str;
  }

  function formatSrtTimestamp(msInput) {
    var total = Math.max(0, Math.round(Number.isFinite(msInput) ? msInput : 0));
    var ms = total % 1000;
    var totalSec = Math.floor(total / 1000);
    var sec = totalSec % 60;
    var totalMin = Math.floor(totalSec / 60);
    var min = totalMin % 60;
    var hr = Math.floor(totalMin / 60);
    return pad(hr, 2) + ':' + pad(min, 2) + ':' + pad(sec, 2) + ',' + pad(ms, 3);
  }

  function splitIntoBlocks(rawText) {
    var normalized = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    if (!normalized) return { format: 'empty', blocks: [], headerHasTiming: false };

    var isVtt = /^WEBVTT(?:\s|$)/i.test(normalized);
    var rawBlocks = normalized.split(/\n{2,}/);
    var blocks = [];
    var headerHasTiming = false;

    for (var i = 0; i < rawBlocks.length; i++) {
      var block = rawBlocks[i].trim();
      if (!block) continue;
      if (i === 0 && isVtt) {
        if (block.indexOf('-->') !== -1) {
          headerHasTiming = true;
        }
        continue;
      }
      if (isVtt && /^(?:NOTE|STYLE|REGION)(?:\s|$)/i.test(block)) continue;
      blocks.push(block);
    }

    var format = isVtt ? 'vtt' : 'plain';
    if (!isVtt) {
      for (var j = 0; j < blocks.length; j++) {
        if (blocks[j].indexOf('-->') !== -1) {
          format = 'srt';
          break;
        }
      }
    }

    return { format: format, blocks: blocks, headerHasTiming: headerHasTiming };
  }

  function parseCaptions(rawText) {
    var split = splitIntoBlocks(rawText);
    var cues = [];
    var diagnostics = [];

    if (split.headerHasTiming) {
      diagnostics.push({
        cue: 0,
        severity: 'warning',
        code: 'vtt_missing_header_blank_line',
        message: 'WEBVTT header block contains "-->" without a separating blank line; insert a blank line after WEBVTT.'
      });
    }

    if (split.blocks.length === 0) {
      diagnostics.push({
        cue: 0,
        severity: 'error',
        code: 'empty_input',
        message: 'Caption input is empty.'
      });
      return { format: split.format, cues: cues, diagnostics: diagnostics };
    }

    for (var i = 0; i < split.blocks.length; i++) {
      var lines = split.blocks[i].split('\n');
      var arrowIdx = -1;
      for (var l = 0; l < lines.length; l++) {
        if (lines[l].indexOf('-->') !== -1) {
          arrowIdx = l;
          break;
        }
      }

      var expectedIndex = i + 1;
      if (arrowIdx === -1) {
        var plainText = lines.join('\n').trim();
        cues.push({
          position: expectedIndex,
          rawIndex: null,
          startMs: null,
          endMs: null,
          text: plainText,
          hasValidTiming: false
        });
        diagnostics.push({
          cue: expectedIndex,
          severity: 'error',
          code: 'missing_timecode',
          message: 'Block #' + expectedIndex + ' has no timecode line ("HH:MM:SS,mmm --> HH:MM:SS,mmm").'
        });
        continue;
      }

      var rawIndex = null;
      if (arrowIdx > 0) {
        var headerLine = lines[0].trim();
        if (/^\d+$/.test(headerLine)) {
          rawIndex = Number(headerLine);
          if (rawIndex !== expectedIndex) {
            diagnostics.push({
              cue: expectedIndex,
              severity: 'error',
              code: 'non_sequential_index',
              message: 'Expected cue index ' + expectedIndex + ', found ' + rawIndex + '.'
            });
          }
        } else if (split.format === 'srt') {
          diagnostics.push({
            cue: expectedIndex,
            severity: 'error',
            code: 'invalid_index',
            message: 'Cue #' + expectedIndex + ' has non-numeric index "' + headerLine + '".'
          });
        }
      } else if (split.format === 'srt') {
        diagnostics.push({
          cue: expectedIndex,
          severity: 'warning',
          code: 'missing_index',
          message: 'Cue #' + expectedIndex + ' is missing a sequential cue number.'
        });
      }

      var timingLine = lines[arrowIdx].trim();
      var arrowParts = timingLine.split('-->');
      if (arrowParts.length !== 2) {
        diagnostics.push({
          cue: expectedIndex,
          severity: 'error',
          code: 'malformed_timing_line',
          message: 'Cue #' + expectedIndex + ' has malformed timecode separator "' + timingLine + '".'
        });
        cues.push({
          position: expectedIndex,
          rawIndex: rawIndex,
          startMs: null,
          endMs: null,
          text: lines.slice(arrowIdx + 1).join('\n').trim(),
          hasValidTiming: false
        });
        continue;
      }

      var startToken = arrowParts[0].trim();
      var endTokens = arrowParts[1].trim().split(/\s+/);
      var endToken = endTokens[0] || '';

      var parsedStart = parseTimecode(startToken);
      var parsedEnd = parseTimecode(endToken);

      if (!parsedStart.ok) {
        diagnostics.push({
          cue: expectedIndex,
          severity: 'error',
          code: 'invalid_timecode',
          message: 'Cue #' + expectedIndex + ' start: ' + parsedStart.reason
        });
      }
      if (!parsedEnd.ok) {
        diagnostics.push({
          cue: expectedIndex,
          severity: 'error',
          code: 'invalid_timecode',
          message: 'Cue #' + expectedIndex + ' end: ' + parsedEnd.reason
        });
      }

      if (split.format === 'srt' && (startToken.indexOf('.') !== -1 || endToken.indexOf('.') !== -1)) {
        diagnostics.push({
          cue: expectedIndex,
          severity: 'warning',
          code: 'vtt_dot_in_srt',
          message: 'Cue #' + expectedIndex + ' uses "." instead of "," in SRT milliseconds.'
        });
      }

      var cueText = lines.slice(arrowIdx + 1).join('\n').trim();
      var hasValidTiming = parsedStart.ok && parsedEnd.ok;

      cues.push({
        position: expectedIndex,
        rawIndex: rawIndex,
        startMs: parsedStart.ms,
        endMs: parsedEnd.ms,
        text: cueText,
        hasValidTiming: hasValidTiming
      });
    }

    return { format: split.format, cues: cues, diagnostics: diagnostics };
  }

  function validateCaptions(rawText) {
    var parsed = parseCaptions(rawText);
    var diagnostics = parsed.diagnostics.slice();
    var cues = parsed.cues;
    var prevValid = null;
    var totalDurationMs = 0;

    for (var i = 0; i < cues.length; i++) {
      var cue = cues[i];
      var cueNum = cue.position;

      if (!cue.text) {
        diagnostics.push({
          cue: cueNum,
          severity: 'warning',
          code: 'empty_text',
          message: 'Cue #' + cueNum + ' has empty caption text.'
        });
      } else {
        var textLines = cue.text.split('\n');
        if (textLines.length > MAX_LINES_PER_CUE) {
          diagnostics.push({
            cue: cueNum,
            severity: 'warning',
            code: 'too_many_lines',
            message: 'Cue #' + cueNum + ' has ' + textLines.length + ' lines (recommended max ' + MAX_LINES_PER_CUE + ').'
          });
        }
        for (var li = 0; li < textLines.length; li++) {
          if (textLines[li].length > MAX_LINE_CHARS) {
            diagnostics.push({
              cue: cueNum,
              severity: 'warning',
              code: 'line_too_long',
              message: 'Cue #' + cueNum + ' line ' + (li + 1) + ' is ' + textLines[li].length + ' chars (recommended <= ' + MAX_LINE_CHARS + ').'
            });
          }
        }
      }

      if (!cue.hasValidTiming) continue;

      var durationMs = cue.endMs - cue.startMs;
      if (durationMs <= 0) {
        diagnostics.push({
          cue: cueNum,
          severity: 'error',
          code: 'non_positive_duration',
          message: 'Cue #' + cueNum + ' end time (' + formatSrtTimestamp(cue.endMs) + ') must be after start time (' + formatSrtTimestamp(cue.startMs) + ').'
        });
      } else {
        totalDurationMs = Math.max(totalDurationMs, cue.endMs);
        if (durationMs < MIN_DURATION_MS) {
          diagnostics.push({
            cue: cueNum,
            severity: 'warning',
            code: 'short_duration',
            message: 'Cue #' + cueNum + ' duration is ' + durationMs + 'ms (< ' + MIN_DURATION_MS + 'ms minimum recommended).'
          });
        } else if (durationMs > MAX_DURATION_MS) {
          diagnostics.push({
            cue: cueNum,
            severity: 'warning',
            code: 'long_duration',
            message: 'Cue #' + cueNum + ' duration is ' + durationMs + 'ms (> ' + MAX_DURATION_MS + 'ms max recommended).'
          });
        }

        var charCount = cue.text.replace(/\s+/g, ' ').trim().length;
        var cps = charCount / (durationMs / 1000);
        if (cps > MAX_CPS) {
          diagnostics.push({
            cue: cueNum,
            severity: 'warning',
            code: 'high_reading_speed',
            message: 'Cue #' + cueNum + ' reading speed is ' + cps.toFixed(1) + ' CPS (> ' + MAX_CPS + ' CPS recommended).'
          });
        }
      }

      if (prevValid) {
        if (cue.startMs < prevValid.startMs) {
          diagnostics.push({
            cue: cueNum,
            severity: 'error',
            code: 'out_of_order',
            message: 'Cue #' + cueNum + ' starts at ' + formatSrtTimestamp(cue.startMs) + ' before previous cue start (' + formatSrtTimestamp(prevValid.startMs) + ').'
          });
        } else if (cue.startMs < prevValid.endMs) {
          diagnostics.push({
            cue: cueNum,
            severity: 'error',
            code: 'overlapping_cue',
            message: 'Cue #' + cueNum + ' starts at ' + formatSrtTimestamp(cue.startMs) + ', overlapping cue #' + prevValid.position + ' ending at ' + formatSrtTimestamp(prevValid.endMs) + '.'
          });
        }
      }
      prevValid = cue;
    }

    var errorCount = 0;
    var warningCount = 0;
    for (var d = 0; d < diagnostics.length; d++) {
      if (diagnostics[d].severity === 'error') errorCount += 1;
      else warningCount += 1;
    }

    return {
      valid: errorCount === 0,
      format: parsed.format,
      cueCount: cues.length,
      errorCount: errorCount,
      warningCount: warningCount,
      totalDurationMs: totalDurationMs,
      cues: cues,
      diagnostics: diagnostics
    };
  }

  function wrapCaptionText(text, maxChars) {
    var limit = typeof maxChars === 'number' && maxChars > 10 ? maxChars : MAX_LINE_CHARS;
    var flat = String(text || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
    if (!flat) return '';
    var words = flat.split(' ');
    var lines = [];
    var current = '';
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= limit) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.join('\n');
  }

  function formatCaptions(rawText, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var shiftMs = Number.isFinite(Number(opts.shiftMs)) ? Math.round(Number(opts.shiftMs)) : 0;
    var wrapLines = opts.wrapLines === true;
    var maxLineLength = typeof opts.maxLineLength === 'number' && opts.maxLineLength > 10 ? opts.maxLineLength : MAX_LINE_CHARS;

    var parsed = parseCaptions(rawText);
    var warnings = [];
    var formattedCues = [];
    var cursorMs = 0;

    for (var i = 0; i < parsed.cues.length; i++) {
      var cue = parsed.cues[i];
      var num = i + 1;
      var text = wrapLines ? wrapCaptionText(cue.text, maxLineLength) : cue.text;
      var startMs;
      var endMs;

      if (cue.hasValidTiming) {
        var rawStart = cue.startMs + shiftMs;
        var rawEnd = cue.endMs + shiftMs;
        if (rawStart < 0 || rawEnd < 0) {
          warnings.push('Cue #' + num + ' shifted below 0ms and was clamped to 00:00:00,000.');
        }
        startMs = Math.max(0, rawStart);
        endMs = Math.max(0, rawEnd);
        if (endMs <= startMs) {
          endMs = startMs + MIN_DURATION_MS;
          warnings.push('Cue #' + num + ' had non-positive duration after shifting/clamping and was extended to ' + MIN_DURATION_MS + 'ms.');
        }
        cursorMs = Math.max(cursorMs, endMs);
      } else {
        var estimatedMs = Math.max(1500, Math.min(MAX_DURATION_MS, Math.round((text.length / 15) * 1000)));
        startMs = Math.max(0, cursorMs + shiftMs);
        endMs = startMs + estimatedMs;
        cursorMs = endMs - shiftMs;
        warnings.push('Cue #' + num + ' had no valid timing; assigned draft timing ' + formatSrtTimestamp(startMs) + ' --> ' + formatSrtTimestamp(endMs) + '.');
      }

      formattedCues.push({
        index: num,
        startMs: startMs,
        endMs: endMs,
        text: text || '(caption text)'
      });
    }

    var srtBlocks = [];
    for (var c = 0; c < formattedCues.length; c++) {
      var item = formattedCues[c];
      srtBlocks.push(
        item.index + '\n' +
        formatSrtTimestamp(item.startMs) + ' --> ' + formatSrtTimestamp(item.endMs) + '\n' +
        item.text
      );
    }
    var srtText = srtBlocks.join('\n\n') + (srtBlocks.length > 0 ? '\n' : '');
    var postValidation = srtText.trim() ? validateCaptions(srtText) : null;

    return {
      srt: srtText,
      cues: formattedCues,
      warnings: warnings,
      validation: postValidation
    };
  }

  function getSampleCaptions() {
    return [
      '1',
      '00:00:00,500 --> 00:00:03,200',
      'Welcome to this quick walkthrough on planning accessible mobile captions for short videos.',
      '',
      '3',
      '00:00:02,800 --> 00:00:05,500',
      'Notice how this cue starts before the first one ends and skips index two.'
    ].join('\n');
  }

  function getExampleOutput() {
    var sample = getSampleCaptions();
    return {
      validation: validateCaptions(sample),
      formatted: formatCaptions(sample, { shiftMs: 0, wrapLines: true })
    };
  }

  return {
    MAX_LINE_CHARS: MAX_LINE_CHARS,
    MAX_LINES_PER_CUE: MAX_LINES_PER_CUE,
    MAX_CPS: MAX_CPS,
    MIN_DURATION_MS: MIN_DURATION_MS,
    MAX_DURATION_MS: MAX_DURATION_MS,
    parseTimecode: parseTimecode,
    formatSrtTimestamp: formatSrtTimestamp,
    parseCaptions: parseCaptions,
    validateCaptions: validateCaptions,
    wrapCaptionText: wrapCaptionText,
    formatCaptions: formatCaptions,
    getSampleCaptions: getSampleCaptions,
    getExampleOutput: getExampleOutput
  };
}));
