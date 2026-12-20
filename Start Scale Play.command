#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "[Scale Play] Node.js 18+ was not found on your Mac."
  echo "Please install the free LTS version from https://nodejs.org/ and run this again."
  echo ""
  read -p "Press Enter to close..."
  exit 1
fi
node launcher.js
