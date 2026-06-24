/**
 * Single source of truth for AI providers — shared by background.js (service worker),
 * options.js / report.js / popup.js (pages), and tests/unit.test.js.
 *
 * To add a provider:
 *   - OpenAI-compatible (Bearer auth, /chat/completions, /models): add an entry with
 *     adapter: 'openai' and a baseUrl. No new code needed anywhere.
 *   - Bespoke API shape: add an entry with a new `adapter` name and implement that
 *     adapter's { call, health } in background.js.
 * Then add the provider's `host` to manifest.json's host_permissions.
 *
 * Storage key names (keyField/modelField) are intentionally stable so existing users
 * keep their saved keys across upgrades.
 */

const PROVIDER_REGISTRY = {
  gemini: {
    label: 'Google Gemini',
    adapter: 'gemini',
    keyField: 'googleApiKey',
    modelField: 'geminiModel',
    defaultModel: 'gemini-2.5-flash',
    models: [
      { id: 'gemini-2.5-flash', label: 'recommended — fast & free tier' },
      { id: 'gemini-2.5-pro', label: 'higher quality, slower' },
      { id: 'gemini-2.0-flash' }
    ],
    keyPlaceholder: 'AIza…',
    keyHelpUrl: 'https://aistudio.google.com',
    keyHelpText: 'aistudio.google.com → Get API key',
    host: 'https://generativelanguage.googleapis.com/*'
  },
  groq: {
    label: 'Groq',
    note: 'optional — free fallback provider',
    adapter: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyField: 'groqApiKey',
    modelField: 'groqModel',
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'recommended — free tier' },
      { id: 'llama-3.1-8b-instant', label: 'fastest, smaller model' }
    ],
    keyPlaceholder: 'gsk_…',
    keyHelpUrl: 'https://console.groq.com/keys',
    keyHelpText: 'console.groq.com/keys (no credit card required)',
    host: 'https://api.groq.com/*'
  },
  openrouter: {
    label: 'OpenRouter',
    note: 'optional — one key, many models',
    adapter: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyField: 'openrouterApiKey',
    modelField: 'openrouterModel',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct',
    models: [
      { id: 'meta-llama/llama-3.3-70b-instruct', label: 'recommended' },
      { id: 'openai/gpt-4o-mini' },
      { id: 'google/gemini-2.0-flash-001' },
      { id: 'anthropic/claude-3.5-haiku' }
    ],
    keyPlaceholder: 'sk-or-…',
    keyHelpUrl: 'https://openrouter.ai/keys',
    keyHelpText: 'openrouter.ai/keys',
    host: 'https://openrouter.ai/*'
  },
  openai: {
    label: 'OpenAI',
    note: 'optional',
    adapter: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    keyField: 'openaiApiKey',
    modelField: 'openaiModel',
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'recommended — cheap, good at JSON' },
      { id: 'gpt-4o' }
    ],
    keyPlaceholder: 'sk-…',
    keyHelpUrl: 'https://platform.openai.com/api-keys',
    keyHelpText: 'platform.openai.com/api-keys',
    host: 'https://api.openai.com/*'
  },
  anthropic: {
    label: 'Anthropic Claude',
    note: 'optional — bring your own Claude key',
    adapter: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    keyField: 'anthropicApiKey',
    modelField: 'anthropicModel',
    defaultModel: 'claude-opus-4-8',
    models: [
      { id: 'claude-opus-4-8', label: 'recommended — most capable' },
      { id: 'claude-sonnet-4-6', label: 'balanced speed & cost' },
      { id: 'claude-haiku-4-5', label: 'fastest, cheapest' }
    ],
    keyPlaceholder: 'sk-ant-…',
    keyHelpUrl: 'https://console.anthropic.com/settings/keys',
    keyHelpText: 'console.anthropic.com/settings/keys',
    host: 'https://api.anthropic.com/*'
  }
};

const PROVIDERS = Object.keys(PROVIDER_REGISTRY);

function providerLabel(id) {
  return PROVIDER_REGISTRY[id]?.label || id;
}

// Ensures a provider order is always a valid permutation of the known providers,
// even if storage has a stale, partial, or corrupted value (e.g. nothing saved yet,
// or a value from an older version of the extension with fewer providers). Unknown
// names are dropped and any missing providers are appended in registry order.
function normalizeProviderOrder(order) {
  if (!Array.isArray(order)) return [...PROVIDERS];
  const deduped = [...new Set(order.filter(p => PROVIDERS.includes(p)))];
  for (const p of PROVIDERS) {
    if (!deduped.includes(p)) deduped.push(p);
  }
  return deduped;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PROVIDER_REGISTRY, PROVIDERS, providerLabel, normalizeProviderOrder };
}
