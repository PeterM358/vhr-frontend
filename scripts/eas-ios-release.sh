#!/usr/bin/env bash
# One-shot iOS: build (wait) → submit. Marketing version sync runs on EAS pre-install.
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

echo "==> eas build --profile production --platform ios (wait)"
echo "    Marketing version sync/bump runs automatically on EAS pre-install."
eas build --profile production --platform ios --wait

if [[ "$SUBMIT" -eq 1 ]]; then
  echo "==> eas submit --profile production --platform ios --latest"
  eas submit --profile production --platform ios --latest
  echo "==> Done → TestFlight / ASC processing."
  echo "    After Apple APPROVES: npm run store:mark-train-closed -- <x.y.z>"
else
  echo "==> Build finished (--no-submit). Later: eas submit --profile production --platform ios --latest"
fi
