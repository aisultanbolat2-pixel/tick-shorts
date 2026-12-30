/**
 * renderFrame.js - render ONE frame of an episode to a PNG using Playwright.
 *
 * Loads the same render stage as renderEpisode.js (src/render/scene.html) and
 * writes output/<episode>/frame_<5-digit>.png. The GLB Tick is the hero; pass
 * --procedural to render the backup procedural Tick instead (written as
 * procedural_frame_<n>.png so both can sit side by side for comparison).
 *
 * Usage:
 *   npm run render:frame -- --episode ep_01 --frame 0
 *   npm run render:frame -- --episode ep_01 --frame 0 --procedural
 *   npm run render:frame -- --episode ep_01 --frame 0 --mode preview
 *
 * Requires `npm install` and `npx playwright install chromium`.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchChromium, openStage, projectRoot, startStaticServer } from './harness.js';
import { RENDER_MODES } from './modes.js';

function parseArgs(argv) {
  const args = { episode: 'ep_01', frame: 0, mode: 'final', hero: 'glb' };
  for (let i = 0; i < argv.length; i += 1) {
    const [key, inline] = argv[i].split('=');
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (key === '--episode') args.episode = value();
    else if (key === '--frame') args.frame = Number.parseInt(value(), 10) || 0;
    else if (key === '--mode') args.mode = value();
    else if (key === '--procedural') args.hero = 'procedural';
    else if (key === '--glb') args.hero = 'glb'; // the default; kept for old commands
  }
  if (!RENDER_MODES[args.mode]) throw new Error(`Unknown --mode ${args.mode} (use ${Object.keys(RENDER_MODES).join(' or ')})`);
  return args;
}

async function main() {
  const { episode, frame, mode, hero } = parseArgs(process.argv.slice(2));
  const { width, height } = RENDER_MODES[mode];

  const outDir = join(projectRoot, 'output', episode);
  mkdirSync(outDir, { recursive: true });
  const prefix = hero === 'procedural' ? 'procedural_' : '';
  const outPath = join(outDir, `${prefix}frame_${String(frame).padStart(5, '0')}.png`);

  const server = await startStaticServer();
  const browser = await launchChromium();
  try {
    const { page, errors } = await openStage(browser, server.port, { episode, width, height, hero });
    const dataUrl = await page.evaluate((i) => window.__stage.framePNG(i), frame);
    if (errors.length) throw new Error(`Page reported errors:\n${errors.join('\n')}`);
    const buffer = Buffer.from(String(dataUrl).replace(/^data:image\/png;base64,/, ''), 'base64');
    if (buffer.length === 0) throw new Error('Captured frame was empty');
    writeFileSync(outPath, buffer);
    console.log(`Wrote ${outPath} (${buffer.length} bytes, ${width}x${height}, hero=${hero})`);
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
