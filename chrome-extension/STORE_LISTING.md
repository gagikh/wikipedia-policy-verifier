# Chrome Web Store Listing — Wikipedia Policy Verifier

## Name
Wikipedia Policy Verifier

## Short Description (132 chars max)
Instantly verify any Wikipedia article for NPOV, verifiability, originality, notability, and copyright using Google Gemini AI.

## Detailed Description
Wikipedia Policy Verifier analyzes any Wikipedia article against the five core Wikipedia content policies using Google Gemini AI — directly in your browser.

**What it checks:**
- ✅ Neutral Point of View (NPOV) — detects promotional or biased language
- ✅ Verifiability — flags unsourced or poorly cited claims
- ✅ No Original Research (NOR) — identifies novel analysis or synthesis
- ✅ Notability — assesses whether the subject meets Wikipedia's notability guidelines
- ✅ Copyright Compliance — spots potential close paraphrasing or copying

**How it works:**
1. Navigate to any Wikipedia article
2. Click the extension icon
3. Click "Analyze This Article"
4. A full report opens in a new tab with scores, issues, and recommendations

**Privacy first:**
- Your API key is stored only in your browser (Chrome sync storage)
- No backend server — requests go directly from your browser to Wikipedia and Google Gemini
- Article text is only sent to Google Gemini during the analysis you initiate

**Requirements:**
- A free Google Gemini API key (get one at https://aistudio.google.com)

## Category
Productivity

## Language
English

## Privacy Policy URL
https://[YOUR_GITHUB_USERNAME].github.io/[REPO_NAME]/chrome-extension/privacy-policy.html

---

## Permissions Justification (required for submission)

| Permission | Reason |
|---|---|
| `tabs` | Read the current tab's URL to extract the Wikipedia article title |
| `activeTab` | Access the active tab when the user clicks the extension icon |
| `storage` | Store the user's API key (sync) and analysis results (session) |
| `https://en.wikipedia.org/*` | Fetch article content and metadata from the Wikipedia API |
| `https://generativelanguage.googleapis.com/*` | Send article text to Google Gemini for AI policy analysis |

---

## Screenshots needed (1280×800 or 640×400)
1. Popup on a Wikipedia page showing the article title and Analyze button
2. Full report page with score circle and policy breakdown
3. Settings (options) page showing API key input
4. Report showing issues and recommendations

## Store icon
Use `icons/icon128.png` (128×128 PNG)

---

## Submission checklist
- [ ] Run `python generate_icons.py` to create icons
- [ ] Host `privacy-policy.html` publicly (GitHub Pages recommended)
- [ ] Update Privacy Policy URL above with your actual URL
- [ ] Take 1–5 screenshots of the extension in action
- [ ] Create a ZIP of all extension files (exclude this file and generate_icons.py)
- [ ] Go to https://chrome.google.com/webstore/devconsole
- [ ] Pay $5 one-time developer registration fee
- [ ] Upload ZIP → fill in store listing details → submit for review
- [ ] Review typically takes 1–3 business days
