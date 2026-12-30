#!/usr/bin/env node
/**
 * plan-shards.mjs - split an episode's frames into N contiguous shards for
 * parallel rendering. Prints GitHub Actions outputs:
 *   frames=<total>
 *   matrix=[{"start":0,"end":160}, ...]
 *
 *   node tools/plan-shards.mjs ep_03 6
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [ep = 'ep_03', shardsArg = '6'] = process.argv.slice(2);
const data = JSON.parse(readFileSync(join(root, 'episodes', ep, 'storyboard.json'), 'utf8'));
const fps = data.fps ?? 30;
const duration = Array.isArray(data) ? data[data.length - 1].endTime : (data.duration ?? data.shots[data.shots.length - 1].endTime);
const frames = Math.round(duration * fps);
const shards = Math.max(1, Math.min(Number.parseInt(shardsArg, 10) || 1, Math.ceil(frames / 30)));
const size = Math.ceil(frames / shards);
const matrix = [];
for (let start = 0; start < frames; start += size) matrix.push({ start, end: Math.min(frames, start + size) });
console.log(`frames=${frames}`);
console.log(`matrix=${JSON.stringify(matrix)}`);
