// Prints the River Tools manifest (contracts without code) and the typechecked workflow list
// as JSON. Used by src/freebies/tools/page.cjs (synchronously, via a child process) and by
// validators. Fails with a non-zero exit code on any invalid contract or ill-typed workflow.
import { readFileSync } from 'node:fs';
import { loadRegistry } from '../src/freebies/tools/engine/ops/index.mjs';
import { typecheck } from '../src/freebies/tools/engine/compose.mjs';

const ops = new URL('../src/freebies/tools/engine/ops/', import.meta.url).href;
const registry = await loadRegistry({ importer: (n) => import(ops + n + '.mjs') });
const workflows = JSON.parse(readFileSync(new URL('../src/freebies/tools/workflows.json', import.meta.url), 'utf8'));
const problems = [];
const seen = new Set();
for (const w of workflows) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(w.id || '') || seen.has(w.id)) problems.push(`workflow id ${w.id}`);
  seen.add(w.id);
  const check = typecheck(w.pipeline, w.input, registry.lookup);
  if (!check.ok) problems.push(`${w.id}: ${check.error.message} at ${check.error.path}`);
  else if (w.output && check.type !== w.output) problems.push(`${w.id}: declared output ${w.output} but pipeline produces ${check.type}`);
  else w.output = check.type;
  w.tools = [];
  JSON.stringify(w.pipeline, (k, v) => { if (k === 'tool') w.tools.push(v); return v; });
}
if (problems.length) { console.error('River Tools manifest errors:\n' + problems.join('\n')); process.exit(1); }
process.stdout.write(JSON.stringify({ contractVersion: 1, tools: registry.manifest(), workflows }));
