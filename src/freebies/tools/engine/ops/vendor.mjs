// Locate optional vendored libraries. Browser builds ship them under engine/vendor/ (copied
// from pinned devDependencies by scripts/build-site.cjs); Node tests resolve the package.
export async function loadPdfLib() {
  try {
    return await import(new URL('../vendor/pdf-lib.mjs', import.meta.url).href);
  } catch (error) {
    if (typeof process !== 'undefined' && process.versions?.node) return import('pdf-lib');
    throw error;
  }
}
