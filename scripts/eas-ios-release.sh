#!/usr/bin/env bash
# One-shot iOS: sync/print marketing version → build --wait (with --message) → submit.
# Usage: npm run eas:ios:release | bash scripts/eas-ios-release.sh [--no-submit]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SUBMIT=1
for arg in "$@"; do
  case "$arg" in
    --no-submit) SUBMIT=0 ;;
    --help|-h)
      echo "Usage: $0 [--no-submit]"
      exit 0
      ;;
  esac
done

echo "==> marketing version (must show 1.0.6+ — not just build 19/20)"
node scripts/sync-store-marketing-version.js
VER="$(node -e "const fs=require('fs');const m=fs.readFileSync('app.config.js','utf8').match(/version:\\s*[\"']([\\d.]+)[\"']/);if(!m)process.exit(1);process.stdout.write(m[1])")"

echo "==> eas build --profile production --platform ios --wait"
echo "    EAS build message will include: marketing ${VER}"
eas build \
  --profile production \
  --platform ios \
  --message "marketing ${VER} (store train)" \
  --wait

if [[ "$SUBMIT" -eq 1 ]]; then
  echo "==> eas submit --profile production --platform ios --latest"
  eas submit --profile production --platform ios --latest
  echo "==> Done → TestFlight shows Version ${VER} (build N)."
  echo "    After Apple APPROVES: npm run store:mark-train-closed -- ${VER}"
  echo "    After Play accepts current Android: eas build --profile production --platform android"
  echo "      (same marketing ${VER}, new versionCode only)"
else
  echo "==> Build finished (--no-submit). Marketing=${VER}"
  echo "    Later: eas submit --profile production --platform ios --latest"
fi
