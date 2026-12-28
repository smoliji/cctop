#!/bin/sh
# Re-renders the README images: the demo (assets/demo-dark.svg, assets/demo-light.svg)
# from synthetic transcripts, and the wordmark (assets/wordmark-*.svg). Never touches ~/.claude, ~/.claude.json or ~/.cache/cctop.
#
#   assets/demo/make.sh            from the repo root, after pnpm install
#   assets/demo/make.sh --check    fail when the committed images are out of date (for CI)
#
# Scenes (keys, holds) live in render.tsx, the wordmark in wordmark.mjs. The clock is pinned, so a re-run only
# changes the images when cctop's UI does.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
ASSETS=$(dirname "$HERE")
CCTOP=${CCTOP:-$(dirname "$ASSETS")}
NOW=2026-12-28T15:30:00Z
WORK=$(mktemp -d "${TMPDIR:-/tmp}/cctop-demo.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
export TZ=UTC LC_ALL=en_US.UTF-8

node "$HERE/gen-demo.mjs" --now "$NOW" --out "$WORK/claude" >/dev/null
CCTOP=$CCTOP FORCE_COLOR=3 "$CCTOP/node_modules/.bin/tsx" "$HERE/render.tsx" \
  --dir "$WORK/claude" --now "$NOW" --out "$WORK/frames" --columns 100 --rows 34

stale=0
for theme in dark light; do
  node "$HERE/ansi2svg.mjs" --theme "$theme" --title cctop --fade 0 \
    --scenes "$WORK/frames/scenes.json" "$WORK"/frames/[0-9][0-9].ansi -o "$WORK/demo-$theme.svg"
  node "$HERE/wordmark.mjs" --theme "$theme" -o "$WORK/wordmark-$theme.svg"
  for image in demo wordmark; do
    if [ "${1:-}" = --check ]; then
      cmp -s "$WORK/$image-$theme.svg" "$ASSETS/$image-$theme.svg" || { echo "assets/$image-$theme.svg is out of date, run assets/demo/make.sh" >&2; stale=1; }
    else
      mv "$WORK/$image-$theme.svg" "$ASSETS/$image-$theme.svg"
    fi
  done
done
exit $stale
