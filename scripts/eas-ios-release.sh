#!/usr/bin/env bash
# One-shot iOS store pipeline: prepare marketing version → EAS build → wait → submit.
# Usage:
#   npm run eas:ios:release
#   bash scripts/eas-ios-release.sh
#   bash scripts/eas-ios-release.sh --no-submit   # build only (TestFlight later)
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

echo "==> prepare marketing version (closed-train guard)"
node scripts/prepare-ios-store-build.js

echo "==> eas build --profile production --platform ios (wait until finished)"
eas build --profile production --platform ios --non-interactive --wait

if [[ "$SUBMIT" -eq 1 ]]; then
  echo "==> eas submit --profile production --platform ios --latest"
  eas submit --profile production --platform ios --latest --non-interactive
  echo "==> Done. IPA is in App Store Connect / TestFlight processing."
  echo "    After Apple APPROVES this marketing version, run:"
  echo "    npm run store:mark-ios-train-closed -- <version>"
else
  echo "==> Build finished. Skipped submit (--no-submit)."
  echo "    Later: eas submit --profile production --platform ios --latest"
fi
