(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./common.js'));
  } else {
    root.RiverLab = root.RiverLab || {};
    root.RiverLab.ShotList = factory(root.RiverLab.Common);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Common) {
  'use strict';

  var ASPECT_RATIOS = ['16:9', '9:16', '1:1', '4:5', '21:9'];
  var SHOT_TYPES = [
    'Establishing Wide',
    'Medium Shot',
    'Close-Up',
    'Extreme Close-Up',
    'Over-the-Shoulder',
    'Tracking Follow',
    'Top-Down / Flat Lay',
    'Low-Angle Hero'
  ];
  var CAMERA_MOVEMENTS = [
    'Static Tripod',
    'Slow Push-In',
    'Pull-Back Reveal',
    'Lateral Dolly / Pan',
    'Handheld Natural',
    'Orbit / Arc',
    'Tilt Up'
  ];
  var LIGHTING_PRESETS = [
    'Golden Hour Natural',
    'Soft Overcast Daylight',
    'Warm Practical Interior',
    'High-Contrast Chiaroscuro',
    'Cool Twilight Blue',
    'Clean Studio Softbox'
  ];

  var DEFAULT_DURATION_SECONDS = 4;

  function makeShotId(indexHint) {
    var num = typeof indexHint === 'number' && indexHint > 0 ? indexHint : 1;
    return 'shot-' + num + '-' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeAspectRatio(ratio, fallback) {
    var fb = ASPECT_RATIOS.indexOf(fallback) !== -1 ? fallback : '16:9';
    if (typeof ratio !== 'string') return fb;
    var trimmed = ratio.trim();
    return ASPECT_RATIOS.indexOf(trimmed) !== -1 ? trimmed : fb;
  }

  function normalizeDuration(value) {
    var num = Number(value);
    if (!Number.isFinite(num) || num <= 0) {
      return { seconds: DEFAULT_DURATION_SECONDS, adjusted: value !== undefined && value !== null && value !== '' };
    }
    if (num < 0.5) {
      return { seconds: 0.5, adjusted: true };
    }
    if (num > 300) {
      return { seconds: 300, adjusted: true };
    }
    return { seconds: Math.round(num * 10) / 10, adjusted: false };
  }

  function createShot(overrides, indexHint) {
    var src = overrides && typeof overrides === 'object' ? overrides : {};
    var durationInfo = normalizeDuration(src.durationSeconds);
    return {
      id: typeof src.id === 'string' && src.id.trim() ? src.id.trim() : makeShotId(indexHint),
      title: typeof src.title === 'string' ? src.title.trim() : '',
      shotType: typeof src.shotType === 'string' && src.shotType.trim() ? src.shotType.trim() : SHOT_TYPES[0],
      cameraMovement: typeof src.cameraMovement === 'string' && src.cameraMovement.trim() ? src.cameraMovement.trim() : CAMERA_MOVEMENTS[0],
      lighting: typeof src.lighting === 'string' && src.lighting.trim() ? src.lighting.trim() : LIGHTING_PRESETS[0],
      lensStyle: typeof src.lensStyle === 'string' ? src.lensStyle.trim() : '35mm natural film look',
      subjectAction: typeof src.subjectAction === 'string' ? src.subjectAction.trim() : '',
      negativeConstraints: typeof src.negativeConstraints === 'string' ? src.negativeConstraints.trim() : '',
      aspectRatio: normalizeAspectRatio(src.aspectRatio, '16:9'),
      durationSeconds: durationInfo.seconds
    };
  }

  function findShotIndex(shots, indexOrId) {
    if (!Array.isArray(shots)) return -1;
    if (typeof indexOrId === 'number' && Number.isInteger(indexOrId)) {
      return indexOrId >= 0 && indexOrId < shots.length ? indexOrId : -1;
    }
    if (typeof indexOrId === 'string') {
      for (var i = 0; i < shots.length; i++) {
        if (shots[i] && shots[i].id === indexOrId) return i;
      }
    }
    return -1;
  }

  function addShot(shots, overrides) {
    var list = Array.isArray(shots) ? shots.slice() : [];
    list.push(createShot(overrides, list.length + 1));
    return list;
  }

  function removeShot(shots, indexOrId) {
    if (!Array.isArray(shots)) return [];
    var idx = findShotIndex(shots, indexOrId);
    if (idx === -1) return shots.slice();
    return shots.slice(0, idx).concat(shots.slice(idx + 1));
  }

  function moveShot(shots, fromIndex, toIndex) {
    if (!Array.isArray(shots)) return [];
    if (
      !Number.isInteger(fromIndex) ||
      !Number.isInteger(toIndex) ||
      fromIndex < 0 ||
      fromIndex >= shots.length ||
      toIndex < 0 ||
      toIndex >= shots.length ||
      fromIndex === toIndex
    ) {
      return shots.slice();
    }
    var next = shots.slice();
    var moved = next.splice(fromIndex, 1)[0];
    next.splice(toIndex, 0, moved);
    return next;
  }

  function reorderShot(shots, indexOrId, delta) {
    if (!Array.isArray(shots) || !Number.isInteger(delta)) return Array.isArray(shots) ? shots.slice() : [];
    var fromIdx = findShotIndex(shots, indexOrId);
    if (fromIdx === -1) return shots.slice();
    var toIdx = Math.max(0, Math.min(shots.length - 1, fromIdx + delta));
    return moveShot(shots, fromIdx, toIdx);
  }

  function duplicateShot(shots, indexOrId) {
    if (!Array.isArray(shots)) return [];
    var idx = findShotIndex(shots, indexOrId);
    if (idx === -1) return shots.slice();
    var source = shots[idx];
    var copyTitle = source.title ? source.title + ' (copy)' : '';
    var copy = createShot(
      {
        title: copyTitle,
        shotType: source.shotType,
        cameraMovement: source.cameraMovement,
        lighting: source.lighting,
        lensStyle: source.lensStyle,
        subjectAction: source.subjectAction,
        negativeConstraints: source.negativeConstraints,
        aspectRatio: source.aspectRatio,
        durationSeconds: source.durationSeconds
      },
      shots.length + 1
    );
    var next = shots.slice();
    next.splice(idx + 1, 0, copy);
    return next;
  }

  function updateShot(shots, indexOrId, patch) {
    if (!Array.isArray(shots)) return [];
    var idx = findShotIndex(shots, indexOrId);
    if (idx === -1) return shots.slice();
    var current = shots[idx] || {};
    var merged = {};
    var keys = Object.keys(current);
    for (var i = 0; i < keys.length; i++) {
      if (!Common.isDangerousKey(keys[i])) merged[keys[i]] = current[keys[i]];
    }
    if (patch && typeof patch === 'object') {
      var pKeys = Object.keys(patch);
      for (var j = 0; j < pKeys.length; j++) {
        if (!Common.isDangerousKey(pKeys[j]) && Common.hasOwn(patch, pKeys[j])) {
          merged[pKeys[j]] = patch[pKeys[j]];
        }
      }
    }
    var next = shots.slice();
    next[idx] = createShot(merged, idx + 1);
    return next;
  }

  function compileShotPrompt(shot, index, globalStyle, defaultAspectRatio) {
    var normalized = createShot(
      {
        id: shot && shot.id,
        title: shot && shot.title,
        shotType: shot && shot.shotType,
        cameraMovement: shot && shot.cameraMovement,
        lighting: shot && shot.lighting,
        lensStyle: shot && shot.lensStyle,
        subjectAction: shot && shot.subjectAction,
        negativeConstraints: shot && shot.negativeConstraints,
        aspectRatio: (shot && shot.aspectRatio) || defaultAspectRatio,
        durationSeconds: shot && shot.durationSeconds
      },
      index + 1
    );

    var subject = normalized.subjectAction || 'Subject and primary action to be specified';
    var styleParts = [];
    if (normalized.lensStyle) styleParts.push(normalized.lensStyle);
    if (globalStyle && typeof globalStyle === 'string' && globalStyle.trim()) {
      styleParts.push(globalStyle.trim());
    }
    var styleText = styleParts.join(', ');

    var imageSegments = [
      normalized.shotType + ' framing',
      subject,
      normalized.lighting + ' lighting'
    ];
    if (styleText) imageSegments.push(styleText);
    imageSegments.push('Aspect ratio ' + normalized.aspectRatio);
    var imagePrompt = imageSegments.join('. ') + '.';
    if (normalized.negativeConstraints) {
      imagePrompt += ' Avoid: ' + normalized.negativeConstraints + '.';
    }

    var videoSegments = [
      normalized.shotType + ' with ' + normalized.cameraMovement,
      subject,
      normalized.lighting + ' lighting'
    ];
    if (styleText) videoSegments.push(styleText);
    videoSegments.push('Aspect ratio ' + normalized.aspectRatio);
    var videoPrompt = '[' + normalized.durationSeconds + 's] ' + videoSegments.join('. ') + '.';
    if (normalized.negativeConstraints) {
      videoPrompt += ' Negative constraints: ' + normalized.negativeConstraints + '.';
    }

    return {
      shotNumber: index + 1,
      id: normalized.id,
      title: normalized.title || 'Shot ' + (index + 1),
      shotType: normalized.shotType,
      cameraMovement: normalized.cameraMovement,
      lighting: normalized.lighting,
      lensStyle: normalized.lensStyle,
      subjectAction: normalized.subjectAction,
      negativeConstraints: normalized.negativeConstraints,
      aspectRatio: normalized.aspectRatio,
      durationSeconds: normalized.durationSeconds,
      imagePrompt: imagePrompt,
      videoPrompt: videoPrompt
    };
  }

  function compileShotList(input) {
    var isArr = Array.isArray(input);
    var raw = isArr ? { shots: input } : (input && typeof input === 'object' ? input : {});
    var projectTitle = typeof raw.projectTitle === 'string' && raw.projectTitle.trim()
      ? raw.projectTitle.trim()
      : 'Untitled Shot List';
    var globalStyle = typeof raw.globalStyle === 'string' ? raw.globalStyle.trim() : '';
    var defaultAspectRatio = normalizeAspectRatio(raw.defaultAspectRatio, '16:9');
    var rawShots = Array.isArray(raw.shots) ? raw.shots : [];

    var compiledShots = [];
    var totalDuration = 0;
    for (var i = 0; i < rawShots.length; i++) {
      var compiled = compileShotPrompt(rawShots[i], i, globalStyle, defaultAspectRatio);
      compiledShots.push(compiled);
      totalDuration += compiled.durationSeconds;
    }
    totalDuration = Math.round(totalDuration * 10) / 10;

    var plainLines = [
      projectTitle.toUpperCase(),
      'Total Shots: ' + compiledShots.length + ' | Total Runtime: ' + totalDuration + 's' + (globalStyle ? ' | Global Style: ' + globalStyle : '')
    ];

    var mdLines = [
      '# ' + projectTitle,
      '',
      '- **Total Shots:** ' + compiledShots.length,
      '- **Total Runtime:** ' + totalDuration + 's',
      '- **Default Aspect Ratio:** `' + defaultAspectRatio + '`'
    ];
    if (globalStyle) {
      mdLines.push('- **Global Look / Style:** ' + globalStyle);
    }

    if (compiledShots.length > 0) {
      mdLines.push('', '| # | Title | Shot / Movement | Lighting | Ratio | Duration |');
      mdLines.push('|---|---|---|---|---|---|');
      for (var s = 0; s < compiledShots.length; s++) {
        var c = compiledShots[s];
        mdLines.push(
          '| ' + c.shotNumber +
          ' | ' + c.title.replace(/\|/g, '\\|') +
          ' | ' + (c.shotType + ' / ' + c.cameraMovement).replace(/\|/g, '\\|') +
          ' | ' + c.lighting.replace(/\|/g, '\\|') +
          ' | ' + c.aspectRatio +
          ' | ' + c.durationSeconds + 's |'
        );

        plainLines.push(
          '',
          'SHOT ' + c.shotNumber + ': ' + c.title + ' (' + c.durationSeconds + 's, ' + c.aspectRatio + ')',
          '  Image Prompt: ' + c.imagePrompt,
          '  Video Prompt: ' + c.videoPrompt
        );
      }

      mdLines.push('', '## Per-Shot Prompts');
      for (var p = 0; p < compiledShots.length; p++) {
        var sp = compiledShots[p];
        mdLines.push(
          '',
          '### Shot ' + sp.shotNumber + ': ' + sp.title + ' (' + sp.durationSeconds + 's · ' + sp.aspectRatio + ')',
          '- **Image Prompt:** ' + sp.imagePrompt,
          '- **Video Prompt:** ' + sp.videoPrompt
        );
      }
    }

    var jsonObj = {
      schema_version: '1.0.0',
      tool: 'shot-list',
      project_title: projectTitle,
      global_style: globalStyle,
      default_aspect_ratio: defaultAspectRatio,
      total_shots: compiledShots.length,
      total_duration_seconds: totalDuration,
      shots: compiledShots
    };

    return {
      projectTitle: projectTitle,
      globalStyle: globalStyle,
      defaultAspectRatio: defaultAspectRatio,
      totalShots: compiledShots.length,
      totalDurationSeconds: totalDuration,
      shots: compiledShots,
      plainText: plainLines.join('\n'),
      markdown: mdLines.join('\n'),
      json: jsonObj,
      jsonString: JSON.stringify(jsonObj, null, 2)
    };
  }

  function getSampleShotList() {
    return {
      projectTitle: 'Morning Pour — Neighborhood Roaster Short',
      globalStyle: '35mm Kodak Portra warmth, tactile documentary realism, shallow depth of field',
      defaultAspectRatio: '9:16',
      shots: [
        createShot({
          id: 'shot-sample-1',
          title: 'Roastery Dawn Exterior',
          shotType: 'Establishing Wide',
          cameraMovement: 'Slow Push-In',
          lighting: 'Golden Hour Natural',
          lensStyle: '28mm anamorphic clean',
          subjectAction: 'Sunlight hits steam rising from a small corner coffee bar as shutters roll open',
          negativeConstraints: 'text overlays, watermarks, oversaturated neon, warped signage',
          aspectRatio: '9:16',
          durationSeconds: 3.5
        }, 1),
        createShot({
          id: 'shot-sample-2',
          title: 'Pour-Over Bloom',
          shotType: 'Close-Up',
          cameraMovement: 'Static Tripod',
          lighting: 'Warm Practical Interior',
          lensStyle: '50mm macro f/2.0',
          subjectAction: 'Hot water spirals slowly from a gooseneck kettle over freshly ground coffee blooming in a ceramic dripper',
          negativeConstraints: 'blurry hands, extra fingers, plastic glare, flickering exposure',
          aspectRatio: '9:16',
          durationSeconds: 4.5
        }, 2),
        createShot({
          id: 'shot-sample-3',
          title: 'First Cup Hand-Off',
          shotType: 'Medium Shot',
          cameraMovement: 'Pull-Back Reveal',
          lighting: 'Soft Overcast Daylight',
          lensStyle: '35mm prime natural skin tones',
          subjectAction: 'Barista slides a warm stoneware mug across a timber counter to a smiling customer',
          negativeConstraints: 'distorted faces, text labels on cup, artificial HDR halo',
          aspectRatio: '9:16',
          durationSeconds: 4
        }, 3)
      ]
    };
  }

  function getExampleOutput() {
    return compileShotList(getSampleShotList());
  }

  return {
    ASPECT_RATIOS: ASPECT_RATIOS,
    SHOT_TYPES: SHOT_TYPES,
    CAMERA_MOVEMENTS: CAMERA_MOVEMENTS,
    LIGHTING_PRESETS: LIGHTING_PRESETS,
    createShot: createShot,
    addShot: addShot,
    removeShot: removeShot,
    moveShot: moveShot,
    reorderShot: reorderShot,
    duplicateShot: duplicateShot,
    updateShot: updateShot,
    compileShotPrompt: compileShotPrompt,
    compileShotList: compileShotList,
    getSampleShotList: getSampleShotList,
    getExampleOutput: getExampleOutput
  };
}));
