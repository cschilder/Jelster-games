#!/bin/sh
# Bouwt site/static/css/vanilla.min.css uit het Vanilla framework.
# Gebruik:  cd tools/css && npm install && npm run build
set -e
cd "$(dirname "$0")"
mkdir -p build
OUT=../../site/static/css/vanilla.min.css

# 1. SCSS -> CSS
npx sass --load-path=node_modules --style=compressed --no-source-map --quiet-deps \
  --silence-deprecation=import,global-builtin,if-function \
  vanilla.scss build/vanilla.raw.css

# 2. Nieuwe schrijfwijze van media queries ("width < 620px") omzetten naar de
#    klassieke ("max-width"), zodat ook oudere telefoons en tablets meedoen.
npx postcss build/vanilla.raw.css --no-map --use postcss-media-minmax -o build/vanilla.minmax.css
sed -e 's/(\([0-9.]*px\) <= width)/(min-width: \1)/g' build/vanilla.minmax.css > "$OUT"

if grep -Eq '@media[^{]*[<>]' "$OUT"; then
  echo "Let op: er staan nog media queries met < of > in $OUT" >&2
  exit 1
fi
echo "Klaar: $OUT ($(wc -c < "$OUT") bytes)"
