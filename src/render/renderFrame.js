/**
 * renderFrame.js - render ONE frame of an episode to a PNG using Playwright.
 *
 * Launches headless Chromium (a real WebGL context Three.js needs), loads
 * scene.html at a 1080x1920 viewport for the requested --episode and --frame,
 * waits for window.__frameReady, then writes the frame to
 * output/<episode>/frame_<5-digit>.png.
 *
 * Usage:
 *   node src/render/renderFrame.js --episode ep_01 --frame 0
 *   npm run render:frame -- --episode ep_01 --frame 0
 *
 * Requires: `npm install` (three + @playwright/test) and
 * `npx playwright install chromium`. In a restricted sandbox these cannot be
 * installed; see README.md. Use `npm run validate` for the offline check.
 */

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = join(__dirname, '..', '..');

const RENDER_WIDTH = 1080;
const RENDER_HEIGHT = 1920;

function parseArgs(argv) {
  const args = { episode: 'ep_01', frame: 0 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--episode') {
      args.episode = argv[i + 1];
      i += 1;
    } else if (a === '--frame') {
      args.frame = Number.parseInt(argv[i + 1], 10) || 0;
    } else if (a.startsWith('--episode=')) {
      args.episode = a.slice('--episode='.length);
    } else if (a.startsWith('--frame=')) {
      args.frame = Number.parseInt(a.slice('--frame='.length), 10) || 0;
    }
  }
  return args;
}

function frameFileName(frame) {
  return `frame_${String(frame).padStart(5, '0')}.png`;
}

async function main() {
  const { episode, frame } = parseArgs(process.argv.slice(2));

  // Import Playwright lazily so that --help-style invocations and the offline
  // validator never require the dependency to be installed.
  let chromium;
  try {
    ({ chromium } = await import('@playwright/test'));
  } catch (err) {
    console.error(
      'Could not load @playwright/test. Install dependencies first:\n' +
        '  npm install\n' +
        '  npx playwright install chromium\n\n' +
        `Original error: ${err.message}`,
    );
    process.exit(1);
    return;
  }

  const outDir = join(projectRoot, 'output', episode);
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, frameFileName(frame));

  const scenePath = join(__dirname, 'scene.html');
  if (!existsSync(scenePath)) {
    console.error(`scene.html not found at ${scenePath}`);
    process.exit(1);
    return;
  }
  const sceneUrl = `${pathToFileURL(scenePath).href}?episode=${encodeURIComponent(
    episode,
  )}&frame=${frame}`;

  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: RENDER_WIDTH, height: RENDER_HEIGHT },
      deviceScaleFactor: 1,
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('[page]', msg.text());
    });

    await page.goto(sceneUrl, { waitUntil: 'load' });
    await page.waitForFunction('window.__frameReady === true', { timeout: 30000 });

    const renderError = await page.evaluate('window.__frameError');
    if (renderError) {
      throw new Error(`Render failed in page:\n${renderError}`);
    }

    // Read the PNG straight from the canvas for an exact, deterministic capture.
    const dataUrl = await page.evaluate('window.__getFramePNG()');
    const base64 = String(dataUrl).replace(/^data:image\/png;base64,/, '');
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0) {
      throw new Error('Captured frame was empty');
    }
    writeFileSync(outPath, buffer);

    console.log(`Wrote ${outPath} (${buffer.length} bytes)`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
