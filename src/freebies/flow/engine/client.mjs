import { validateSelection, limits, fail } from './contracts.mjs';

/**
 * @param {Iterable<Blob>} selection
 * @param {{signal?:AbortSignal,onProgress?:(value:{completed:number,total:number})=>void}} options
 * @returns {Promise<{pdf:Blob,pages:Array<{width:number,height:number,jpeg:Blob}>}>}
 */
export async function preparePhotos(selection, { signal, onProgress } = {}) {
  const files = Array.from(selection);
  validateSelection(files);
  const cancelled = () => fail('ABORTED', 'Photo preparation was cancelled.');
  if (signal?.aborted) throw cancelled();
  if (typeof Worker === 'undefined') throw fail('UNSUPPORTED', 'Try an updated browser with local worker support.');
  const worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
  let timeout, abort;
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(cancelled());
      signal?.addEventListener('abort', abort, { once: true });
      timeout = setTimeout(() => reject(fail('TIMEOUT', 'The photos took too long. Try a smaller batch.')), limits.timeoutMs);
      worker.onerror = () => reject(fail('WORKER', 'The local worker could not start. Reload and try again.'));
      worker.onmessageerror = () => reject(fail('WORKER', 'The prepared result could not be read.'));
      worker.onmessage = ({ data }) => {
        if (data.kind === 'done') resolve(data.result);
        else if (data.kind === 'error') reject(fail(data.code, data.message));
        else if (data.kind === 'progress') onProgress?.({ completed: data.completed, total: data.total });
      };
      worker.postMessage(files);
    });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
    worker.terminate();
  }
}
