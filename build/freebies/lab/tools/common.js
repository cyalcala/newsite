(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RiverLab = root.RiverLab || {};
    root.RiverLab.Common = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_MAX_JSON_BYTES = 262144;

  var BLOCKED_HOSTNAMES = {
    localhost: true,
    'localhost.localdomain': true,
    'ip6-localhost': true,
    'ip6-loopback': true
  };

  var BLOCKED_HOST_SUFFIXES = [
    '.localhost',
    '.local',
    '.internal',
    '.localdomain',
    '.home.arpa'
  ];

  var WINDOWS_RESERVED_NAMES = {
    con: true,
    prn: true,
    aux: true,
    nul: true,
    com1: true,
    com2: true,
    com3: true,
    com4: true,
    com5: true,
    com6: true,
    com7: true,
    com8: true,
    com9: true,
    lpt1: true,
    lpt2: true,
    lpt3: true,
    lpt4: true,
    lpt5: true,
    lpt6: true,
    lpt7: true,
    lpt8: true,
    lpt9: true
  };

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isDangerousKey(key) {
    return key === '__proto__' || key === 'constructor' || key === 'prototype';
  }

  function parseIpv4ToUint32(host) {
    var parts = host.split('.');
    if (parts.length !== 4) return null;
    var value = 0;
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!/^(?:0|[1-9][0-9]{0,2})$/.test(part)) return null;
      var n = Number(part);
      if (!Number.isInteger(n) || n < 0 || n > 255) return null;
      value = ((value << 8) | n) >>> 0;
    }
    return value;
  }

  function isBlockedIpv4Uint32(ip) {
    var a = (ip >>> 24) & 0xff;
    var b = (ip >>> 16) & 0xff;
    var c = (ip >>> 8) & 0xff;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 192 && b === 0 && c === 2) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }

  function expandIpv6Groups(rawAddr) {
    var addr = rawAddr.toLowerCase();
    var zoneIdx = addr.indexOf('%');
    if (zoneIdx !== -1) addr = addr.slice(0, zoneIdx);

    var lastColon = addr.lastIndexOf(':');
    if (lastColon !== -1 && addr.slice(lastColon + 1).indexOf('.') !== -1) {
      var ipv4 = parseIpv4ToUint32(addr.slice(lastColon + 1));
      if (ipv4 === null) return null;
      var hi = ((ipv4 >>> 16) & 0xffff).toString(16);
      var lo = (ipv4 & 0xffff).toString(16);
      addr = addr.slice(0, lastColon + 1) + hi + ':' + lo;
    }

    var halves = addr.split('::');
    if (halves.length > 2) return null;

    function parseSide(side) {
      if (!side) return [];
      var parts = side.split(':');
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        if (!/^[0-9a-f]{1,4}$/.test(parts[i])) return null;
        out.push(Number.parseInt(parts[i], 16));
      }
      return out;
    }

    var left = parseSide(halves[0]);
    if (left === null) return null;

    if (halves.length === 1) {
      return left.length === 8 ? left : null;
    }

    var right = parseSide(halves[1]);
    if (right === null) return null;
    var missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    var zeros = [];
    for (var z = 0; z < missing; z++) zeros.push(0);
    return left.concat(zeros, right);
  }

  function isBlockedIpv6(rawBracketHost) {
    var inner = rawBracketHost.slice(1, -1);
    var groups = expandIpv6Groups(inner);
    if (!groups) return true;

    var allZero = true;
    for (var i = 0; i < 8; i++) {
      if (groups[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) return true;

    var isLoopback = true;
    for (var j = 0; j < 7; j++) {
      if (groups[j] !== 0) {
        isLoopback = false;
        break;
      }
    }
    if (isLoopback && groups[7] === 1) return true;

    if ((groups[0] & 0xfe00) === 0xfc00) return true;
    if ((groups[0] & 0xffc0) === 0xfe80) return true;
    if ((groups[0] & 0xff00) === 0xff00) return true;
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;

    var prefixZero = groups[0] === 0 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0 && groups[4] === 0;
    if (prefixZero && (groups[5] === 0xffff || groups[5] === 0x0000)) {
      var mappedV4 = (((groups[6] << 16) | groups[7]) >>> 0);
      if (isBlockedIpv4Uint32(mappedV4)) return true;
    }

    if (groups[0] === 0 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0 && groups[4] === 0xffff && groups[5] === 0) {
      var transV4 = (((groups[6] << 16) | groups[7]) >>> 0);
      if (isBlockedIpv4Uint32(transV4)) return true;
    }

    if (groups[0] === 0x0064 && groups[1] === 0xff9b && groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0) {
      var nat64V4 = (((groups[6] << 16) | groups[7]) >>> 0);
      if (isBlockedIpv4Uint32(nat64V4)) return true;
    }

    if (groups[0] === 0x0064 && groups[1] === 0xff9b && groups[2] === 0x0001) {
      return true;
    }

    if (groups[0] === 0x2002) {
      var sixToFourV4 = (((groups[1] << 16) | groups[2]) >>> 0);
      if (isBlockedIpv4Uint32(sixToFourV4)) return true;
    }

    if (groups[0] === 0x2001 && groups[1] === 0x0000) {
      var serverIpv4 = (((groups[2] << 16) | groups[3]) >>> 0);
      var xorClientIpv4 = ((((groups[6] ^ 0xffff) << 16) | (groups[7] ^ 0xffff)) >>> 0);
      var rawTailIpv4 = (((groups[6] << 16) | groups[7]) >>> 0);
      if (
        isBlockedIpv4Uint32(serverIpv4) ||
        isBlockedIpv4Uint32(xorClientIpv4) ||
        isBlockedIpv4Uint32(rawTailIpv4)
      ) {
        return true;
      }
    }

    return false;
  }

  function isObfuscatedNumericHost(rawHost) {
    if (!rawHost) return false;
    var h = rawHost.toLowerCase();
    if (/^(?:0x[0-9a-f]+|0[0-7]*|[1-9][0-9]*)$/.test(h)) return true;
    var parts = h.split('.');
    if (parts.length >= 2 && parts.length <= 4) {
      var allNumeric = true;
      for (var i = 0; i < parts.length; i++) {
        if (!/^(?:0x[0-9a-f]+|0[0-7]*|[1-9][0-9]*)$/.test(parts[i])) {
          allNumeric = false;
          break;
        }
      }
      if (allNumeric) {
        if (parts.length !== 4) return true;
        for (var j = 0; j < parts.length; j++) {
          if (parts[j].indexOf('0x') === 0 || (parts[j].length > 1 && parts[j].charAt(0) === '0')) {
            return true;
          }
        }
      }
    }
    return false;
  }

  function extractRawAuthorityHost(rawUrl) {
    var afterScheme = rawUrl.slice('https://'.length);
    var slashIdx = afterScheme.search(/[/?#]/);
    var authority = slashIdx === -1 ? afterScheme : afterScheme.slice(0, slashIdx);
    if (!authority) return '';
    if (authority.indexOf('@') !== -1) return '';
    if (authority.charAt(0) === '[') {
      var endBracket = authority.indexOf(']');
      return endBracket === -1 ? '' : authority.slice(0, endBracket + 1);
    }
    var colonIdx = authority.indexOf(':');
    return colonIdx === -1 ? authority : authority.slice(0, colonIdx);
  }

  /**
   * Mirrors river/shared/eligibility.cjs isSafePublicHttpsUrl().
   */
  function isSafePublicHttpsUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return false;
    if (rawUrl.length === 0 || rawUrl.length > 2048) return false;
    if (rawUrl.trim() !== rawUrl) return false;
    if (/[\s\u0000-\u001f\u007f]/.test(rawUrl)) return false;
    if (rawUrl.indexOf('https://') !== 0) return false;
    if (rawUrl.indexOf('#') !== -1) return false;

    var rawHost = extractRawAuthorityHost(rawUrl);
    if (!rawHost) return false;
    if (isObfuscatedNumericHost(rawHost)) return false;

    var parsed;
    try {
      parsed = new URL(rawUrl);
    } catch (_) {
      return false;
    }

    if (parsed.protocol !== 'https:') return false;
    if (parsed.username !== '' || parsed.password !== '') return false;
    if (parsed.hash !== '') return false;

    var host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (host.charAt(0) === '.' || host.indexOf('..') !== -1) return false;
    if (host.charAt(host.length - 1) === '.') host = host.slice(0, -1);
    if (!host || host.charAt(host.length - 1) === '.') return false;

    if (hasOwn(BLOCKED_HOSTNAMES, host)) return false;
    for (var i = 0; i < BLOCKED_HOST_SUFFIXES.length; i++) {
      var suffix = BLOCKED_HOST_SUFFIXES[i];
      if (host.length >= suffix.length && host.slice(host.length - suffix.length) === suffix) {
        return false;
      }
    }

    if (host.charAt(0) === '[' && host.charAt(host.length - 1) === ']') {
      return !isBlockedIpv6(host);
    }

    var ipv4 = parseIpv4ToUint32(host);
    if (ipv4 !== null) {
      return !isBlockedIpv4Uint32(ipv4);
    }

    if (host.indexOf('.') === -1) return false;
    if (host.indexOf('..') !== -1) return false;

    return true;
  }

  /**
   * Neutralizes spreadsheet formula injection before RFC-4180 quoting.
   */
  function escapeCsvCell(value) {
    var str = value === null || value === undefined ? '' : String(value);
    if (/^\s*[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\n\r]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function getUtf8ByteLength(text) {
    if (typeof Buffer === 'function' && typeof Buffer.byteLength === 'function') {
      return Buffer.byteLength(text, 'utf8');
    }
    if (typeof TextEncoder === 'function') {
      return new TextEncoder().encode(text).length;
    }
    return text.length * 3;
  }

  function stripDangerousKeys(value, strippedKeys, depth) {
    if (depth > 64) {
      return value;
    }
    if (Array.isArray(value)) {
      var arr = new Array(value.length);
      for (var i = 0; i < value.length; i++) {
        arr[i] = stripDangerousKeys(value[i], strippedKeys, depth + 1);
      }
      return arr;
    }
    if (value !== null && typeof value === 'object') {
      var out = {};
      var keys = Object.keys(value);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (isDangerousKey(key)) {
          if (strippedKeys.indexOf(key) === -1) {
            strippedKeys.push(key);
          }
          continue;
        }
        out[key] = stripDangerousKeys(value[key], strippedKeys, depth + 1);
      }
      return out;
    }
    return value;
  }

  /**
   * Parses JSON safely with size limit and prototype-pollution key stripping.
   */
  function safeJsonParse(text, maxBytes) {
    var limit = typeof maxBytes === 'number' && Number.isFinite(maxBytes) && maxBytes > 0
      ? maxBytes
      : DEFAULT_MAX_JSON_BYTES;

    if (typeof text !== 'string') {
      return { ok: false, error: 'JSON input must be a string.', value: null, strippedKeys: [] };
    }
    if (text.trim().length === 0) {
      return { ok: false, error: 'JSON input is empty.', value: null, strippedKeys: [] };
    }
    var bytes = getUtf8ByteLength(text);
    if (bytes > limit) {
      return {
        ok: false,
        error: 'JSON payload (' + bytes + ' bytes) exceeds the ' + limit + '-byte safety limit.',
        value: null,
        strippedKeys: []
      };
    }

    var strippedKeys = [];
    var parsed;
    try {
      parsed = JSON.parse(text, function (key, val) {
        if (isDangerousKey(key)) {
          if (strippedKeys.indexOf(key) === -1) {
            strippedKeys.push(key);
          }
          return undefined;
        }
        return val;
      });
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : 'Invalid JSON syntax.',
        value: null,
        strippedKeys: []
      };
    }

    var clean = stripDangerousKeys(parsed, strippedKeys, 0);
    return { ok: true, value: clean, error: null, strippedKeys: strippedKeys };
  }

  function sanitizeFilename(name, fallback) {
    var safeFallback = typeof fallback === 'string' && fallback.trim() ? fallback.trim() : 'export.txt';
    if (typeof name !== 'string' || !name.trim()) {
      return safeFallback;
    }
    var base = name.trim().replace(/^.*[\\/]/, '');
    base = base.replace(/[^a-zA-Z0-9._-]+/g, '-');
    base = base.replace(/\.{2,}/g, '.').replace(/-{2,}/g, '-');
    base = base.replace(/^[.-]+|[.-]+$/g, '');
    if (!base) {
      return safeFallback;
    }
    var dotIdx = base.indexOf('.');
    var stem = (dotIdx === -1 ? base : base.slice(0, dotIdx)).toLowerCase();
    if (hasOwn(WINDOWS_RESERVED_NAMES, stem)) {
      base = 'file-' + base;
    }
    if (base.length > 80) {
      var extIdx = base.lastIndexOf('.');
      if (extIdx > 0 && base.length - extIdx <= 10) {
        var ext = base.slice(extIdx);
        base = base.slice(0, 80 - ext.length) + ext;
      } else {
        base = base.slice(0, 80);
      }
    }
    return base || safeFallback;
  }

  return {
    DEFAULT_MAX_JSON_BYTES: DEFAULT_MAX_JSON_BYTES,
    hasOwn: hasOwn,
    isDangerousKey: isDangerousKey,
    isSafePublicHttpsUrl: isSafePublicHttpsUrl,
    escapeCsvCell: escapeCsvCell,
    safeJsonParse: safeJsonParse,
    sanitizeFilename: sanitizeFilename
  };
}));
