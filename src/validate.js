/**
 * Offline validator - the go-to check when render dependencies (three,
 * @playwright/test, Chromium) are unavailable.
 *
 * It does two things, using only the Node.js standard library:
 *   1. Loads episodes/ep_01/storyboard.json and runs validateStoryboard().
 *   2. Syntax-checks every .js file under src/ with `node --check`.
 *
 * Prints a PASS/FAIL summary and exits non-zero on any failure.
 *
 * Run: `npm run validate`  (equivalently: `node src/validate.js`)
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { validateStoryboard, validateEpisode, isEpisodeV2 } from './storyboard/schema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = join(__dirname, '..');

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

const failures = [];

function pass(label) {
  console.log(`${GREEN}PASS${RESET} ${label}`);
}

function fail(label, detail) {
  console.log(`${RED}FAIL${RESET} ${label}`);
  if (detail) {
    for (const line of String(detail).split('\n')) {
      console.log(`     ${DIM}${line}${RESET}`);
    }
  }
  failures.push(label);
}

// ---- 1. Storyboard schema check ----
function checkStoryboard(relPath) {
  const abs = join(projectRoot, relPath);
  let raw;
  try {
    raw = readFileSync(abs, 'utf8');
  } catch (err) {
    fail(`storyboard readable: ${relPath}`, err.message);
    return;
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    fail(`storyboard parses as JSON: ${relPath}`, err.message);
    return;
  }

  const v2 = isEpisodeV2(data);
  const { valid, errors } = v2 ? validateEpisode(data) : validateStoryboard(data);
  if (valid) {
    const shots = v2 ? data.shots.length : data.length;
    pass(`storyboard valid (${v2 ? 'v2, ' : ''}${shots} scenes): ${relPath}`);
  } else {
    fail(`storyboard valid: ${relPath}`, errors.join('\n'));
  }
}

// ---- 2. ESM syntax check of every src/*.js file ----
function listJsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const abs = join(dir, entry);
    const st = statSync(abs);
    if (st.isDirectory()) {
      out.push(...listJsFiles(abs));
    } else if (entry.endsWith('.js')) {
      out.push(abs);
    }
  }
  return out;
}

function checkEsmSyntax() {
  const srcDir = join(projectRoot, 'src');
  const files = listJsFiles(srcDir).sort();
  for (const abs of files) {
    const rel = relative(projectRoot, abs);
    try {
      // `node --check` parses the file (ESM, since package.json type=module)
      // without executing it, so no third-party imports are resolved.
      execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe' });
      pass(`ESM syntax: ${rel}`);
    } catch (err) {
      const detail = (err.stderr && err.stderr.toString()) || err.message;
      fail(`ESM syntax: ${rel}`, detail);
    }
  }
}

console.log('tick-shorts offline validation\n');
for (const ep of readdirSync(join(projectRoot, 'episodes')).sort()) {
  checkStoryboard(`episodes/${ep}/storyboard.json`);
}
checkEsmSyntax();

console.log('');
if (failures.length === 0) {
  console.log(`${GREEN}ALL CHECKS PASSED${RESET}`);
  process.exit(0);
} else {
  console.log(`${RED}${failures.length} CHECK(S) FAILED${RESET}`);
  process.exit(1);
}
