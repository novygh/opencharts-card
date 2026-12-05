#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
port=18741
python3 -m http.server "$port" --bind 127.0.0.1 >/dev/null 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..30}; do curl -fsS "http://127.0.0.1:$port/test/browser.html" >/dev/null 2>&1 && break; sleep .1; done
timeout 100s node scripts/browser-runner.mjs "http://127.0.0.1:$port/test/browser.html"
timeout 190s node scripts/browser-runner.mjs "http://127.0.0.1:$port/test/browser-soak.html" --soak

timeout 200s node scripts/browser-runner.mjs "http://127.0.0.1:$port/test/upstream-browser.html" --fixtures
