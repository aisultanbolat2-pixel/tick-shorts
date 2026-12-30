/**
 * sfx.js - procedural sound effects and music bed (no samples, no APIs).
 *
 * Every generator is deterministic: same name + options -> same samples.
 * SFX return { left, right } Float32Arrays at SAMPLE_RATE. The library is
 * shared by all episodes; storyboards reference effects by name in
 * episode.audio.cues (see src/audio/build.js).
 */

export const SAMPLE_RATE = 48000;
const SR = SAMPLE_RATE;
const TAU = Math.PI * 2;

/** Deterministic white noise in -1..1. */
function noiseGen(seed = 1) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return (s / 4294967296) * 2 - 1;
  };
}

function buf(seconds) {
  return new Float32Array(Math.max(1, Math.round(seconds * SR)));
}

/** One-pole low-pass in place (cutoff Hz, may be a function of sample index). */
function lowpass(x, cutoff) {
  let y = 0;
  for (let i = 0; i < x.length; i += 1) {
    const fc = typeof cutoff === 'function' ? cutoff(i) : cutoff;
    const a = 1 - Math.exp((-TAU * fc) / SR);
    y += a * (x[i] - y);
    x[i] = y;
  }
  return x;
}

function highpass(x, cutoff) {
  let lp = 0;
  const a = 1 - Math.exp((-TAU * cutoff) / SR);
  for (let i = 0; i < x.length; i += 1) {
    lp += a * (x[i] - lp);
    x[i] -= lp;
  }
  return x;
}

/** Resonant band-pass (state-variable filter); freq may be a function of i. */
function bandpass(x, freq, q = 4) {
  let low = 0;
  let band = 0;
  for (let i = 0; i < x.length; i += 1) {
    const f = typeof freq === 'function' ? freq(i) : freq;
    const k = 2 * Math.sin((Math.PI * Math.min(f, SR / 6)) / SR);
    low += k * band;
    const high = x[i] - low - band / q;
    band += k * high;
    x[i] = band;
  }
  return x;
}

function env(i, n, attack, release, curve = 2) {
  const t = i / SR;
  const dur = n / SR;
  const a = attack > 0 ? Math.min(1, t / attack) : 1;
  const r = release > 0 ? Math.min(1, Math.max(0, (dur - t) / release)) : 1;
  return a * r ** curve;
}

function gain(x, g) {
  for (let i = 0; i < x.length; i += 1) x[i] *= g;
  return x;
}

function stereo(x, pan = 0, width = 0) {
  const l = new Float32Array(x.length);
  const r = new Float32Array(x.length);
  const gl = Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = Math.sin(((pan + 1) * Math.PI) / 4);
  const d = Math.round(width * 0.012 * SR);
  for (let i = 0; i < x.length; i += 1) {
    l[i] = x[i] * gl * Math.SQRT2;
    r[i] = (i >= d ? x[i - d] : 0) * gr * Math.SQRT2;
  }
  return { left: l, right: r };
}

