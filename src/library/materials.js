/**
 * materials.js - shared palette, material/geometry cache and canvas textures
 * for the stylised set dressing.
 *
 * createKit() returns helpers that cache materials and rounded-box geometries
 * so repeated props cost almost nothing. Every environment material is
 * registered so the time-freeze grade can cool and desaturate the world while
 * Tick (whose GLB materials are never touched) keeps his full colour.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Pastel set palette. Tick's orange (#FF5A00) is intentionally absent. */
export const PALETTE = Object.freeze({
  turquoise: '#22CBB8',
  turquoiseDeep: '#15A39C',
  mint: '#7DE0C0',
  pink: '#FF77A9',
  bubblegum: '#FFA3C7',
  rose: '#EE5A8E',
  sky: '#5FB8F0',
  babyBlue: '#96D2FF',
  navy: '#34437A',
  butter: '#FFD145',
  lemon: '#FFE170',
  lavender: '#A68CF0',
  peach: '#FFBD8A',
  cream: '#FFF5E6',
  white: '#F7F7F2',
  grass: '#6CC64F',
  leaf: '#46B04C',
  leafLight: '#78D063',
  leafDark: '#34924A',
  trunk: '#9A6A4A',
  asphalt: '#525867',
  asphaltLine: '#F2F2EA',
  sidewalk: '#E0D7CC',
  curb: '#EEE8DF',
  stone: '#B9B2AA',
  brick: '#E57E68',
  wood: '#C08A5E',
  metal: '#5D6675',
  dark: '#2F3445',
  glass: '#BFE8F7',
  busYellow: '#FFC21A',
});

/** Freeze grade target: cool, slightly desaturated. */
const FREEZE_TINT = new THREE.Color('#EAF7FF');
const FREEZE_DESAT = 0.12;

export function createKit() {
  const materials = new Map();
  const geometries = new Map();
  const graded = []; // { material, base, frozen }

  function register(material) {
    const base = material.color.clone();
    const gray = base.r * 0.3 + base.g * 0.59 + base.b * 0.11;
    const frozen = base.clone().lerp(new THREE.Color(gray, gray, gray), FREEZE_DESAT).multiply(FREEZE_TINT);
    graded.push({ material, base, frozen });
    return material;
  }

  /**
   * Cached MeshStandardMaterial. `extra` passes standard material options
   * (roughness, metalness, emissive, map, transparent...). Materials are graded
   * by the freeze effect unless { grade: false }.
   */
  function mat(hex, extra = {}) {
    const { grade = true, ...params } = extra;
    const key = `${hex}|${grade}|${JSON.stringify(params, (k, v) => (v && v.isTexture ? v.uuid : v && v.isColor ? v.getHexString() : v))}`;
    if (!materials.has(key)) {
      const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.78, metalness: 0, ...params });
      materials.set(key, grade ? register(material) : material);
    }
    return materials.get(key);
  }

  function roundedBox(w, h, d, r) {
    const radius = Math.max(0, Math.min(r, Math.min(w, h, d) / 2 - 0.001));
    const key = `rb|${w}|${h}|${d}|${radius}`;
    if (!geometries.has(key)) {
      geometries.set(key, radius > 0 ? new RoundedBoxGeometry(w, h, d, 3, radius) : new THREE.BoxGeometry(w, h, d));
    }
    return geometries.get(key);
  }

  function geo(key, make) {
    if (!geometries.has(key)) geometries.set(key, make());
    return geometries.get(key);
  }

  function mesh(geometry, material, { cast = true, receive = true } = {}) {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  }

  /** Rounded box mesh. `r` is the bevel radius (default 0.06). */
  function box(w, h, d, hex, { r = 0.06, cast = true, receive = true, ...extra } = {}) {
    return mesh(roundedBox(w, h, d, r), mat(hex, extra), { cast, receive });
  }

  function ball(radius, hex, extra = {}) {
    const m = mesh(geo('sph|24|16', () => new THREE.SphereGeometry(1, 24, 16)), mat(hex, extra));
    m.scale.setScalar(radius);
    return m;
  }

  function cylinder(rTop, rBottom, h, hex, { seg = 20, ...extra } = {}) {
    return mesh(geo(`cyl|${rTop}|${rBottom}|${h}|${seg}`, () => new THREE.CylinderGeometry(rTop, rBottom, h, seg)), mat(hex, extra));
  }

  function at(object, x, y, z, parent) {
    object.position.set(x, y, z);
    if (parent) parent.add(object);
    return object;
  }

  /** Blend every graded material between its base and frozen colour. */
  function setFreeze(k) {
    for (const g of graded) g.material.color.copy(g.base).lerp(g.frozen, k);
  }

  return { mat, box, ball, cylinder, mesh, geo, roundedBox, at, setFreeze, register, THREE };
}

// ---------------------------------------------------------------------------
// Canvas textures
// ---------------------------------------------------------------------------

const textureCache = new Map();

