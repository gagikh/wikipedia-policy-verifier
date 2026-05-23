# Wikipedia Policy Verifier

Analyze any Wikipedia article for policy compliance using Google Gemini AI. Available as both a **Chrome extension** and a **Python CLI tool**.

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
4. Open **Settings** and paste your [Google Gemini API key](https://aistudio.google.com)

### Usage

1. Navigate to any Wikipedia article
2. Click the extension icon
3. Click **Analyze This Article**
4. A full report opens in a new tab with scores, issues, and recommendations

### Requirements

- Chrome 102+
- A free Google Gemini API key

### Privacy

- Your API key is stored only in your browser (Chrome sync storage)
- No backend server — requests go directly from your browser to Wikipedia and Google Gemini
- Article text is only sent to Google Gemini during an analysis you initiate

---

## Python CLI

### Setup

```bash
pip install -r requirements.txt
```

Create a `.env` file in the project root:

```
GOOGLE_API_KEY=your_key_here
```

### Usage

```bash
# HTML report (default, opens in browser)
python main.py "Gaussian elimination"

# JSON output
python main.py "Python (programming language)" --format json

# Text output, skip AI checks
python main.py "Climate change" --format text --no-ai

# Skip external link checking
python main.py "Earth" --no-links
```

Reports are saved to the `reports/` directory.

### Options

| Flag | Description |
|---|---|
| `--format` | Output format: `html`, `json`, or `text` (default: `html`) |
| `--no-ai` | Skip AI policy verification |
| `--no-links` | Skip external link checking |
| `--model` | Gemini model to use (default: `gemini-2.0-flash`) |

---

## Project Structure

```
├── main.py                  # Python CLI tool
├── chrome-extension/
│   ├── manifest.json
│   ├── background.js        # Service worker — runs AI checks
│   ├── popup.js / popup.html
│   ├── report.js / report.html
│   └── options.js / options.html
└── reports/                 # Generated HTML/JSON/text reports
```

## License

MIT
