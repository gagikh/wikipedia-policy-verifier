importScripts('utils.js', 'providers.js');

const WIKI_API_BASE = 'https://{lang}.wikipedia.org/w/api.php';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const POLICIES = {
  neutral_point_of_view: {
    name: 'Neutral Point of View (NPOV)',
    description: 'All content must be written from a neutral point of view, representing significant views fairly, proportionately, and without bias.',
    checkPrompt: `Evaluate the following Wikipedia article text for neutrality (NPOV).
Look for: promotional language, loaded or biased terms, undue weight on fringe views, POV-pushing, editorializing.
Respond with a JSON object: {"score": 1-10, "issues": ["..."], "recommendations": "..."}`
  },
  verifiability: {
    name: 'Verifiability',
    description: 'All material must be attributable to a reliable, published source.',
    checkPrompt: `Evaluate the following Wikipedia article text for verifiability.
Look for: unsourced claims, uncited challenged statements, quotations without attribution, missing citation tags.
Respond with a JSON object: {"score": 1-10, "issues": ["..."], "recommendations": "..."}`
  },
  no_original_research: {
    name: 'No Original Research (NOR)',
    description: 'Wikipedia does not publish original thought. All material must be attributable to a reliable, published source.',
    checkPrompt: `Evaluate the following Wikipedia article text for original research.
Look for: novel analysis or synthesis, personal opinions, speculative statements, new conclusions from combining sources.
Respond with a JSON object: {"score": 1-10, "issues": ["..."], "recommendations": "..."}`
  },
  notability: {
    name: 'Notability',
    description: 'The topic should have received significant coverage in reliable sources independent of the subject.',
    checkPrompt: `Evaluate the following Wikipedia article text for notability.
Look for: evidence of significant independent coverage, AfD survival likelihood, promotional or autobiographical content.
Respond with a JSON object: {"score": 1-10, "issues": ["..."], "recommendations": "..."}`
  },
  copyright: {
    name: 'Copyright Compliance',
    description: 'Content must not violate copyright. Text must be original or properly attributed.',
    checkPrompt: `Evaluate the following Wikipedia article text for copyright issues.
Look for: close paraphrasing, direct copying without attribution, excessive quotation.
Respond with a JSON object: {"score": 1-10, "issues": ["..."], "recommendations": "..."}`
  },
  factual_accuracy: {
    name: 'Factual Accuracy',
    description: 'Content should be factually correct and not contain false, misleading, or implausible claims.',
    checkPrompt: `Analyze the following Wikipedia article text for potential false or misleading information.
Look for: claims that contradict well-established facts, implausible statistics or dates, statements that seem exaggerated or fabricated, internal contradictions, and suspiciously vague or unverifiable assertions.
Be specific — only flag claims you have strong reason to doubt, not simply uncited ones.
Respond with a JSON object: {"score": 1-10, "issues": ["<specific questionable claim>", ...], "recommendations": "..."}`
  }
};

// Reads every provider's key/model from storage, table-driven from the registry, so
// adding a provider in providers.js needs no change here. Returns a per-provider map
// plus the normalized fallback order.
function getSettings() {
  const storageKeys = ['providerOrder'];
  for (const id of PROVIDERS) {
    storageKeys.push(PROVIDER_REGISTRY[id].keyField, PROVIDER_REGISTRY[id].modelField);
  }
  return new Promise(resolve =>
    chrome.storage.sync.get(storageKeys, d => {
      const providers = {};
      for (const id of PROVIDERS) {
        const cfg = PROVIDER_REGISTRY[id];
        providers[id] = {
          apiKey: d[cfg.keyField] || '',
          model: d[cfg.modelField] || cfg.defaultModel
        };
      }
      resolve({ providers, providerOrder: normalizeProviderOrder(d.providerOrder) });
    })
  );
}

function saveAnalysis(data) {
  return new Promise(resolve => chrome.storage.session.set({ latest_analysis: data }, resolve));
}

async function fetchWikipediaData(title, lang = 'en') {
  const apiUrl = WIKI_API_BASE.replace('{lang}', lang);
  const params = t => new URLSearchParams({ format: 'json', origin: '*', ...t }).toString();

  const [textResp, parseResp] = await Promise.all([
    fetch(`${apiUrl}?${params({ action: 'query', titles: title, prop: 'extracts', explaintext: 'true' })}`),
    fetch(`${apiUrl}?${params({ action: 'parse', page: title, prop: 'sections|externallinks' })}`)
  ]);

  const [textData, parseData] = await Promise.all([textResp.json(), parseResp.json()]);

  const page = Object.values(textData.query?.pages || {})[0] || {};

  return {
    text: page.extract || '',
    sections: (parseData.parse?.sections || []).map(s => s.line),
    externalLinks: parseData.parse?.externallinks || []
  };
}