function mixInto(target, src, at = 0, g = 1) {
  const o = Math.round(at * SR);
  for (let i = 0; i < src.length && o + i < target.length; i += 1) if (o + i >= 0) target[o + i] += src[i] * g;
  return target;
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

function buttonClick() {
  const x = buf(0.12);
  const n = noiseGen(3);
  for (let i = 0; i < x.length; i += 1) {
    const t = i / SR;
    x[i] = (n() * Math.exp(-t * 900) * 0.8) + Math.sin(TAU * 1800 * t) * Math.exp(-t * 60) * 0.35 + Math.sin(TAU * 420 * t) * Math.exp(-t * 40) * 0.4;
  }
  return stereo(x, 0.1);
}

/** Time snapping back into motion: rising shimmer, then a soft low thump. */
function timeResume() {
  const pre = 0.32;
  const x = buf(1.6);
  const n = noiseGen(7);
  for (let i = 0; i < x.length; i += 1) x[i] = n();
  bandpass(x, (i) => 300 + 5200 * Math.min(1, (i / SR) / pre) ** 2, 3);
  for (let i = 0; i < x.length; i += 1) {
    const t = i / SR;
    const rise = t < pre ? (t / pre) ** 2 : Math.exp(-(t - pre) * 7);
    x[i] *= rise * 0.9;
    if (t >= pre) {
      const u = t - pre;
      x[i] += Math.sin(TAU * (48 + 40 * Math.exp(-u * 9)) * u) * Math.exp(-u * 4.5) * 0.9;
      x[i] += Math.sin(TAU * 1320 * u) * Math.exp(-u * 3) * 0.12 + Math.sin(TAU * 1980 * u) * Math.exp(-u * 4) * 0.08;
    }
  }
  return stereo(x, 0, 0.6);
}

/** Everything stops: a downward "zip" and a cold ring. */
function timeFreeze() {
  const x = buf(1.4);
  const n = noiseGen(11);
  for (let i = 0; i < x.length; i += 1) x[i] = n() * 0.5;
  bandpass(x, (i) => 5000 * Math.exp(-(i / SR) * 6) + 200, 5);
  for (let i = 0; i < x.length; i += 1) {
    const t = i / SR;
    x[i] = x[i] * Math.exp(-t * 3) + Math.sin(TAU * 2093 * t) * Math.exp(-t * 2.2) * 0.12 + Math.sin(TAU * 3136 * t) * Math.exp(-t * 3) * 0.06;
  }
  return stereo(x, 0, 0.8);
}

function busPass({ duration = 3.0, dir = 1 } = {}) {
  const x = buf(duration);
  const n = noiseGen(19);
  for (let i = 0; i < x.length; i += 1) x[i] = n();
  lowpass(x, 700);
  const l = new Float32Array(x.length);
  const r = new Float32Array(x.length);
  let ph = 0;
  for (let i = 0; i < x.length; i += 1) {
    const u = i / x.length;
    const bell = Math.exp(-(((u - 0.38) / 0.22) ** 2));
    const f = 82 * (1 + 0.06 * Math.tanh((0.38 - u) * 6));
    ph += (TAU * f) / SR;
    const engine = (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3.01 * ph)) * 0.35;
    const v = (x[i] * 1.6 + engine) * bell;
    const pan = Math.max(-1, Math.min(1, dir * (u - 0.38) * 3));
    l[i] = v * Math.cos(((pan + 1) * Math.PI) / 4);
    r[i] = v * Math.sin(((pan + 1) * Math.PI) / 4);
  }
  return { left: l, right: r };
}

function chirp(x, at, f0, f1, dur, g, n) {
  const o = Math.round(at * SR);
  const len = Math.round(dur * SR);
  let ph = 0;
  for (let i = 0; i < len && o + i < x.length; i += 1) {
    const u = i / len;
    const f = f0 + (f1 - f0) * Math.sin(u * Math.PI * 0.5);
    ph += (TAU * (f + 120 * Math.sin(TAU * 38 * (i / SR)))) / SR;
    x[o + i] += Math.sin(ph) * Math.sin(Math.PI * u) * g;
  }
  return n;
}

function birds({ duration = 1.8 } = {}) {
  const x = buf(duration);
  const n = noiseGen(23);
  // Wing flaps: short filtered noise bursts.
  for (let k = 0; k < 9; k += 1) {
    const at = 0.02 + k * 0.075 + (k > 4 ? 0.1 : 0);
    const len = Math.round(0.05 * SR);
    const o = Math.round(at * SR);
    for (let i = 0; i < len && o + i < x.length; i += 1) x[o + i] += n() * Math.sin((Math.PI * i) / len) * 0.35 * Math.exp(-k * 0.12);
  }
  chirp(x, 0.25, 3200, 4400, 0.09, 0.22, n);
  chirp(x, 0.42, 3600, 5000, 0.07, 0.18, n);
  chirp(x, 0.9, 2900, 4100, 0.11, 0.16, n);
  chirp(x, 1.25, 3800, 4800, 0.06, 0.12, n);
  highpass(x, 500);
  return stereo(x, 0.35, 0.5);
}

function heartbeat({ beats = 2, interval = 0.82 } = {}) {
  const x = buf(beats * interval + 0.4);
  for (let b = 0; b < beats; b += 1) {
    for (const [dt, g] of [[0, 1], [0.24, 0.65]]) {
      const o = Math.round((b * interval + dt) * SR);
      for (let i = 0; i < 0.25 * SR && o + i < x.length; i += 1) {
        const t = i / SR;
        x[o + i] += Math.sin(TAU * (52 + 30 * Math.exp(-t * 30)) * t) * Math.exp(-t * 16) * g;
      }
    }
  }
  return stereo(x);
}

