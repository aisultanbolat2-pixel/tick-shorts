#!/usr/bin/env python3
"""align.py - word timestamps for an English voice-over with faster-whisper.

    python tools/align.py voice.wav out.json [script.txt] [model]

The language is forced to English (steering rule). The script text, when
given, is passed as the initial prompt so names and spelling match. Output:
{"language": "en", "words": [{"word", "start", "end", "prob"}, ...]}.
src/audio/words.js then maps these words onto the exact script tokens.
"""
import json
import sys

from faster_whisper import WhisperModel


def main():
    audio, out = sys.argv[1], sys.argv[2]
    prompt = open(sys.argv[3], encoding="utf-8").read() if len(sys.argv) > 3 and sys.argv[3] else None
    model_name = sys.argv[4] if len(sys.argv) > 4 else "small.en"
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio, language="en", word_timestamps=True, beam_size=5,
        initial_prompt=prompt, condition_on_previous_text=False,
    )
    words = []
    for seg in segments:
        for w in seg.words or []:
            words.append({"word": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3), "prob": round(w.probability, 3)})
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"language": "en", "model": model_name, "duration": round(info.duration, 3), "words": words}, f, indent=1)
    print(f"{len(words)} words, audio {info.duration:.2f}s -> {out}")


if __name__ == "__main__":
    main()
