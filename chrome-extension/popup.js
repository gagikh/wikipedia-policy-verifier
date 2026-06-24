// escapeHtml comes from utils.js; PROVIDERS/PROVIDER_REGISTRY from providers.js
// (both loaded before this script).

function parseWikipediaUrl(url) {
  try {
    const u = new URL(url);
    const hostMatch = u.hostname.match(/^([a-z-]+)\.wikipedia\.org$/);
    if (!hostMatch) return null;
    const pathMatch = u.pathname.match(/^\/wiki\/(.+)$/);
    if (!pathMatch) return null;
    return {
      title: decodeURIComponent(pathMatch[1].replace(/_/g, ' ')),
      lang: hostMatch[1]
    };
  } catch {
    return null;
  }
}

// True if any provider has a key configured. The active provider is chosen in
// background.js; here we only need to know whether analysis is possible at all.
async function hasAnyApiKey() {
  const keyFields = PROVIDERS.map(id => PROVIDER_REGISTRY[id].keyField);
  return new Promise(resolve =>
    chrome.storage.sync.get(keyFields, d => resolve(keyFields.some(f => d[f])))
  );
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const wiki = parseWikipediaUrl(tab?.url || '');
  const body = document.getElementById('body');

  if (!wiki) {
    body.innerHTML = `
      <div class="not-wiki">
        <svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="32" cy="32" r="30" fill="#ebf8ff" stroke="#bee3f8" stroke-width="2"/>
          <text x="32" y="44" text-anchor="middle" font-family="Georgia,serif" font-size="34" font-weight="bold" fill="#2b6cb0">W</text>
        </svg>
        <p>Navigate to a Wikipedia article to analyze it.</p>
        <button class="btn btn-secondary" id="settingsBtn1" style="width:auto;padding:6px 14px;margin-top:14px">
          ⚙ Settings
        </button>
      </div>`;
    document.getElementById('settingsBtn1').addEventListener('click', () => chrome.runtime.openOptionsPage());
    return;
  }

  const { title, lang } = wiki;
  const hasKey = await hasAnyApiKey();

  const warnHtml = hasKey ? '' : `
    <div class="warn">
      ⚠ No API key set.
      <a href="#" id="openSettingsLink">Open Settings</a> to add a Google Gemini or Groq API key.
    </div>`;

  const langBadge = lang !== 'en'
    ? `<span style="display:inline-block;background:#ebf8ff;color:#2b6cb0;border-radius:3px;padding:1px 6px;font-size:.75rem;margin-left:6px">${lang.toUpperCase()}</span>`
    : '';

  body.innerHTML = `
    ${warnHtml}
    <div class="article-title">${escapeHtml(title)}${langBadge}</div>
    <div class="article-url">${escapeHtml(tab.url)}</div>
    <button class="btn" id="analyzeBtn" ${!hasKey ? 'disabled' : ''}>Analyze This Article</button>
    <button class="btn btn-secondary" id="settingsBtn">⚙ Settings</button>
  `;

  document.getElementById('openSettingsLink')?.addEventListener('click', e => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });

  document.getElementById('settingsBtn').addEventListener('click', () => chrome.runtime.openOptionsPage());

  document.getElementById('analyzeBtn')?.addEventListener('click', () => {
    const btn = document.getElementById('analyzeBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>Starting analysis…';
    chrome.runtime.sendMessage({ action: 'analyze', title, lang, tabUrl: tab.url });
    setTimeout(() => window.close(), 700);
  });
}

init();