function footsteps({ steps = 6, interval = 0.36, seed = 31, pan = 0 } = {}) {
  const x = buf(steps * interval + 0.2);
  const n = noiseGen(seed);
  for (let s = 0; s < steps; s += 1) {
    const o = Math.round(s * interval * SR);
    const g = 0.5 + 0.2 * Math.sin(s * 1.7);
    for (let i = 0; i < 0.07 * SR && o + i < x.length; i += 1) {
      const t = i / SR;
      x[o + i] += (n() * 0.6 + Math.sin(TAU * 140 * t)) * Math.exp(-t * 70) * g;
    }
  }
  lowpass(x, 2200);
  return stereo(x, pan);
}

function phoneTap() {
  const x = buf(0.35);
  for (let i = 0; i < x.length; i += 1) {
    const t = i / SR;
    x[i] = Math.sin(TAU * 2400 * t) * Math.exp(-t * 120) * 0.3 + (t > 0.05 ? Math.sin(TAU * 1320 * t) * Math.exp(-(t - 0.05) * 18) * 0.25 : 0);
  }
  return stereo(x, 0.15);
}

function glitch({ duration = 0.45 } = {}) {
  const x = buf(duration);
  const n = noiseGen(41);
  let hold = 0;
  let v = 0;
  for (let i = 0; i < x.length; i += 1) {
    if (hold-- <= 0) { v = n(); hold = Math.floor(40 + 400 * Math.abs(n())); }
    const t = i / SR;
    const sq = Math.sign(Math.sin(TAU * (220 + 900 * Math.abs(v)) * t));
    x[i] = (v * 0.5 + sq * 0.25) * (0.6 + 0.4 * Math.sign(Math.sin(TAU * 23 * t))) * env(i, x.length, 0.005, 0.08, 1);
  }
  lowpass(x, 6000);
  return stereo(x, 0, 0.4);
}

function recBeep() {
  const x = buf(0.2);
  for (let i = 0; i < x.length; i += 1) x[i] = Math.sin(TAU * 1000 * (i / SR)) * env(i, x.length, 0.004, 0.03, 1) * 0.3;
  return stereo(x);
}

function whoosh({ duration = 0.6, up = true } = {}) {
  const x = buf(duration);
  const n = noiseGen(53);
  for (let i = 0; i < x.length; i += 1) x[i] = n();
  bandpass(x, (i) => { const u = i / x.length; return up ? 400 + 3500 * u * u : 3900 - 3500 * u; }, 2.5);
  for (let i = 0; i < x.length; i += 1) {
    const u = i / x.length;
    x[i] *= Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 2 * 0.9;
  }
  return stereo(x, 0, 0.7);
}

function stingLow({ duration = 2.6 } = {}) {
  const x = buf(duration);
  for (let i = 0; i < x.length; i += 1) {
    const t = i / SR;
    const e = Math.min(1, t / 0.02) * Math.exp(-t * 1.4);
    let v = Math.sin(TAU * 41 * t) * 0.9;
    for (const f of [110, 110.7, 164.8, 130.8]) v += (((t * f) % 1) * 2 - 1) * 0.12;
    x[i] = v * e;
  }
  lowpass(x, 900);
  return stereo(x, 0, 0.5);
}

function riser({ duration = 1.4 } = {}) {
  const x = buf(duration);
  const n = noiseGen(61);
  for (let i = 0; i < x.length; i += 1) x[i] = n();
  bandpass(x, (i) => 300 + 6000 * (i / x.length) ** 2.2, 4);
  for (let i = 0; i < x.length; i += 1) {
    const u = i / x.length;
    x[i] = x[i] * u ** 2 * 0.8 + Math.sin(TAU * (200 + 700 * u * u) * (i / SR)) * u ** 3 * 0.15;
  }
  return stereo(x, 0, 0.6);
}

/** A soft ticking clock (the show's motif), `rate` ticks per second. */
function clockTicks({ duration = 4, rate = 2 } = {}) {
  const x = buf(duration);
  const n = noiseGen(71);
  for (let k = 0; k < duration * rate; k += 1) {
    const o = Math.round((k / rate) * SR);
    const f = k % 2 ? 2600 : 3100;
    for (let i = 0; i < 0.03 * SR && o + i < x.length; i += 1) {
      const t = i / SR;
      x[o + i] += (Math.sin(TAU * f * t) * 0.6 + n() * 0.4) * Math.exp(-t * 260) * 0.35;
    }
  }
  return stereo(x, -0.2);
}

