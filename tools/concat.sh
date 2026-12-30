#!/usr/bin/env bash
# concat.sh <out.mp4> <part1.mp4> <part2.mp4> ...
# Joins shard videos rendered with identical encoder settings without
# re-encoding (each shard starts on a keyframe).
set -euo pipefail
out=$1; shift
list=$(mktemp)
for p in "$@"; do echo "file '$(realpath "$p")'" >> "$list"; done
ffmpeg -v error -y -f concat -safe 0 -i "$list" -c copy -movflags +faststart "$out"
rm -f "$list"
echo "joined $# parts into $out"
