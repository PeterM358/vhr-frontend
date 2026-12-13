#!/usr/bin/env bash
# Local Debug install to a physical iPhone — bypasses Expo CLI's Simulator.app check.
# Does NOT use EAS. After install, run: npm run start:mobile:staging
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UDID="${1:-00008140-001938D90EC2801C}"
SCHEME="vhrfrontend"
BUNDLE_ID="com.mihailovv.vhrfrontend"
DERIVED="$ROOT/ios/build/DeviceDebug"
# VEVERSAL LTD EOOD — same team as EAS / App Store Connect
TEAM_ID="${APPLE_TEAM_ID:-GR95RKY24P}"

cd "$ROOT"

echo "==> Device status"
xcrun devicectl list devices | grep -i "$UDID" || {
  echo "Device $UDID not found / not paired. Plug in USB, unlock, Trust, Developer Mode ON."
  exit 1
}

echo "==> Ensuring Pods deployment targets >= 15.1 (Xcode 27)"
(
  cd "$ROOT/ios"
  pod install
)

echo "==> Building Debug for device (Xcode local, no EAS)"
xcodebuild \
  -workspace "$ROOT/ios/vhrfrontend.xcworkspace" \
  -scheme "$SCHEME" \
  -configuration Debug \
  -destination "id=$UDID" \
  -derivedDataPath "$DERIVED" \
  -allowProvisioningUpdates \
  DEVELOPMENT_TEAM="$TEAM_ID" \
  CODE_SIGN_STYLE=Automatic \
  build

APP="$(find "$DERIVED/Build/Products" -name 'vhrfrontend.app' -type d | head -1)"
if [[ -z "$APP" ]]; then
  echo "Build succeeded but .app not found under $DERIVED"
  exit 1
fi
echo "==> App: $APP"

echo "==> Installing on device"
xcrun devicectl device install app --device "$UDID" "$APP"

echo "==> Launching"
xcrun devicectl device process launch --device "$UDID" "$BUNDLE_ID" || true

echo ""
echo "Done. On Mac run Metro:"
echo "  npm run start:mobile:staging"
echo "Open Veversal on the phone — it should connect to Metro for JS reload."
