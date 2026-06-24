// escapeHtml/wikiLink come from utils.js; provider definitions from providers.js
// (both loaded before this script).

const POLICY_LABELS = {
  neutral_point_of_view: 'NPOV',
  verifiability: 'Verifiability',
  no_original_research: 'No Original Research',
  notability: 'Notability',
  copyright: 'Copyright',
  factual_accuracy: 'Factual Accuracy'
};

const POLICY_ICONS = {
  factual_accuracy: '🔍'
};

const PROVIDER_LABELS = Object.fromEntries(PROVIDERS.map(id => [id, providerLabel(id)]));

function scoreColor(s) {
  return s < 5 ? '#e53e3e' : s < 8 ? '#d69e2e' : '#38a169';
}

function grade(s) {
  if (s >= 9) return 'A+ — Excellent';
  if (s >= 8) return 'A — Very Good';
  if (s >= 7) return 'B — Good';
  if (s >= 6) return 'C — Satisfactory';
  if (s >= 5) return 'D — Poor';
  return 'F — Failing';
}

function wikiApiLink(title) {
  const slug = encodeURIComponent(title.replace(/ /g, '_'));
  return `https://en.wikipedia.org/w/api.php?action=parse&page=${slug}&format=json&prop=text`;
}

// Builds the "Overall Compliance" + fact-check + "Policy Breakdown" + "Issues" +
// "Recommendations" cards for the active provider's policy results.
function buildOverviewSections(overallScore, policyResults, providerNote, modelNote) {
  const color = scoreColor(overallScore);

  const policyRows = Object.entries(policyResults).map(([key, r]) => {
    const label = POLICY_LABELS[key] || key;
    const s = r.score ?? 0;
    const c = scoreColor(s);
    return `<tr>
      <td>${label}</td>
      <td>
        <div style="background:#e2e8f0;border-radius:4px;height:14px;width:100%">
          <div style="background:${c};width:${s * 10}%;height:14px;border-radius:4px"></div>
        </div>
      </td>
      <td style="color:${c};font-weight:600;white-space:nowrap">${s}/10</td>
    </tr>`;
  }).join('');

  let issuesHtml = '';
  for (const [key, r] of Object.entries(policyResults)) {
    for (const issue of r.issues || []) {
      if (issue?.trim()) {
        const tagStyle = key === 'factual_accuracy'
          ? 'display:inline-block;background:#fff5f5;color:#c53030;border-radius:3px;padding:1px 6px;font-size:.75rem;margin-right:.4rem;font-weight:600'
          : 'display:inline-block;background:#ebf8ff;color:#2b6cb0;border-radius:3px;padding:1px 6px;font-size:.75rem;margin-right:.4rem';
        const icon = POLICY_ICONS[key] ? POLICY_ICONS[key] + ' ' : '';
        issuesHtml += `<li><span style="${tagStyle}">${icon}${escapeHtml(POLICY_LABELS[key] || key)}</span>${escapeHtml(issue.trim())}</li>`;
      }
    }
  }
  if (!issuesHtml) issuesHtml = '<li style="color:#718096">No significant issues found.</li>';

  const factCheck = policyResults.factual_accuracy;
  const factIssues = (factCheck?.issues || []).filter(i => i?.trim());
  const factCard = factIssues.length ? `
    <div class="card" style="border-left:4px solid #e53e3e">
      <h2 style="color:#c53030">🔍 Potential False Information</h2>
      <ul>${factIssues.map(i => `<li style="color:#2d3748">${escapeHtml(i.trim())}</li>`).join('')}</ul>
      ${factCheck.recommendations ? `<p style="margin-top:.75rem;font-size:.85rem;color:#718096"><strong>Note:</strong> ${escapeHtml(factCheck.recommendations)}</p>` : ''}
    </div>` : '';

  let recsHtml = '';
  for (const [key, r] of Object.entries(policyResults)) {
    const rec = (r.recommendations || '').trim();
    if (rec) recsHtml += `<li><strong>${escapeHtml(POLICY_LABELS[key] || key)}:</strong> ${escapeHtml(rec)}</li>`;
  }

  return `
    <div class="card">
      <h2>Overall Compliance</h2>
      <div class="score-banner">
        <div class="score-circle" style="background:${color}">
          <span class="num">${overallScore.toFixed(1)}</span>
          <span class="denom">/ 10</span>
        </div>
        <div>
          <div style="font-size:1.1rem;font-weight:600;color:${color}">${grade(overallScore)}</div>
          <p style="color:#718096;font-size:.9rem;margin-top:.25rem">
            Averaged across ${Object.keys(policyResults).length} policy checks
          </p>
          ${providerNote ? `
          <p style="color:#718096;font-size:.8rem;margin-top:.15rem">
            Analyzed with <strong style="color:#4a5568">${escapeHtml(providerNote)}</strong>${modelNote ? ` <span style="font-family:monospace;background:#f0f4f8;border-radius:3px;padding:1px 5px">${escapeHtml(modelNote)}</span>` : ''}
          </p>` : ''}
        </div>
      </div>
    </div>

    ${factCard}

    <div class="card">
      <h2>Policy Breakdown</h2>
      <table>
        <thead><tr><th>Policy</th><th>Score</th><th>Rating</th></tr></thead>
        <tbody>${policyRows}</tbody>
      </table>
    </div>

    <div class="card">
      <h2>Issues Identified</h2>
      <ul>${issuesHtml}</ul>
    </div>

    <div class="card">
      <h2>Recommendations</h2>
      <ul>${recsHtml || '<li style="color:#718096">No specific recommendations.</li>'}</ul>
    </div>`;
}

