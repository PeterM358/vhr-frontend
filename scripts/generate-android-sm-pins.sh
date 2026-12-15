#!/usr/bin/env bash
# Google Maps Marker `image` + RN asset decode: bitmaps are density-scaled
# (~2.6× on 420dpi). Source 14px → ~36 screen px. 120px sources = blobs.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/src/assets/map-pins"
OUT="$SRC/android-sm"
SIZE="${1:-14}"
mkdir -p "$OUT"
count=0
for f in "$SRC"/*.png; do
  [[ -f "$f" ]] || continue
  base="$(basename "$f")"
  sips -z "$SIZE" "$SIZE" "$f" --out "$OUT/$base" >/dev/null
  count=$((count + 1))
done
echo "[generate-android-sm-pins] wrote $count files → $OUT (${SIZE}×${SIZE})"
