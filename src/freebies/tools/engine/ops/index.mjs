// Registry of ops modules. The browser imports one module lazily per tool; the build and
// tests import all of them to produce the manifest and run every executable example.
import { describe, RiverError } from '../core.mjs';

/** Module names in display order. Each file exports `tools: Contract[]`. */
export const MODULES = Object.freeze(['text', 'encode', 'data', 'dev', 'calc', 'subtitle', 'image', 'pdf', 'audio', 'archive']);

export async function loadModule(name, base = '.') {
  if (!MODULES.includes(name)) throw new RiverError('UNKNOWN_TOOL', 'Unknown tool module.');
  const mod = await import(`${base}/${name}.mjs`);
  return mod.tools;
}

/** Load every module that exists; build a frozen id -> contract map, rejecting duplicates. */
export async function loadRegistry({ base = '.', importer = (n) => import(`${base}/${n}.mjs`), only } = {}) {
  const byId = new Map();
  const slugs = new Set();
  const entries = [];
  for (const name of MODULES) {
    if (only && !only.includes(name)) continue;
    let mod;
    try { mod = await importer(name); } catch (e) { if (e && (e.code === 'ERR_MODULE_NOT_FOUND')) continue; throw e; }
    for (const tool of mod.tools) {
      if (byId.has(tool.id)) throw new RiverError('CONTRACT', `Duplicate tool id ${tool.id}`);
      if (slugs.has(tool.slug)) throw new RiverError('CONTRACT', `Duplicate tool slug ${tool.slug}`);
      byId.set(tool.id, tool); slugs.add(tool.slug);
      entries.push({ module: name, tool });
    }
  }
  return {
    byId,
    entries,
    lookup: (id) => byId.get(id),
    manifest: () => entries.map(({ module, tool }) => describe(tool, module)),
  };
}
