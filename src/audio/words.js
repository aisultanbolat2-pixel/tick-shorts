/**
 * words.js - word timings for narration.
 *
 *   scriptWords(lines)               tokens of the script (text keeps punctuation)
 *   draftTimings(lines)              estimated timings when no voice exists yet
 *   matchToScript(script, recognized) maps recognised words (Whisper output)
 *                                    onto the script tokens, so subtitles always
 *                                    show the exact script spelling
 *
 * A timed word: { text, start, end, line, index }.
 */

const norm = (w) => w.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9']/g, '');

/** Split narration lines into word tokens (punctuation stays on the word). */
export function scriptWords(lines) {
  const out = [];
  lines.forEach((line, li) => {
    const text = typeof line === 'string' ? line : line.text;
    const tokens = text.replace(/\.\.\./g, '… ').replace(/…\s*/g, '… ').split(/\s+/).filter(Boolean);
    let pendingEllipsis = false;
    tokens.forEach((tok) => {
      if (tok === '…') { pendingEllipsis = true; if (out.length) out[out.length - 1].text += '...'; return; }
      const t = tok.replace(/…$/, '...');
      out.push({ text: t, key: norm(t), line: li, index: out.length, ellipsisBefore: pendingEllipsis });
      pendingEllipsis = false;
    });
  });
  return out.filter((w) => w.key);
}

function syllables(word) {
  const w = norm(word).replace(/'/g, '');
  if (!w) return 1;
  const groups = w.replace(/e$/, '').match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

/**
 * Estimated timings at a natural conversational pace (~5 syllables/s),
 * each line starting at its draft `start`.
 */
export function draftTimings(lines) {
  const words = scriptWords(lines);
  const out = [];
  let t = 0;
  let lastLine = -1;
  for (const w of words) {
    const line = lines[w.line];
    if (w.line !== lastLine) {
      t = Math.max(t, line.start ?? t);
      lastLine = w.line;
    }
    const dur = 0.07 + syllables(w.text) * 0.135;
    out.push({ text: w.text, start: +t.toFixed(3), end: +(t + dur).toFixed(3), line: w.line, index: w.index });
    t += dur + 0.03;
    if (/\.\.\.$/.test(w.text)) t += 0.38;
    else if (/[.!?]$/.test(w.text)) t += 0.24;
    else if (/[,;:]$/.test(w.text)) t += 0.12;
  }
  return out;
}

/**
 * Align recognised words [{ word, start, end }] to the script tokens with a
 * Levenshtein alignment over normalised words. Unmatched script words get
 * times interpolated from their neighbours.
 */
export function matchToScript(script, recognized) {
  const a = script.map((w) => w.key);
  const b = recognized.map((w) => norm(w.word));
  const n = a.length;
  const m = b.length;
  const D = Array.from({ length: n + 1 }, (_, i) => Float64Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  const sim = (x, y) => (x === y ? 0 : x && y && (x.startsWith(y) || y.startsWith(x)) ? 0.4 : 1);
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + sim(a[i - 1], b[j - 1]));
    }
  }
  const map = new Array(n).fill(-1);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const s = sim(a[i - 1], b[j - 1]);
    if (D[i][j] === D[i - 1][j - 1] + s && s < 1) { map[i - 1] = j - 1; i -= 1; j -= 1; }
    else if (D[i][j] === D[i - 1][j] + 1) i -= 1;
    else if (D[i][j] === D[i][j - 1] + 1) j -= 1;
    else { i -= 1; j -= 1; }
  }
  const out = script.map((w, k) => {
    const r = map[k] >= 0 ? recognized[map[k]] : null;
    return { text: w.text, start: r ? r.start : null, end: r ? r.end : null, line: w.line, index: w.index, matched: !!r };
  });
  // Interpolate gaps.
  for (let k = 0; k < out.length; k += 1) {
    if (out[k].start !== null) continue;
    let p = k - 1;
    while (p >= 0 && out[p].start === null) p -= 1;
    let q = k + 1;
    while (q < out.length && out[q].start === null) q += 1;
    const t0 = p >= 0 ? out[p].end : (q < out.length ? Math.max(0, out[q].start - 0.4 * (q - k)) : 0);
    const t1 = q < out.length ? out[q].start : t0 + 0.4 * (k - p);
    const span = q - p;
    const u0 = (k - p) / span;
    const u1 = (k - p + 0.9) / span;
    out[k].start = +(t0 + (t1 - t0) * u0).toFixed(3);
    out[k].end = +(t0 + (t1 - t0) * u1).toFixed(3);
  }
  return out;
}
