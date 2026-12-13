#!/usr/bin/env sh
# WorldMapBuilder one-command setup for macOS / Linux.
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ is required. Install it from https://nodejs.org (or: brew install node / sudo apt install nodejs npm) and re-run ./setup.sh"
  exit 1
fi
npm install --no-audit --no-fund
node wmb.mjs setup "$@"
