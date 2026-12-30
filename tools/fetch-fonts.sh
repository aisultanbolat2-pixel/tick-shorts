#!/usr/bin/env bash
# fetch-fonts.sh - download the subtitle font (Luckiest Guy, SIL OFL 1.1) into
# assets/fonts/ if it is not there yet. libass falls back to a system font
# when the download fails.
set -uo pipefail
mkdir -p assets/fonts
f=assets/fonts/LuckiestGuy-Regular.ttf
if [ ! -s "$f" ]; then
  curl -fsSL -o "$f" https://raw.githubusercontent.com/google/fonts/main/apache/luckiestguy/LuckiestGuy-Regular.ttf \
    || curl -fsSL -o "$f" https://raw.githubusercontent.com/google/fonts/main/ofl/luckiestguy/LuckiestGuy-Regular.ttf \
    || { rm -f "$f"; echo "font download failed; using fallback"; }
fi
ls -la assets/fonts