// ─── Provider adapters ──────────────────────────────────────────────────────
// One adapter per API *shape*, not per provider. Each exposes:
//   call(cfg, apiKey, model, systemInstruction, userContent) -> parsed JSON object
//   health(cfg, apiKey) -> boolean (cheap auth/reachability probe, not a real check)
// The registry in providers.js maps each provider to one of these by `adapter`.

// Gemini's bespoke shape: ?key= query param + system_instruction / contents.
async function callGemini(cfg, apiKey, model, systemInstruction, userContent) {
  const resp = await fetch(`${GEMINI_BASE}/${model}:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userContent }] }],
      generationConfig: { temperature: 0.3, responseMimeType: 'application/json' }
    })
  });

  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error?.message || `${cfg.label} error (HTTP ${resp.status})`);

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  return JSON.parse(text);
}

// OpenAI-compatible shape: Bearer auth, messages array, response_format. Serves Groq,
// OpenAI, OpenRouter, and any other provider exposing the same /chat/completions API —
// only cfg.baseUrl differs.
async function callOpenAICompatible(cfg, apiKey, model, systemInstruction, userContent) {
  const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userContent }
      ],
      temperature: 0.3,
      response_format: { type: 'json_object' }
    })
  });

  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error?.message || `${cfg.label} error (HTTP ${resp.status})`);

  const text = data.choices?.[0]?.message?.content || '{}';
  return JSON.parse(text);
}

// Claude returns JSON as ordinary text and may wrap it in ```json fences or add a
// sentence around it, so pull out the outermost {...} object before parsing.
function extractJsonObject(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  return start !== -1 && end !== -1 ? candidate.slice(start, end + 1) : candidate;
}

// Shape every policy check returns. Used as Claude's structured-output schema so the
// model is constrained to emit valid JSON (Gemini/OpenAI get this via their own
// JSON-mode flags; Claude needs an explicit schema instead).
const POLICY_RESULT_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'integer' },
    issues: { type: 'array', items: { type: 'string' } },
    recommendations: { type: 'string' }
  },
  required: ['score', 'issues', 'recommendations'],
  additionalProperties: false
};

