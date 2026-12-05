// River Tools loader: a tiny classic script (CSP script-src 'self') that loads the module
// app only when the browser supports modules and workers. Pages remain readable without it.
(function () {
  'use strict';
  if (!('noModule' in HTMLScriptElement.prototype) || typeof Worker === 'undefined') {
    var s = document.getElementById('rt-status');
    if (s) s.textContent = 'This browser is too old to run River Tools. Try a current Chrome, Edge, Firefox or Safari.';
    return;
  }
  var root = document.querySelector('.river-tools');
  var base = (root && root.getAttribute('data-tools-base')) || '/freebies/tools/';
  import(base + 'app.mjs').catch(function () {
    var s = document.getElementById('rt-status');
    if (s) s.textContent = 'River Tools could not load. Reload the page, or save the tools for offline use while connected.';
  });
})();
