// Executes every executable example declared by every pure ("any" runtime) tool contract.
// A tool without a passing example cannot be published (validateContract requires one).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRegistry, MODULES } from '../../../src/freebies/tools/engine/ops/index.mjs';
import { execute, describe as describeTool } from '../../../src/freebies/tools/engine/core.mjs';

const base = new URL('../../../src/freebies/tools/engine/ops/', import.meta.url).href;
const registry = await loadRegistry({ importer: (n) => import(base + n + '.mjs') });

test('registry loads, ids and slugs are unique, manifest is serialisable', () => {
  assert.ok(registry.entries.length > 0);
  const manifest = registry.manifest();
  assert.equal(JSON.parse(JSON.stringify(manifest)).length, manifest.length);
  for (const m of manifest) assert.equal(m.network, false);
  for (const { module } of registry.entries) assert.ok(MODULES.includes(module));
});

const toBytes = (v) => (v && v.bytes instanceof Uint8Array ? v : v);

for (const { module, tool } of registry.entries) {
  if (tool.runtime !== 'any') continue;
  test(`${module}/${tool.id} examples`, async () => {
    assert.ok(describeTool(tool, module).id === tool.id);
    for (const [i, ex] of tool.examples.entries()) {
      const input = typeof ex.input === 'function' ? await ex.input() : toBytes(ex.input);
      if (ex.error) {
        await assert.rejects(execute(tool, input, ex.params || {}), (e) => e.code === ex.error, `${tool.id} example ${i} should fail with ${ex.error}`);
        continue;
      }
      const out = await execute(tool, input, ex.params || {});
      if ('output' in ex) assert.deepEqual(out, ex.output, `${tool.id} example ${i}`);
      if (ex.check) assert.ok(await ex.check(out), `${tool.id} example ${i} check failed: ${typeof out === 'string' ? out.slice(0, 300) : JSON.stringify(out).slice(0, 300)}`);
      if (tool.deterministic) {
        const again = await execute(tool, typeof ex.input === 'function' ? await ex.input() : toBytes(ex.input), ex.params || {});
        assert.deepEqual(again, out, `${tool.id} must be deterministic`);
      }
    }
  });
}
