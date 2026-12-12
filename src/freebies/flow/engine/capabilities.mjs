// Synchronously importable mirror of ./capabilities.json for ES module workers
// (Firefox module workers reject JSON import attributes with NS_ERROR_CORRUPTED_CONTENT).
// Kept in sync with capabilities.json and verified by tests/unit/flow/photo-engine.test.mjs.
export default Object.freeze({
  version: 1,
  id: 'river.submission-photos',
  permissions: ['read-selected-files', 'local-memory'],
  limits: {
    maxFiles: 8, maxFileBytes: 8388608, maxTotalBytes: 25165824,
    maxPixels: 16000000, maxInputEdge: 16384, maxOutputEdge: 1600,
    maxOutputBytes: 16777216, timeoutMs: 90000, concurrency: 1
  },
  operations: [
    { id: 'photo.inspect.v1', input: 'selected-photo', output: 'validated-photo', deterministic: true },
    { id: 'photo.render.v1', input: 'validated-photo', output: 'jpeg-page', deterministic: false },
    { id: 'pdf.assemble.v1', input: 'jpeg-page[]', output: 'application/pdf', deterministic: true }
  ],
  preset: {
    id: 'submission-a4.v1',
    each: ['photo.inspect.v1', 'photo.render.v1'],
    collect: 'pdf.assemble.v1'
  },
  accept: ['image/png', 'image/jpeg'],
  outputs: ['image/jpeg', 'application/pdf'],
  progress: 'One event per completed image',
  cancellation: 'AbortSignal terminates the dedicated worker and discards incomplete output',
  network: false,
  storage: false,
  export: 'Explicit user download',
  verification: 'JPEG dimensions checked after encoding; PDF cross-reference offsets and page images independently tested',
  recovery: 'Correct the selection and run again',
  requirements: ['Module Workers', 'OffscreenCanvas 2D', 'createImageBitmap', 'OffscreenCanvas.convertToBlob']
});
