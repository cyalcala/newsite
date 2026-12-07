// River composition algebra. Pipelines are plain JSON (so they can be stored, exported in
// a Passport and read by agents). No code is ever evaluated from a pipeline.
//
//   node := { tool: id, params?: {...} }                 one capability
//         | { seq: node[] }                              sequential composition (left to right)
//         | { each: node, concurrency?: 1..4 }           map over a list, bounded parallelism
//         | { all: node[], concurrency?: 1..4 }          same input to several nodes -> list of outputs
//         | { branch: { if: predicate, then: node, else: node } }
//         | { repeat: node, max: 1..16, until?: predicate } bounded iteration (T -> T only)
//         | { verify: predicate }                        identity that fails unless predicate holds
//
//   predicate := { kind: 'mime', value } | { kind: 'type', value } | { kind: 'bytesAbove', value }
//              | { kind: 'bytesAtMost', value } | { kind: 'textIncludes', value }
//              | { kind: 'count', op: 'eq'|'gte'|'lte', value } | { kind: 'not', p } | { kind: 'and'|'or', ps: [] }
//
// typecheck() is total and side-effect free; run() refuses any pipeline that does not
// typecheck, and enforces a resource budget (steps, bytes, wall time) plus cancellation.

import { RiverError, fail, isSubtype, isType, conforms, byteSize, execute, toFailure, sniff } from './core.mjs';

export const LIMITS = Object.freeze({ maxDepth: 8, maxNodes: 64, maxRepeat: 16, maxConcurrency: 4 });
export const DEFAULT_BUDGET = Object.freeze({ steps: 400, bytes: 512 * 1024 * 1024, ms: 300000 });

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const list = (t) => t + '[]';
const elem = (t) => (t.endsWith('[]') ? t.slice(0, -2) : null);

/**
 * Infer the output type of `node` given input type `inType`.
 * Returns { ok: true, type } or { ok: false, error: { code, message, path } }.
 */
export function typecheck(node, inType, lookup) {
  let count = 0;
  const walk = (n, t, path, depth) => {
    if (++count > LIMITS.maxNodes) throw new RiverError('PIPELINE', 'Pipeline has too many steps.', path);
    if (depth > LIMITS.maxDepth) throw new RiverError('PIPELINE', 'Pipeline is nested too deeply.', path);
    if (!n || typeof n !== 'object' || Array.isArray(n)) throw new RiverError('PIPELINE', 'Each step must be an object.', path);
    const keys = Object.keys(n);
    if (own(n, 'tool')) {
      const tool = lookup(n.tool);
      if (!tool) throw new RiverError('UNKNOWN_TOOL', `Unknown tool ${String(n.tool).slice(0, 80)}.`, path);
      if (n.params !== undefined && (typeof n.params !== 'object' || n.params === null || Array.isArray(n.params))) throw new RiverError('PIPELINE', 'params must be an object.', path);
      if (tool.input === 'none') {
        if (t !== 'none') throw new RiverError('TYPE', `${tool.title} starts a pipeline; it cannot follow another step.`, path);
      } else if (!isSubtype(t, tool.input)) {
        throw new RiverError('TYPE', `${tool.title} needs ${tool.input} but receives ${t}.`, path);
      }
      return tool.output;
    }
    if (own(n, 'seq')) {
      if (!Array.isArray(n.seq) || n.seq.length === 0) throw new RiverError('PIPELINE', 'seq needs at least one step.', path);
      return n.seq.reduce((acc, step, i) => walk(step, acc, path + '.seq[' + i + ']', depth + 1), t);
    }
    if (own(n, 'each')) {
      checkConcurrency(n.concurrency, path);
      const e = elem(t);
      if (!e) throw new RiverError('TYPE', `each needs a list but receives ${t}.`, path);
      const out = walk(n.each, e, path + '.each', depth + 1);
      if (out.endsWith('[]')) throw new RiverError('TYPE', 'each cannot produce nested lists.', path);
      return list(out);
    }
    if (own(n, 'all')) {
      checkConcurrency(n.concurrency, path);
      if (!Array.isArray(n.all) || n.all.length < 1) throw new RiverError('PIPELINE', 'all needs at least one step.', path);
      const outs = n.all.map((s, i) => walk(s, t, path + '.all[' + i + ']', depth + 1));
      const joined = join(outs);
      if (!joined || joined.endsWith('[]')) throw new RiverError('TYPE', 'all branches must produce compatible single values.', path);
      return list(joined);
    }
    if (own(n, 'branch')) {
      const b = n.branch;
      if (!b || typeof b !== 'object') throw new RiverError('PIPELINE', 'branch needs if/then/else.', path);
      checkPredicate(b.if, path + '.branch.if', 0);
      const a = walk(b.then, t, path + '.branch.then', depth + 1);
      const c = walk(b.else, t, path + '.branch.else', depth + 1);
      const j = join([a, c]);
      if (!j) throw new RiverError('TYPE', `branch arms produce ${a} and ${c}.`, path);
      return j;
    }
    if (own(n, 'repeat')) {
      if (!Number.isInteger(n.max) || n.max < 1 || n.max > LIMITS.maxRepeat) throw new RiverError('PIPELINE', `repeat max must be 1-${LIMITS.maxRepeat}.`, path);
      if (n.until !== undefined) checkPredicate(n.until, path + '.until', 0);
      const out = walk(n.repeat, t, path + '.repeat', depth + 1);
      if (!isSubtype(out, t)) throw new RiverError('TYPE', `repeat body must return ${t}, not ${out}.`, path);
      return t;
    }
    if (own(n, 'verify')) { checkPredicate(n.verify, path + '.verify', 0); return t; }
    throw new RiverError('PIPELINE', `Unknown step kind ${keys.join(',').slice(0, 40)}.`, path);
  };
  try {
    if (!isType(inType)) throw new RiverError('TYPE', `Unknown input type ${inType}.`, '$');
    return { ok: true, type: walk(node, inType, '$', 0) };
  } catch (e) {
    if (e instanceof RiverError) return { ok: false, error: { code: e.code, message: e.message, path: e.detail ?? '$' } };
    throw e;
  }
}