function canvasTexture(key, w, h, draw) {
  if (textureCache.has(key)) return textureCache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textureCache.set(key, tex);
  return tex;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * Sign panel texture: rounded background, optional border, bold text lines.
 * lines: [{ text, size, color, weight }]
 */
export function signTexture({ width = 512, height = 128, bg = '#FFFFFF', border = null, lines = [], radius = 24 }) {
  const key = `sign|${width}|${height}|${bg}|${border}|${JSON.stringify(lines)}`;
  return canvasTexture(key, width, height, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = bg;
    roundRect(g, 0, 0, w, h, radius);
    g.fill();
    if (border) {
      g.lineWidth = Math.max(6, h * 0.06);
      g.strokeStyle = border;
      roundRect(g, g.lineWidth, g.lineWidth, w - 2 * g.lineWidth, h - 2 * g.lineWidth, radius * 0.7);
      g.stroke();
    }
    const total = lines.reduce((s, l) => s + l.size * 1.15, 0);
    let y = (h - total) / 2;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    for (const l of lines) {
      g.font = `${l.weight ?? 800} ${l.size}px "DejaVu Sans", "Liberation Sans", Arial, sans-serif`;
      g.fillStyle = l.color ?? '#2F3445';
      g.fillText(l.text, w / 2, y + l.size * 0.08, w * 0.92);
      y += l.size * 1.15;
    }
  });
}

/** Yellow diamond road sign with upright text (transparent corners). */
export function diamondSignTexture(line1, line2) {
  return canvasTexture(`diamond|${line1}|${line2}`, 256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const path = (inset) => {
      g.beginPath();
      g.moveTo(w / 2, inset); g.lineTo(w - inset, h / 2); g.lineTo(w / 2, h - inset); g.lineTo(inset, h / 2);
      g.closePath();
    };
    g.fillStyle = '#FFD84A'; path(4); g.fill();
    g.lineWidth = 9; g.strokeStyle = '#2F3445'; path(22); g.stroke();
    g.fillStyle = '#2F3445';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 38px "DejaVu Sans", Arial, sans-serif';
    g.fillText(line1, w / 2, h / 2 - 20);
    g.fillText(line2, w / 2, h / 2 + 22);
  });
}

/** Vertical stripes (awnings). */
export function stripeTexture(a, b, count = 8) {
  return canvasTexture(`stripe|${a}|${b}|${count}`, 256, 64, (g, w, h) => {
    const sw = w / count;
    for (let i = 0; i < count; i += 1) {
      g.fillStyle = i % 2 ? b : a;
      g.fillRect(i * sw, 0, sw + 1, h);
    }
  });
}

/** Subtle speckle for asphalt / pavement so large surfaces are not flat. */
export function speckleTexture(base, dots, { size = 256, count = 900, seed = 1 } = {}) {
  return canvasTexture(`speckle|${base}|${dots}|${size}|${count}|${seed}`, size, size, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    let s = seed * 9301 + 49297;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    g.fillStyle = dots;
    for (let i = 0; i < count; i += 1) {
      g.globalAlpha = 0.15 + rnd() * 0.25;
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2.5, 1 + rnd() * 2.5);
    }
    g.globalAlpha = 1;
  });
}

/** Radial soft blob used for contact shadows and glows. */
export function blobTexture(inner = 'rgba(0,0,0,0.55)', outer = 'rgba(0,0,0,0)') {
  return canvasTexture(`blob|${inner}|${outer}`, 128, 128, (g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.55, inner.replace(/[\d.]+\)$/, (m) => `${parseFloat(m) * 0.5})`));
    grad.addColorStop(1, outer);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
}

/** Chain-link fence pattern (alpha). */
export function chainLinkTexture() {
  return canvasTexture('chainlink', 128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(235,240,245,1)';
    g.lineWidth = 5;
    for (let i = -w; i < w * 2; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
    }
  });
}

/** Clock face with numerals (hands are separate meshes). */
export function clockFaceTexture() {
  return canvasTexture('clockface', 512, 512, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#FFFDF6';
    g.beginPath(); g.arc(c, c, c - 4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#E9E1D2';
    g.lineWidth = 10;
    g.beginPath(); g.arc(c, c, c - 40, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 60; i += 1) {
      const a = (i / 60) * Math.PI * 2;
      const r0 = i % 5 === 0 ? c - 70 : c - 56;
      g.strokeStyle = '#3B4A78';
      g.lineWidth = i % 5 === 0 ? 12 : 4;
      g.beginPath();
      g.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0);
      g.lineTo(c + Math.sin(a) * (c - 44), c - Math.cos(a) * (c - 44));
      g.stroke();
    }
    g.fillStyle = '#3B4A78';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '800 44px "DejaVu Sans", Arial, sans-serif';
    for (let i = 1; i <= 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      g.fillText(String(i), c + Math.sin(a) * (c - 118), c - Math.cos(a) * (c - 118) + 2);
    }
    g.font = '700 26px "DejaVu Sans", Arial, sans-serif';
    g.fillStyle = '#F06C9B';
    g.fillText('SUNNY HILLS', c, c + 92);
  });
}

/**
 * Simple NPC face decal: eyes, brows, mouth.
 * mood: neutral | happy | surprised | focused | serious | worried | blink | talk
 */
