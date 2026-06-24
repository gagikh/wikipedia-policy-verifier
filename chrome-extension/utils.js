/**
 * Generic shared helpers used by popup.js, report.js, options.js, background.js, and
 * tests/unit.test.js. Loaded as a plain <script> in the extension's HTML pages, via
 * importScripts() in the background service worker, and via require() in tests.
 *
 * Provider definitions live in providers.js, not here.
 */

function escapeHtml(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function wikiLink(title) {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { escapeHtml, wikiLink };
}
