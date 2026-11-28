'use strict';

const { isSafePublicHttpsUrl } = require('../../river/shared/eligibility.cjs');

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function stripControlChars(value) {
  return String(value).replace(CONTROL_CHAR_RE, '');
}

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return stripControlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function escapeXml(value) {
  if (value === null || value === undefined) return '';
  return stripControlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function safeHref(url, fallback = '#') {
  if (typeof url !== 'string' || url.length === 0 || url.length > 2048) {
    return fallback;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f\\]/.test(url)) {
    return fallback;
  }
  if (url.startsWith('/')) {
    if (url.startsWith('//') || url.startsWith('/\\')) {
      return fallback;
    }
    return url;
  }
  if (isSafePublicHttpsUrl(url)) {
    return url;
  }
  return fallback;
}

function formatUnknown(value, fallback = 'Unknown') {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  return String(value);
}

function formatBoolean(value, fallback = 'Unknown') {
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  return fallback;
}

function formatDateIso(iso) {
  if (typeof iso !== 'string' || iso.trim() === '') return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

function formatDateHuman(iso, fallback = 'Unknown') {
  if (typeof iso !== 'string' || iso.trim() === '') return fallback;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return fallback;
  const d = new Date(ms);
  const month = MONTHS_SHORT[d.getUTCMonth()];
  const day = d.getUTCDate();
  const year = d.getUTCFullYear();
  return `${month} ${day}, ${year}`;
}

function slugify(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

module.exports = {
  escapeHtml,
  escapeAttr,
  escapeXml,
  safeInlineJson,
  safeHref,
  formatUnknown,
  formatBoolean,
  formatDateIso,
  formatDateHuman,
  slugify
};