export function npcFaceTexture(mood = 'neutral', skin = '#F6C9A0') {
  return canvasTexture(`npcface|${mood}|${skin}`, 256, 256, (g, w, h) => {
    g.fillStyle = skin;
    g.fillRect(0, 0, w, h);
    const eye = (x, y, open) => {
      g.fillStyle = '#FFFFFF';
      g.beginPath(); g.ellipse(x, y, 22, 26 * open, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2B2F3F';
      g.beginPath(); g.ellipse(x + 2, y + 2, 12, 15 * open, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#FFFFFF';
      g.beginPath(); g.arc(x - 3, y - 6 * open, 4, 0, Math.PI * 2); g.fill();
    };
    const closedEye = (x, y) => {
      g.strokeStyle = '#2B2F3F';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath(); g.arc(x, y - 6, 20, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    };
    const surprised = mood === 'surprised';
    const openness = { surprised: 1.2, focused: 0.8, serious: 0.82, worried: 1.05 }[mood] ?? 1;
    if (mood === 'blink') {
      closedEye(88, 118);
      closedEye(168, 118);
    } else {
      eye(88, 118, openness);
      eye(168, 118, openness);
    }
    g.strokeStyle = '#3A2A22';
    g.lineCap = 'round';
    g.lineWidth = 10;
    const by = surprised ? 70 : mood === 'serious' ? 86 : 82;
    // tilt > 0 lowers the inner brow ends (stern), < 0 raises them (worried).
    const tilt = { focused: 8, surprised: -4, serious: 6, worried: -9 }[mood] ?? 0;
    g.beginPath(); g.moveTo(64, by - tilt); g.lineTo(110, by + tilt); g.stroke();
    g.beginPath(); g.moveTo(146, by + tilt); g.lineTo(192, by - tilt); g.stroke();
    g.fillStyle = '#7A2E2E';
    g.strokeStyle = '#7A2E2E';
    g.lineWidth = 8;
    if (surprised) {
      g.beginPath(); g.ellipse(128, 186, 18, 24, 0, 0, Math.PI * 2); g.fill();
    } else if (mood === 'talk') {
      g.beginPath(); g.moveTo(98, 172); g.quadraticCurveTo(128, 178, 158, 172); g.quadraticCurveTo(150, 210, 128, 210); g.quadraticCurveTo(106, 210, 98, 172); g.fill();
      g.fillStyle = '#FFFFFF';
      g.fillRect(108, 172, 40, 7);
    } else if (mood === 'focused' || mood === 'serious') {
      g.beginPath(); g.moveTo(108, 188); g.lineTo(150, mood === 'serious' ? 188 : 184); g.stroke();
    } else if (mood === 'worried') {
      g.beginPath(); g.arc(128, 204, 22, 1.2 * Math.PI, 1.8 * Math.PI); g.stroke();
    } else {
      g.beginPath(); g.arc(128, 168, 30, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
    }
    g.fillStyle = 'rgba(240,120,130,0.35)';
    g.beginPath(); g.arc(62, 160, 16, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(194, 160, 16, 0, Math.PI * 2); g.fill();
  });
}

/** Window with frame and mullions, used on facades. */
export function windowTexture(frame = '#FFFFFF', glass = '#A9DDF2') {
  return canvasTexture(`window|${frame}|${glass}`, 128, 160, (g, w, h) => {
    g.fillStyle = frame;
    g.fillRect(0, 0, w, h);
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#E8F8FF');
    grad.addColorStop(0.45, glass);
    grad.addColorStop(1, '#7FB9D6');
    g.fillStyle = grad;
    const m = 12;
    g.fillRect(m, m, (w - 3 * m) / 2, (h - 3 * m) / 2);
    g.fillRect(w / 2 + m / 2, m, (w - 3 * m) / 2, (h - 3 * m) / 2);
    g.fillRect(m, h / 2 + m / 2, (w - 3 * m) / 2, (h - 3 * m) / 2);
    g.fillRect(w / 2 + m / 2, h / 2 + m / 2, (w - 3 * m) / 2, (h - 3 * m) / 2);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath(); g.moveTo(m + 6, m + 30); g.lineTo(m + 30, m + 6); g.lineTo(m + 40, m + 6); g.lineTo(m + 6, m + 40); g.fill();
  });
}

/** Basketball court lines on turquoise (top-down, x = court width). */
export function courtTexture() {
  return canvasTexture('court', 1024, 1024, (g, w, h) => {
    g.fillStyle = PALETTE.turquoise;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#56D8C9';
    g.fillRect(w * 0.31, 0, w * 0.38, h * 0.42); // key
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 12;
    g.strokeRect(w * 0.06, -20, w * 0.88, h * 0.98);
    g.strokeRect(w * 0.31, -20, w * 0.38, h * 0.42 + 20);
    g.beginPath(); g.arc(w / 2, h * 0.42, w * 0.19, 0, Math.PI); g.stroke();
    g.beginPath(); g.arc(w / 2, h * 0.06, w * 0.42, 0.1, Math.PI - 0.1); g.stroke();
    g.beginPath(); g.arc(w / 2, h * 0.98, w * 0.16, Math.PI, Math.PI * 2); g.stroke();
  });
}
