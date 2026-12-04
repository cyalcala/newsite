'use strict';

// Declarative rule engine for effort modes and quick-win collections.
// Rules are plain JSON (no eval, no regex from data => no code-injection / ReDoS surface).
// Tri-state honesty: a leaf only matches when the catalog field POSITIVELY satisfies it.
// Missing / null / unknown values never match (so "unknown" can never over-claim).

const FIELD_LABELS = Object.freeze({
  'access.class': 'access class',
  'access.registration_required': 'registration required',
  'access.account_required': 'account required',
  'access.upsell': 'paid upsell recorded',
  'access.cost_notes': 'cost notes',
  'requirements.os': 'supported OS',
  'requirements.setup': 'setup type',
  'requirements.phone_friendly': 'phone friendly',
  'requirements.gpu_required': 'GPU required',
  'license.commercial_use': 'commercial use',
  categories: 'categories',
  tags: 'tags',
  resource_type: 'resource type',
  skill_level: 'skill level',
  effort: 'effort mode'
});

const OPS = Object.freeze(['eq', 'in', 'not_in', 'is_true', 'is_false', 'is_null', 'not_null', 'contains', 'not_contains', 'includes_any']);
const MAX_DEPTH = 6;

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function getField(resource, field, virtual) {
  if (typeof field !== 'string') return undefined;
  if (virtual && Object.hasOwn(virtual, field)) return virtual[field];
  if (!Object.hasOwn(FIELD_LABELS, field)) return undefined;
  let cur = resource;
  for (const part of field.split('.')) {
    if (!isPlainObject(cur) || !Object.hasOwn(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

function hasAllKnownFields(resource, rule, virtual, depth = 0) {
  if (!isPlainObject(rule) || depth > MAX_DEPTH) return false;
  if (Array.isArray(rule.all)) return rule.all.length > 0 && rule.all.every((r) => hasAllKnownFields(resource, r, virtual, depth + 1));
  if (Array.isArray(rule.any)) return rule.any.length > 0 && rule.any.every((r) => hasAllKnownFields(resource, r, virtual, depth + 1));
  if (isPlainObject(rule.not)) return hasAllKnownFields(resource, rule.not, virtual, depth + 1);
  const actual = getField(resource, rule.field, virtual);
  return actual !== undefined && actual !== null;
}

function evalLeaf(resource, leaf, virtual) {
  const actual = getField(resource, leaf.field, virtual);
  switch (leaf.op) {
    case 'eq': return actual !== undefined && actual !== null && actual === leaf.value;
    case 'in': return actual !== undefined && actual !== null && Array.isArray(leaf.value) && leaf.value.includes(actual);
    case 'not_in': return actual !== undefined && actual !== null && Array.isArray(leaf.value) && !leaf.value.includes(actual);
    case 'is_true': return actual === true;
    case 'is_false': return actual === false;
    case 'is_null': return actual === null || actual === undefined;
    case 'not_null': return actual !== null && actual !== undefined && actual !== '';
    case 'contains': return typeof actual === 'string' && typeof leaf.value === 'string' && leaf.value !== '' &&
      actual.toLowerCase().includes(leaf.value.toLowerCase());
    case 'not_contains': return typeof actual === 'string' && typeof leaf.value === 'string' && leaf.value !== '' &&
      !actual.toLowerCase().includes(leaf.value.toLowerCase());
    case 'includes_any': return Array.isArray(actual) && Array.isArray(leaf.value) && leaf.value.some((v) => actual.includes(v));
    default: return false;
  }
}

function evaluateRule(resource, rule, virtual = null, depth = 0) {
  if (!isPlainObject(rule) || depth > MAX_DEPTH) return false;
  if (Array.isArray(rule.all)) return rule.all.length > 0 && rule.all.every((r) => evaluateRule(resource, r, virtual, depth + 1));
  if (Array.isArray(rule.any)) return rule.any.length > 0 && rule.any.some((r) => evaluateRule(resource, r, virtual, depth + 1));
  if (isPlainObject(rule.not)) {
    if (depth + 1 > MAX_DEPTH) return false;
    if (!hasAllKnownFields(resource, rule.not, virtual, depth + 1)) return false;
    return !evaluateRule(resource, rule.not, virtual, depth + 1);
  }
  return evalLeaf(resource, rule, virtual);
}

function validateRule(rule, where, issues, depth = 0) {
  if (!isPlainObject(rule)) { issues.push(`${where}: rule must be an object`); return; }
  if (depth > MAX_DEPTH) { issues.push(`${where}: rule nesting too deep`); return; }
  const combinators = ['all', 'any', 'not'].filter((k) => Object.hasOwn(rule, k));
  if (combinators.length > 1) { issues.push(`${where}: rule mixes combinators`); return; }
  if (combinators.length === 1) {
    const k = combinators[0];
    if (k === 'not') validateRule(rule.not, `${where}.not`, issues, depth + 1);
    else if (!Array.isArray(rule[k]) || rule[k].length === 0) issues.push(`${where}.${k}: must be a non-empty array`);
    else rule[k].forEach((r, i) => validateRule(r, `${where}.${k}[${i}]`, issues, depth + 1));
    return;
  }
  if (!Object.hasOwn(FIELD_LABELS, rule.field)) issues.push(`${where}: unknown field "${String(rule.field)}"`);
  if (!OPS.includes(rule.op)) issues.push(`${where}: unknown op "${String(rule.op)}"`);
  if (['in', 'not_in', 'includes_any'].includes(rule.op) && (!Array.isArray(rule.value) || rule.value.length === 0)) {
    issues.push(`${where}: op ${rule.op} needs a non-empty array value`);
  }
  if (['eq', 'contains', 'not_contains'].includes(rule.op) && (rule.value === undefined || rule.value === null || rule.value === '')) {
    issues.push(`${where}: op ${rule.op} needs a value`);
  }
}

function humanValue(v) {
  if (Array.isArray(v)) return v.map(humanValue).join(' or ');
  return String(v).replace(/_/g, ' ');
}

function describeRule(rule, depth = 0) {
  if (!isPlainObject(rule) || depth > MAX_DEPTH) return 'invalid rule';
  if (Array.isArray(rule.all)) return rule.all.map((r) => describeRule(r, depth + 1)).join(' AND ');
  if (Array.isArray(rule.any)) {
    const parts = rule.any.map((r) => describeRule(r, depth + 1));
    return depth === 0 ? parts.join(' OR ') : `(${parts.join(' OR ')})`;
  }
  if (isPlainObject(rule.not)) return `NOT (${describeRule(rule.not, depth + 1)})`;
  const label = Object.hasOwn(FIELD_LABELS, rule.field) ? FIELD_LABELS[rule.field] : String(rule.field);
  switch (rule.op) {
    case 'eq': return `${label} is ${humanValue(rule.value)}`;
    case 'in': return `${label} is ${humanValue(rule.value)}`;
    case 'not_in': return `${label} is not ${humanValue(rule.value)}`;
    case 'is_true': return `${label} is recorded as yes`;
    case 'is_false': return `${label} is recorded as no`;
    case 'is_null': return `${label} is not recorded`;
    case 'not_null': return `${label} is recorded`;
    case 'contains': return `${label} says "${rule.value}"`;
    case 'not_contains': return `${label} does not say "${rule.value}"`;
    case 'includes_any': return `${label} includes ${humanValue(rule.value)}`;
    default: return 'invalid rule';
  }
}

module.exports = { FIELD_LABELS, OPS, evaluateRule, validateRule, describeRule };
