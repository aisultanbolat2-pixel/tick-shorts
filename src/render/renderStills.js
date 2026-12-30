/**
 * renderStills.js - render review stills for an episode in one Chromium
 * session and compose them into a phone-friendly contact sheet.
 *
 * By default it renders one frame per shot at the shot's "review" time
 * (version-2 episodes) or the shot midpoint (legacy storyboards).
 *
 * Usage:
 *   npm run render:stills -- --episode ep_02
 *   npm run render:stills -- --episode ep_02 --mode review --frames 51,89,144
 *
 * Writes output/<ep>/review/<ep>_shot<N>_f<frame>.png and
 * output/<ep>/review/<ep>_contact_sheet.png.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchChromium, openStage, projectRoot, startStaticServer } from './harness.js';
import { RENDER_MODES } from './modes.js';

function parseArgs(argv) {
  const args = { episode: 'ep_02', mode: 'review', frames: null, hero: 'glb' };
  for (let i = 0; i < argv.length; i += 1) {
    const [key, inline] = argv[i].split('=');
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (key === '--episode') args.episode = value();
    else if (key === '--mode') args.mode = value();
    else if (key === '--frames') args.frames = value().split(',').filter(Boolean).map((n) => Number.parseInt(n, 10));
    else if (key === '--procedural') args.hero = 'procedural';
  }
  if (!RENDER_MODES[args.mode]) throw new Error(`Unknown --mode ${args.mode} (use ${Object.keys(RENDER_MODES).join(', ')})`);
  return args;
}

function defaultFrames(data, fps) {
  const shots = Array.isArray(data) ? data : data.shots;
  return shots.map((s) => Math.round((s.review ?? (s.startTime + s.endTime) / 2) * fps));
}

/** Runs in the page: draw the stills into a labelled grid and return a PNG data URL. */
async function composeSheet({ images, labels, title, cell }) {
  const cols = 3;
  const rows = Math.ceil((images.length + 1) / cols);
  const gap = 24;
  const head = 64;
  const W = cols * cell[0] + (cols + 1) * gap;
  const H = rows * (cell[1] + head) + (rows + 1) * gap;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#1C2030';
  g.fillRect(0, 0, W, H);
  const font = '"DejaVu Sans", Arial, sans-serif';
  const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  for (let i = 0; i < images.length; i += 1) {
    const x = gap + (i % cols) * (cell[0] + gap);
    const y = gap + Math.floor(i / cols) * (cell[1] + head + gap);
    g.fillStyle = '#FFFFFF';
    g.font = `700 30px ${font}`;
    g.fillText(labels[i][0], x + 4, y + 34);
    g.fillStyle = '#9FB3C8';
    g.font = `400 22px ${font}`;
    g.fillText(labels[i][1], x + 4, y + 58);
    g.drawImage(await load(images[i]), x, y + head, cell[0], cell[1]);
  }
  // Info card in the last cell.
  const i = images.length;
  const x = gap + (i % cols) * (cell[0] + gap);
  const y = gap + Math.floor(i / cols) * (cell[1] + head + gap) + head;
  g.fillStyle = '#262B3E';
  g.fillRect(x, y, cell[0], cell[1]);
  g.fillStyle = '#FFFFFF';
  g.font = `800 40px ${font}`;
  title.forEach((line, k) => {
    g.font = k === 0 ? `800 40px ${font}` : `400 24px ${font}`;
    g.fillStyle = k === 0 ? '#5FF2FF' : '#DDE6F0';
    g.fillText(line, x + 30, y + 70 + k * (k === 0 ? 0 : 40) + (k > 0 ? 30 : 0));
  });
  return c.toDataURL('image/png');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { width, height } = RENDER_MODES[args.mode];
  const data = JSON.parse(readFileSync(join(projectRoot, 'episodes', args.episode, 'storyboard.json'), 'utf8'));
  const shots = Array.isArray(data) ? data : data.shots;
  const outDir = join(projectRoot, 'output', args.episode, 'review');
  mkdirSync(outDir, { recursive: true });

  const t0 = Date.now();
  const server = await startStaticServer();
  const browser = await launchChromium();
  try {
    const { page, info, errors } = await openStage(browser, server.port, { episode: args.episode, width, height, hero: args.hero });
    const tLoaded = Date.now();
    console.log(`Stage loaded in ${((tLoaded - t0) / 1000).toFixed(1)}s (${info.width}x${info.height}, ${info.frameCount} frames)`);
    const frames = args.frames ?? defaultFrames(data, info.fps);
    const images = [];
    const labels = [];
    for (const frame of frames) {
      const t1 = Date.now();
      const dataUrl = await page.evaluate((n) => window.__stage.framePNG(n), frame);
      if (errors.length) throw new Error(`Page reported errors at frame ${frame}:\n${errors.join('\n')}`);
      const time = frame / info.fps;
      const index = shots.findIndex((s) => time >= s.startTime && time < s.endTime);
      const shot = shots[index === -1 ? shots.length - 1 : index];
      const n = (index === -1 ? shots.length - 1 : index) + 1;
      const file = join(outDir, `${args.episode}_shot${n}_f${String(frame).padStart(4, '0')}.png`);
      writeFileSync(file, Buffer.from(String(dataUrl).split(',')[1], 'base64'));
      images.push(dataUrl);
      labels.push([`SHOT ${n} · ${time.toFixed(2)}s · f${frame}`, `${shot.location} · ${shot.cameraPreset}`]);
      const dbg = await page.evaluate(() => (window.__stageDebug ? window.__stageDebug() : null));
      console.log(`  ${file}  (${Date.now() - t1} ms)${dbg ? ` ${JSON.stringify(dbg)}` : ''}`);
    }
    const tFrames = Date.now();
    const title = [
      `${args.episode.toUpperCase()}${data.title ? ` · ${data.title}` : ''}`,
      `${info.width}x${info.height} · ${info.fps} fps`,
      `${info.frameCount} frames · ${info.duration}s`,
      `stills: ${frames.length}`,
      `avg ${((tFrames - tLoaded) / frames.length).toFixed(0)} ms / still`,
    ];
    const sheet = await page.evaluate(composeSheet, { images, labels, title, cell: [width, height] });
    const sheetFile = join(outDir, `${args.episode}_contact_sheet.png`);
    writeFileSync(sheetFile, Buffer.from(String(sheet).split(',')[1], 'base64'));
    console.log(`Wrote ${sheetFile}`);
    console.log(`Render time: total ${((Date.now() - t0) / 1000).toFixed(1)}s (stage load ${((tLoaded - t0) / 1000).toFixed(1)}s, ` +
      `${frames.length} stills ${((tFrames - tLoaded) / 1000).toFixed(1)}s)`);
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
