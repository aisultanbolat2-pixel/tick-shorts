/**
 * renderEpisode.js - render a whole episode straight to MP4.
 *
 * One Chromium, one page, one tick.glb load for the entire episode. For every
 * frame the page poses Tick with sample(absoluteTime) and the camera from the
 * shot's local time, renders, and hands back the raw RGBA pixels. Those are
 * written to FFmpeg's stdin (rawvideo pipe), so no PNG sequence touches disk.
 * After encoding, ffprobe checks the resolution, frame count and duration.
 *
 * No audio or subtitles yet.
 *
 * Usage:
 *   npm run render:episode -- --episode ep_01 --mode preview
 *   npm run render:episode -- --episode ep_01 --mode final
 *   options: --duration <sec> (default: storyboard end), --procedural,
 *            --out <path> (default output/<ep>/<ep>_<mode>.mp4),
 *            --frames <a>-<b> render only frames a..b-1 (a shard; CI renders
 *            shards in parallel and joins them with tools/concat.sh)
 *
 * Requires `npm install`, `npx playwright install chromium` and ffmpeg/ffprobe
 * on PATH (override with FFMPEG / FFPROBE env vars).
 */

import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { launchChromium, openStage, projectRoot, startStaticServer } from './harness.js';
import { RENDER_MODES } from './modes.js';

const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const FFPROBE = process.env.FFPROBE || 'ffprobe';

function parseArgs(argv) {
  const args = { episode: 'ep_01', mode: 'preview', hero: 'glb', duration: undefined, out: undefined, frames: null };
  for (let i = 0; i < argv.length; i += 1) {
    const [key, inline] = argv[i].split('=');
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (key === '--episode') args.episode = value();
    else if (key === '--mode') args.mode = value();
    else if (key === '--duration') args.duration = Number.parseFloat(value());
    else if (key === '--out') args.out = value();
    else if (key === '--procedural') args.hero = 'procedural';
    else if (key === '--frames') {
      const [a, b] = value().split('-').map((n) => Number.parseInt(n, 10));
      args.frames = { start: a, end: b };
    }
  }
  if (args.frames && !(args.frames.start >= 0 && args.frames.end > args.frames.start)) throw new Error('--frames must be <start>-<end> with end > start');
  if (!RENDER_MODES[args.mode]) throw new Error(`Unknown --mode ${args.mode} (use ${Object.keys(RENDER_MODES).join(' or ')})`);
  if (args.duration !== undefined && !(args.duration > 0)) throw new Error('--duration must be a positive number of seconds');
  return args;
}

