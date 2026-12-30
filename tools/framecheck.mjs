#!/usr/bin/env node
/**
 * framecheck.mjs - offline framing check for version-2 episodes (no three.js,
 * no browser). For every shot it samples the camera at the start, middle and
 * end and prints where each character's head and feet land on the 9:16 frame
 * (x, y in -1..1; "off" when outside, "behind" when behind the camera).
 *
 *   node tools/framecheck.mjs ep_03 [--shot 5] [--times 3]
 *
 * Positions of walking actors use an approximate Tick walking speed, so treat
 * numbers as a guide; the real check is the rendered contact sheet.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cameraAt, numberAt, stringAt, keysWith, expandKeys, inWindows, makePath, pointOnPath, createWorldClock,
} from '../src/scene/tracks.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ep = process.argv[2] ?? 'ep_03';
const shotArg = process.argv.indexOf('--shot');
const onlyShot = shotArg > 0 ? Number(process.argv[shotArg + 1]) : null;
// Extra points to check: --probe name:x,y,z (repeatable).
const probes = process.argv.flatMap((a, i) => (a === '--probe' ? [process.argv[i + 1]] : [])).map((p) => {
  const [name, xyz] = p.split(':');
  return { name, p: xyz.split(',').map(Number) };
});
const data = JSON.parse(readFileSync(join(root, 'episodes', ep, 'storyboard.json'), 'utf8'));
const clock = createWorldClock(data.events ?? [], !!data.startFrozen);
const ASPECT = 9 / 16;
const TICK_WALK = 2.9; // u/s at moveAmount 1 (planted-foot gait average)

function actorPos(a, t) {
  const keys = expandKeys(a.keys ?? []);
  const tb = a.freezeAt !== undefined && t > a.freezeAt ? a.freezeAt : t;
  const paths = (a.paths ?? []).map((p) => ({ from: p.from, ...makePath(p.points) })).sort((x, y) => x.from - y.from);
  const path = [...paths].reverse().find((p) => p.from <= tb);
  const lastPos = [...keysWith(keys, 'px')].reverse().find((k) => k.t <= tb);
  if (path && !(lastPos && lastPos.t > path.from)) {
    let d = 0;
    for (let tm = path.from; tm < tb; tm += 1 / 60) {
      const walking = stringAt(keys, 'action', tm, 'idle').value === 'walk';
      d += walking ? TICK_WALK * numberAt(keys, 'moveAmount', tm, 1) / 60 : 0;
    }
    const [x, z] = pointOnPath(path, d);
    return [x, 0, z];
  }
  const p = a.position ?? [0, 0, 0];
  return keysWith(keys, 'px').length ? [numberAt(keys, 'px', tb, p[0]), 0, numberAt(keys, 'pz', tb, p[2])] : p;
}

function castPos(c, t) {
  const wt = c.clock === 'real' ? t : clock(t).worldTime;
  const walks = [...(c.paths ?? []), ...(c.path ? [c.path] : [])].map((p) => ({ from: p.from ?? 0, speed: p.speed ?? 1.6, ...makePath(p.points) })).sort((a, b) => a.from - b.from);
  if (walks.length) {
    const w = [...walks].reverse().find((x) => x.from <= wt) ?? null;
    const [x, z] = w ? pointOnPath(w, (wt - w.from) * w.speed) : pointOnPath(walks[0], 0);
    return [x, c.position?.[1] ?? 0, z];
  }
  const b = c.position ?? [0, 0, 0];
  if (c.motion?.type === 'linear') return [b[0] + c.motion.velocity[0] * wt, b[1], b[2] + c.motion.velocity[2] * wt];
  if (c.motion?.type === 'walk') {
    const h = ((c.heading ?? 0) * Math.PI) / 180;
    const d = (c.motion.speed ?? 1.5) * wt;
    return [b[0] + Math.sin(h) * d, b[1], b[2] + Math.cos(h) * d];
  }
  return b;
}

function project(cam, p) {
  const f = norm(sub(cam.target, cam.position));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const d = sub(p, cam.position);
  const z = dot(d, f);
  if (z <= 0.05) return 'behind';
  const th = Math.tan((cam.fov * Math.PI) / 360);
  const x = dot(d, r) / z / (th * ASPECT);
  const y = dot(d, u) / z / th;
  const tag = Math.abs(x) <= 1 && Math.abs(y) <= 1 ? '' : '(off)';
  return `${x.toFixed(2)},${y.toFixed(2)}${tag} d${z.toFixed(1)}`;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

data.shots.forEach((shot, i) => {
  if (onlyShot !== null && onlyShot !== i + 1) return;
  console.log(`\nSHOT ${i + 1}  ${shot.startTime}-${shot.endTime}s  ${shot.location}  ${shot.cameraPreset}${shot.look ? ' [' + shot.look + ']' : ''}  "${shot.subtitleText}"`);
  for (const t of [shot.startTime + 0.01, (shot.startTime + shot.endTime) / 2, shot.endTime - 0.01]) {
    const cam = cameraAt(shot.camera, t);
    const items = [];
    for (const a of data.actors ?? []) {
      if ((a.location ?? shot.location) !== shot.location || !inWindows(a.visible, t)) continue;
      const p = actorPos(a, t);
      items.push(`${a.id}: head ${project(cam, [p[0], 2.95, p[2]])} | feet ${project(cam, [p[0], 0.1, p[2]])}`);
    }
    for (const c of data.locations?.[shot.location]?.cast ?? []) {
      if (!c.npc || !inWindows(c.visible, t)) continue;
      const p = castPos(c, t);
      items.push(`${c.id}: head ${project(cam, [p[0], c.npc.startsWith('kid') || c.npc === 'girl_purple' || c.npc === 'best_friend' ? 3.7 : 4.6, p[2]])}`);
    }
    for (const pr of probes) items.push(`${pr.name}: ${project(cam, pr.p)}`);
    console.log(`  t=${t.toFixed(2)}  cam ${cam.position.map((v) => v.toFixed(1))} -> ${cam.target.map((v) => v.toFixed(1))} fov ${cam.fov.toFixed(0)}`);
    for (const it of items) console.log(`     ${it}`);
  }
});
