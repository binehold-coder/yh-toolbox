#!/bin/bash
# Build "YH Toolbox.app" for this Mac (Apple Silicon) and put it into /Applications.
# Usage, from the desktop/ folder:  bash scripts/build-mac.sh
# Add --clean to delete node_modules, dist and the Electron download caches afterwards (nothing left on the Mac).
set -euo pipefail
cd "$(dirname "$0")/.."
APP="dist/mac-arm64/YH Toolbox.app"

echo "1/5 Installing pinned build tools into desktop/node_modules…"
npm ci --no-audit --no-fund

echo "2/5 Testing the app (window, tools, HEIC, background removal, save, M4B→MP3)…"
node test/smoke.mjs

echo "3/5 Packing the app…"
rm -rf dist
npx electron-builder --mac dir --arm64 --publish never

echo "4/5 Signing for this Mac only (ad-hoc, no Apple account) and removing the download flag…"
codesign --force --deep --sign - "$APP"
xattr -cr "$APP"

echo "5/5 Copying to /Applications…"
rm -rf "/Applications/YH Toolbox.app"
ditto "$APP" "/Applications/YH Toolbox.app"
# The very first launch of a freshly installed copy sometimes hangs under the test driver (cause not found:
# probably a one-time macOS check of the new app). Close it and try once more.
if ! YH_APP="/Applications/YH Toolbox.app/Contents/MacOS/YH Toolbox" node test/smoke.mjs; then
  pkill -f "/Applications/YH Toolbox.app" || true; sleep 2
  echo "First launch hung, retrying once…"
  YH_APP="/Applications/YH Toolbox.app/Contents/MacOS/YH Toolbox" node test/smoke.mjs
fi

if [[ "${1:-}" == "--clean" ]]; then
  rm -rf node_modules dist ~/Library/Caches/electron ~/Library/Caches/electron-builder
  npm cache clean --force >/dev/null 2>&1 || true
  echo "Cleaned: build tools and caches removed."
fi
echo "Done: /Applications/YH Toolbox.app"
