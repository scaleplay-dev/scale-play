#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "[Scale Play] Node.js 18+ is required. Install from https://nodejs.org/ and try again."
  exit 1
fi
exec node launcher.js
