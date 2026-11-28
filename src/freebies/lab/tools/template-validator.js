(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./common.js'));
  } else {
    root.RiverLab = root.RiverLab || {};
    root.RiverLab.TemplateValidator = factory(root.RiverLab.Common);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Common) {
  'use strict';

  var VAR_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  var MAX_SCHEMA_DEPTH = 32;
  var MAX_PATTERN_LENGTH = 256;
  var MAX_INPUT_BYTES = Common.DEFAULT_MAX_JSON_BYTES;

  function extractTemplateVariables(templateText) {
    if (typeof templateText !== 'string' || !templateText) return [];
    var seen = Object.create(null);
    var ordered = [];
    VAR_RE.lastIndex = 0;
    var match;
    while ((match = VAR_RE.exec(templateText)) !== null) {
      var name = match[1];
      if (!Common.isDangerousKey(name) && !seen[name]) {
        seen[name] = true;
        ordered.push(name);
      }
    }
    return ordered;
  }

  function testTemplate(templateText, valuesInput, maxBytes) {
    var template = typeof templateText === 'string' ? templateText : '';
    var errors = [];
    var parsedValues = {};
    var securityWarnings = [];

    if (typeof valuesInput === 'string') {
      if (valuesInput.trim().length > 0) {
        var parsed = Common.safeJsonParse(valuesInput, maxBytes || MAX_INPUT_BYTES);
        if (!parsed.ok) {
          errors.push({
            path: '$variables',
            message: parsed.error,
            keyword: 'json'
          });
        } else {
          if (parsed.strippedKeys && parsed.strippedKeys.length > 0) {
            securityWarnings.push('Blocked unsafe property key(s): ' + parsed.strippedKeys.join(', '));
            errors.push({
              path: '$variables',
              message: 'Rejected unsafe property key(s): ' + parsed.strippedKeys.join(', '),
              keyword: 'prototypePollution'
            });
          }
          if (parsed.value && typeof parsed.value === 'object' && !Array.isArray(parsed.value)) {
            parsedValues = parsed.value;
          } else {
            errors.push({
              path: '$variables',
              message: 'Variables JSON must be a plain object mapping variable names to values.',
              keyword: 'type'
            });
          }
        }
      }
    } else if (valuesInput && typeof valuesInput === 'object' && !Array.isArray(valuesInput)) {
      parsedValues = valuesInput;
    } else if (valuesInput !== undefined && valuesInput !== null) {
      errors.push({
        path: '$variables',
        message: 'Variables must be an object or JSON string.',
        keyword: 'type'
      });
    }

    var safeMap = Object.create(null);
    var rawKeys = Object.keys(parsedValues);
    for (var i = 0; i < rawKeys.length; i++) {
      var key = rawKeys[i];
      if (!Common.hasOwn(parsedValues, key)) continue;
      if (Common.isDangerousKey(key)) {
        securityWarnings.push('Blocked unsafe property key: ' + key);
        errors.push({
          path: '$variables.' + key,
          message: 'Rejected unsafe property key: ' + key,
          keyword: 'prototypePollution'
        });
        continue;
      }
      var val = parsedValues[key];
      if (val !== undefined && val !== null) {
        var strVal = typeof val === 'object' ? JSON.stringify(val) : String(val);
        if (strVal.trim().length > 0) {
          safeMap[key] = strVal;
        }
      }
    }

    var templateVars = extractTemplateVariables(template);
    var missingVariables = [];
    var resolvedVariables = [];
    var templateSet = Object.create(null);

    for (var t = 0; t < templateVars.length; t++) {
      var varName = templateVars[t];
      templateSet[varName] = true;
      if (Object.prototype.hasOwnProperty.call(safeMap, varName)) {
        resolvedVariables.push(varName);
      } else {
        missingVariables.push(varName);
      }
    }

    var unusedVariables = [];
    var providedKeys = Object.keys(safeMap);
    for (var p = 0; p < providedKeys.length; p++) {
      if (!templateSet[providedKeys[p]]) {
        unusedVariables.push(providedKeys[p]);
      }
    }

    // Single-pass interpolation: values containing {{other}} are never re-expanded.
    var rendered = template.replace(VAR_RE, function (fullMatch, name) {
      if (Common.isDangerousKey(name)) return fullMatch;
      if (Object.prototype.hasOwnProperty.call(safeMap, name)) {
        return safeMap[name];
      }
      return fullMatch;
    });

    return {
      valid: errors.length === 0 && missingVariables.length === 0,
      templateVariables: templateVars,
      resolvedVariables: resolvedVariables,
      missingVariables: missingVariables,
      unusedVariables: unusedVariables,
      rendered: rendered,
      errors: errors,
      securityWarnings: securityWarnings
    };
  }

  function getJsonType(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return 'number';
      return Number.isInteger(value) ? 'integer' : 'number';
    }
    return typeof value;
  }

  function matchesSchemaType(value, expected) {
    var actual = getJsonType(value);
    if (expected === 'number') {
      return typeof value === 'number' && Number.isFinite(value);
    }
    return actual === expected;
  }

  function safeDeepEqual(a, b, depth) {
    if ((depth || 0) > MAX_SCHEMA_DEPTH) return false;
    if (a === b) return true;
    if (a === null || b === null || typeof a !== typeof b) return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) {
        if (!safeDeepEqual(a[i], b[i], (depth || 0) + 1)) return false;
      }
      return true;
    }
    if (typeof a === 'object') {
      var keysA = Object.keys(a).filter(function (k) {
        return Common.hasOwn(a, k) && !Common.isDangerousKey(k);
      }).sort();
      var keysB = Object.keys(b).filter(function (k) {
        return Common.hasOwn(b, k) && !Common.isDangerousKey(k);
      }).sort();
      if (keysA.length !== keysB.length) return false;
      for (var j = 0; j < keysA.length; j++) {
        if (keysA[j] !== keysB[j]) return false;
        if (!safeDeepEqual(a[keysA[j]], b[keysB[j]], (depth || 0) + 1)) return false;
      }
      return true;
    }
    return false;
  }

  function isMultipleOf(value, step) {
    if (typeof value !== 'number' || typeof step !== 'number' || !Number.isFinite(value) || !Number.isFinite(step) || step <= 0) {
      return false;
    }
    if (Number.isInteger(value) && Number.isInteger(step)) {
      return value % step === 0;
    }
    var quotient = value / step;
    var nearest = Math.round(quotient);
    return Math.abs(quotient - nearest) < 1e-9;
  }

  function parseQuantifierAt(pattern, idx) {
    if (idx >= pattern.length) return null;
    var ch = pattern.charAt(idx);
    if (ch === '+' || ch === '*') {
      var nextIdx = idx + 1;
      if (nextIdx < pattern.length && pattern.charAt(nextIdx) === '?') {
        nextIdx += 1;
      }
      return { unbounded: true, variable: true, canRepeatMultiple: true, nextIndex: nextIdx };
    }
    if (ch === '?') {
      var qNext = idx + 1;
      if (qNext < pattern.length && pattern.charAt(qNext) === '?') {
        qNext += 1;
      }
      return { unbounded: false, variable: true, canRepeatMultiple: false, nextIndex: qNext };
    }
    if (ch === '{') {
      var m = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(idx));
      if (!m) return null;
      var min = Number(m[1]);
      var hasComma = pattern.slice(idx, idx + m[0].length).indexOf(',') !== -1;
      var maxStr = m[2];
      var bNext = idx + m[0].length;
      if (bNext < pattern.length && pattern.charAt(bNext) === '?') {
        bNext += 1;
      }
      if (!hasComma) {
        return { unbounded: false, variable: false, canRepeatMultiple: false, nextIndex: bNext };
      }
      if (maxStr === '') {
        return { unbounded: true, variable: true, canRepeatMultiple: true, nextIndex: bNext };
      }
      var max = Number(maxStr);
      var isVariable = max > min;
      return {
        unbounded: isVariable && max >= 5,
        variable: isVariable,
        canRepeatMultiple: isVariable && max >= 2,
        nextIndex: bNext
      };
    }
    return null;
  }

  function makeScannerFrame() {
    return {
      hasUnboundedQuantifier: false,
      hasVariableQuantifier: false,
      hasAlternation: false,
      unboundedCount: 0,
      wildcardUnboundedCount: 0
    };
  }

  function isPotentiallyUnsafeRegex(pattern) {
    if (pattern.length > MAX_PATTERN_LENGTH) {
      return 'Pattern exceeds ' + MAX_PATTERN_LENGTH + '-character safety cap.';
    }

    var stack = [makeScannerFrame()];
    var prevWasUnboundedQuantifier = false;
    var lastAtomIsWildcard = false;
    var i = 0;

    while (i < pattern.length) {
      var ch = pattern.charAt(i);

      if (ch === '\\') {
        var esc = pattern.charAt(i + 1);
        lastAtomIsWildcard = esc === 's' || esc === 'S' || esc === 'w' || esc === 'W' || esc === 'd' || esc === 'D';
        i += 2;
        prevWasUnboundedQuantifier = false;
        continue;
      }

      if (ch === '[') {
        var ccStart = i + 1;
        i += 1;
        while (i < pattern.length) {
          var cc = pattern.charAt(i);
          if (cc === '\\') {
            i += 2;
            continue;
          }
          if (cc === ']') {
            i += 1;
            break;
          }
          i += 1;
        }
        var ccBody = pattern.slice(ccStart, Math.max(ccStart, i - 1));
        lastAtomIsWildcard = /\\s\\S|\\S\\s|\\w\\W|\\W\\w|\\d\\D|\\D\\d/.test(ccBody);
        prevWasUnboundedQuantifier = false;
        continue;
      }

      if (ch === '(') {
        stack.push(makeScannerFrame());
        if (pattern.charAt(i + 1) === '?') {
          if (pattern.slice(i, i + 4) === '(?<=' || pattern.slice(i, i + 4) === '(?<!') {
            i += 4;
          } else if (pattern.slice(i, i + 3) === '(?:' || pattern.slice(i, i + 3) === '(?=' || pattern.slice(i, i + 3) === '(?!') {
            i += 3;
          } else if (pattern.slice(i, i + 3) === '(?<') {
            var closeName = pattern.indexOf('>', i + 3);
            i = closeName !== -1 ? closeName + 1 : i + 3;
          } else {
            i += 2;
          }
        } else {
          i += 1;
        }
        lastAtomIsWildcard = false;
        prevWasUnboundedQuantifier = false;
        continue;
      }

      if (ch === ')') {
        var frame = stack.length > 1 ? stack.pop() : null;
        var parentFrame = stack[stack.length - 1];
        var q = parseQuantifierAt(pattern, i + 1);
        if (q) {
          if (q.canRepeatMultiple) {
            if (frame && (frame.hasUnboundedQuantifier || frame.hasVariableQuantifier)) {
              return 'Pattern contains nested quantifiers blocked to prevent ReDoS.';
            }
            if (frame && frame.hasAlternation) {
              return 'Pattern contains quantified alternation blocked to prevent ReDoS.';
            }
          }
          if (q.unbounded) {
            parentFrame.hasUnboundedQuantifier = true;
            parentFrame.unboundedCount += 1;
            if (parentFrame.unboundedCount >= 4) {
              return 'Pattern contains excessive sequential quantifiers blocked to prevent ReDoS.';
            }
          }
          if (q.variable) {
            parentFrame.hasVariableQuantifier = true;
          }
          if (frame) {
            if (frame.hasUnboundedQuantifier) parentFrame.hasUnboundedQuantifier = true;
            if (frame.hasVariableQuantifier) parentFrame.hasVariableQuantifier = true;
            if (!q.canRepeatMultiple && frame.hasAlternation) parentFrame.hasAlternation = true;
          }
          lastAtomIsWildcard = false;
          prevWasUnboundedQuantifier = q.unbounded;
          i = q.nextIndex;
          continue;
        }

        if (frame) {
          if (frame.hasUnboundedQuantifier) parentFrame.hasUnboundedQuantifier = true;
          if (frame.hasVariableQuantifier) parentFrame.hasVariableQuantifier = true;
          if (frame.hasAlternation) parentFrame.hasAlternation = true;
        }
        lastAtomIsWildcard = false;
        prevWasUnboundedQuantifier = false;
        i += 1;
        continue;
      }

      if (ch === '|') {
        stack[stack.length - 1].hasAlternation = true;
        lastAtomIsWildcard = false;
        prevWasUnboundedQuantifier = false;
        i += 1;
        continue;
      }

      var atomQ = parseQuantifierAt(pattern, i);
      if (atomQ) {
        if (prevWasUnboundedQuantifier) {
          return 'Pattern contains adjacent or chained quantifiers blocked to prevent ReDoS.';
        }
        var cur = stack[stack.length - 1];
        if (atomQ.unbounded) {
          cur.hasUnboundedQuantifier = true;
          cur.unboundedCount += 1;
          if (lastAtomIsWildcard) {
            cur.wildcardUnboundedCount += 1;
            if (cur.wildcardUnboundedCount >= 2) {
              return 'Pattern contains multiple wildcard quantifiers blocked to prevent ReDoS.';
            }
          }
          if (cur.unboundedCount >= 4) {
            return 'Pattern contains excessive sequential quantifiers blocked to prevent ReDoS.';
          }
        }
        if (atomQ.variable) {
          cur.hasVariableQuantifier = true;
        }
        lastAtomIsWildcard = false;
        prevWasUnboundedQuantifier = atomQ.unbounded;
        i = atomQ.nextIndex;
        continue;
      }

      lastAtomIsWildcard = ch === '.';
      prevWasUnboundedQuantifier = false;
      i += 1;
    }

    return null;
  }

  function collectDangerousKeys(obj, loc, errors, depth) {
    var d = depth || 0;
    if (d > MAX_SCHEMA_DEPTH) {
      errors.push({
        path: loc,
        message: 'Maximum inspection depth (' + MAX_SCHEMA_DEPTH + ') exceeded.',
        keyword: 'maxDepth'
      });
      return;
    }
    if (Array.isArray(obj)) {
      for (var i = 0; i < obj.length; i++) {
        collectDangerousKeys(obj[i], loc + '[' + i + ']', errors, d + 1);
        if (errors.length >= 20) return;
      }
      return;
    }
    if (obj !== null && typeof obj === 'object') {
      var names = Object.getOwnPropertyNames(obj);
      for (var n = 0; n < names.length; n++) {
        var name = names[n];
        if (Common.isDangerousKey(name)) {
          errors.push({
            path: loc + '.' + name,
            message: 'Rejected unsafe property key "' + name + '".',
            keyword: 'prototypePollution'
          });
        } else {
          collectDangerousKeys(obj[name], loc + '.' + name, errors, d + 1);
        }
        if (errors.length >= 20) return;
      }
    }
  }

  function validateNode(value, schema, path, errors, depth) {
    if (depth > MAX_SCHEMA_DEPTH) {
      errors.push({
        path: path,
        message: 'Maximum schema validation depth (' + MAX_SCHEMA_DEPTH + ') exceeded.',
        keyword: 'maxDepth'
      });
      return;
    }

    if (typeof schema === 'boolean') {
      if (!schema) {
        errors.push({
          path: path,
          message: 'Schema is false; value is disallowed.',
          keyword: 'falseSchema'
        });
      }
      return;
    }

    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
      errors.push({
        path: path,
        message: 'Invalid schema node; expected object or boolean.',
        keyword: 'schema'
      });
      return;
    }

    if (Array.isArray(schema.allOf)) {
      for (var ai = 0; ai < schema.allOf.length; ai++) {
        validateNode(value, schema.allOf[ai], path, errors, depth + 1);
      }
    }

    if (Array.isArray(schema.anyOf)) {
      var anyMatched = false;
      for (var yi = 0; yi < schema.anyOf.length; yi++) {
        var branchErrs = [];
        validateNode(value, schema.anyOf[yi], path, branchErrs, depth + 1);
        if (branchErrs.length === 0) {
          anyMatched = true;
          break;
        }
      }
      if (!anyMatched) {
        errors.push({
          path: path,
          message: 'Value did not satisfy any branch in anyOf.',
          keyword: 'anyOf'
        });
      }
    }

    if (Array.isArray(schema.oneOf)) {
      var oneMatches = 0;
      for (var oi = 0; oi < schema.oneOf.length; oi++) {
        var oneErrs = [];
        validateNode(value, schema.oneOf[oi], path, oneErrs, depth + 1);
        if (oneErrs.length === 0) oneMatches += 1;
      }
      if (oneMatches !== 1) {
        errors.push({
          path: path,
          message: 'Value must match exactly 1 schema in oneOf (matched ' + oneMatches + ').',
          keyword: 'oneOf'
        });
      }
    }

    if (schema.type !== undefined) {
      var allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
      var typeOk = false;
      for (var ti = 0; ti < allowed.length; ti++) {
        if (matchesSchemaType(value, allowed[ti])) {
          typeOk = true;
          break;
        }
      }
      if (!typeOk) {
        errors.push({
          path: path,
          message: 'Expected type ' + allowed.join(' | ') + ', got ' + getJsonType(value) + '.',
          keyword: 'type'
        });
        return;
      }
    }

    if (Common.hasOwn(schema, 'const')) {
      if (!safeDeepEqual(value, schema.const, 0)) {
        errors.push({
          path: path,
          message: 'Value must equal const ' + JSON.stringify(schema.const) + '.',
          keyword: 'const'
        });
      }
    }

    if (Array.isArray(schema.enum)) {
      var inEnum = false;
      for (var ei = 0; ei < schema.enum.length; ei++) {
        if (safeDeepEqual(value, schema.enum[ei], 0)) {
          inEnum = true;
          break;
        }
      }
      if (!inEnum) {
        errors.push({
          path: path,
          message: 'Value ' + JSON.stringify(value) + ' is not in allowed enum.',
          keyword: 'enum'
        });
      }
    }

    if (typeof value === 'string') {
      if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
        errors.push({
          path: path,
          message: 'String length ' + value.length + ' is less than minLength ' + schema.minLength + '.',
          keyword: 'minLength'
        });
      }
      if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
        errors.push({
          path: path,
          message: 'String length ' + value.length + ' exceeds maxLength ' + schema.maxLength + '.',
          keyword: 'maxLength'
        });
      }
      if (typeof schema.pattern === 'string') {
        var safetyIssue = isPotentiallyUnsafeRegex(schema.pattern);
        if (safetyIssue) {
          errors.push({
            path: path,
            message: safetyIssue,
            keyword: 'pattern'
          });
        } else {
          try {
            var re = new RegExp(schema.pattern);
            if (!re.test(value)) {
              errors.push({
                path: path,
                message: 'String does not match pattern /' + schema.pattern + '/.',
                keyword: 'pattern'
              });
            }
          } catch (err) {
            errors.push({
              path: path,
              message: 'Invalid regex pattern: ' + (err && err.message ? err.message : 'syntax error'),
              keyword: 'pattern'
            });
          }
        }
      }
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      if (typeof schema.minimum === 'number' && value < schema.minimum) {
        errors.push({
          path: path,
          message: 'Value ' + value + ' is less than minimum ' + schema.minimum + '.',
          keyword: 'minimum'
        });
      }
      if (typeof schema.maximum === 'number' && value > schema.maximum) {
        errors.push({
          path: path,
          message: 'Value ' + value + ' exceeds maximum ' + schema.maximum + '.',
          keyword: 'maximum'
        });
      }
      if (typeof schema.exclusiveMinimum === 'number' && value <= schema.exclusiveMinimum) {
        errors.push({
          path: path,
          message: 'Value ' + value + ' must be strictly greater than ' + schema.exclusiveMinimum + '.',
          keyword: 'exclusiveMinimum'
        });
      }
      if (typeof schema.exclusiveMaximum === 'number' && value >= schema.exclusiveMaximum) {
        errors.push({
          path: path,
          message: 'Value ' + value + ' must be strictly less than ' + schema.exclusiveMaximum + '.',
          keyword: 'exclusiveMaximum'
        });
      }
      if (typeof schema.multipleOf === 'number' && !isMultipleOf(value, schema.multipleOf)) {
        errors.push({
          path: path,
          message: 'Value ' + value + ' is not a multiple of ' + schema.multipleOf + '.',
          keyword: 'multipleOf'
        });
      }
    }

    if (Array.isArray(value)) {
      if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
        errors.push({
          path: path,
          message: 'Array length ' + value.length + ' is less than minItems ' + schema.minItems + '.',
          keyword: 'minItems'
        });
      }
      if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
        errors.push({
          path: path,
          message: 'Array length ' + value.length + ' exceeds maxItems ' + schema.maxItems + '.',
          keyword: 'maxItems'
        });
      }
      if (schema.uniqueItems === true) {
        for (var u1 = 0; u1 < value.length; u1++) {
          var dupFound = false;
          for (var u2 = u1 + 1; u2 < value.length; u2++) {
            if (safeDeepEqual(value[u1], value[u2], 0)) {
              errors.push({
                path: path + '[' + u2 + ']',
                message: 'Duplicate item at index ' + u2 + ' violates uniqueItems.',
                keyword: 'uniqueItems'
              });
              dupFound = true;
              break;
            }
          }
          if (dupFound) break;
        }
      }
      if (schema.items !== undefined) {
        for (var idx = 0; idx < value.length; idx++) {
          validateNode(value[idx], schema.items, path + '[' + idx + ']', errors, depth + 1);
        }
      }
    }

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      var propKeys = Object.keys(value).filter(function (k) {
        return Common.hasOwn(value, k) && !Common.isDangerousKey(k);
      });

      if (typeof schema.minProperties === 'number' && propKeys.length < schema.minProperties) {
        errors.push({
          path: path,
          message: 'Object has ' + propKeys.length + ' properties, fewer than minProperties ' + schema.minProperties + '.',
          keyword: 'minProperties'
        });
      }
      if (typeof schema.maxProperties === 'number' && propKeys.length > schema.maxProperties) {
        errors.push({
          path: path,
          message: 'Object has ' + propKeys.length + ' properties, exceeding maxProperties ' + schema.maxProperties + '.',
          keyword: 'maxProperties'
        });
      }

      if (Array.isArray(schema.required)) {
        for (var r = 0; r < schema.required.length; r++) {
          var reqKey = schema.required[r];
          if (Common.isDangerousKey(reqKey)) {
            errors.push({
              path: path + '.' + String(reqKey),
              message: 'Rejected unsafe property key in schema.required: "' + String(reqKey) + '".',
              keyword: 'prototypePollution'
            });
            continue;
          }
          if (!Common.hasOwn(value, reqKey)) {
            errors.push({
              path: path + '.' + reqKey,
              message: 'Missing required property "' + reqKey + '".',
              keyword: 'required'
            });
          }
        }
      }

      var props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
      for (var pk = 0; pk < propKeys.length; pk++) {
        var key = propKeys[pk];
        if (Common.hasOwn(props, key)) {
          validateNode(value[key], props[key], path + '.' + key, errors, depth + 1);
        } else if (schema.additionalProperties === false) {
          errors.push({
            path: path + '.' + key,
            message: 'Unexpected additional property "' + key + '".',
            keyword: 'additionalProperties'
          });
        } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
          validateNode(value[key], schema.additionalProperties, path + '.' + key, errors, depth + 1);
        }
      }
    }
  }

  function validateJsonSchema(dataInput, schemaInput, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var maxBytes = typeof opts.maxBytes === 'number' && opts.maxBytes > 0 ? opts.maxBytes : MAX_INPUT_BYTES;
    var errors = [];
    var parsedData = null;
    var parsedSchema = null;

    if (typeof dataInput === 'string') {
      var dataRes = Common.safeJsonParse(dataInput, maxBytes);
      if (!dataRes.ok) {
        errors.push({ path: '$', message: 'Data JSON error: ' + dataRes.error, keyword: 'json' });
      } else {
        parsedData = dataRes.value;
        if (dataRes.strippedKeys && dataRes.strippedKeys.length > 0) {
          errors.push({
            path: '$',
            message: 'Rejected unsafe property key(s) in data: ' + dataRes.strippedKeys.join(', '),
            keyword: 'prototypePollution'
          });
        }
      }
    } else if (dataInput !== undefined) {
      collectDangerousKeys(dataInput, '$', errors, 0);
      parsedData = dataInput;
    } else {
      errors.push({ path: '$', message: 'Data input is required.', keyword: 'json' });
    }

    if (typeof schemaInput === 'string') {
      var schemaRes = Common.safeJsonParse(schemaInput, maxBytes);
      if (!schemaRes.ok) {
        errors.push({ path: '$schema', message: 'Schema JSON error: ' + schemaRes.error, keyword: 'schema' });
      } else {
        parsedSchema = schemaRes.value;
        if (schemaRes.strippedKeys && schemaRes.strippedKeys.length > 0) {
          errors.push({
            path: '$schema',
            message: 'Rejected unsafe property key(s) in schema: ' + schemaRes.strippedKeys.join(', '),
            keyword: 'prototypePollution'
          });
        }
      }
    } else if (schemaInput !== undefined) {
      collectDangerousKeys(schemaInput, '$schema', errors, 0);
      parsedSchema = schemaInput;
    } else {
      errors.push({ path: '$schema', message: 'Schema input is required.', keyword: 'schema' });
    }

    if (errors.length === 0) {
      validateNode(parsedData, parsedSchema, '$', errors, 0);
    }

    return {
      valid: errors.length === 0,
      errors: errors,
      parsedData: parsedData,
      parsedSchema: parsedSchema
    };
  }

  function getSampleTemplateCase() {
    return {
      template: 'Project: {{project_name}}\nOwner: {{owner_name}}\nDeliverable: {{deliverable}}\nTarget runtime: {{runtime}}',
      variablesJson: JSON.stringify({
        project_name: 'Barangay Clinic Queue Board',
        owner_name: 'Maria Santos',
        deliverable: 'Static HTML status page',
        runtime: 'Offline tablet browser',
        notes: 'Not referenced in template'
      }, null, 2),
      dataJson: JSON.stringify({
        project_name: 'Barangay Clinic Queue Board',
        max_items: 12,
        offline_ready: true,
        tags: ['clinic', 'accessibility']
      }, null, 2),
      schemaJson: JSON.stringify({
        type: 'object',
        required: ['project_name', 'max_items', 'offline_ready'],
        additionalProperties: false,
        properties: {
          project_name: { type: 'string', minLength: 3, maxLength: 80 },
          max_items: { type: 'integer', minimum: 1, maximum: 50 },
          offline_ready: { type: 'boolean' },
          tags: {
            type: 'array',
            minItems: 1,
            maxItems: 5,
            uniqueItems: true,
            items: { type: 'string', pattern: '^[a-z0-9-]+$' }
          }
        }
      }, null, 2)
    };
  }

  function getExampleOutput() {
    var sample = getSampleTemplateCase();
    return {
      templateResult: testTemplate(sample.template, sample.variablesJson),
      schemaResult: validateJsonSchema(sample.dataJson, sample.schemaJson)
    };
  }

  return {
    MAX_SCHEMA_DEPTH: MAX_SCHEMA_DEPTH,
    MAX_PATTERN_LENGTH: MAX_PATTERN_LENGTH,
    MAX_INPUT_BYTES: MAX_INPUT_BYTES,
    extractTemplateVariables: extractTemplateVariables,
    testTemplate: testTemplate,
    validateJsonSchema: validateJsonSchema,
    getSampleTemplateCase: getSampleTemplateCase,
    getExampleOutput: getExampleOutput
  };
}));
