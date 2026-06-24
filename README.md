# Wikipedia Policy Verifier

A **Chrome extension** that analyzes any Wikipedia article for policy compliance using AI (Google Gemini or Groq).

## What it checks

| Policy | Description |
|---|---|
| Neutral Point of View (NPOV) | Detects promotional or biased language |
| Verifiability | Flags unsourced or poorly cited claims |
| No Original Research (NOR) | Identifies novel analysis or synthesis |
| Notability | Assesses whether the subject meets Wikipedia's notability guidelines |
| Copyright Compliance | Spots potential close paraphrasing or copying |
| Factual Accuracy | Highlights claims that may be false or misleading |

Each policy is scored 1–10 and includes a list of specific issues and recommendations.

---

## Chrome Extension

### Setup

1. Go to `chrome://extensions` and enable **Developer mode**
2. Click **Load unpacked** and select the `chrome-extension/` folder
3. Click the extension icon on any Wikipedia page
4. Open **Settings** and paste an API key for at least one provider:
   - [Google Gemini](https://aistudio.google.com)
   - [Groq](https://console.groq.com/keys) (free, no credit card)

### Providers & fallback

The extension supports two AI providers. In **Settings → Provider Priority** you can drag
to choose which is tried first. Before each run it verifies the top-priority provider is
reachable and authorized, and automatically falls back to the next configured provider if
not. Configuring just one provider works fine — the other is simply skipped.

### Usage

1. Navigate to any Wikipedia article
2. Click the extension icon
3. Click **Analyze This Article**
4. A full report opens in a new tab with scores, issues, recommendations, and the provider used

### Requirements

- Chrome 102+
- A free API key from Google Gemini and/or Groq

### Privacy

- Your API keys are stored only in your browser (Chrome sync storage)
- No backend server — requests go directly from your browser to Wikipedia and your chosen AI provider
- Article text is only sent to the active provider (Google Gemini or Groq) during an analysis you initiate

---

## Verifying an API key

Two helper scripts let you sanity-check a key from the terminal, independent of the
extension. Copy `.env.example` to `.env`, fill in the key, then run:

```bash
bash test-gemini-key.sh   # checks GOOGLE_API_KEY
bash test-groq-key.sh     # checks GROQ_API_KEY
```

---

## Project Structure

```
├── chrome-extension/
│   ├── manifest.json
│   ├── background.js        # Service worker — provider selection + AI checks
│   ├── utils.js             # Shared helpers (escapeHtml, provider order, …)
│   ├── popup.js / popup.html
│   ├── report.js / report.html
│   └── options.js / options.html
├── test-gemini-key.sh       # Standalone Gemini key check
└── test-groq-key.sh         # Standalone Groq key check
```

## License

MIT
