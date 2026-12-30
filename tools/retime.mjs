#!/usr/bin/env node
/**
 * retime.mjs - make the voice drive the animation.
 *
 *   node tools/retime.mjs <episode> <recognized.json> [--out path] [--tail 0.35]
 *
 * The storyboard is authored against draft timings. narration.anchors pin
 * story moments to words: { "line": 3, "word": "pressed", "t": 21.45 } means
 * "the moment authored at 21.45 s happens when 'pressed' (line 3) is spoken".
 * Line starts are anchors too, and the episode end maps to the last word's
 * end plus a short tail. Every timeline value (shots, camera and acting keys,
 * events, paths, visibility windows, blinks, cues, ...) goes through the
 * resulting piecewise-linear time warp; NPC walking speeds are scaled so
 * arrivals stay on their beats. Shot lengths are then nudged back into the
 * 1.5-2.5 s rule where possible.
 *
 * Writes the storyboard in place (or --out) and prints the warp.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scriptWords, matchToScript } from '../src/audio/words.js';
import { validateEpisode } from '../src/storyboard/schema.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const [ep, recPath] = argv;
const opt = (k, d) => { const i = argv.indexOf(k); return i > 0 ? argv[i + 1] : d; };
const file = join(root, 'episodes', ep, 'storyboard.json');
const outPath = opt('--out', file);
const tail = Number(opt('--tail', '0.35'));
const data = JSON.parse(readFileSync(file, 'utf8'));
const rec = JSON.parse(readFileSync(recPath, 'utf8'));
const lines = data.narration.lines;
const words = matchToScript(scriptWords(lines), rec.words ?? rec);
const norm = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, '');

// Anchor points (draft -> audio).
const pts = [[0, 0]];
lines.forEach((l, li) => {
  const w = words.find((x) => x.line === li);
  if (w && l.start !== undefined) pts.push([l.start, w.start]);
});
for (const a of data.narration.anchors ?? []) {
  const cands = words.filter((x) => x.line === a.line && norm(x.text) === norm(a.word));
  const w = cands[(a.nth ?? 1) - 1];
  if (!w) { console.warn(`anchor ${a.word} (line ${a.line}) not found`); continue; }
  pts.push([a.t, w.start]);
}
const endAudio = words[words.length - 1].end + tail;
pts.push([data.duration, endAudio]);
pts.sort((a, b) => a[0] - b[0]);
// Keep the warp monotonic.
const warp = [];
for (const p of pts) {
  const prev = warp[warp.length - 1];
  if (prev && (p[0] - prev[0] < 0.05 || p[1] <= prev[1] + 0.05)) { console.warn(`skip anchor ${p[0]} -> ${p[1].toFixed(2)} (not monotonic)`); continue; }
  warp.push(p);
}
const W = (t) => {
  if (t <= warp[0][0]) return t;
  for (let i = 1; i < warp.length; i += 1) {
    if (t <= warp[i][0]) {
      const [a0, b0] = warp[i - 1];
      const [a1, b1] = warp[i];
      return b0 + ((t - a0) * (b1 - b0)) / (a1 - a0);
    }
  }
  const [a, b] = warp[warp.length - 1];
  return b + (t - a);
};
const r3 = (v) => Math.round(v * 1000) / 1000;
const w = (t) => r3(W(t));

// Timeline fields.
const TIME_KEYS = new Set(['t', 'time', 'startTime', 'endTime', 'review', 'freezeAt', 'from']);
function walk(node, path) {
  if (Array.isArray(node)) {
    if (path.endsWith('.visible')) return node.map(([a, b]) => [w(a), w(b)]);
    if (path.endsWith('.blinks')) return node.map(w);
    return node.map((x, i) => walk(x, `${path}[${i}]`));
  }
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      const p = `${path}.${k}`;
      if (typeof v === 'number' && TIME_KEYS.has(k) && !p.startsWith('.narration.anchors')) out[k] = w(v);
      else if (k === 'start' && p.startsWith('.narration.lines')) out[k] = w(v);
      else out[k] = walk(v, p);
    }
    // Walks keep their arrival beat: scale speed by the local stretch.
    if (out.points && out.speed && node.from !== undefined) {
      const len = node.points.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - node.points[i][0], q[1] - node.points[i][1]), 0);
      const dur = len / node.speed;
      out.speed = r3(len / Math.max(0.1, W(node.from + dur) - W(node.from)));
    }
    return out;
  }
  return node;
}
const timed = walk(data, '');
timed.duration = r3(endAudio);
timed.shots[timed.shots.length - 1].endTime = timed.duration;
timed.narration.anchors = data.narration.anchors;
timed.narration.timedFrom = recPath.split('/').pop();

// Nudge shot lengths into 1.5-2.5 s.
const S = timed.shots;
for (let pass = 0; pass < 8; pass += 1) {
  for (let i = 0; i < S.length - 1; i += 1) {
    const lo = Math.max(S[i].startTime + 1.5, S[i + 1].endTime - 2.5);
    const hi = Math.min(S[i].startTime + 2.5, S[i + 1].endTime - 1.5);
    if (lo > hi) continue;
    const cut = r3(Math.min(hi, Math.max(lo, S[i].endTime)));
    S[i].endTime = cut;
    S[i + 1].startTime = cut;
  }
}
for (const s of S) if (s.review !== undefined) s.review = Math.min(Math.max(s.review, s.startTime), r3(s.endTime - 0.02));

const { valid, errors } = validateEpisode(timed);
writeFileSync(outPath, `${JSON.stringify(timed, null, 2)}\n`);
console.log(`warp: ${warp.map(([a, b]) => `${a}->${b.toFixed(2)}`).join('  ')}`);
console.log(`duration ${data.duration}s -> ${timed.duration}s; wrote ${outPath}`);
if (!valid) {
  console.error(`timed storyboard has problems:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
