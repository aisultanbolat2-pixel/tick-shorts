#!/usr/bin/env bash
# voice-timing.sh <episode>
# If episodes/<ep>/voice.(wav|mp3|m4a) exists: convert it to 48 kHz mono WAV,
# align words with faster-whisper (English forced) and retime the storyboard
# to the voice. Results go to timing/ (voice.wav, recognized.json and the
# timed storyboard.json); prints has_voice=true|false for GitHub outputs.
set -euo pipefail
ep=$1
voice=$(ls episodes/"$ep"/voice.{wav,mp3,m4a} 2>/dev/null | head -1 || true)
mkdir -p timing
if [ -z "$voice" ]; then echo "has_voice=false"; exit 0; fi
ffmpeg -v error -y -i "$voice" -ac 1 -ar 48000 timing/voice.wav
pip install --quiet faster-whisper >&2
node -e "const d=require('./episodes/$ep/storyboard.json');console.log(d.narration.lines.map(l=>l.text).join(' '))" > timing/script.txt
python3 tools/align.py timing/voice.wav timing/recognized.json timing/script.txt small.en >&2
node tools/retime.mjs "$ep" timing/recognized.json >&2
cp "episodes/$ep/storyboard.json" timing/storyboard.json
echo "has_voice=true"