export const SFX = Object.freeze({
  button_click: buttonClick,
  time_resume: timeResume,
  time_freeze: timeFreeze,
  bus_pass: busPass,
  birds,
  heartbeat,
  footsteps,
  phone_tap: phoneTap,
  glitch,
  rec_beep: recBeep,
  whoosh,
  sting_low: stingLow,
  riser,
  clock_ticks: clockTicks,
});

/** Render a named effect. */
export function renderSfx(name, options = {}) {
  const fn = SFX[name];
  if (!fn) throw new Error(`Unknown sfx "${name}" (known: ${Object.keys(SFX).join(', ')})`);
  return fn(options);
}

// ---------------------------------------------------------------------------
// Beds
// ---------------------------------------------------------------------------

/**
 * Street ambience for `duration` seconds; `running(t)` (0..1) fades it with
 * the world clock so a frozen world falls silent. Returns { left, right }.
 */
export function streetAmbience(duration, running = () => 1) {
  const n = noiseGen(83);
  const l = buf(duration);
  const r = buf(duration);
  for (let i = 0; i < l.length; i += 1) { l[i] = n(); r[i] = n(); }
  lowpass(l, 500); lowpass(r, 520);
  highpass(l, 60); highpass(r, 60);
  const chirps = buf(duration);
  for (let t = 0.7; t < duration; t += 1.7 + 1.3 * Math.abs(Math.sin(t * 7.1))) chirp(chirps, t, 3300 + 600 * Math.sin(t), 4300, 0.08, 0.05, null);
  for (let i = 0; i < l.length; i += 1) {
    const k = running(i / SR);
    l[i] = (l[i] * 0.22 + chirps[i] * 0.6) * k;
    r[i] = (r[i] * 0.22 + chirps[i] * 0.4) * k;
  }
  return { left: l, right: r };
}

/** High eerie tone while the world is frozen; `frozen(t)` 0..1. */
export function freezeBed(duration, frozen = () => 0) {
  const x = buf(duration);
  for (let i = 0; i < x.length; i += 1) {
    const t = i / SR;
    const k = frozen(t);
    if (k <= 0) continue;
    x[i] = (Math.sin(TAU * 1567.98 * t) * 0.05 + Math.sin(TAU * 2349.3 * t + Math.sin(TAU * 0.7 * t)) * 0.035 + Math.sin(TAU * 196 * t) * 0.06) * k;
  }
  return stereo(x, 0, 0.9);
}

/**
 * Tension music bed: A-minor pad with a slow swell, a soft pulse and the
 * ticking clock motif. `intensity(t)` 0..1 shapes it over the episode.
 */
export function tensionBed(duration, intensity = () => 0.5) {
  const l = buf(duration);
  const r = buf(duration);
  const chords = [[110, 130.81, 164.81], [98, 130.81, 155.56], [87.31, 110, 130.81], [82.41, 123.47, 155.56]];
  const n = noiseGen(97);
  for (let i = 0; i < l.length; i += 1) {
    const t = i / SR;
    const c = chords[Math.floor(t / 4) % chords.length];
    const k = intensity(t);
    let v = 0;
    for (const [j, f] of c.entries()) {
      v += Math.sin(TAU * f * t + j) * 0.12 + Math.sin(TAU * f * 2.003 * t) * 0.03;
    }
    const swell = 0.6 + 0.4 * Math.sin(TAU * t / 8);
    const pulse = Math.exp(-((t * 2) % 1) * 9) * Math.sin(TAU * 55 * t) * 0.25 * k;
    const air = n() * 0.01;
    const s = (v * swell * (0.35 + 0.65 * k) + pulse + air) * 0.8;
    l[i] = s + Math.sin(TAU * c[1] * 1.5 * t) * 0.02 * k;
    r[i] = s - Math.sin(TAU * c[2] * 1.5 * t) * 0.02 * k;
  }
  lowpass(l, 2400);
  lowpass(r, 2400);
  return { left: l, right: r };
}

export { mixInto };
