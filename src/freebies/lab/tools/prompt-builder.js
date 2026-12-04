(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./common.js'));
  } else {
    root.RiverLab = root.RiverLab || {};
    root.RiverLab.PromptBuilder = factory(root.RiverLab.Common);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Common) {
  'use strict';

  var VAR_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  var OUTPUT_FORMATS = ['plain_text', 'markdown', 'json'];

  function normalizeConstraints(constraints) {
    if (Array.isArray(constraints)) {
      var out = [];
      for (var i = 0; i < constraints.length; i++) {
        var item = String(constraints[i] === null || constraints[i] === undefined ? '' : constraints[i]).trim();
        if (item) out.push(item.replace(/^[-*]\s+/, ''));
      }
      return out;
    }
    if (typeof constraints === 'string') {
      var lines = constraints.split(/\r?\n/);
      var list = [];
      for (var j = 0; j < lines.length; j++) {
        var line = lines[j].trim().replace(/^[-*]\s+/, '');
        if (line) list.push(line);
      }
      return list;
    }
    return [];
  }

  function extractVariables(text) {
    if (typeof text !== 'string' || !text) return [];
    var seen = Object.create(null);
    var ordered = [];
    VAR_RE.lastIndex = 0;
    var match;
    while ((match = VAR_RE.exec(text)) !== null) {
      var name = match[1];
      if (!Common.isDangerousKey(name) && !seen[name]) {
        seen[name] = true;
        ordered.push(name);
      }
    }
    return ordered;
  }

  function extractVariablesFromPrompt(spec) {
    var input = spec && typeof spec === 'object' ? spec : {};
    var constraints = normalizeConstraints(input.constraints);
    var chunks = [
      String(input.role || ''),
      String(input.context || ''),
      String(input.task || ''),
      constraints.join('\n'),
      String(input.outputSchema || '')
    ];
    return extractVariables(chunks.join('\n'));
  }

  function buildSafeValueMap(variables) {
    var map = Object.create(null);
    if (!variables || typeof variables !== 'object' || Array.isArray(variables)) {
      return map;
    }
    var keys = Object.keys(variables);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (Common.isDangerousKey(key)) continue;
      if (!Common.hasOwn(variables, key)) continue;
      var rawVal = variables[key];
      if (rawVal === null || rawVal === undefined) continue;
      var strVal = String(rawVal);
      if (strVal.trim().length > 0) {
        map[key] = strVal;
      }
    }
    return map;
  }

  /**
   * Single-pass substitution: substituted values containing {{x}} are never re-expanded.
   */
  function interpolateSinglePass(text, safeMap) {
    if (typeof text !== 'string' || !text) return '';
    return text.replace(VAR_RE, function (fullMatch, name) {
      if (Common.isDangerousKey(name)) return fullMatch;
      if (Object.prototype.hasOwnProperty.call(safeMap, name)) {
        return safeMap[name];
      }
      return fullMatch;
    });
  }

  function normalizeOutputFormat(fmt) {
    var clean = typeof fmt === 'string' ? fmt.trim().toLowerCase() : 'markdown';
    return OUTPUT_FORMATS.indexOf(clean) !== -1 ? clean : 'markdown';
  }

  function compilePrompt(spec) {
    var input = spec && typeof spec === 'object' ? spec : {};
    var rawRole = typeof input.role === 'string' ? input.role.trim() : '';
    var rawContext = typeof input.context === 'string' ? input.context.trim() : '';
    var rawTask = typeof input.task === 'string' ? input.task.trim() : '';
    var rawConstraints = normalizeConstraints(input.constraints);
    var outputFormat = normalizeOutputFormat(input.outputFormat);
    var rawOutputSchema = typeof input.outputSchema === 'string' ? input.outputSchema.trim() : '';

    var definedVars = extractVariablesFromPrompt({
      role: rawRole,
      context: rawContext,
      task: rawTask,
      constraints: rawConstraints,
      outputSchema: rawOutputSchema
    });

    var valueMap = buildSafeValueMap(input.variables);
    var resolvedVariables = [];
    var unresolvedVariables = [];
    for (var i = 0; i < definedVars.length; i++) {
      var varName = definedVars[i];
      if (Object.prototype.hasOwnProperty.call(valueMap, varName)) {
        resolvedVariables.push(varName);
      } else {
        unresolvedVariables.push(varName);
      }
    }

    var definedSet = Object.create(null);
    for (var d = 0; d < definedVars.length; d++) {
      definedSet[definedVars[d]] = true;
    }
    var unusedVariables = [];
    var providedKeys = Object.keys(valueMap);
    for (var p = 0; p < providedKeys.length; p++) {
      if (!definedSet[providedKeys[p]]) {
        unusedVariables.push(providedKeys[p]);
      }
    }

    var role = interpolateSinglePass(rawRole, valueMap);
    var context = interpolateSinglePass(rawContext, valueMap);
    var task = interpolateSinglePass(rawTask, valueMap);
    var constraints = [];
    for (var c = 0; c < rawConstraints.length; c++) {
      constraints.push(interpolateSinglePass(rawConstraints[c], valueMap));
    }
    var outputSchema = interpolateSinglePass(rawOutputSchema, valueMap);

    var plainSections = [];
    if (role) plainSections.push('ROLE:\n' + role);
    if (context) plainSections.push('CONTEXT:\n' + context);
    if (task) plainSections.push('TASK:\n' + task);
    if (constraints.length > 0) {
      plainSections.push('CONSTRAINTS:\n' + constraints.map(function (line) {
        return '- ' + line;
      }).join('\n'));
    }
    if (outputFormat || outputSchema) {
      var fmtLabel = outputFormat === 'json' ? 'JSON' : (outputFormat === 'plain_text' ? 'Plain Text' : 'Markdown');
      var outBody = 'FORMAT: ' + fmtLabel;
      if (outputSchema) outBody += '\n' + outputSchema;
      plainSections.push('OUTPUT SPECIFICATION:\n' + outBody);
    }
    var plainText = plainSections.join('\n\n');

    var mdSections = ['# Compiled Structured Prompt'];
    if (role) mdSections.push('## Role\n' + role);
    if (context) mdSections.push('## Context\n' + context);
    if (task) mdSections.push('## Task\n' + task);
    if (constraints.length > 0) {
      mdSections.push('## Constraints\n' + constraints.map(function (line) {
        return '- ' + line;
      }).join('\n'));
    }
    if (outputFormat || outputSchema) {
      var mdFmt = outputFormat === 'json' ? 'JSON' : (outputFormat === 'plain_text' ? 'Plain Text' : 'Markdown');
      var schemaBlock = 'Preferred format: `' + mdFmt + '`';
      if (outputSchema) {
        var fence = outputFormat === 'json' ? 'json' : 'text';
        schemaBlock += '\n\n```' + fence + '\n' + outputSchema + '\n```';
      }
      mdSections.push('## Output Specification\n' + schemaBlock);
    }
    var markdown = mdSections.join('\n\n');

    var cleanValues = {};
    for (var k = 0; k < providedKeys.length; k++) {
      cleanValues[providedKeys[k]] = valueMap[providedKeys[k]];
    }

    var jsonObj = {
      schema_version: '1.0.0',
      tool: 'prompt-builder',
      compiled: {
        role: role,
        context: context,
        task: task,
        constraints: constraints,
        output_format: outputFormat,
        output_schema: outputSchema
      },
      variables: {
        defined: definedVars,
        resolved: resolvedVariables,
        unresolved: unresolvedVariables,
        unused: unusedVariables,
        values: cleanValues
      },
      compiled_text: plainText
    };

    return {
      role: role,
      context: context,
      task: task,
      constraints: constraints,
      outputFormat: outputFormat,
      outputSchema: outputSchema,
      variables: {
        defined: definedVars,
        resolved: resolvedVariables,
        unresolved: unresolvedVariables,
        unused: unusedVariables,
        values: cleanValues
      },
      plainText: plainText,
      markdown: markdown,
      json: jsonObj,
      jsonString: JSON.stringify(jsonObj, null, 2)
    };
  }

  function getSamplePrompt() {
    return {
      role: 'You are a plain-language technical editor helping {{audience}} ship accessible web pages.',
      context: 'We are reviewing a landing page for {{project_name}} aimed at mobile visitors on slow connections.',
      task: 'Produce a prioritized 5-item checklist covering heading hierarchy, tap target size, contrast, and {{focus_area}}.',
      constraints: [
        'Use plain everyday language without jargon.',
        'Flag any assumption that requires manual verification.',
        'Keep each checklist item under 25 words.'
      ].join('\n'),
      outputFormat: 'json',
      outputSchema: '{\n  "checklist": [\n    { "priority": 1, "item": "string", "manual_check": "string" }\n  ],\n  "word_budget_ok": true\n}',
      variables: {
        audience: 'independent small-business owners',
        project_name: 'a neighborhood bakery menu page',
        focus_area: 'keyboard focus visibility'
      }
    };
  }

  function getExampleOutput() {
    return compilePrompt(getSamplePrompt());
  }

  return {
    OUTPUT_FORMATS: OUTPUT_FORMATS,
    extractVariables: extractVariables,
    extractVariablesFromPrompt: extractVariablesFromPrompt,
    interpolateSinglePass: interpolateSinglePass,
    compilePrompt: compilePrompt,
    getSamplePrompt: getSamplePrompt,
    getExampleOutput: getExampleOutput
  };
}));
