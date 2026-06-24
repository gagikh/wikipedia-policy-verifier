#!/usr/bin/env bash
# Quick standalone test of an Anthropic (Claude) API key, independent of the Chrome extension.
# Usage: fill in ANTHROPIC_API_KEY in .env (same folder as this script), then:
#   bash test-anthropic-key.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "No .env file found at $ENV_FILE"
  echo "Copy .env.example to .env and add your ANTHROPIC_API_KEY."
  exit 1
fi

# Pull just the keys we need rather than sourcing the whole .env, so any extra
# or oddly-quoted values in the file can't break a plain `source`.
ANTHROPIC_API_KEY="$(grep -m1 '^ANTHROPIC_API_KEY=' "$ENV_FILE" | cut -d= -f2-)"
ANTHROPIC_MODEL="$(grep -m1 '^ANTHROPIC_MODEL=' "$ENV_FILE" | cut -d= -f2-)"

if [[ -z "${ANTHROPIC_API_KEY:-}" ]]; then
  echo "ANTHROPIC_API_KEY is not set in $ENV_FILE"
  exit 1
fi

MODEL="${ANTHROPIC_MODEL:-claude-opus-4-8}"

echo "Testing Anthropic API key against model: $MODEL"
echo "---"

# Capture the response fully before trying to pretty-print it, so a missing
# or broken `python` (which would otherwise close the pipe early and cause
# curl's "Failed writing body") can't interfere with getting the response.
RESPONSE="$(curl -sS https://api.anthropic.com/v1/messages \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d "{\"model\":\"$MODEL\",\"max_tokens\":16,\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}]}")"

if command -v python >/dev/null 2>&1; then
  echo "$RESPONSE" | python -m json.tool 2>/dev/null || echo "$RESPONSE"
else
  echo "$RESPONSE"
fi

echo
echo "---"
echo "If you see a 'content' array above, the key works."
echo "If you see an 'error' object, read its 'message' field for the reason."