function renderReport(data) {
  const {
    title, overallScore, policyResults, sections, externalLinksCount, completedAt,
    provider, model, usedFallback, providerAttempts
  } = data;

  const ts = completedAt ? new Date(completedAt).toLocaleString() : new Date().toLocaleString();
  const providerLabel = PROVIDER_LABELS[provider] || provider || 'Unknown provider';

  document.getElementById('page-header').innerHTML = `
    <h1>Wikipedia Verification Report</h1>
    <p>Article: <strong>${escapeHtml(title)}</strong> &nbsp;&middot;&nbsp; ${ts}</p>
    <p style="margin-top:.5rem;font-size:.85rem;opacity:.85">
      <a href="${wikiLink(title)}" target="_blank">Wikipedia Article</a>
      &nbsp;&nbsp;&middot;&nbsp;&nbsp;
      <a href="${wikiApiLink(title)}" target="_blank">Wikipedia API Source</a>
    </p>
    <p style="margin-top:.35rem;font-size:.8rem;opacity:.85">
      Provider: <strong>${escapeHtml(providerLabel)}</strong>${model ? ` &nbsp;&middot;&nbsp; Model: <strong>${escapeHtml(model)}</strong>` : ''}
    </p>`;

  // Spell out which higher-priority providers were skipped/failed and why, so a
  // "why didn't it use the one I picked?" is answered right in the report.
  const REASON_TEXT = {
    'no API key configured': 'no API key set in Settings',
    'API key check failed': "key check failed (invalid key, or the extension wasn't reloaded after adding it)"
  };
  const skippedList = (providerAttempts || [])
    .map(a => `<li><strong>${escapeHtml(PROVIDER_LABELS[a.provider] || a.provider)}</strong> — ${escapeHtml(REASON_TEXT[a.reason] || a.reason)}</li>`)
    .join('');

  const fallbackNotice = usedFallback ? `
    <div class="card" style="background:#fffbeb;border:1px solid #f6e05e">
      <p style="font-size:.85rem;color:#744210">
        ⚠ A higher-priority provider wasn't available, so this analysis fell back to
        <strong>${escapeHtml(providerLabel)}</strong>:
      </p>
      <ul style="font-size:.82rem;color:#744210;margin:.4rem 0 0 1.1rem">${skippedList}</ul>
    </div>` : '';

  const overviewSections = buildOverviewSections(overallScore, policyResults, providerLabel, model);

  const sectionList = (sections || []).slice(0, 10)
    .map(s => `<li>${escapeHtml(s)}</li>`).join('');

  const linkResults = data.linkResults || {};
  const totalLinks = externalLinksCount || 0;
  const checkedLinks = Object.keys(linkResults);
  const reachable   = checkedLinks.filter(u => linkResults[u] === 'reachable').length;
  const unreachable = checkedLinks.filter(u => linkResults[u] === 'unreachable');
  const timedOut    = checkedLinks.filter(u => linkResults[u] === 'timeout').length;
  const notChecked  = totalLinks - checkedLinks.length;

  const brokenRows = unreachable.map(url =>
    `<tr>
      <td style="word-break:break-all;font-size:.8rem">${escapeHtml(url)}</td>
      <td style="color:#e53e3e;white-space:nowrap;font-weight:600">Unreachable</td>
    </tr>`
  ).join('');

  const linksCard = checkedLinks.length === 0 ? '' : `
    <div class="card">
      <h2>Links Analysis</h2>
      <div style="margin-bottom:1rem">
        <span class="stat"><strong style="color:#38a169">${reachable}</strong> Reachable</span>
        <span class="stat"><strong style="color:#e53e3e">${unreachable.length}</strong> Unreachable</span>
        ${timedOut ? `<span class="stat"><strong style="color:#d69e2e">${timedOut}</strong> Timeout</span>` : ''}
        ${notChecked ? `<span class="stat"><strong style="color:#a0aec0">${notChecked}</strong> Not checked</span>` : ''}
      </div>
      ${brokenRows ? `
        <table>
          <thead><tr><th>URL</th><th>Status</th></tr></thead>
          <tbody>${brokenRows}</tbody>
        </table>` : '<p style="color:#718096;font-size:.9rem">All checked links appear reachable.</p>'}
    </div>`;

  document.getElementById('main').innerHTML = `
    ${fallbackNotice}
    ${overviewSections}

    <div class="card">
      <h2>Content Summary</h2>
      <span class="stat"><strong>${(sections || []).length}</strong> Sections</span>
      <span class="stat"><strong>${totalLinks}</strong> External Links</span>
      ${sectionList ? `<ul style="margin-top:1rem">${sectionList}</ul>` : ''}
    </div>

    ${linksCard}`;
}

