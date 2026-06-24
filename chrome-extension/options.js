// PROVIDER_REGISTRY / PROVIDERS / normalizeProviderOrder come from providers.js,
// loaded before this script. The whole Settings UI is generated from the registry,
// so adding a provider there needs no change here.

const providerList = document.getElementById('providerOrderList');
const providerCards = document.getElementById('providerCards');
let draggedItem = null;

// ─── Build the draggable priority list and the per-provider API cards ──────────

function buildProviderOrderItem(id) {
  const li = document.createElement('li');
  li.className = 'provider-item';
  li.draggable = true;
  li.dataset.provider = id;
  li.innerHTML = `<span class="drag-handle">⠿</span> ${escapeHtml(PROVIDER_REGISTRY[id].label)}
    <span class="order-badge"></span>`;
  return li;
}

function buildProviderCard(id) {
  const cfg = PROVIDER_REGISTRY[id];
  const options = cfg.models
    .map(m => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label ? `${m.id} (${m.label})` : m.id)}</option>`)
    .join('');
  const noteHtml = cfg.note
    ? ` <span style="font-weight:400;text-transform:none;letter-spacing:0;color:#718096">(${escapeHtml(cfg.note)})</span>`
    : '';

  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `
    <h2>${escapeHtml(cfg.label)} API${noteHtml}</h2>
    <div class="field">
      <label for="${id}-key">API Key</label>
      <input type="password" id="${id}-key" placeholder="${escapeHtml(cfg.keyPlaceholder || '')}" autocomplete="off">
      <p class="hint">
        Get a key at <a href="${escapeHtml(cfg.keyHelpUrl)}" target="_blank">${escapeHtml(cfg.keyHelpText || cfg.keyHelpUrl)}</a>.
        Leave blank to skip this provider.
      </p>
    </div>
    <div class="field">
      <label for="${id}-model">Model</label>
      <select id="${id}-model">${options}</select>
    </div>`;
  return card;
}

PROVIDERS.forEach(id => {
  providerList.appendChild(buildProviderOrderItem(id));
  providerCards.appendChild(buildProviderCard(id));
});

// ─── Drag-to-reorder ───────────────────────────────────────────────────────────

function currentProviderOrder() {
  return Array.from(providerList.querySelectorAll('.provider-item')).map(li => li.dataset.provider);
}

function refreshOrderBadges() {
  const labels = ['1st', '2nd', '3rd', '4th'];
  Array.from(providerList.querySelectorAll('.provider-item')).forEach((li, i) => {
    const badge = li.querySelector('.order-badge');
    if (badge) badge.textContent = labels[i] || `${i + 1}th`;
  });
}

function applyProviderOrder(order) {
  normalizeProviderOrder(order).forEach(provider => {
    const item = providerList.querySelector(`[data-provider="${provider}"]`);
    if (item) providerList.appendChild(item);
  });
  refreshOrderBadges();
}

providerList.querySelectorAll('.provider-item').forEach(item => {
  item.addEventListener('dragstart', () => {
    draggedItem = item;
    item.classList.add('dragging');
  });
  item.addEventListener('dragend', () => {
    item.classList.remove('dragging');
    draggedItem = null;
    refreshOrderBadges();
  });
  item.addEventListener('dragover', e => {
    e.preventDefault();
    if (!draggedItem || e.currentTarget === draggedItem) return;
    const target = e.currentTarget;
    const rect = target.getBoundingClientRect();
    const insertBefore = (e.clientY - rect.top) < rect.height / 2;
    providerList.insertBefore(draggedItem, insertBefore ? target : target.nextSibling);
  });
});

// ─── Load / save ────────────────────────────────────────────────────────────────

const storageKeys = ['providerOrder'];
for (const id of PROVIDERS) {
  storageKeys.push(PROVIDER_REGISTRY[id].keyField, PROVIDER_REGISTRY[id].modelField);
}

chrome.storage.sync.get(storageKeys, data => {
  for (const id of PROVIDERS) {
    const cfg = PROVIDER_REGISTRY[id];
    if (data[cfg.keyField]) document.getElementById(`${id}-key`).value = data[cfg.keyField];
    document.getElementById(`${id}-model`).value = data[cfg.modelField] || cfg.defaultModel;
  }
  applyProviderOrder(data.providerOrder);
});

document.getElementById('saveBtn').addEventListener('click', () => {
  const toSave = { providerOrder: currentProviderOrder() };
  for (const id of PROVIDERS) {
    const cfg = PROVIDER_REGISTRY[id];
    toSave[cfg.keyField] = document.getElementById(`${id}-key`).value.trim();
    toSave[cfg.modelField] = document.getElementById(`${id}-model`).value || cfg.defaultModel;
  }

  chrome.storage.sync.set(toSave, () => {
    const msg = document.getElementById('savedMsg');
    msg.classList.add('show');
    setTimeout(() => msg.classList.remove('show'), 2500);
  });
});
