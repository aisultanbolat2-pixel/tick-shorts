#!/usr/bin/env bash
# sheets.sh <video.mp4> <out_prefix> [fps]
# Motion contact sheets: every 6th frame, 8 x 5 tiles per 8 seconds of video
# (one PNG per 8 s segment: <prefix>_motion_00-08s.png, ...).
set -euo pipefail
f=$1; out=$2; fps=${3:-30}
frames=$(ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "$f")
seg=$((fps * 8))
for ((a = 0; a < frames; a += seg)); do
  b=$((a + seg - 1)); s0=$((a / fps)); s1=$(((a + seg) / fps))
  name=$(printf '%s_motion_%02d-%02ds.png' "$out" "$s0" "$s1")
  ffmpeg -v error -y -i "$f" -vf "select='between(n\,$a\,$b)*not(mod(n\,6))',scale=135:240,tile=8x5:color=0x1C2030" \
    -frames:v 1 -update 1 "$name"
  echo "wrote $name"
done