function renderError(data) {
  document.getElementById('page-header').innerHTML = `
    <h1>Wikipedia Verification Report</h1>
    <p>Analysis failed${data.title ? ` — ${data.title}` : ''}</p>`;

  document.getElementById('main').innerHTML = `
    <div class="card error-card">
      <h2>Analysis Failed</h2>
      <p>${escapeHtml(data.error || 'An unknown error occurred.')}</p>
      ${(data.error || '').toLowerCase().includes('api key') || (data.error || '').toLowerCase().includes('provider')
        ? `<p style="margin-top:1rem"><a href="#" id="openSettingsLink">Open Settings →</a></p>`
        : ''}
    </div>`;
}

function renderProgress(data) {
  const { title, progress } = data;
  const {
    completed = 0, total = 9,
    providerStatus = 'checking', activeProvider,
    wikiStatus = 'pending', checks = {}, linksStatus = 'pending'
  } = progress || {};
  const pct = total ? Math.round((completed / total) * 100) : 0;

  const STEP_LABELS = {
    neutral_point_of_view: 'Neutral Point of View (NPOV)',
    verifiability:         'Verifiability',
    no_original_research:  'No Original Research',
    notability:            'Notability',
    copyright:             'Copyright Compliance',
    factual_accuracy:      'Factual Accuracy'
  };

  function stepHtml(label, status) {
    const icon  = status === 'done'    ? '✓'
                : status === 'error'   ? '✗'
                : status === 'running' ? '↻'
                : '○';
    const color = status === 'done'    ? '#38a169'
                : status === 'error'   ? '#e53e3e'
                : status === 'running' ? '#2b6cb0'
                : '#a0aec0';
    const weight = (status === 'running') ? 'font-weight:600' : '';
    return `<li style="display:flex;align-items:center;gap:.6rem;padding:.4rem 0;border-bottom:1px solid #f0f4f8;font-size:.9rem;color:${color};${weight}">
      <span style="font-size:1rem;width:1.1rem;text-align:center;flex-shrink:0">${icon}</span>
      <span>${label}</span>
    </li>`;
  }

  const providerLabel = activeProvider ? (PROVIDER_LABELS[activeProvider] || activeProvider) : null;
  const providerStepLabel = providerLabel ? `Provider check — using ${providerLabel}` : 'Checking AI provider availability';
  const providerStep = stepHtml(providerStepLabel, providerStatus === 'done' ? 'done' : 'running');

  const wikiStep    = stepHtml('Fetching Wikipedia content', wikiStatus === 'pending' && providerStatus === 'done' ? 'running' : wikiStatus);
  const checkSteps  = providerStatus === 'done'
    ? Object.entries(STEP_LABELS).map(([key, label]) => stepHtml(label, checks[key] || 'pending')).join('')
    : '';
  const linkStep    = providerStatus === 'done'
    ? stepHtml('External link check', linksStatus === 'pending' && wikiStatus === 'done' ? 'running' : linksStatus)
    : '';

  document.getElementById('page-header').innerHTML = `
    <h1>Wikipedia Verification Report</h1>
    <p>Analyzing: <strong>${escapeHtml(title || '…')}</strong></p>`;

  document.getElementById('main').innerHTML = `
    <div class="card">
      <div style="text-align:center;padding:.5rem 0 1.5rem">
        <div class="spinner-big"></div>
        <p style="margin-top:.6rem;font-size:.85rem;color:#718096">${completed} of ${total} steps complete</p>
        <div style="background:#e2e8f0;border-radius:6px;height:8px;width:100%;margin-top:.6rem">
          <div style="background:#2b6cb0;width:${pct}%;height:8px;border-radius:6px;transition:width .5s ease"></div>
        </div>
      </div>
      <ul style="list-style:none;padding:0">
        ${providerStep}
        ${wikiStep}
        ${checkSteps}
        ${linkStep}
      </ul>
    </div>`;
}

function handleData(data) {
  if (!data) return;
  if (data.status === 'complete') renderReport(data);
  else if (data.status === 'loading' && data.progress) renderProgress(data);
  else if (data.status === 'error') {
    renderError(data);
    document.getElementById('openSettingsLink')?.addEventListener('click', e => {
      e.preventDefault();
      chrome.runtime.openOptionsPage();
    });
  }
}

// Listen for storage updates (fires when background.js writes results)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.latest_analysis) {
    handleData(changes.latest_analysis.newValue);
  }
});

// Read whatever is already in storage (handles race where analysis finished before page loaded)
function checkStorage(retries = 8) {
  chrome.storage.session.get('latest_analysis', ({ latest_analysis }) => {
    if (latest_analysis?.status === 'complete' || latest_analysis?.status === 'error') {
      handleData(latest_analysis);
    } else if (retries > 0) {
      setTimeout(() => checkStorage(retries - 1), 400);
    }
  });
}

checkStorage();