// Anthropic's Messages API: x-api-key + anthropic-version headers, a top-level `system`
// param, and a `content` array of blocks in the response (vs OpenAI's `choices`). It
// rejects `temperature` on Opus 4.x, and instead of a `response_format` flag it constrains
// JSON via `output_config.format` (structured outputs). extractJsonObject stays as a
// belt-and-suspenders fallback. The dangerous-direct-browser-access header is required to
// call the API from an extension/browser context.
async function callAnthropic(cfg, apiKey, model, systemInstruction, userContent) {
  const resp = await fetch(`${cfg.baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      system: systemInstruction,
      messages: [{ role: 'user', content: userContent }],
      output_config: { format: { type: 'json_schema', schema: POLICY_RESULT_SCHEMA } }
    })
  });

  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error?.message || `${cfg.label} error (HTTP ${resp.status})`);

  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('') || '{}';
  return JSON.parse(extractJsonObject(text));
}

const ADAPTERS = {
  gemini: {
    call: callGemini,
    health: (cfg, apiKey) => fetch(`${GEMINI_BASE}?key=${apiKey}`).then(r => r.ok)
  },
  openai: {
    call: callOpenAICompatible,
    health: (cfg, apiKey) =>
      fetch(`${cfg.baseUrl}/models`, { headers: { Authorization: `Bearer ${apiKey}` } }).then(r => r.ok)
  },
  anthropic: {
    call: callAnthropic,
    health: (cfg, apiKey) =>
      fetch(`${cfg.baseUrl}/models`, {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        }
      }).then(r => r.ok)
  }
};

const adapterFor = id => ADAPTERS[PROVIDER_REGISTRY[id].adapter];

// Lightweight health check (not a real policy-check call) used to decide which configured
// provider is actually reachable/authorized right now, so we don't burn a full 6-policy run
// against a provider that's just going to fail partway through.
async function checkProviderHealth(id, apiKey) {
  try {
    return await adapterFor(id).health(PROVIDER_REGISTRY[id], apiKey);
  } catch {
    return false;
  }
}

// Walks the user's configured provider order, skipping providers with no key, and
// returns the first one that passes its health check. `attempts` records every
// provider that was tried and why it was skipped/failed, so a clear error/fallback
// message can be shown if needed.
async function pickActiveProvider(settings) {
  const attempts = [];

  for (const id of settings.providerOrder) {
    const { apiKey, model } = settings.providers[id];
    if (!apiKey) {
      // Skipped, not failed — a provider the user simply never configured shouldn't
      // count as a fallback event.
      attempts.push({ provider: id, reason: 'no API key configured', skipped: true });
      continue;
    }
    if (await checkProviderHealth(id, apiKey)) {
      return { provider: id, apiKey, model, attempts };
    }
    attempts.push({ provider: id, reason: 'API key check failed', skipped: false });
  }
  return { provider: null, apiKey: null, model: null, attempts };
}

function buildSystemPrompt(policy) {
  return `You are a Wikipedia policy expert. Evaluate Wikipedia articles for compliance with the ${policy.name} policy.

${policy.description}

Always respond in this exact JSON format (no extra text):
{
  "score": <integer 1-10>,
  "issues": ["<specific issue>", ...],
  "recommendations": "<concise recommendation>"
}`;
}

function buildUserPrompt(policy, text) {
  const truncated = text.length > 5000 ? text.slice(0, 5000) + '\n\n... (article truncated)' : text;
  return `${policy.checkPrompt}\n\nArticle text:\n\n${truncated}`;
}

async function checkLink(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    await fetch(url, { method: 'HEAD', mode: 'no-cors', signal: controller.signal });
    return 'reachable';
  } catch (e) {
    return e.name === 'AbortError' ? 'timeout' : 'unreachable';
  } finally {
    clearTimeout(timer);
  }
}

async function checkLinks(urls, limit = 30) {
  const toCheck = urls.slice(0, limit);
  const results = await Promise.all(toCheck.map(async url => [url, await checkLink(url)]));
  return Object.fromEntries(results);
}

function averageScore(policyResults) {
  const scores = Object.values(policyResults).map(r => r.score || 0);
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
}

async function runAnalysis(title, tabUrl, lang = 'en') {
  const policyKeys = Object.keys(POLICIES);
  const settings = await getSettings();

  // total steps: 1 provider check + 1 wiki fetch + N policy checks + 1 link check
  const total = policyKeys.length + 3;

  const st = {
    status: 'loading', title, tabUrl, lang,
    startedAt: Date.now(),
    progress: {
      total,
      completed: 0,
      providerStatus: 'checking',
      activeProvider: null,
      wikiStatus: 'pending',
      checks: Object.fromEntries(policyKeys.map(k => [k, 'pending'])),
      linksStatus: 'pending'
    },
    policyResults: {},
    linkResults: {}
  };

  const save = () => saveAnalysis({
    ...st,
    progress: { ...st.progress, checks: { ...st.progress.checks } },
    policyResults: { ...st.policyResults }
  });

  await save();
  chrome.tabs.create({ url: chrome.runtime.getURL('report.html') });

  const { provider, apiKey, model, attempts } = await pickActiveProvider(settings);

  if (!provider) {
    const detail = attempts.map(a => `${a.provider}: ${a.reason}`).join('; ') || 'no providers configured';
    await saveAnalysis({
      status: 'error', title, tabUrl,
      error: `No working AI provider available. Add a valid API key for one of the supported providers in Settings. (${detail})`
    });
    return;
  }

  // Only a configured provider that failed its health check counts as a fallback;
  // a provider skipped for a missing key is just an unconfigured option, not a failure.
  const usedFallback = attempts.some(a => !a.skipped);
  st.progress.providerStatus = 'done';
  st.progress.activeProvider = provider;
  st.progress.completed++;
  await save();

  try {
    st.progress.wikiStatus = 'running';
    await save();

    const wikiData = await fetchWikipediaData(title, lang);
    if (!wikiData.text) {
      await saveAnalysis({ status: 'error', title, tabUrl, error: `Could not fetch Wikipedia article "${title}". Make sure the page title is correct.` });
      return;
    }
    st.progress.wikiStatus = 'done';
    st.progress.completed++;
    await save();

    const linkCheckPromise = checkLinks(wikiData.externalLinks).then(async results => {
      st.linkResults = results;
      st.progress.linksStatus = 'done';
      st.progress.completed++;
      await save();
      return results;
    });

    const callFn = adapterFor(provider).call;
    const cfg = PROVIDER_REGISTRY[provider];

    for (const key of policyKeys) {
      const policy = POLICIES[key];
      try {
        const result = await callFn(cfg, apiKey, model, buildSystemPrompt(policy), buildUserPrompt(policy, wikiData.text));
        st.policyResults[key] = { ...result, success: true };
        st.progress.checks[key] = 'done';
      } catch (e) {
        st.policyResults[key] = { score: 0, issues: [`Check failed: ${e.message}`], recommendations: '', success: false };
        st.progress.checks[key] = 'error';
      }
      st.progress.completed++;
      await save();
    }

    await linkCheckPromise;
    const linkResults = st.linkResults;
    const overallScore = averageScore(st.policyResults);

    await saveAnalysis({
      status: 'complete',
      title,
      tabUrl,
      provider,
      model,
      usedFallback,
      // Higher-priority providers that were skipped/failed before landing on `provider`,
      // so the report can explain *why* it fell back.
      providerAttempts: attempts,
      overallScore,
      policyResults: st.policyResults,
      sections: wikiData.sections,
      externalLinksCount: wikiData.externalLinks.length,
      linkResults,
      completedAt: Date.now()
    });
  } catch (e) {
    await saveAnalysis({ status: 'error', title, tabUrl, error: e.message });
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'analyze') {
    runAnalysis(msg.title, msg.tabUrl, msg.lang || 'en');
    sendResponse({ ok: true });
  }
  return true;
});
