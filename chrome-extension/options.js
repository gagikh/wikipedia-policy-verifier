// normalizeProviderOrder is defined in utils.js, loaded before this script.

const providerList = document.getElementById('providerOrderList');
let draggedItem = null;

function applyProviderOrder(order) {
  normalizeProviderOrder(order).forEach(provider => {
    const item = providerList.querySelector(`[data-provider="${provider}"]`);
    if (item) providerList.appendChild(item);
  });
  refreshOrderBadges();
}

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

chrome.storage.sync.get(
  ['googleApiKey', 'geminiModel', 'groqApiKey', 'groqModel', 'providerOrder'],
  data => {
    if (data.googleApiKey) document.getElementById('apiKey').value = data.googleApiKey;
    if (data.geminiModel) document.getElementById('model').value = data.geminiModel;
    if (data.groqApiKey) document.getElementById('groqApiKey').value = data.groqApiKey;
    if (data.groqModel) document.getElementById('groqModel').value = data.groqModel;
    applyProviderOrder(data.providerOrder);
  }
);

document.getElementById('saveBtn').addEventListener('click', () => {
  const apiKey = document.getElementById('apiKey').value.trim();
  const model = document.getElementById('model').value;
  const groqApiKey = document.getElementById('groqApiKey').value.trim();
  const groqModel = document.getElementById('groqModel').value;
  const providerOrder = currentProviderOrder();

  chrome.storage.sync.set({
    googleApiKey: apiKey,
    geminiModel: model || 'gemini-2.5-flash',
    groqApiKey,
    groqModel: groqModel || 'llama-3.3-70b-versatile',
    providerOrder
  }, () => {
    const msg = document.getElementById('savedMsg');
    msg.classList.add('show');
    setTimeout(() => msg.classList.remove('show'), 2500);
  });
});
