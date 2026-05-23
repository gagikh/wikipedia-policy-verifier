chrome.storage.sync.get(['googleApiKey', 'geminiModel'], data => {
  if (data.googleApiKey) document.getElementById('apiKey').value = data.googleApiKey;
  if (data.geminiModel) document.getElementById('model').value = data.geminiModel;
});

document.getElementById('saveBtn').addEventListener('click', () => {
  const apiKey = document.getElementById('apiKey').value.trim();
  const model = document.getElementById('model').value;

  chrome.storage.sync.set({ googleApiKey: apiKey, geminiModel: model || 'gemini-2.5-flash' }, () => {
    const msg = document.getElementById('savedMsg');
    msg.classList.add('show');
    setTimeout(() => msg.classList.remove('show'), 2500);
  });
});
