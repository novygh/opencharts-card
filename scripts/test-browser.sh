#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
port=18741
profile=$(mktemp -d)
python3 -m http.server "$port" --bind 127.0.0.1 >/dev/null 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; rm -rf "$profile"' EXIT
for i in {1..20}; do curl -fsS "http://127.0.0.1:$port/test/browser.html" >/dev/null 2>&1 && break; sleep .1; done
out=$(timeout 45s "${CHROMIUM:-google-chrome}" --headless --no-sandbox --disable-dev-shm-usage --user-data-dir="$profile" --dump-dom --virtual-time-budget=3000 "http://127.0.0.1:$port/test/browser.html" 2>/dev/null)
echo "$out" | grep 'PASS: real ECharts browser render'
