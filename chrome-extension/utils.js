/**
 * Shared helpers used by popup.js, report.js, options.js, background.js, and tests/unit.test.js.
 * Loaded as a plain <script> in the extension's HTML pages, via importScripts() in the
 * background service worker, and via require() in tests.
 */

function escapeHtml(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function wikiLink(title) {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

const PROVIDERS = ['gemini', 'groq'];

// Ensures a provider order is always a valid permutation of the known providers,
// even if storage has a stale, partial, or corrupted value (e.g. nothing saved yet,
// or a value from an older version of the extension that predates this setting).
function normalizeProviderOrder(order) {
  if (!Array.isArray(order)) return [...PROVIDERS];
  const deduped = [...new Set(order.filter(p => PROVIDERS.includes(p)))];
  for (const p of PROVIDERS) {
    if (!deduped.includes(p)) deduped.push(p);
  }
  return deduped;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { escapeHtml, wikiLink, normalizeProviderOrder, PROVIDERS };
}
