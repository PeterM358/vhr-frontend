#!/usr/bin/env bash
# Discovery map Maestro smoke — run after marker/cluster/camera changes.
# Usage:
#   bash scripts/run-discovery-map-maestro.sh
#   bash scripts/run-discovery-map-maestro.sh --device <UDID|emulator-5554>
#   bash scripts/run-discovery-map-maestro.sh --android
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FLOW="$ROOT/maestro/discovery/map-smoke.yaml"
APP_ID="com.mihailovv.vhrfrontend"
DEVICE_ARG=()
FORCE_ANDROID=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --device)
      DEVICE_ARG=(--device "$2")
      shift 2
      ;;
    --android)
      FORCE_ANDROID=1
      shift
      ;;
    *)
      echo "Unknown arg: $1" >&2
      exit 2
      ;;
  esac
done

if ! command -v maestro >/dev/null 2>&1; then
  export PATH="$PATH:$HOME/.maestro/bin"
fi
if ! command -v maestro >/dev/null 2>&1; then
  echo "maestro CLI not found. Install: curl -Ls https://get.maestro.mobile.dev | bash" >&2
  exit 1
fi

if [[ ! -f "$FLOW" ]]; then
  echo "Missing flow: $FLOW" >&2
  exit 1
fi

# Unit smoke first (fast gate)
node "$ROOT/scripts/test-discovery-map-markers.js"

# Soft reload Metro if local packager is up (dev client)
curl -s -X POST 'http://127.0.0.1:8081/reload' >/dev/null 2>&1 || true

pick_android_serial() {
  if [[ ${#DEVICE_ARG[@]} -ge 2 ]]; then
    echo "${DEVICE_ARG[1]}"
    return
  fi
  adb devices 2>/dev/null | awk '/\tdevice$/{print $1; exit}'
}

is_android_target() {
  if [[ "$FORCE_ANDROID" -eq 1 ]]; then
    return 0
  fi
  if [[ ${#DEVICE_ARG[@]} -ge 2 ]]; then
    case "${DEVICE_ARG[1]}" in
      emulator-*|*:* ) return 0 ;;
    esac
  fi
  return 1
}

launch_ios() {
  xcrun simctl terminate booted "$APP_ID" >/dev/null 2>&1 || true
  sleep 1
  xcrun simctl launch booted "$APP_ID" >/dev/null
  sleep 6
}

launch_android() {
  local serial
  serial="$(pick_android_serial)"
  if [[ -z "${serial:-}" ]]; then
    echo "No Android device/emulator attached (adb devices empty)." >&2
    exit 1
  fi
  if [[ ${#DEVICE_ARG[@]} -eq 0 ]]; then
    DEVICE_ARG=(--device "$serial")
  fi
  adb -s "$serial" reverse tcp:8081 tcp:8081 >/dev/null 2>&1 || true
  adb -s "$serial" shell am force-stop "$APP_ID" >/dev/null 2>&1 || true
  sleep 1
  # Skip Expo Dev Launcher home — open Metro directly (emulator host = 10.0.2.2).
  local metro_url="http://10.0.2.2:8081"
  local deeplink="exp+vhr-frontend://expo-development-client/?url=$(python3 -c "import urllib.parse; print(urllib.parse.quote('$metro_url', safe=''))")"
  adb -s "$serial" shell am start -a android.intent.action.VIEW -d "$deeplink" "$APP_ID" >/dev/null 2>&1 \
    || adb -s "$serial" shell monkey -p "$APP_ID" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 \
    || true
  # First Android JS bundle + Google Maps init is slower than iOS sim.
  sleep 18
}

if is_android_target; then
  echo "Target: Android"
  launch_android
else
  echo "Target: iOS Simulator"
  launch_ios
  # Prefer booted iPhone when Android emulator is also attached (maestro
  # otherwise picks Pixel and flakes EU-cluster asserts).
  if [[ ${#DEVICE_ARG[@]} -eq 0 ]]; then
    IOS_UDID="$(xcrun simctl list devices booted 2>/dev/null | sed -n 's/.*(\([A-F0-9-]\{36\}\)).*(Booted).*/\1/p' | head -1)"
    if [[ -n "${IOS_UDID:-}" ]]; then
      DEVICE_ARG=(--device "$IOS_UDID")
      echo "Using iOS device $IOS_UDID"
    fi
  fi
fi

export MAESTRO_CLI_NO_ANALYTICS=1
export MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
export MAESTRO_DISABLE_UPDATE_CHECK=true

echo "Running $FLOW ${DEVICE_ARG[*]:-}"
if [[ ${#DEVICE_ARG[@]} -gt 0 ]]; then
  maestro "${DEVICE_ARG[@]}" test "$FLOW"
else
  maestro test "$FLOW"
fi
echo "discovery map maestro: OK"
