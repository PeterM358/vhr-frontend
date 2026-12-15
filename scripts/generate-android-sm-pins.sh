#!/usr/bin/env bash
# Google Maps Marker `image` paints bitmap pixels as screen pixels — 120px PNGs
# look enormous. Generate 36×36 copies for Android-only requires.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/src/assets/map-pins"
OUT="$SRC/android-sm"
mkdir -p "$OUT"
count=0
for f in "$SRC"/*.png; do
  [[ -f "$f" ]] || continue
  base="$(basename "$f")"
  sips -z 36 36 "$f" --out "$OUT/$base" >/dev/null
  count=$((count + 1))
done
echo "[generate-android-sm-pins] wrote $count files → $OUT (36×36)"
