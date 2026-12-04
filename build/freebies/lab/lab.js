(function (global) {
  'use strict';

  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  var Lab = global.RiverLab || {};
  var Common = Lab.Common;

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        var val = attrs[key];
        if (val === undefined || val === null || val === false) continue;
        if (key === 'className') {
          node.className = String(val);
        } else if (key === 'textContent') {
          node.textContent = String(val);
        } else if (key === 'value') {
          node.value = String(val);
        } else if (key === 'checked') {
          node.checked = Boolean(val);
        } else if (key === 'disabled') {
          node.disabled = Boolean(val);
        } else {
          node.setAttribute(key, val === true ? '' : String(val));
        }
      }
    }
    if (Array.isArray(children)) {
      for (var c = 0; c < children.length; c++) {
        var child = children[c];
        if (child === null || child === undefined || child === false) continue;
        if (typeof child === 'string' || typeof child === 'number') {
          node.appendChild(document.createTextNode(String(child)));
        } else {
          node.appendChild(child);
        }
      }
    }
    return node;
  }

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function announce(statusEl, message) {
    if (!statusEl) return;
    statusEl.textContent = message;
  }

  function copyText(text, label, statusEl) {
    var content = String(text || '');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(content).then(function () {
        announce(statusEl, 'Copied ' + label + ' to clipboard.');
      }).catch(function () {
        fallbackCopy(content, label, statusEl);
      });
      return;
    }
    fallbackCopy(content, label, statusEl);
  }

  function fallbackCopy(content, label, statusEl) {
    try {
      var ta = document.createElement('textarea');
      ta.value = content;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) {
        announce(statusEl, 'Copied ' + label + ' to clipboard.');
      } else {
        announce(statusEl, 'Could not copy automatically; please select the output text and copy manually.');
      }
    } catch (_) {
      announce(statusEl, 'Clipboard access is unavailable in this browser context.');
    }
  }

  function downloadFile(filename, content, mimeType, statusEl) {
    var safeName = Common ? Common.sanitizeFilename(filename, 'export.txt') : filename;
    var blob = new Blob([String(content || '')], { type: mimeType || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    announce(statusEl, 'Downloaded ' + safeName + '.');
  }

  function initPromptBuilder(root) {
    var PB = Lab.PromptBuilder;
    if (!PB) return;

    var statusEl = root.querySelector('[data-lab-status]');
    var roleEl = root.querySelector('#l1-role');
    var contextEl = root.querySelector('#l1-context');
    var taskEl = root.querySelector('#l1-task');
    var constraintsEl = root.querySelector('#l1-constraints');
    var formatEl = root.querySelector('#l1-format');
    var schemaEl = root.querySelector('#l1-schema');
    var varInputsEl = root.querySelector('[data-lab-el="l1-var-inputs"]');
    var varStatusEl = root.querySelector('[data-lab-el="l1-var-status"]');
    var outputEl = root.querySelector('[data-lab-el="l1-output"]');
    var tabs = root.querySelectorAll('[data-lab-tab]');

    var activeTab = 'markdown';
    var varValues = {};
    var lastVarSignature = '';
    var lastCompiled = null;

    function syncVarInputs(varNames) {
      var sig = varNames.join('|');
      if (sig === lastVarSignature) return;
      lastVarSignature = sig;
      clearNode(varInputsEl);

      if (varNames.length === 0) {
        varInputsEl.appendChild(
          el('p', { className: 'lab-help', textContent: 'Add {{variable_name}} placeholders in any field above to populate variable inputs here.' })
        );
        return;
      }

      var grid = el('div', { className: 'lab-var-grid' });
      for (var i = 0; i < varNames.length; i++) {
        var name = varNames[i];
        var inputId = 'l1-var-' + name.replace(/[^a-zA-Z0-9_-]/g, '_');
        var field = el('div', { className: 'lab-field' }, [
          el('label', { className: 'lab-label', for: inputId, textContent: '{{' + name + '}}' }),
          el('input', {
            className: 'lab-input',
            id: inputId,
            type: 'text',
            'data-var-name': name,
            value: Object.prototype.hasOwnProperty.call(varValues, name) ? varValues[name] : '',
            placeholder: 'Value for ' + name
          })
        ]);
        grid.appendChild(field);
      }
      varInputsEl.appendChild(grid);
    }

    function renderVarBadges(compiled) {
      clearNode(varStatusEl);
      var defined = compiled.variables.defined;
      if (defined.length === 0) {
        varStatusEl.appendChild(el('span', { className: 'lab-badge', textContent: 'No {{variables}} detected' }));
        return;
      }
      for (var r = 0; r < compiled.variables.resolved.length; r++) {
        varStatusEl.appendChild(
          el('span', { className: 'lab-badge lab-badge-free', textContent: 'Resolved: {{' + compiled.variables.resolved[r] + '}}' })
        );
      }
      for (var u = 0; u < compiled.variables.unresolved.length; u++) {
        varStatusEl.appendChild(
          el('span', { className: 'lab-badge lab-badge-limited', textContent: 'Unresolved: {{' + compiled.variables.unresolved[u] + '}}' })
        );
      }
    }

    function updateOutput() {
      var spec = {
        role: roleEl.value,
        context: contextEl.value,
        task: taskEl.value,
        constraints: constraintsEl.value,
        outputFormat: formatEl.value,
        outputSchema: schemaEl.value,
        variables: varValues
      };
      var detected = PB.extractVariablesFromPrompt(spec);
      syncVarInputs(detected);
      lastCompiled = PB.compilePrompt(spec);
      renderVarBadges(lastCompiled);

      if (activeTab === 'plain_text') {
        outputEl.textContent = lastCompiled.plainText || '(Add prompt fields to compile output.)';
      } else if (activeTab === 'json') {
        outputEl.textContent = lastCompiled.jsonString;
      } else {
        outputEl.textContent = lastCompiled.markdown;
      }
    }

    function applyValues(sample) {
      roleEl.value = sample.role || '';
      contextEl.value = sample.context || '';
      taskEl.value = sample.task || '';
      constraintsEl.value = sample.constraints || '';
      formatEl.value = sample.outputFormat || 'markdown';
      schemaEl.value = sample.outputSchema || '';
      varValues = {};
      if (sample.variables && typeof sample.variables === 'object') {
        var keys = Object.keys(sample.variables);
        for (var i = 0; i < keys.length; i++) {
          varValues[keys[i]] = String(sample.variables[keys[i]]);
        }
      }
      lastVarSignature = '';
      updateOutput();
    }

    varInputsEl.addEventListener('input', function (evt) {
      var target = evt.target;
      if (target && target.getAttribute && target.getAttribute('data-var-name')) {
        var vName = target.getAttribute('data-var-name');
        varValues[vName] = target.value;
        updateOutput();
      }
    });

    [roleEl, contextEl, taskEl, constraintsEl, formatEl, schemaEl].forEach(function (ctrl) {
      ctrl.addEventListener('input', updateOutput);
      ctrl.addEventListener('change', updateOutput);
    });

    root.addEventListener('click', function (evt) {
      var tabBtn = evt.target.closest('[data-lab-tab]');
      if (tabBtn) {
        activeTab = tabBtn.getAttribute('data-lab-tab');
        for (var t = 0; t < tabs.length; t++) {
          tabs[t].setAttribute('aria-pressed', tabs[t] === tabBtn ? 'true' : 'false');
        }
        updateOutput();
        announce(statusEl, 'Switched preview to ' + activeTab.replace('_', ' ') + '.');
        return;
      }

      var actionBtn = evt.target.closest('[data-lab-action]');
      if (!actionBtn) return;
      var action = actionBtn.getAttribute('data-lab-action');

      if (action === 'load-sample') {
        applyValues(PB.getSamplePrompt());
        announce(statusEl, 'Loaded sample structured prompt and variables.');
      } else if (action === 'reset') {
        applyValues({ role: '', context: '', task: '', constraints: '', outputFormat: 'markdown', outputSchema: '', variables: {} });
        announce(statusEl, 'Reset prompt builder fields.');
      } else if (action === 'copy' && lastCompiled) {
        copyText(outputEl.textContent, 'compiled prompt', statusEl);
      } else if (action === 'download-txt' && lastCompiled) {
        downloadFile('structured-prompt.txt', lastCompiled.plainText, 'text/plain;charset=utf-8', statusEl);
      } else if (action === 'download-md' && lastCompiled) {
        downloadFile('structured-prompt.md', lastCompiled.markdown, 'text/markdown;charset=utf-8', statusEl);
      } else if (action === 'download-json' && lastCompiled) {
        downloadFile('structured-prompt.json', lastCompiled.jsonString, 'application/json;charset=utf-8', statusEl);
      }
    });

    applyValues(PB.getSamplePrompt());
  }

  function initShotList(root) {
    var SL = Lab.ShotList;
    if (!SL) return;

    var statusEl = root.querySelector('[data-lab-status]');
    var titleEl = root.querySelector('#l2-title');
    var styleEl = root.querySelector('#l2-style');
    var ratioEl = root.querySelector('#l2-ratio');
    var shotsContainer = root.querySelector('[data-lab-el="l2-shots"]');
    var totalShotsEl = root.querySelector('[data-lab-el="l2-total-shots"]');
    var totalDurationEl = root.querySelector('[data-lab-el="l2-total-duration"]');
    var outputEl = root.querySelector('[data-lab-el="l2-output"]');
    var tabs = root.querySelectorAll('[data-lab-tab]');

    var activeTab = 'markdown';
    var state = SL.getSampleShotList();
    var lastCompiled = null;

    function buildSelectOptions(values, selected) {
      return values.map(function (val) {
        return el('option', { value: val, textContent: val, selected: val === selected });
      });
    }

    function renderShotCards() {
      clearNode(shotsContainer);
      if (state.shots.length === 0) {
        shotsContainer.appendChild(
          el('p', { className: 'lab-notice', textContent: 'No shots in the list yet. Click "Add shot" or "Load sample" to start.' })
        );
        return;
      }

      for (var i = 0; i < state.shots.length; i++) {
        var shot = state.shots[i];
        var prefix = 'l2-shot-' + i + '-';
        var card = el('div', { className: 'lab-shot-card', 'data-shot-index': String(i) }, [
          el('div', { className: 'lab-shot-header' }, [
            el('h3', { textContent: 'Shot ' + (i + 1) + (shot.title ? ': ' + shot.title : '') }),
            el('div', { className: 'lab-shot-actions' }, [
              el('button', {
                type: 'button',
                className: 'lab-btn',
                'data-shot-op': 'up',
                'data-shot-index': String(i),
                disabled: i === 0,
                textContent: 'Move up'
              }),
              el('button', {
                type: 'button',
                className: 'lab-btn',
                'data-shot-op': 'down',
                'data-shot-index': String(i),
                disabled: i === state.shots.length - 1,
                textContent: 'Move down'
              }),
              el('button', {
                type: 'button',
                className: 'lab-btn',
                'data-shot-op': 'duplicate',
                'data-shot-index': String(i),
                textContent: 'Duplicate'
              }),
              el('button', {
                type: 'button',
                className: 'lab-btn lab-btn-danger',
                'data-shot-op': 'remove',
                'data-shot-index': String(i),
                textContent: 'Remove'
              })
            ])
          ]),
          el('div', { className: 'lab-field-row' }, [
            el('div', { className: 'lab-field' }, [
              el('label', { className: 'lab-label', for: prefix + 'title', textContent: 'Shot title' }),
              el('input', {
                className: 'lab-input',
                id: prefix + 'title',
                type: 'text',
                'data-shot-field': 'title',
                'data-shot-index': String(i),
                value: shot.title
              })
            ]),
            el('div', { className: 'lab-field' }, [
              el('label', { className: 'lab-label', for: prefix + 'duration', textContent: 'Duration (seconds)' }),
              el('input', {
                className: 'lab-input',
                id: prefix + 'duration',
                type: 'number',
                min: '0.5',
                max: '300',
                step: '0.5',
                'data-shot-field': 'durationSeconds',
                'data-shot-index': String(i),
                value: String(shot.durationSeconds)
              })
            ])
          ]),
          el('div', { className: 'lab-field-row-3' }, [
            el('div', { className: 'lab-field' }, [
              el('label', { className: 'lab-label', for: prefix + 'type', textContent: 'Shot type' }),
              el('select', {
                className: 'lab-select',
                id: prefix + 'type',
                'data-shot-field': 'shotType',
                'data-shot-index': String(i)
              }, buildSelectOptions(SL.SHOT_TYPES, shot.shotType))
            ]),
            el('div', { className: 'lab-field' }, [
              el('label', { className: 'lab-label', for: prefix + 'move', textContent: 'Camera movement' }),
              el('select', {
                className: 'lab-select',
                id: prefix + 'move',
                'data-shot-field': 'cameraMovement',
                'data-shot-index': String(i)
              }, buildSelectOptions(SL.CAMERA_MOVEMENTS, shot.cameraMovement))
            ]),
            el('div', { className: 'lab-field' }, [
              el('label', { className: 'lab-label', for: prefix + 'ratio', textContent: 'Aspect ratio' }),
              el('select', {
                className: 'lab-select',
                id: prefix + 'ratio',
                'data-shot-field': 'aspectRatio',
                'data-shot-index': String(i)
              }, buildSelectOptions(SL.ASPECT_RATIOS, shot.aspectRatio))
            ])
          ]),
          el('div', { className: 'lab-field-row' }, [
            el('div', { className: 'lab-field' }, [
              el('label', { className: 'lab-label', for: prefix + 'light', textContent: 'Lighting' }),
              el('select', {
                className: 'lab-select',
                id: prefix + 'light',
                'data-shot-field': 'lighting',
                'data-shot-index': String(i)
              }, buildSelectOptions(SL.LIGHTING_PRESETS, shot.lighting))
            ]),
            el('div', { className: 'lab-field' }, [
              el('label', { className: 'lab-label', for: prefix + 'lens', textContent: 'Lens / style' }),
              el('input', {
                className: 'lab-input',
                id: prefix + 'lens',
                type: 'text',
                'data-shot-field': 'lensStyle',
                'data-shot-index': String(i),
                value: shot.lensStyle
              })
            ])
          ]),
          el('div', { className: 'lab-field' }, [
            el('label', { className: 'lab-label', for: prefix + 'subject', textContent: 'Subject & action' }),
            el('textarea', {
              className: 'lab-textarea',
              id: prefix + 'subject',
              'data-shot-field': 'subjectAction',
              'data-shot-index': String(i),
              value: shot.subjectAction
            })
          ]),
          el('div', { className: 'lab-field' }, [
            el('label', { className: 'lab-label', for: prefix + 'neg', textContent: 'Negative constraints' }),
            el('input', {
              className: 'lab-input',
              id: prefix + 'neg',
              type: 'text',
              'data-shot-field': 'negativeConstraints',
              'data-shot-index': String(i),
              value: shot.negativeConstraints
            })
          ])
        ]);
        shotsContainer.appendChild(card);
      }
    }

    function compileAndRenderOutput() {
      lastCompiled = SL.compileShotList(state);
      totalShotsEl.textContent = String(lastCompiled.totalShots);
      totalDurationEl.textContent = lastCompiled.totalDurationSeconds + 's';
      if (activeTab === 'plain_text') {
        outputEl.textContent = lastCompiled.plainText;
      } else if (activeTab === 'json') {
        outputEl.textContent = lastCompiled.jsonString;
      } else {
        outputEl.textContent = lastCompiled.markdown;
      }
    }

    function syncTopFields() {
      titleEl.value = state.projectTitle;
      styleEl.value = state.globalStyle;
      ratioEl.value = state.defaultAspectRatio;
    }

    titleEl.addEventListener('input', function () {
      state.projectTitle = titleEl.value;
      compileAndRenderOutput();
    });
    styleEl.addEventListener('input', function () {
      state.globalStyle = styleEl.value;
      compileAndRenderOutput();
    });
    ratioEl.addEventListener('change', function () {
      state.defaultAspectRatio = ratioEl.value;
      compileAndRenderOutput();
    });

    function handleShotFieldChange(evt) {
      var target = evt.target;
      var field = target && target.getAttribute('data-shot-field');
      var idx = target && Number(target.getAttribute('data-shot-index'));
      if (!field || !Number.isInteger(idx)) return;
      var patch = {};
      patch[field] = target.value;
      state.shots = SL.updateShot(state.shots, idx, patch);
      compileAndRenderOutput();
    }

    shotsContainer.addEventListener('input', handleShotFieldChange);
    shotsContainer.addEventListener('change', handleShotFieldChange);

    root.addEventListener('click', function (evt) {
      var shotOpBtn = evt.target.closest('[data-shot-op]');
      if (shotOpBtn) {
        var op = shotOpBtn.getAttribute('data-shot-op');
        var idx = Number(shotOpBtn.getAttribute('data-shot-index'));
        var nextFocusSelector = null;
        if (op === 'up') {
          state.shots = SL.reorderShot(state.shots, idx, -1);
          announce(statusEl, 'Moved shot ' + (idx + 1) + ' up.');
          var upIdx = Math.max(0, idx - 1);
          nextFocusSelector = upIdx > 0
            ? '[data-shot-op="up"][data-shot-index="' + upIdx + '"]'
            : '#l2-shot-0-title';
        } else if (op === 'down') {
          state.shots = SL.reorderShot(state.shots, idx, 1);
          announce(statusEl, 'Moved shot ' + (idx + 1) + ' down.');
          var downIdx = Math.min(state.shots.length - 1, idx + 1);
          nextFocusSelector = downIdx < state.shots.length - 1
            ? '[data-shot-op="down"][data-shot-index="' + downIdx + '"]'
            : '#l2-shot-' + downIdx + '-title';
        } else if (op === 'duplicate') {
          state.shots = SL.duplicateShot(state.shots, idx);
          announce(statusEl, 'Duplicated shot ' + (idx + 1) + '.');
          nextFocusSelector = '#l2-shot-' + Math.min(state.shots.length - 1, idx + 1) + '-title';
        } else if (op === 'remove') {
          state.shots = SL.removeShot(state.shots, idx);
          announce(statusEl, 'Removed shot ' + (idx + 1) + '.');
          if (state.shots.length > 0) {
            nextFocusSelector = '#l2-shot-' + Math.min(idx, state.shots.length - 1) + '-title';
          }
        }
        renderShotCards();
        compileAndRenderOutput();
        if (nextFocusSelector) {
          var focusTarget = shotsContainer.querySelector(nextFocusSelector);
          if (focusTarget) focusTarget.focus();
        } else if (op === 'remove') {
          var addShotBtn = root.querySelector('[data-lab-action="add-shot"]');
          if (addShotBtn) addShotBtn.focus();
        }
        return;
      }

      var tabBtn = evt.target.closest('[data-lab-tab]');
      if (tabBtn) {
        activeTab = tabBtn.getAttribute('data-lab-tab');
        for (var t = 0; t < tabs.length; t++) {
          tabs[t].setAttribute('aria-pressed', tabs[t] === tabBtn ? 'true' : 'false');
        }
        compileAndRenderOutput();
        announce(statusEl, 'Switched shot-list preview to ' + activeTab.replace('_', ' ') + '.');
        return;
      }

      var actionBtn = evt.target.closest('[data-lab-action]');
      if (!actionBtn) return;
      var action = actionBtn.getAttribute('data-lab-action');

      if (action === 'add-shot') {
        state.shots = SL.addShot(state.shots, { aspectRatio: state.defaultAspectRatio });
        renderShotCards();
        compileAndRenderOutput();
        announce(statusEl, 'Added shot ' + state.shots.length + '.');
      } else if (action === 'load-sample') {
        state = SL.getSampleShotList();
        syncTopFields();
        renderShotCards();
        compileAndRenderOutput();
        announce(statusEl, 'Loaded sample 3-shot sequence.');
      } else if (action === 'reset') {
        state = {
          projectTitle: 'Untitled Shot List',
          globalStyle: '',
          defaultAspectRatio: '16:9',
          shots: [SL.createShot({}, 1)]
        };
        syncTopFields();
        renderShotCards();
        compileAndRenderOutput();
        announce(statusEl, 'Reset shot-list composer.');
      } else if (action === 'copy' && lastCompiled) {
        copyText(outputEl.textContent, 'shot list', statusEl);
      } else if (action === 'download-md' && lastCompiled) {
        downloadFile('shot-list.md', lastCompiled.markdown, 'text/markdown;charset=utf-8', statusEl);
      } else if (action === 'download-json' && lastCompiled) {
        downloadFile('shot-list.json', lastCompiled.jsonString, 'application/json;charset=utf-8', statusEl);
      }
    });

    syncTopFields();
    renderShotCards();
    compileAndRenderOutput();
  }

  function initTemplateValidator(root) {
    var TV = Lab.TemplateValidator;
    if (!TV) return;

    var statusEl = root.querySelector('[data-lab-status]');
    var tplEl = root.querySelector('#l3-template');
    var varsEl = root.querySelector('#l3-variables');
    var tplBadgesEl = root.querySelector('[data-lab-el="l3-template-badges"]');
    var tplOutputEl = root.querySelector('[data-lab-el="l3-template-output"]');
    var dataEl = root.querySelector('#l3-data');
    var schemaEl = root.querySelector('#l3-schema');
    var schemaBannerEl = root.querySelector('[data-lab-el="l3-schema-banner"]');
    var schemaErrorsEl = root.querySelector('[data-lab-el="l3-schema-errors"]');

    var lastReport = null;

    function runAll() {
      var tplRes = TV.testTemplate(tplEl.value, varsEl.value);
      clearNode(tplBadgesEl);

      if (tplRes.missingVariables.length === 0 && tplRes.errors.length === 0) {
        tplBadgesEl.appendChild(el('span', { className: 'lab-badge lab-badge-free', textContent: 'All ' + tplRes.resolvedVariables.length + ' variables resolved' }));
      } else {
        for (var m = 0; m < tplRes.missingVariables.length; m++) {
          tplBadgesEl.appendChild(el('span', { className: 'lab-badge lab-badge-warn', textContent: 'Missing: {{' + tplRes.missingVariables[m] + '}}' }));
        }
      }
      for (var u = 0; u < tplRes.unusedVariables.length; u++) {
        tplBadgesEl.appendChild(el('span', { className: 'lab-badge lab-badge-limited', textContent: 'Unused: ' + tplRes.unusedVariables[u] }));
      }
      for (var te = 0; te < tplRes.errors.length; te++) {
        tplBadgesEl.appendChild(el('span', { className: 'lab-badge lab-badge-warn', textContent: tplRes.errors[te].message }));
      }
      tplOutputEl.textContent = tplRes.rendered;

      var schemaRes = TV.validateJsonSchema(dataEl.value, schemaEl.value);
      clearNode(schemaErrorsEl);
      if (schemaRes.valid) {
        schemaBannerEl.className = 'lab-notice lab-notice-ok';
        schemaBannerEl.textContent = 'Valid JSON — matches schema with 0 errors.';
      } else {
        schemaBannerEl.className = 'lab-notice lab-notice-error';
        schemaBannerEl.textContent = 'Invalid JSON / Schema mismatch (' + schemaRes.errors.length + ' error(s)).';
        for (var i = 0; i < schemaRes.errors.length; i++) {
          var err = schemaRes.errors[i];
          schemaErrorsEl.appendChild(
            el('li', { className: 'lab-list-item' }, [
              el('strong', { textContent: err.path + ' [' + err.keyword + ']: ' }),
              document.createTextNode(err.message)
            ])
          );
        }
      }

      lastReport = {
        template: tplRes,
        schemaValidation: {
          valid: schemaRes.valid,
          errors: schemaRes.errors
        }
      };
    }

    function applyCase(sample) {
      tplEl.value = sample.template;
      varsEl.value = sample.variablesJson;
      dataEl.value = sample.dataJson;
      schemaEl.value = sample.schemaJson;
      runAll();
    }

    [tplEl, varsEl, dataEl, schemaEl].forEach(function (ctrl) {
      ctrl.addEventListener('input', runAll);
    });

    root.addEventListener('click', function (evt) {
      var btn = evt.target.closest('[data-lab-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-lab-action');
      if (action === 'validate') {
        runAll();
        announce(statusEl, lastReport && lastReport.schemaValidation.valid
          ? 'Validation passed with 0 schema errors.'
          : 'Validation found ' + (lastReport ? lastReport.schemaValidation.errors.length : 0) + ' schema error(s).');
      } else if (action === 'load-sample') {
        applyCase(TV.getSampleTemplateCase());
        announce(statusEl, 'Loaded sample template and JSON Schema test case.');
      } else if (action === 'reset') {
        applyCase({
          template: '',
          variablesJson: '{}',
          dataJson: '{}',
          schemaJson: '{\n  "type": "object"\n}'
        });
        announce(statusEl, 'Reset template tester and schema validator.');
      } else if (action === 'copy-template') {
        copyText(tplOutputEl.textContent, 'rendered template', statusEl);
      } else if (action === 'download-report' && lastReport) {
        downloadFile('validation-report.json', JSON.stringify(lastReport, null, 2), 'application/json;charset=utf-8', statusEl);
      }
    });

    applyCase(TV.getSampleTemplateCase());
  }

  function initStackMatcher(root) {
    var SM = Lab.StackMatcher;
    if (!SM) return;

    var statusEl = root.querySelector('[data-lab-status]');
    var qEl = root.querySelector('#l4-q');
    var journeyEl = root.querySelector('#l4-journey');
    var accessEl = root.querySelector('#l4-access');
    var hardwareEl = root.querySelector('#l4-hardware');
    var skillEl = root.querySelector('#l4-skill');
    var commercialEl = root.querySelector('#l4-commercial');
    var trialsEl = root.querySelector('#l4-trials');
    var bannerEl = root.querySelector('[data-lab-el="l4-source-banner"]');
    var summaryEl = root.querySelector('[data-lab-el="l4-summary"]');
    var resultsEl = root.querySelector('[data-lab-el="l4-results"]');

    var activeCatalog = { resources: [] };
    var sourceMode = 'loading'; // 'live' | 'empty' | 'error' | 'sample'

    function readCriteriaFromInputs() {
      return SM.normalizeCriteria({
        q: qEl.value,
        journey: journeyEl.value,
        access: accessEl.value,
        hardware: hardwareEl.value,
        skill: skillEl.value,
        commercial: commercialEl.value,
        includeTrials: trialsEl.checked
      });
    }

    function applyCriteriaToInputs(c) {
      qEl.value = c.q;
      journeyEl.value = c.journey;
      accessEl.value = c.access;
      hardwareEl.value = c.hardware;
      skillEl.value = c.skill;
      commercialEl.value = c.commercial;
      trialsEl.checked = Boolean(c.includeTrials);
    }

    function syncUrl(criteria) {
      var qs = SM.serializeQueryParams(criteria);
      var targetUrl = window.location.pathname + (qs ? '?' + qs : '');
      try {
        window.history.replaceState(null, '', targetUrl);
      } catch (_) {
        // Ignore history restriction in non-standard contexts
      }
    }

    function renderSourceBanner(filtered) {
      if (sourceMode === 'sample') {
        bannerEl.className = 'lab-notice lab-notice-warn';
        bannerEl.textContent = 'Previewing built-in sample catalog (not live published data). Use "Retry live catalog" to check /freebies/data/catalog.json.';
      } else if (sourceMode === 'empty') {
        bannerEl.className = 'lab-notice';
        bannerEl.textContent = 'Live catalog (/freebies/data/catalog.json) currently has 0 published resources. Click "Load sample catalog preview" below to test filtering on realistic sample entries.';
      } else if (sourceMode === 'error') {
        bannerEl.className = 'lab-notice lab-notice-error';
        bannerEl.textContent = 'Could not load /freebies/data/catalog.json. You can retry or load the built-in sample catalog preview.';
      } else if (sourceMode === 'live') {
        bannerEl.className = 'lab-notice lab-notice-ok';
        bannerEl.textContent = 'Connected to published catalog (/freebies/data/catalog.json): ' + filtered.eligibleCount + ' eligible resources loaded.';
      } else {
        bannerEl.className = 'lab-notice';
        bannerEl.textContent = 'Loading published catalog (/freebies/data/catalog.json)...';
      }
    }

    function renderResults() {
      var criteria = readCriteriaFromInputs();
      syncUrl(criteria);

      var filtered = SM.filterResources(activeCatalog, criteria);
      renderSourceBanner(filtered);

      summaryEl.textContent =
        'Showing ' + filtered.matchCount + ' matching resource(s) out of ' +
        filtered.eligibleCount + ' eligible' +
        (filtered.hiddenTrialCount > 0 ? ' (' + filtered.hiddenTrialCount + ' free_trial excluded unless opted in)' : '') + '.';

      clearNode(resultsEl);

      if (filtered.matchCount === 0) {
        resultsEl.appendChild(
          el('div', { className: 'lab-notice' }, [
            el('p', {
              textContent: filtered.eligibleCount === 0
                ? 'No catalog entries are loaded right now.'
                : 'No resources matched your active deterministic filters. Try clearing your query or relaxing hardware/commercial filters.'
            })
          ])
        );
        return;
      }

      for (var i = 0; i < filtered.matches.length; i++) {
        var entry = filtered.matches[i];
        var d = entry.display;

        var badges = el('div', { className: 'lab-badge-row' }, [
          el('span', { className: 'lab-badge lab-badge-free', textContent: d.accessClass }),
          el('span', { className: 'lab-badge lab-badge-info', textContent: 'Skill: ' + d.skillLevel }),
          el('span', { className: 'lab-badge', textContent: d.gpuRequired }),
          el('span', { className: 'lab-badge', textContent: d.phoneFriendly }),
          el('span', { className: 'lab-badge', textContent: 'License: ' + d.licenseSpdx }),
          el('span', { className: 'lab-badge', textContent: 'Commercial: ' + d.commercialUse }),
          d.githubStarsLabel ? el('span', { className: 'lab-badge', textContent: d.githubStarsLabel }) : null
        ]);

        var disclosures = el('p', {
          className: 'lab-card-meta',
          textContent:
            d.registrationRequired + ' · ' + d.accountRequired +
            ' · Cost notes: ' + d.costNotes +
            (d.upsell ? ' · Optional paid upsell: ' + d.upsell : '')
        });

        var reasonsList = el('ul', { className: 'lab-list' }, entry.matchReasons.map(function (reason) {
          return el('li', { className: 'lab-list-item', textContent: reason });
        }));

        var actions = el('div', { className: 'lab-match-actions' });
        if (Common && Common.isSafePublicHttpsUrl(d.canonicalUrl)) {
          actions.appendChild(el('a', {
            className: 'lab-btn lab-btn-primary',
            href: d.canonicalUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            textContent: 'Visit original ↗'
          }));
        }
        if (sourceMode === 'live' && typeof d.slug === 'string' && d.slug) {
          actions.appendChild(el('a', {
            className: 'lab-btn',
            href: '/freebies/r/' + encodeURIComponent(d.slug) + '/',
            textContent: 'View River detail'
          }));
        }

        var card = el('article', { className: 'lab-match-card' }, [
          el('div', { className: 'lab-match-title-row' }, [
            el('h3', { textContent: d.title }),
            el('span', {
              className: 'lab-card-meta',
              textContent: 'By ' + d.contributorName +
                ' · Verification: ' + d.verificationLevel
            })
          ]),
          el('p', { textContent: d.summary }),
          badges,
          disclosures,
          reasonsList,
          actions
        ]);

        resultsEl.appendChild(card);
      }
    }

    function loadLiveCatalog() {
      sourceMode = 'loading';
      renderSourceBanner({ eligibleCount: 0 });
      fetch('/freebies/data/catalog.json', { headers: { Accept: 'application/json' } })
        .then(function (resp) {
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          return resp.json();
        })
        .then(function (payload) {
          var list = SM.extractResourceList(payload);
          activeCatalog = payload;
          sourceMode = list.length > 0 ? 'live' : 'empty';
          renderResults();
          announce(statusEl, list.length > 0
            ? 'Loaded ' + list.length + ' published catalog entries.'
            : 'Live catalog has 0 published entries yet.');
        })
        .catch(function () {
          activeCatalog = { resources: [] };
          sourceMode = 'error';
          renderResults();
          announce(statusEl, 'Could not load live catalog JSON. Sample preview remains available.');
        });
    }

    [qEl, journeyEl, accessEl, hardwareEl, skillEl, commercialEl, trialsEl].forEach(function (ctrl) {
      ctrl.addEventListener('input', renderResults);
      ctrl.addEventListener('change', renderResults);
    });

    root.addEventListener('click', function (evt) {
      var btn = evt.target.closest('[data-lab-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-lab-action');
      if (action === 'retry-catalog') {
        loadLiveCatalog();
      } else if (action === 'load-sample') {
        activeCatalog = SM.getSampleCatalog();
        sourceMode = 'sample';
        renderResults();
        announce(statusEl, 'Loaded built-in sample catalog preview (non-live data).');
      } else if (action === 'reset') {
        applyCriteriaToInputs(SM.normalizeCriteria({}));
        renderResults();
        announce(statusEl, 'Reset stack matcher filters.');
      } else if (action === 'copy-link') {
        copyText(window.location.href, 'shareable filter URL', statusEl);
      }
    });

    applyCriteriaToInputs(SM.parseQueryParams(window.location.search));
    loadLiveCatalog();
  }

  function initCaptionValidator(root) {
    var CV = Lab.CaptionValidator;
    if (!CV) return;

    var statusEl = root.querySelector('[data-lab-status]');
    var inputEl = root.querySelector('#l5-input');
    var shiftEl = root.querySelector('#l5-shift');
    var wrapEl = root.querySelector('#l5-wrap');
    var cuesEl = root.querySelector('[data-lab-el="l5-cues"]');
    var errorsEl = root.querySelector('[data-lab-el="l5-errors"]');
    var warningsEl = root.querySelector('[data-lab-el="l5-warnings"]');
    var durationEl = root.querySelector('[data-lab-el="l5-duration"]');
    var diagEl = root.querySelector('[data-lab-el="l5-diagnostics"]');
    var outputEl = root.querySelector('[data-lab-el="l5-output"]');
    var lastFormattedSrt = '';

    function renderValidation(valRes, extraWarnings) {
      cuesEl.textContent = String(valRes.cueCount);
      errorsEl.textContent = String(valRes.errorCount);
      warningsEl.textContent = String(valRes.warningCount + (extraWarnings ? extraWarnings.length : 0));
      durationEl.textContent = (valRes.totalDurationMs / 1000).toFixed(1) + 's';

      clearNode(diagEl);
      if (valRes.diagnostics.length === 0 && (!extraWarnings || extraWarnings.length === 0)) {
        diagEl.appendChild(el('li', { className: 'lab-list-item', textContent: 'No timecode, sequence, or readability issues found.' }));
        return;
      }

      if (extraWarnings) {
        for (var w = 0; w < extraWarnings.length; w++) {
          diagEl.appendChild(
            el('li', { className: 'lab-list-item' }, [
              el('span', { className: 'lab-badge lab-badge-limited', textContent: 'FORMATTER' }),
              document.createTextNode(' ' + extraWarnings[w])
            ])
          );
        }
      }

      for (var i = 0; i < valRes.diagnostics.length; i++) {
        var d = valRes.diagnostics[i];
        var badgeClass = d.severity === 'error' ? 'lab-badge lab-badge-warn' : 'lab-badge lab-badge-limited';
        diagEl.appendChild(
          el('li', { className: 'lab-list-item' }, [
            el('span', { className: badgeClass, textContent: d.severity.toUpperCase() }),
            document.createTextNode(' [' + d.code + '] ' + d.message)
          ])
        );
      }
    }

    function runValidate() {
      var valRes = CV.validateCaptions(inputEl.value);
      renderValidation(valRes, []);
      return valRes;
    }

    function runFormat(announceAction) {
      var shiftMs = Number(shiftEl.value || 0);
      var formatted = CV.formatCaptions(inputEl.value, {
        shiftMs: Number.isFinite(shiftMs) ? shiftMs : 0,
        wrapLines: Boolean(wrapEl.checked)
      });
      lastFormattedSrt = formatted.srt || '';
      outputEl.textContent = lastFormattedSrt || '(No formatted SRT output.)';
      var valRes = CV.validateCaptions(inputEl.value);
      var extraWarnings = formatted.warnings ? formatted.warnings.slice() : [];
      if (formatted.validation && Array.isArray(formatted.validation.diagnostics)) {
        var seen = Object.create(null);
        for (var k = 0; k < valRes.diagnostics.length; k++) {
          var existing = valRes.diagnostics[k];
          seen[existing.code + '::' + existing.message] = true;
        }
        for (var p = 0; p < formatted.validation.diagnostics.length; p++) {
          var postDiag = formatted.validation.diagnostics[p];
          var sig = postDiag.code + '::' + postDiag.message;
          if (!seen[sig]) {
            extraWarnings.push('Post-format [' + postDiag.code + ']: ' + postDiag.message);
          }
        }
      }
      renderValidation(valRes, extraWarnings);
      if (announceAction) {
        announce(statusEl, 'Formatted ' + formatted.cues.length + ' cue(s) to normalized SRT.');
      }
    }

    inputEl.addEventListener('input', function () {
      runFormat(false);
    });
    shiftEl.addEventListener('input', function () {
      runFormat(false);
    });
    wrapEl.addEventListener('change', function () {
      runFormat(false);
    });

    root.addEventListener('click', function (evt) {
      var btn = evt.target.closest('[data-lab-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-lab-action');

      if (action === 'validate') {
        var res = runValidate();
        announce(statusEl, 'Validated ' + res.cueCount + ' cues: ' + res.errorCount + ' error(s), ' + res.warningCount + ' warning(s).');
      } else if (action === 'format') {
        runFormat(true);
      } else if (action === 'load-sample') {
        inputEl.value = CV.getSampleCaptions();
        shiftEl.value = '0';
        wrapEl.checked = true;
        runFormat(false);
        announce(statusEl, 'Loaded sample captions containing intentional overlap, skipped index, and long line.');
      } else if (action === 'reset') {
        inputEl.value = '';
        shiftEl.value = '0';
        wrapEl.checked = false;
        lastFormattedSrt = '';
        outputEl.textContent = '';
        runValidate();
        announce(statusEl, 'Reset caption validator.');
      } else if (action === 'copy') {
        if (!lastFormattedSrt) {
          announce(statusEl, 'No formatted SRT output to copy. Paste captions first.');
        } else {
          copyText(lastFormattedSrt, 'formatted SRT captions', statusEl);
        }
      } else if (action === 'download-srt') {
        if (!lastFormattedSrt) {
          announce(statusEl, 'No formatted SRT output to download. Paste captions first.');
        } else {
          downloadFile('captions-formatted.srt', lastFormattedSrt, 'application/x-subrip;charset=utf-8', statusEl);
        }
      }
    });

    inputEl.value = CV.getSampleCaptions();
    wrapEl.checked = true;
    runFormat(false);
  }

  function initBudgetPlanner(root) {
    var BP = Lab.BudgetPlanner;
    if (!BP) return;

    var statusEl = root.querySelector('[data-lab-status]');
    var rowsBody = root.querySelector('[data-lab-el="l6-rows"]');
    var monthlyEl = root.querySelector('[data-lab-el="l6-monthly-total"]');
    var annualEl = root.querySelector('[data-lab-el="l6-annual-total"]');
    var deliverablesEl = root.querySelector('[data-lab-el="l6-deliverables-total"]');
    var warningsEl = root.querySelector('[data-lab-el="l6-warnings"]');

    var rows = BP.getDefaultAssumptions();
    var lastResult = null;

    function renderRows() {
      clearNode(rowsBody);
      lastResult = BP.calculateBudget(rows);

      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var calc = lastResult.items[i];

        var sourceCell;
        if (Common && Common.isSafePublicHttpsUrl(r.sourceUrl)) {
          sourceCell = el('div', {}, [
            el('a', {
              href: r.sourceUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
              textContent: r.sourceLabel || r.sourceUrl
            }),
            el('div', { className: 'lab-help', textContent: 'Ref date: ' + (r.referenceDate || 'Undated') })
          ]);
        } else {
          sourceCell = el('span', { className: 'lab-help', textContent: (r.sourceLabel || 'User assumption') + ' (' + (r.referenceDate || 'Undated') + ')' });
        }

        var tr = el('tr', { 'data-row-index': String(i) }, [
          el('td', {}, [
            el('input', {
              className: 'lab-input',
              type: 'text',
              'aria-label': 'Assumption label for row ' + (i + 1),
              'data-budget-field': 'label',
              'data-row-index': String(i),
              value: r.label
            }),
            el('div', { className: 'lab-help', textContent: (r.category || 'General') + ' · unit: ' + (r.unitName || 'units') })
          ]),
          el('td', {}, [
            el('input', {
              className: 'lab-input',
              type: 'number',
              min: '0',
              step: '0.0001',
              'aria-label': 'Unit price USD for ' + r.label,
              'data-budget-field': 'unitPriceUsd',
              'data-row-index': String(i),
              value: String(r.unitPriceUsd)
            })
          ]),
          el('td', {}, [
            el('input', {
              className: 'lab-input',
              type: 'number',
              min: '0',
              step: '1',
              'aria-label': 'Free tier units for ' + r.label,
              'data-budget-field': 'freeTierUnits',
              'data-row-index': String(i),
              value: String(r.freeTierUnits)
            })
          ]),
          el('td', {}, [
            el('input', {
              className: 'lab-input',
              type: 'number',
              min: '0',
              step: '0.5',
              'aria-label': 'Units per deliverable for ' + r.label,
              'data-budget-field': 'unitsPerDeliverable',
              'data-row-index': String(i),
              value: String(r.unitsPerDeliverable)
            })
          ]),
          el('td', {}, [
            el('input', {
              className: 'lab-input',
              type: 'number',
              min: '0',
              step: '1',
              'aria-label': 'Deliverables per month for ' + r.label,
              'data-budget-field': 'deliverablesPerMonth',
              'data-row-index': String(i),
              value: String(r.deliverablesPerMonth)
            })
          ]),
          el('td', { 'data-calc-monthly-units': String(i), textContent: String(calc.monthlyUnits) }),
          el('td', { 'data-calc-billable': String(i), textContent: String(calc.billableUnits) }),
          el('td', { 'data-calc-cost': String(i), textContent: '$' + calc.monthlyCostUsd.toFixed(2) }),
          el('td', {}, [sourceCell]),
          el('td', {}, [
            el('button', {
              type: 'button',
              className: 'lab-btn lab-btn-danger',
              'data-budget-remove': String(i),
              textContent: 'Remove'
            })
          ])
        ]);

        rowsBody.appendChild(tr);
      }

      updateTotalsAndWarnings(lastResult);
    }

    function updateTotalsAndWarnings(result) {
      monthlyEl.textContent = '$' + result.totals.totalMonthlyUsd.toFixed(2);
      annualEl.textContent = '$' + result.totals.totalAnnualUsd.toFixed(2);
      deliverablesEl.textContent = String(result.totals.totalDeliverablesPerMonth);

      clearNode(warningsEl);
      for (var w = 0; w < result.warnings.length; w++) {
        warningsEl.appendChild(el('li', { className: 'lab-list-item', textContent: result.warnings[w] }));
      }
    }

    function refreshCalculatedCellsOnly() {
      lastResult = BP.calculateBudget(rows);
      for (var i = 0; i < lastResult.items.length; i++) {
        var calc = lastResult.items[i];
        var mu = rowsBody.querySelector('[data-calc-monthly-units="' + i + '"]');
        var bu = rowsBody.querySelector('[data-calc-billable="' + i + '"]');
        var mc = rowsBody.querySelector('[data-calc-cost="' + i + '"]');
        if (mu) mu.textContent = String(calc.monthlyUnits);
        if (bu) bu.textContent = String(calc.billableUnits);
        if (mc) mc.textContent = '$' + calc.monthlyCostUsd.toFixed(2);
      }
      updateTotalsAndWarnings(lastResult);
    }

    rowsBody.addEventListener('input', function (evt) {
      var target = evt.target;
      var field = target && target.getAttribute('data-budget-field');
      var idx = target && Number(target.getAttribute('data-row-index'));
      if (!field || !Number.isInteger(idx) || !rows[idx]) return;
      rows[idx][field] = target.value;
      refreshCalculatedCellsOnly();
    });

    root.addEventListener('click', function (evt) {
      var removeBtn = evt.target.closest('[data-budget-remove]');
      if (removeBtn) {
        var idx = Number(removeBtn.getAttribute('data-budget-remove'));
        if (Number.isInteger(idx) && idx >= 0 && idx < rows.length) {
          rows.splice(idx, 1);
          renderRows();
          announce(statusEl, 'Removed budget assumption row.');
          if (rows.length > 0) {
            var nextRowFocus = rowsBody.querySelector('[data-budget-field="label"][data-row-index="' + Math.min(idx, rows.length - 1) + '"]');
            if (nextRowFocus) nextRowFocus.focus();
          } else {
            var addRowBtn = root.querySelector('[data-lab-action="add-row"]');
            if (addRowBtn) addRowBtn.focus();
          }
        }
        return;
      }

      var actionBtn = evt.target.closest('[data-lab-action]');
      if (!actionBtn) return;
      var action = actionBtn.getAttribute('data-lab-action');

      if (action === 'add-row') {
        rows.push({
          id: 'custom-' + (rows.length + 1),
          category: 'Custom',
          label: 'Custom assumption item',
          unitName: 'units',
          unitPriceUsd: 0.01,
          freeTierUnits: 0,
          unitsPerDeliverable: 1,
          deliverablesPerMonth: 10,
          referenceDate: '2026-11-28',
          sourceLabel: 'User assumption',
          sourceUrl: ''
        });
        renderRows();
        announce(statusEl, 'Added new editable budget row.');
      } else if (action === 'load-sample') {
        rows = BP.getDefaultAssumptions();
        renderRows();
        announce(statusEl, 'Loaded dated default vendor assumptions.');
      } else if (action === 'reset') {
        rows = [];
        renderRows();
        announce(statusEl, 'Cleared all budget rows.');
      } else if (action === 'download-csv' && lastResult) {
        downloadFile('ai-production-budget.csv', BP.exportBudgetCsv(lastResult), 'text/csv;charset=utf-8', statusEl);
      } else if (action === 'download-json' && lastResult) {
        downloadFile('ai-production-budget.json', BP.exportBudgetJson(lastResult), 'application/json;charset=utf-8', statusEl);
      } else if (action === 'copy-json' && lastResult) {
        copyText(BP.exportBudgetJson(lastResult), 'budget estimate JSON', statusEl);
      }
    });

    renderRows();
  }

  function bootstrap() {
    var toolRoot = document.querySelector('[data-lab-tool]');
    if (!toolRoot) return;
    var toolName = toolRoot.getAttribute('data-lab-tool');
    if (toolName === 'prompt-builder') initPromptBuilder(toolRoot);
    else if (toolName === 'shot-list') initShotList(toolRoot);
    else if (toolName === 'template-validator') initTemplateValidator(toolRoot);
    else if (toolName === 'stack-matcher') initStackMatcher(toolRoot);
    else if (toolName === 'caption-validator') initCaptionValidator(toolRoot);
    else if (toolName === 'budget-planner') initBudgetPlanner(toolRoot);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
}(typeof globalThis !== 'undefined' ? globalThis : window));