/** Least upper bound in the subtype preorder, or null. */
export function join(types) {
  return types.reduce((acc, t) => {
    if (acc === null) return null;
    if (isSubtype(acc, t)) return t;
    if (isSubtype(t, acc)) return acc;
    const la = acc.endsWith('[]'), lt = t.endsWith('[]');
    if (la === lt && la) { const j = join([elem(acc), elem(t)]); return j ? list(j) : null; }
    if (!la && !lt && isSubtype(acc, 'file') && isSubtype(t, 'file')) return 'file';
    return null;
  }, types[0] ?? null);
}

function checkConcurrency(c, path) {
  if (c !== undefined && (!Number.isInteger(c) || c < 1 || c > LIMITS.maxConcurrency)) throw new RiverError('PIPELINE', `concurrency must be 1-${LIMITS.maxConcurrency}.`, path);
}

function checkPredicate(p, path, depth) {
  if (depth > 4 || !p || typeof p !== 'object') throw new RiverError('PIPELINE', 'Invalid condition.', path);
  switch (p.kind) {
    case 'mime': case 'type': case 'textIncludes': if (typeof p.value !== 'string' || p.value.length > 200) throw new RiverError('PIPELINE', 'Condition needs a text value.', path); return;
    case 'bytesAbove': case 'bytesAtMost': if (!Number.isFinite(p.value) || p.value < 0) throw new RiverError('PIPELINE', 'Condition needs a byte count.', path); return;
    case 'count': if (!['eq', 'gte', 'lte'].includes(p.op) || !Number.isInteger(p.value)) throw new RiverError('PIPELINE', 'count needs op and value.', path); return;
    case 'not': return checkPredicate(p.p, path, depth + 1);
    case 'and': case 'or': if (!Array.isArray(p.ps) || !p.ps.length || p.ps.length > 8) throw new RiverError('PIPELINE', 'and/or need conditions.', path); p.ps.forEach((q) => checkPredicate(q, path, depth + 1)); return;
    default: throw new RiverError('PIPELINE', 'Unknown condition.', path);
  }
}

/** Evaluate a declarative predicate on a runtime value. Pure and total. */
export function holds(p, v) {
  switch (p.kind) {
    case 'mime': return (Array.isArray(v) ? v : [v]).every((x) => x && (x.mime === p.value || (x.bytes && sniff(x.bytes).mime === p.value)));
    case 'type': return conforms(v, p.value);
    case 'bytesAbove': return byteSize(v) > p.value;
    case 'bytesAtMost': return byteSize(v) <= p.value;
    case 'textIncludes': return typeof v === 'string' && v.includes(p.value);
    case 'count': { const n = Array.isArray(v) ? v.length : 1; return p.op === 'eq' ? n === p.value : p.op === 'gte' ? n >= p.value : n <= p.value; }
    case 'not': return !holds(p.p, v);
    case 'and': return p.ps.every((q) => holds(q, v));
    case 'or': return p.ps.some((q) => holds(q, v));
    default: return false;
  }
}