/** Start ffmpeg reading raw RGBA frames from stdin. */
function startEncoder({ width, height, fps, crf, preset }, outPath) {
  const ffArgs = [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0',
    // readPixels returns rows bottom-up.
    '-vf', 'vflip',
    '-an',
    '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p',
    '-r', String(fps), '-movflags', '+faststart',
    outPath,
  ];
  const proc = spawn(FFMPEG, ffArgs, { stdio: ['pipe', 'inherit', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', (d) => { stderr += d; });
  const done = new Promise((resolveDone, reject) => {
    proc.on('error', (err) => reject(new Error(`Could not start ${FFMPEG}: ${err.message}`)));
    proc.on('close', (code) => (code === 0 ? resolveDone() : reject(new Error(`ffmpeg exited with ${code}:\n${stderr}`))));
  });
  done.catch(() => {}); // observed via write()/finish(); avoid unhandled rejection
  // Surface a broken pipe as the ffmpeg error instead of an unhandled EPIPE.
  proc.stdin.on('error', () => {});
  function write(buffer) {
    if (proc.stdin.write(buffer)) return Promise.resolve();
    return new Promise((r, reject) => {
      proc.stdin.once('drain', r);
      done.catch(reject);
    });
  }
  return { write, finish: () => { proc.stdin.end(); return done; }, kill: () => proc.kill('SIGKILL') };
}

/** Read stream facts back from the encoded file. */
function probe(outPath) {
  const json = execFileSync(FFPROBE, [
    '-v', 'error', '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=codec_name,width,height,r_frame_rate,nb_read_frames,pix_fmt:format=duration',
    '-of', 'json', outPath,
  ], { encoding: 'utf8' });
  const data = JSON.parse(json);
  const stream = data.streams?.[0] ?? {};
  return {
    codec: stream.codec_name,
    width: stream.width,
    height: stream.height,
    pixFmt: stream.pix_fmt,
    frameRate: stream.r_frame_rate,
    frames: Number(stream.nb_read_frames),
    duration: Number(data.format?.duration),
  };
}

function fmt(ms) {
  return `${(ms / 1000).toFixed(1)}s`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const mode = RENDER_MODES[args.mode];
  const suffix = args.frames ? `_part${String(args.frames.start).padStart(5, '0')}` : '';
  const outPath = resolve(args.out ?? join(projectRoot, 'output', args.episode, `${args.episode}_${args.mode}${suffix}.mp4`));
  mkdirSync(dirname(outPath), { recursive: true });

  const t0 = Date.now();
  const server = await startStaticServer();
  const browser = await launchChromium();
  let encoder;
  try {
    const { page, info, errors } = await openStage(browser, server.port, {
      episode: args.episode, width: mode.width, height: mode.height, hero: args.hero, duration: args.duration,
    });
    if (info.fps !== mode.fps) throw new Error(`Stage fps ${info.fps} does not match mode fps ${mode.fps}`);
    const tLoaded = Date.now();
    console.log(
      `Episode ${info.episode}: ${info.frameCount} frames, ${info.duration}s @ ${info.fps}fps, ` +
        `${info.width}x${info.height}, hero=${info.hero}, ${info.scenes.length} shots ` +
        `(${info.scenes.map((s) => s.cameraPreset).join(', ')})`,
    );
    console.log(`Stage loaded in ${fmt(tLoaded - t0)}`);

    encoder = startEncoder(mode, outPath);
    const frameBytes = mode.width * mode.height * 4;
    const first = args.frames ? args.frames.start : 0;
    const last = args.frames ? Math.min(args.frames.end, info.frameCount) : info.frameCount;
    const count = last - first;
    for (let i = first; i < last; i += 1) {
      const b64 = await page.evaluate((n) => window.__stage.frameRGBA(n), i);
      const buffer = Buffer.from(b64, 'base64');
      if (buffer.length !== frameBytes) throw new Error(`Frame ${i}: got ${buffer.length} bytes, expected ${frameBytes}`);
      if (errors.length) throw new Error(`Page reported errors at frame ${i}:\n${errors.join('\n')}`);
      await encoder.write(buffer);
      const done = i + 1 - first;
      if (done % 30 === 0 || i + 1 === last) {
        const elapsed = Date.now() - tLoaded;
        console.log(`  frame ${i + 1}/${info.frameCount}  ${fmt(elapsed)}  (${(elapsed / done).toFixed(0)} ms/frame)`);
      }
    }
    await encoder.finish();
    encoder = null;
    const tEncoded = Date.now();

    const facts = probe(outPath);
    const expectedDuration = count / info.fps;
    const problems = [];
    if (facts.width !== mode.width || facts.height !== mode.height) problems.push(`size ${facts.width}x${facts.height} != ${mode.width}x${mode.height}`);
    if (facts.frames !== count) problems.push(`frames ${facts.frames} != ${count}`);
    if (facts.frameRate !== `${mode.fps}/1`) problems.push(`frame rate ${facts.frameRate} != ${mode.fps}/1`);
    if (!(Math.abs(facts.duration - expectedDuration) <= 1 / info.fps)) problems.push(`duration ${facts.duration}s != ${expectedDuration}s`);

    console.log(`Wrote ${outPath} (${(statSync(outPath).size / 1024).toFixed(0)} KiB)`);
    console.log(`ffprobe: ${JSON.stringify(facts)}`);
    console.log(`Render time: total ${fmt(tEncoded - t0)} (stage load ${fmt(tLoaded - t0)}, frames+encode ${fmt(tEncoded - tLoaded)})`);
    if (problems.length) throw new Error(`Video check failed: ${problems.join('; ')}`);
    console.log('Video check passed');
  } finally {
    if (encoder) encoder.kill(); // only set if we bailed out before finishing
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
