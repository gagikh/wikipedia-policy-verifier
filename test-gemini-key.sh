#!/usr/bin/env bash
# Quick standalone test of a Google Gemini API key, independent of the Chrome extension.
# Usage: fill in GOOGLE_API_KEY in .env (same folder as this script), then:
#   bash test-gemini-key.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "No .env file found at $ENV_FILE"
  echo "Copy .env.example to .env and add your GOOGLE_API_KEY."
  exit 1
fi

# Pull just the keys we need rather than sourcing the whole .env, so any extra
# or oddly-quoted values in the file can't break a plain `source`.
GOOGLE_API_KEY="$(grep -m1 '^GOOGLE_API_KEY=' "$ENV_FILE" | cut -d= -f2-)"
GEMINI_MODEL="$(grep -m1 '^GEMINI_MODEL=' "$ENV_FILE" | cut -d= -f2-)"

if [[ -z "${GOOGLE_API_KEY:-}" ]]; then
  echo "GOOGLE_API_KEY is not set in $ENV_FILE"
  exit 1
fi

MODEL="${GEMINI_MODEL:-gemini-2.5-flash}"

echo "Testing Gemini API key against model: $MODEL"
echo "---"

# Capture the response fully before trying to pretty-print it, so a missing
# or broken `python` (which would otherwise close the pipe early and cause
# curl's "Failed writing body") can't interfere with getting the response.
RESPONSE="$(curl -sS "https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GOOGLE_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"parts":[{"text":"hi"}]}]}')"

if command -v python >/dev/null 2>&1; then
  echo "$RESPONSE" | python -m json.tool 2>/dev/null || echo "$RESPONSE"
else
  echo "$RESPONSE"
fi

echo
echo "---"
echo "If you see a 'candidates' array above, the key works."
echo "If you see an 'error' object, read its 'message' field for the reason."
