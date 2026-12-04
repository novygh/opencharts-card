#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
ref=83c226f56e5e284d92bab918cbab7879dc7f9809
if [[ -e upstream-reference ]]; then echo 'Reference directory already exists; refusing to overwrite' >&2; exit 1; fi
git clone --branch v2.2.4 --depth 1 https://github.com/RomRider/apexcharts-card.git upstream-reference
actual=$(git -C upstream-reference rev-parse HEAD)
[[ "$actual" == "$ref" ]] || { echo "Unexpected upstream revision: $actual" >&2; exit 1; }
echo "Verified upstream reference $actual; do not install its dependencies or ship its bundle."
