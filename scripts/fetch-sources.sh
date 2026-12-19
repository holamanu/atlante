#!/usr/bin/env bash
# Scarica le fonti a una versione fissa (tag), così i dati sono riproducibili.
set -euo pipefail
NE_TAG="v5.1.2"
BASE="https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_TAG}/geojson"
OUT="$(dirname "$0")/../sources"
mkdir -p "$OUT"
for f in ne_10m_admin_0_countries_ita.geojson ne_10m_populated_places.geojson; do
  echo "Scarico $f (Natural Earth $NE_TAG)"
  curl -fsSL -o "$OUT/$f" "$BASE/$f"
done
echo "{\"natural_earth\": \"$NE_TAG\", \"downloaded\": \"$(date -u +%Y-%m-%d)\"}" > "$OUT/versions.json"