/** Bounded-parallel map preserving order. Stops scheduling on first failure or abort. */
export async function mapBounded(items, limit, fn, signal) {
  const out = new Array(items.length);
  let next = 0, failed = null;
  const worker = async () => {
    while (failed === null && next < items.length) {
      if (signal?.aborted) fail('CANCELLED', 'Cancelled.');
      const i = next++;
      try { out[i] = await fn(items[i], i); } catch (e) { failed ??= e; }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  if (failed) throw failed;
  return out;
}

/**
 * Run a typechecked pipeline. Returns { ok, value, trace } or { ok:false, error, trace }.
 * trace records every executed step with byte counts and duration (no content).
 */
export async function run(node, input, { lookup, inType, signal, budget = DEFAULT_BUDGET, onStep, now = () => Date.now() } = {}) {
  const startType = inType ?? inferType(input);
  const check = typecheck(node, startType, lookup);
  const trace = [];
  if (!check.ok) return { ok: false, error: check.error, trace };
  const b = { ...DEFAULT_BUDGET, ...budget };
  const started = now();
  let steps = 0;
  const spend = (path, value) => {
    if (++steps > b.steps) throw new RiverError('BUDGET', 'The workflow exceeded its step budget.', path);
    if (byteSize(value) > b.bytes) throw new RiverError('BUDGET', 'The workflow exceeded its memory budget.', path);
    if (now() - started > b.ms) throw new RiverError('TIMEOUT', 'The workflow exceeded its time budget.', path);
  };
  const exec = async (n, v, path) => {
    if (signal?.aborted) throw new RiverError('CANCELLED', 'Cancelled.', path);
    if (own(n, 'tool')) {
      const tool = lookup(n.tool);
      const t0 = now();
      onStep?.({ path, tool: tool.id, state: 'start' });
      let out;
      try { out = await execute(tool, tool.input === 'none' ? undefined : v, n.params || {}, { signal }); }
      catch (e) { const f = toFailure(e); throw new RiverError(f.code, `${tool.title}: ${f.message}`, path); }
      spend(path, out);
      trace.push({ path, tool: tool.id, inBytes: byteSize(v), outBytes: byteSize(out), ms: now() - t0 });
      onStep?.({ path, tool: tool.id, state: 'done' });
      return out;
    }
    if (own(n, 'seq')) { let acc = v; for (let i = 0; i < n.seq.length; i++) acc = await exec(n.seq[i], acc, path + '.seq[' + i + ']'); return acc; }
    if (own(n, 'each')) return mapBounded(v, n.concurrency ?? 1, (x, i) => exec(n.each, x, path + '.each[' + i + ']'), signal);
    if (own(n, 'all')) return mapBounded(n.all, n.concurrency ?? 1, (s, i) => exec(s, v, path + '.all[' + i + ']'), signal);
    if (own(n, 'branch')) return holds(n.branch.if, v) ? exec(n.branch.then, v, path + '.then') : exec(n.branch.else, v, path + '.else');
    if (own(n, 'repeat')) {
      let acc = v;
      for (let i = 0; i < n.max; i++) {
        if (n.until && holds(n.until, acc)) break;
        acc = await exec(n.repeat, acc, path + '.repeat[' + i + ']');
      }
      return acc;
    }
    if (own(n, 'verify')) { if (!holds(n.verify, v)) throw new RiverError('VERIFY', 'A verification step did not pass.', path); return v; }
    throw new RiverError('PIPELINE', 'Unknown step.', path);
  };
  try {
    const value = await exec(node, input, '$');
    return { ok: true, value, type: check.type, trace };
  } catch (e) {
    const f = e instanceof RiverError ? { code: e.code, message: e.message, path: e.detail ?? '$' } : toFailure(e, '$');
    return { ok: false, error: f, trace };
  }
}

export function inferType(v) {
  if (v === undefined || v === null) return 'none';
  if (typeof v === 'string') return 'text';
  if (Array.isArray(v)) {
    if (!v.length) return 'file[]';
    const types = v.map(inferType);
    const j = join(types);
    if (!j || j.endsWith('[]')) fail('TYPE', 'Mixed or nested list input is not supported.');
    return j + '[]';
  }
  if (v.bytes instanceof Uint8Array) { const s = sniff(v.bytes).type; return s === 'text' ? 'file' : s; }
  fail('TYPE', 'Unsupported input value.');
}
