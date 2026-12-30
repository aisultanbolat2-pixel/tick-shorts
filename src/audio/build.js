#!/usr/bin/env node
/**
 * build.js - audio for an episode: word timings, word-by-word subtitles and
 * the full mix (voice + sound effects + ambience + music bed).
 *
 *   node src/audio/build.js --episode ep_03 [--recognized words.whisper.json]
 *                           [--voice voice.wav] [--out output/ep_03]
 *
 * Without --recognized the word timings are estimated from the storyboard's
 * narration lines (draft subtitles, no voice). With it, Whisper's words are
 * matched onto the exact script text.
 *
 * Writes <out>/<ep>_words.json, <ep>_subs.ass and <ep>_mix.wav (48 kHz
 * stereo). FFmpeg burns the subtitles and muxes the mix (see
 * .github/workflows/render-episode.yml).
 *
 * Storyboard "audio" block:
 *   { "music": { "gain", "intensity": [{ t, v }] }, "ambience": { "gain" },
 *     "freezeBed": { "gain" }, "voiceGain", "duck",
 *     "cues": [{ "t", "sfx", "gain", "options" }] }
 * timeResume / timeFreeze events add their own cue unless "sfx": false.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWav, writeWav } from './wav.js';
import { SAMPLE_RATE, renderSfx, streetAmbience, freezeBed, tensionBed, mixInto } from './sfx.js';
import { scriptWords, draftTimings, matchToScript } from './words.js';
import { buildAss } from './subtitles.js';
import { createWorldClock, numberAt } from '../scene/tracks.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function parseArgs(argv) {
  const a = { episode: 'ep_03', recognized: null, voice: null, out: null };
  for (let i = 0; i < argv.length; i += 1) {
    const [k, inline] = argv[i].split('=');
    const v = () => (inline !== undefined ? inline : argv[++i]);
    if (k === '--episode') a.episode = v();
    else if (k === '--recognized') a.recognized = v();
    else if (k === '--voice') a.voice = v();
    else if (k === '--out') a.out = v();
  }
  return a;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const ep = JSON.parse(readFileSync(join(root, 'episodes', args.episode, 'storyboard.json'), 'utf8'));
  const out = resolve(args.out ?? join(root, 'output', args.episode));
  mkdirSync(out, { recursive: true });
  const duration = ep.duration;
  const lines = ep.narration?.lines ?? [];
  const audio = ep.audio ?? {};

  // 1. Word timings.
  let words;
  let source;
  if (args.recognized) {
    const rec = JSON.parse(readFileSync(args.recognized, 'utf8'));
    words = matchToScript(scriptWords(lines), rec.words ?? rec);
    source = `whisper (${words.filter((w) => w.matched).length}/${words.length} words matched)`;
  } else {
    words = draftTimings(lines);
    source = 'draft estimate (no voice)';
  }
  writeFileSync(join(out, `${args.episode}_words.json`), `${JSON.stringify({ source, words }, null, 1)}\n`);

  // 2. Subtitles.
  writeFileSync(join(out, `${args.episode}_subs.ass`), buildAss(words, { end: duration }));

  // 3. Mix.
  const n = Math.round(duration * SAMPLE_RATE);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const add = (st, at, g = 1) => { mixInto(L, st.left, at, g); mixInto(R, st.right, at, g); };
  const clock = createWorldClock(ep.events ?? [], !!ep.startFrozen);
  const grade = (t) => clock(Math.min(t, duration)).grade;

  const bedL = new Float32Array(n);
  const bedR = new Float32Array(n);
  const addBed = (st, g) => { mixInto(bedL, st.left, 0, g); mixInto(bedR, st.right, 0, g); };
  addBed(streetAmbience(duration, (t) => 1 - grade(t)), audio.ambience?.gain ?? 0.55);
  addBed(freezeBed(duration, (t) => grade(t)), audio.freezeBed?.gain ?? 0.7);
  const intensityKeys = audio.music?.intensity ?? [{ t: 0, v: 0.5 }];
  addBed(tensionBed(duration, (t) => numberAt(intensityKeys, 'v', t, 0.5)), audio.music?.gain ?? 0.32);

  // Voice and ducking.
  let voice = null;
  if (args.voice) {
    const v = readWav(args.voice);
    if (v.sampleRate !== SAMPLE_RATE) throw new Error(`voice must be ${SAMPLE_RATE} Hz (convert with ffmpeg -ar ${SAMPLE_RATE})`);
    voice = v.channels[0];
  }
  const duckDepth = audio.duck ?? 0.5;
  let envv = 0;
  const att = 1 - Math.exp(-1 / (0.01 * SAMPLE_RATE));
  const rel = 1 - Math.exp(-1 / (0.3 * SAMPLE_RATE));
  for (let i = 0; i < n; i += 1) {
    const vs = voice && i < voice.length ? voice[i] * (audio.voiceGain ?? 1) : 0;
    const a = Math.abs(vs);
    envv += (a > envv ? att : rel) * (a - envv);
    const duck = 1 - duckDepth * Math.min(1, envv * 10);
    L[i] += bedL[i] * duck + vs;
    R[i] += bedR[i] * duck + vs;
  }

  // Cues.
  const cues = [...(audio.cues ?? [])];
  for (const e of ep.events ?? []) {
    if (e.sfx === false) continue;
    if (e.type === 'timeResume') cues.push({ t: e.time - 0.32, sfx: 'time_resume', gain: 0.9 });
    if (e.type === 'timeFreeze') cues.push({ t: e.time, sfx: 'time_freeze', gain: 0.8 });
  }
  for (const c of cues) add(renderSfx(c.sfx, c.options ?? {}), c.t, c.gain ?? 0.8);

  // Master: gentle saturation keeps peaks under 0 dBFS (FFmpeg loudnorm sets the final level).
  for (let i = 0; i < n; i += 1) { L[i] = Math.tanh(L[i] * 0.9); R[i] = Math.tanh(R[i] * 0.9); }
  // Hard stop: no tail after the last frame.
  const fade = Math.round(0.01 * SAMPLE_RATE);
  for (let i = 0; i < fade; i += 1) { const k = i / fade; L[n - 1 - i] *= k; R[n - 1 - i] *= k; }
  writeWav(join(out, `${args.episode}_mix.wav`), { sampleRate: SAMPLE_RATE, channels: [L, R] });

  const last = words[words.length - 1];
  console.log(`words: ${words.length} (${source}), last word ends ${last?.end.toFixed(2)}s of ${duration}s`);
  console.log(`cues: ${cues.length}; voice: ${voice ? `${(voice.length / SAMPLE_RATE).toFixed(2)}s` : 'none'}`);
  console.log(`wrote ${out}/${args.episode}_{words.json,subs.ass,mix.wav}`);
}

main();
