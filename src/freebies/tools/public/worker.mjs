// Dedicated worker that executes one River tool contract. The page creates one worker per
// job and terminates it to cancel, so a runaway job can never outlive its timeout.
import { execute, toFailure } from './engine/core.mjs';

self.onmessage = async (event) => {
  const { module, toolId, input, params } = event.data || {};
  try {
    if (!/^[a-z]+$/.test(module || '')) throw Object.assign(new Error('bad module'), { name: 'RiverError', code: 'UNKNOWN_TOOL' });
    const { tools } = await import(`./engine/ops/${module}.mjs`);
    const tool = tools.find((t) => t.id === toolId);
    if (!tool) { self.postMessage({ ok: false, error: { code: 'UNKNOWN_TOOL', message: 'This tool is not available in this build.' } }); return; }
    const value = await execute(tool, input, params, { onProgress: (p) => self.postMessage({ progress: p }) });
    self.postMessage({ ok: true, value }, transferables(value));
  } catch (error) {
    self.postMessage({ ok: false, error: toFailure(error) });
  }
};

function transferables(value, out = []) {
  if (Array.isArray(value)) value.forEach((v) => transferables(v, out));
  else if (value && value.bytes instanceof Uint8Array && value.bytes.byteOffset === 0 && value.bytes.byteLength === value.bytes.buffer.byteLength && !out.includes(value.bytes.buffer)) out.push(value.bytes.buffer);
  return out;
}
