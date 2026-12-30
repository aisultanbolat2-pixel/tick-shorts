/**
 * harness.js - shared Node-side plumbing for the Playwright renderers.
 *
 * Both renderFrame.js (one PNG) and renderEpisode.js (whole MP4) use this so a
 * frame rendered either way comes from the exact same page and stage code.
 *
 *   startStaticServer() - serve the repo over http:// (ES modules need it)
 *   launchChromium()    - headless Chromium with a software WebGL context
 *   openStage(...)      - load scene.html and wait until window.__stage exists
 */

import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { readFile } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const projectRoot = join(__dirname, '..', '..');

// Chromium refuses to execute modules served without a JavaScript
// Content-Type, which is why the page goes through HTTP and not file://.
const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
};

/**
 * Start a static file server rooted at the repository root on 127.0.0.1 and a
 * random free port. Rejects paths that would escape the root.
 * Resolves with { server, port, close() }.
 */
export function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
      const relative = normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '');
      const filePath = join(projectRoot, relative);
      if (filePath !== projectRoot && !filePath.startsWith(projectRoot + sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const type = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': type });
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

/** Import Playwright lazily so the offline validator never needs it. */
async function loadChromium() {
  try {
    const { chromium } = await import('@playwright/test');
    return chromium;
  } catch (err) {
    throw new Error(
      'Could not load @playwright/test. Install dependencies first:\n' +
        '  npm install\n' +
        '  npx playwright install chromium\n\n' +
        `Original error: ${err.message}`,
    );
  }
}

/** Launch headless Chromium with SwiftShader WebGL (works on GPU-less CI). */
export async function launchChromium() {
  const chromium = await loadChromium();
  return chromium.launch({
    ...(process.env.TICK_CHROMIUM ? { executablePath: process.env.TICK_CHROMIUM } : {}),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
}

/**
 * Open scene.html for an episode and wait for the stage to finish loading
 * (storyboard, street set and the Tick model are loaded exactly once here).
 *
 * Page errors and console errors are collected into `errors` so callers can
 * fail the render instead of silently producing a broken video.
 *
 * @returns {Promise<{ page, info, errors: string[] }>}
 */
export async function openStage(browser, port, { episode, width, height, hero, duration }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  const params = new URLSearchParams({ episode, width: String(width), height: String(height), hero });
  if (duration !== undefined) params.set('duration', String(duration));
  const url = `http://127.0.0.1:${port}/src/render/scene.html?${params}`;

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction('window.__stageReady === true', null, { timeout: 120000 });
  const stageError = await page.evaluate('window.__stageError');
  if (stageError) throw new Error(`Stage failed to load:\n${stageError}`);

  const info = await page.evaluate('window.__stage.info');
  return { page, info, errors };
}
