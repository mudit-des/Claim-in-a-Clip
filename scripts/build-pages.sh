#!/usr/bin/env bash
# Builds the static GitHub Pages site into $1 (default: _site): the frontend plus the claim engine and prompts
# wrapped for the browser. No secrets are involved; the visitor supplies their own OpenAI key at chat time.
set -euo pipefail
OUT="${1:-_site}"; ROOT="$(cd "$(dirname "$0")/.." && pwd)"
rm -rf "$OUT"; mkdir -p "$OUT/engine"; cp -R "$ROOT/frontend/." "$OUT/"
wrap() { { echo "(function(){var module={exports:{}},exports=module.exports;"; cat "$1"; echo; echo "window.$2=module.exports;})();"; } > "$3"; }
wrap "$ROOT/backend/flow.js" CIC_FLOW "$OUT/engine/flow.js"
wrap "$ROOT/backend/prompts.js" CIC_PROMPTS "$OUT/engine/prompts.js"
touch "$OUT/.nojekyll"
