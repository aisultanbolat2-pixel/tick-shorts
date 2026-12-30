/**
 * subtitles.js - word-by-word "karaoke" subtitles as an ASS file for FFmpeg's
 * libass (burned in at assembly).
 *
 * Words are grouped into short chunks (max 3 words / ~16 characters, split at
 * punctuation and pauses). While a chunk is on screen the word being spoken is
 * highlighted and pops; the others stay white with a heavy outline.
 */

const ASS_COLOR = (hex, alpha = 0) => {
  const h = hex.replace('#', '');
  return `&H${alpha.toString(16).padStart(2, '0').toUpperCase()}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
};

function ts(t) {
  const c = Math.max(0, Math.round(t * 100));
  const h = Math.floor(c / 360000);
  const m = Math.floor((c % 360000) / 6000);
  const s = Math.floor((c % 6000) / 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`;
}

export const SUBTITLE_STYLE = Object.freeze({
  font: 'Luckiest Guy',
  size: 118,
  color: '#FFFFFF',
  highlight: '#FFD23F',
  outline: '#111111',
  outlineWidth: 8,
  shadow: 3,
  marginV: 600, // from the bottom of a 1920-high frame: lower-middle, clear of faces and UI
  maxWords: 3,
  maxChars: 14,
  uppercase: true,
});

/** Group timed words into display chunks. */
export function chunkWords(words, { maxWords = 3, maxChars = 16 } = {}) {
  const chunks = [];
  let cur = [];
  const flush = () => { if (cur.length) chunks.push(cur); cur = []; };
  words.forEach((w, i) => {
    const next = words[i + 1];
    cur.push(w);
    const chars = cur.reduce((s, x) => s + x.text.length + 1, 0);
    const punct = /[.!?,;:]$|\.\.\.$/.test(w.text);
    const pause = next ? next.start - w.end > 0.28 : true;
    const nextChars = next ? chars + next.text.length : 0;
    if (cur.length >= maxWords || punct || pause || nextChars > maxChars || (next && next.line !== w.line)) flush();
  });
  flush();
  return chunks;
}

const escapeAss = (s) => s.replace(/\\/g, '\\\\').replace(/{/g, '(').replace(/}/g, ')');

/**
 * Build the ASS document.
 * @param words   timed words [{ text, start, end }]
 * @param options { style, width, height, offset }
 */
export function buildAss(words, { style = SUBTITLE_STYLE, width = 1080, height = 1920, offset = 0, end = Infinity } = {}) {
  const st = { ...SUBTITLE_STYLE, ...style };
  const head = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Word,${st.font},${st.size},${ASS_COLOR(st.color)},${ASS_COLOR(st.highlight)},${ASS_COLOR(st.outline)},${ASS_COLOR('#000000', 0x80)},0,0,0,0,100,100,1,0,1,${st.outlineWidth},${st.shadow},2,60,60,${st.marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const lines = [];
  const chunks = chunkWords(words, st);
  chunks.forEach((chunk, ci) => {
    const nextStart = chunks[ci + 1]?.[0].start ?? Infinity;
    const chunkEnd = Math.min(end, nextStart - 0.02, chunk[chunk.length - 1].end + 0.45);
    chunk.forEach((w, wi) => {
      const a = (wi === 0 ? w.start - 0.06 : w.start) + offset;
      const b = (wi === chunk.length - 1 ? chunkEnd : chunk[wi + 1].start) + offset;
      if (b <= a) return;
      const parts = chunk.map((x, xi) => {
        const text = escapeAss(st.uppercase ? x.text.toUpperCase() : x.text);
        if (xi !== wi) return text;
        return `{\\c${ASS_COLOR(st.highlight)}\\fscx112\\fscy112\\t(0,90,\\fscx122\\fscy122)\\t(90,190,\\fscx112\\fscy112)}${text}{\\r}`;
      });
      // The first word of a chunk pops the whole line in.
      const intro = wi === 0 ? '{\\fad(40,0)\\t(0,80,\\fscx104\\fscy104)\\t(80,160,\\fscx100\\fscy100)}' : '';
      lines.push(`Dialogue: 0,${ts(a)},${ts(b)},Word,,0,0,0,,${intro}${parts.join(' ')}`);
    });
  });
  return `${head.join('\n')}\n${lines.join('\n')}\n`;
}
