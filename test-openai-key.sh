#!/usr/bin/env bash
# Quick standalone test of an OpenAI API key, independent of the Chrome extension.
# Usage: fill in OPENAI_API_KEY in .env (same folder as this script), then:
#   bash test-openai-key.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "No .env file found at $ENV_FILE"
  echo "Copy .env.example to .env and add your OPENAI_API_KEY."
  exit 1
fi

# Pull just the keys we need rather than sourcing the whole .env, so any extra
# or oddly-quoted values in the file can't break a plain `source`.
OPENAI_API_KEY="$(grep -m1 '^OPENAI_API_KEY=' "$ENV_FILE" | cut -d= -f2-)"
OPENAI_MODEL="$(grep -m1 '^OPENAI_MODEL=' "$ENV_FILE" | cut -d= -f2-)"

if [[ -z "${OPENAI_API_KEY:-}" ]]; then
  echo "OPENAI_API_KEY is not set in $ENV_FILE"
  exit 1
fi

MODEL="${OPENAI_MODEL:-gpt-4o-mini}"

echo "Testing OpenAI API key against model: $MODEL"
echo "---"

# Capture the response fully before trying to pretty-print it, so a missing
# or broken `python` (which would otherwise close the pipe early and cause
# curl's "Failed writing body") can't interfere with getting the response.
RESPONSE="$(curl -sS https://api.openai.com/v1/chat/completions \
  -H "Authorization: Bearer $OPENAI_API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"model\":\"$MODEL\",\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}]}")"

if command -v python >/dev/null 2>&1; then
  echo "$RESPONSE" | python -m json.tool 2>/dev/null || echo "$RESPONSE"
else
  echo "$RESPONSE"
fi

echo
echo "---"
echo "If you see a 'choices' array above, the key works."
echo "If you see an 'error' object, read its 'message' field for the reason."
