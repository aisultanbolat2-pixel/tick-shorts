/**
 * props.js - reusable stylised props built from rounded primitives.
 *
 * Every builder takes the shared kit (src/library/materials.js) plus options
 * and returns a THREE.Group whose origin sits on the ground at the prop's
 * footprint centre, facing +Z unless noted. Scale reference: Tick is ~4.2
 * units tall (hood top), NPC adults ~4.9, a door ~6.
 *
 * Animated props expose { group, update(time) } via the episode stage
 * (see src/scene/episodeStage.js); builders here stay static.
 */
import * as THREE from 'three';
import {
  PALETTE, signTexture, diamondSignTexture, stripeTexture, blobTexture, chainLinkTexture, clockFaceTexture, windowTexture,
} from './materials.js';

const P = PALETTE;

function group(name) {
  const g = new THREE.Group();
  g.name = name;
  return g;
}

function plane(kit, w, h, material, { cast = false, receive = true } = {}) {
  return kit.mesh(kit.geo(`plane|${w}|${h}`, () => new THREE.PlaneGeometry(w, h)), material, { cast, receive });
}

/** Triangular prism roof: ridge along X, `width` across Z, apex `height` up. */
function prism(kit, length, width, height, hex, extra = {}) {
  const geometry = kit.geo(`prism|${length}|${width}|${height}`, () => {
    const g = new THREE.CylinderGeometry(1, 1, length, 3, 1);
    g.rotateZ(Math.PI / 2);
    g.rotateX(-Math.PI / 2);
    // Base vertices sit at y = -0.5, half-width 0.866: normalise to [0,1] x [-0.5,0.5].
    g.translate(0, 0.5, 0);
    g.scale(1, height / 1.5, width / 1.732);
    g.computeVertexNormals();
    return g;
  });
  return kit.mesh(geometry, kit.mat(hex, extra));
}

/** Soft dark blob on the ground under a character or prop. */
export function contactShadow(kit, radius = 1.2, strength = 0.5) {
  const material = new THREE.MeshBasicMaterial({
    map: blobTexture(`rgba(20,30,50,${strength})`), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, fog: false,
  });
  const m = plane(kit, 1, 1, material, { receive: false });
  m.rotation.x = -Math.PI / 2;
  m.scale.set(radius * 2, radius * 2, 1);
  m.position.y = 0.02;
  m.renderOrder = 2;
  m.name = 'contactShadow';
  return m;
}

// ---------------------------------------------------------------------------
// Nature
// ---------------------------------------------------------------------------

/** Puffy round-canopy tree. variant: green | blossom | mint */
export function tree(kit, { scale = 1, variant = 'green', seed = 1 } = {}) {
  const g = group('tree');
  const colors = {
    green: [P.leaf, P.leafLight, P.leafDark],
    blossom: [P.pink, P.bubblegum, P.rose],
    mint: ['#6FCFA8', '#9BE6CF', '#4FB08A'],
  }[variant];
  kit.at(kit.cylinder(0.32, 0.45, 4.4, P.trunk, { seg: 10 }), 0, 2.2, 0, g);
  kit.at(kit.box(0.25, 1.6, 0.25, P.trunk, { r: 0.08 }), 0.55, 3.4, 0, g).rotation.z = -0.7;
  const blobs = [
    [0, 5.6, 0, 2.3], [1.5, 5.0, 0.4, 1.6], [-1.4, 5.1, -0.3, 1.7], [0.4, 6.9, -0.2, 1.7],
    [-0.6, 6.4, 1.0, 1.4], [0.9, 6.1, -1.1, 1.4], [-0.2, 4.7, 1.3, 1.3],
  ];
  blobs.forEach(([x, y, z, r], i) => {
    const c = colors[(i + seed) % colors.length];
    kit.at(kit.ball(r, c, { roughness: 0.9 }), x, y, z, g);
  });
  g.add(contactShadow(kit, 2.6, 0.32));
  g.scale.setScalar(scale);
  return g;
}

export function bush(kit, { scale = 1, color = P.leaf, flowers = null } = {}) {
  const g = group('bush');
  [[0, 0.7, 0, 0.95], [0.85, 0.55, 0.1, 0.75], [-0.8, 0.6, -0.1, 0.8], [0.2, 1.1, -0.3, 0.7]].forEach(([x, y, z, r]) => {
    kit.at(kit.ball(r, color, { roughness: 0.92 }), x, y, z, g);
  });
  if (flowers) {
    [[0.3, 1.5, 0.45], [-0.6, 1.2, 0.6], [0.9, 1.05, 0.6], [-0.1, 1.0, 0.85], [0.6, 1.5, -0.2]].forEach(([x, y, z]) => {
      kit.at(kit.ball(0.17, flowers, { roughness: 0.6 }), x, y, z, g);
    });
  }
  g.scale.setScalar(scale);
  return g;
}

/** Rectangular planter with flowers. */
export function planter(kit, { length = 3, color = P.turquoise, flowers = [P.pink, P.butter, P.white] } = {}) {
  const g = group('planter');
  kit.at(kit.box(length, 0.9, 1.0, color, { r: 0.12 }), 0, 0.45, 0, g);
  kit.at(kit.box(length - 0.2, 0.1, 0.8, '#7A5A44', { r: 0.03 }), 0, 0.88, 0, g);
  const n = Math.round(length * 2.2);
  for (let i = 0; i < n; i += 1) {
    const x = -length / 2 + 0.3 + (i * (length - 0.6)) / Math.max(1, n - 1);
    kit.at(kit.ball(0.32, P.leaf, { roughness: 0.9 }), x, 1.1, (i % 2) * 0.2 - 0.1, g);
    kit.at(kit.ball(0.16, flowers[i % flowers.length], { roughness: 0.6 }), x + 0.08, 1.42, 0.12, g);
  }
  return g;
}

export function cloud(kit, { scale = 1 } = {}) {
  const g = group('cloud');
  const material = kit.mat('#FFFFFF', { roughness: 1, emissive: new THREE.Color('#EAF4FF'), emissiveIntensity: 0.55, fog: false, grade: true });
  [[0, 0, 0, 3.2], [3.4, -0.6, 0.4, 2.4], [-3.2, -0.7, 0, 2.5], [1.2, 1.6, -0.3, 2.3], [-1.4, 1.2, 0.5, 2.0], [5.5, -1.2, 0, 1.5], [-5.4, -1.3, 0.2, 1.4]]
    .forEach(([x, y, z, r]) => {
      const m = kit.mesh(kit.geo('sph|24|16', () => new THREE.SphereGeometry(1, 24, 16)), material, { cast: false, receive: false });
      m.scale.set(r, r * 0.82, r);
      kit.at(m, x, y, z, g);
    });
  g.scale.setScalar(scale);
  return g;
}

// ---------------------------------------------------------------------------
// Street furniture
// ---------------------------------------------------------------------------

export function lampPost(kit, { color = P.navy } = {}) {
  const g = group('lampPost');
  kit.at(kit.box(0.7, 0.4, 0.7, color, { r: 0.1, metalness: 0.3, roughness: 0.5 }), 0, 0.2, 0, g);
  kit.at(kit.cylinder(0.13, 0.17, 7.4, color, { seg: 12, metalness: 0.3, roughness: 0.5 }), 0, 4.0, 0, g);
  kit.at(kit.cylinder(0.42, 0.24, 0.35, color, { seg: 16, metalness: 0.3, roughness: 0.5 }), 0, 7.8, 0, g);
  const bulb = kit.ball(0.42, '#FFF6D8', { emissive: new THREE.Color('#FFEFC0'), emissiveIntensity: 0.6, roughness: 0.3 });
  bulb.castShadow = false;
  kit.at(bulb, 0, 8.25, 0, g);
  kit.at(kit.cylinder(0.08, 0.3, 0.3, color, { seg: 16 }), 0, 8.75, 0, g);
  return g;
}

export function bench(kit, { color = P.wood, frame = P.navy } = {}) {
  const g = group('bench');
  for (const x of [-1.3, 1.3]) {
    kit.at(kit.box(0.18, 1.0, 1.1, frame, { r: 0.05, metalness: 0.3 }), x, 0.5, 0, g);
    kit.at(kit.box(0.18, 1.2, 0.18, frame, { r: 0.05, metalness: 0.3 }), x, 1.4, -0.48, g);
  }
  for (let i = 0; i < 3; i += 1) kit.at(kit.box(3.2, 0.14, 0.32, color, { r: 0.05 }), 0, 1.05, -0.38 + i * 0.36, g);
  for (let i = 0; i < 2; i += 1) kit.at(kit.box(3.2, 0.3, 0.12, color, { r: 0.05 }), 0, 1.55 + i * 0.42, -0.56, g);
  return g;
}

export function hydrant(kit, { color = P.rose } = {}) {
  const g = group('hydrant');
  kit.at(kit.cylinder(0.42, 0.48, 0.25, color, { seg: 16 }), 0, 0.12, 0, g);
  kit.at(kit.cylinder(0.34, 0.36, 1.1, color, { seg: 16 }), 0, 0.8, 0, g);
  kit.at(kit.ball(0.36, color), 0, 1.38, 0, g).scale.y = 0.26;
  kit.at(kit.cylinder(0.12, 0.16, 0.22, color, { seg: 10 }), 0, 1.5, 0, g);
  for (const s of [-1, 1]) {
    const nub = kit.at(kit.cylinder(0.14, 0.14, 0.3, P.white, { seg: 10 }), s * 0.42, 0.95, 0, g);
    nub.rotation.z = Math.PI / 2;
  }
  return g;
}

export function mailbox(kit, { color = P.sky } = {}) {
  const g = group('mailbox');
  kit.at(kit.box(1.1, 1.5, 0.9, color, { r: 0.12 }), 0, 1.3, 0, g);
  kit.at(kit.cylinder(0.45, 0.45, 1.1, color, { seg: 18 }), 0, 2.05, 0, g).rotation.z = Math.PI / 2;
  kit.at(kit.box(0.7, 0.08, 0.04, P.dark, { r: 0.02 }), 0, 1.75, 0.46, g);
  for (const x of [-0.4, 0.4]) kit.at(kit.box(0.14, 0.55, 0.14, P.dark, { r: 0.04 }), x, 0.28, 0, g);
  return g;
}

/** Pole sign. kind: 'school' (yellow diamond) | 'street' (two blades) | 'stop' */
export function streetSign(kit, { kind = 'school', text = 'MAPLE ST' } = {}) {
  const g = group('streetSign');
  kit.at(kit.cylinder(0.07, 0.07, 6, '#9AA3AF', { seg: 10, metalness: 0.5, roughness: 0.4 }), 0, 3, 0, g);
  if (kind === 'school') {
    const sign = kit.box(1.9, 1.9, 0.08, '#2F3445', { r: 0.1 });
    sign.rotation.z = Math.PI / 4;
    kit.at(sign, 0, 5.2, 0.05, g);
    const face = plane(kit, 2.62, 2.62, kit.mat('#FFFFFF', { map: diamondSignTexture('SCHOOL', 'ZONE'), transparent: true, alphaTest: 0.5, roughness: 0.6 }));
    kit.at(face, 0, 5.2, 0.11, g);
  } else if (kind === 'street') {
    const tex = signTexture({ width: 512, height: 128, bg: '#2E9E6A', border: '#FFFFFF', radius: 16, lines: [{ text, size: 64, color: '#FFFFFF' }] });
    for (const [y, ry] of [[5.8, 0], [5.4, Math.PI / 2]]) {
      const blade = kit.box(2.4, 0.6, 0.06, '#2E9E6A', { r: 0.03 });
      for (const s of [1, -1]) {
        const face = plane(kit, 2.3, 0.56, kit.mat('#FFFFFF', { map: tex, roughness: 0.6 }));
        face.position.z = 0.04 * s;
        if (s < 0) face.rotation.y = Math.PI;
        blade.add(face);
      }
      blade.rotation.y = ry;
      kit.at(blade, 0, y, 0, g);
    }
  }
  return g;
}

/** White picket fence along X. */
export function picketFence(kit, { length = 8, color = P.white } = {}) {
  const g = group('picketFence');
  const n = Math.floor(length / 0.5);
  for (let i = 0; i <= n; i += 1) {
    const x = -length / 2 + i * (length / n);
    kit.at(kit.box(0.28, 1.5, 0.12, color, { r: 0.05 }), x, 0.75, 0, g);
    kit.at(kit.box(0.2, 0.2, 0.1, color, { r: 0.09 }), x, 1.55, 0, g).rotation.z = Math.PI / 4;
  }
  for (const y of [0.45, 1.1]) kit.at(kit.box(length + 0.2, 0.16, 0.08, color, { r: 0.03 }), 0, y, -0.1, g);
  return g;
}

/** Chain-link fence panel along X with posts and top rail. */
export function chainFence(kit, { length = 12, height = 5, color = '#E7ECF2', post = '#8D98A8' } = {}) {
  const g = group('chainFence');
  const tex = chainLinkTexture().clone();
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(length / 0.9, height / 0.9);
  tex.needsUpdate = true;
  const mesh = plane(kit, length, height, kit.mat(color, { map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }));
  mesh.castShadow = true;
  kit.at(mesh, 0, height / 2, 0, g);
  const posts = Math.max(2, Math.round(length / 4) + 1);
  for (let i = 0; i < posts; i += 1) {
    kit.at(kit.cylinder(0.09, 0.09, height + 0.2, post, { seg: 10, metalness: 0.5, roughness: 0.4 }), -length / 2 + (i * length) / (posts - 1), (height + 0.2) / 2, 0, g);
  }
  const rail = kit.at(kit.cylinder(0.07, 0.07, length, post, { seg: 8, metalness: 0.5, roughness: 0.4 }), 0, height + 0.05, 0, g);
  rail.rotation.z = Math.PI / 2;
  return g;
}

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

function windowUnit(kit, { w = 1.8, h = 2.2, frame = P.white, flowers = null, shutters = null }) {
  const g = group('window');
  kit.at(kit.box(w + 0.3, h + 0.3, 0.2, frame, { r: 0.06 }), 0, 0, 0, g);
  const glass = plane(kit, w, h, kit.mat('#FFFFFF', { map: windowTexture(frame), roughness: 0.25, metalness: 0.05, emissive: new THREE.Color('#1F3846'), emissiveIntensity: 0.12 }));
  kit.at(glass, 0, 0, 0.11, g);
  kit.at(kit.box(w + 0.6, 0.18, 0.45, frame, { r: 0.05 }), 0, -h / 2 - 0.2, 0.15, g);
  if (shutters) {
    for (const s of [-1, 1]) kit.at(kit.box(0.55, h + 0.1, 0.1, shutters, { r: 0.04 }), s * (w / 2 + 0.5), 0, 0.08, g);
  }
  if (flowers) {
    kit.at(kit.box(w + 0.3, 0.45, 0.5, flowers.box, { r: 0.08 }), 0, -h / 2 - 0.55, 0.3, g);
    for (let i = 0; i < 5; i += 1) {
      const x = -w / 2 + (i * w) / 4;
      kit.at(kit.ball(0.22, P.leaf, { roughness: 0.9 }), x, -h / 2 - 0.25, 0.35, g);
      kit.at(kit.ball(0.13, flowers.colors[i % flowers.colors.length], { roughness: 0.6 }), x + 0.05, -h / 2 - 0.05, 0.45, g);
    }
  }
  return g;
}

function door(kit, { color = P.turquoiseDeep, frame = P.white, w = 2.2, h = 4.4 }) {
  const g = group('door');
  kit.at(kit.box(w + 0.5, h + 0.3, 0.22, frame, { r: 0.06 }), 0, h / 2 + 0.1, 0, g);
  kit.at(kit.box(w, h, 0.18, color, { r: 0.06 }), 0, h / 2, 0.08, g);
  kit.at(kit.box(w * 0.6, h * 0.25, 0.05, '#BFE8F7', { r: 0.04, roughness: 0.2 }), 0, h * 0.75, 0.19, g);
  kit.at(kit.box(w * 0.65, h * 0.28, 0.05, color, { r: 0.04 }), 0, h * 0.3, 0.2, g);
  kit.at(kit.ball(0.12, '#F2C14E', { metalness: 0.6, roughness: 0.3 }), w * 0.35, h * 0.48, 0.28, g);
  kit.at(kit.box(w + 1.2, 0.3, 1.0, P.stone, { r: 0.05 }), 0, 0.15, 0.5, g);
  return g;
}

/**
 * Suburban house / shop with a detailed front (+Z) facade.
 * opts: w, h, d, wall, roof, trim, doorColor, awning ([a, b] stripe colours),
 *       sign (text), shutters, flowerBox colour.
 */
export function house(kit, opts = {}) {
  const { w = 10, h = 8, d = 7, wall = P.babyBlue, roof = P.navy, trim = P.white, doorColor = P.butter,
    awning = null, sign = null, shutters = null, flowerBox = null, storeys = 2 } = opts;
  const g = group('house');
  kit.at(kit.box(w, h, d, wall, { r: 0.12, roughness: 0.85 }), 0, h / 2, 0, g);
  kit.at(kit.box(w + 0.3, 0.6, d + 0.3, P.stone, { r: 0.08 }), 0, 0.3, 0, g);
  kit.at(kit.box(w + 0.5, 0.35, d + 0.5, trim, { r: 0.08 }), 0, h + 0.1, 0, g);
  const r = prism(kit, w + 1.0, d + 1.4, h * 0.45, roof, { roughness: 0.8 });
  kit.at(r, 0, h + 0.25, 0, g);
  kit.at(kit.box(1.0, 2.2, 1.0, P.brick, { r: 0.08 }), w * 0.3, h + 1.8, -d * 0.12, g);
  // Front facade.
  const front = d / 2 + 0.05;
  const doorX = -w * 0.22;
  kit.at(door(kit, { color: doorColor, frame: trim }), doorX, 0.3, front, g);
  const storeyH = (h - 0.8) / storeys;
  const flowers = flowerBox ? { box: flowerBox, colors: [P.pink, P.white, P.butter] } : null;
  for (let s = 0; s < storeys; s += 1) {
    const y = 0.8 + storeyH * (s + 0.55);
    const xs = s === 0 ? [w * 0.22] : [-w * 0.24, w * 0.22];
    for (const x of xs) kit.at(windowUnit(kit, { frame: trim, flowers: s > 0 ? flowers : null, shutters }), x, y, front + 0.08, g);
  }
  if (awning) {
    const tex = stripeTexture(awning[0], awning[1], 10);
    const aw = plane(kit, w * 0.62, 1.6, kit.mat('#FFFFFF', { map: tex, side: THREE.DoubleSide, roughness: 0.8 }), { cast: true });
    aw.rotation.x = -0.9;
    kit.at(aw, w * 0.08, storeyH + 0.45, front + 0.65, g);
    for (let i = 0; i < 10; i += 1) {
      const scallop = kit.mesh(kit.geo('scallop', () => new THREE.CircleGeometry(0.33, 12, 0, Math.PI)), kit.mat(i % 2 ? awning[1] : awning[0], { side: THREE.DoubleSide }), { cast: false });
      scallop.rotation.z = Math.PI;
      kit.at(scallop, w * 0.08 - w * 0.31 + (i + 0.5) * (w * 0.62 / 10), storeyH - 0.05, front + 1.28, g);
    }
  }
  if (sign) {
    const tex = signTexture({ width: 512, height: 128, bg: trim, border: roof, lines: [{ text: sign, size: 66, color: roof }] });
    const panel = kit.box(w * 0.5, 1.1, 0.2, trim, { r: 0.08 });
    const face = plane(kit, w * 0.48, 1.0, kit.mat('#FFFFFF', { map: tex, roughness: 0.6 }));
    face.position.z = 0.11;
    panel.add(face);
    kit.at(panel, w * 0.08, storeyH + 1.6, front + 0.15, g);
  }
  return g;
}

/** Analogue clock. Returns { group, set(hours, minutes, seconds) }. Faces +Z. */
export function clock(kit, { radius = 2.2, frame = P.navy, accent = P.butter } = {}) {
  const g = group('clock');
  const ring = kit.mesh(kit.geo(`torus|${radius}`, () => new THREE.TorusGeometry(radius, radius * 0.11, 14, 48)), kit.mat(frame, { metalness: 0.35, roughness: 0.4 }));
  g.add(ring);
  const ring2 = kit.mesh(kit.geo(`torus2|${radius}`, () => new THREE.TorusGeometry(radius * 1.1, radius * 0.045, 10, 48)), kit.mat(accent, { metalness: 0.5, roughness: 0.35 }));
  ring2.position.z = -0.05;
  g.add(ring2);
  const back = kit.cylinder(radius * 1.12, radius * 1.12, 0.3, frame, { seg: 48 });
  back.rotation.x = Math.PI / 2;
  back.position.z = -0.2;
  g.add(back);
  const face = kit.mesh(kit.geo(`disc|${radius}`, () => new THREE.CircleGeometry(radius * 0.98, 48)), kit.mat('#FFFFFF', { map: clockFaceTexture(), roughness: 0.5 }), { cast: false });
  face.position.z = 0.02;
  g.add(face);
  function hand(len, width, hex, z) {
    const pivot = new THREE.Group();
    const m = kit.box(width, len, 0.06, hex, { r: Math.min(width / 2 - 0.001, 0.05), metalness: 0.2, roughness: 0.45 });
    m.position.y = len / 2 - len * 0.12;
    pivot.add(m);
    pivot.position.z = z;
    g.add(pivot);
    return pivot;
  }
  const hourHand = hand(radius * 0.55, radius * 0.09, P.navy, 0.1);
  const minuteHand = hand(radius * 0.82, radius * 0.06, P.navy, 0.17);
  const secondHand = hand(radius * 0.86, radius * 0.022, P.rose, 0.24);
  const cap = kit.cylinder(radius * 0.07, radius * 0.07, 0.12, accent, { seg: 16, metalness: 0.5 });
  cap.rotation.x = Math.PI / 2;
  cap.position.z = 0.3;
  g.add(cap);
  function set(hours, minutes, seconds = 0) {
    hourHand.rotation.z = -((hours % 12) + minutes / 60) * (Math.PI / 6);
    minuteHand.rotation.z = -(minutes + seconds / 60) * (Math.PI / 30);
    secondHand.rotation.z = -seconds * (Math.PI / 30);
  }
  set(8, 0, 0);
  return { group: g, set };
}

/**
 * School building: two storeys of windows each side of a central clock tower.
 * Faces +Z. Returns { group, clock }.
 */
export function schoolBuilding(kit, { width = 30, wall = P.bubblegum, trim = P.cream, roof = P.navy, name = 'SUNNY HILLS ELEMENTARY' } = {}) {
  const g = group('school');
  const h = 11;
  const d = 9;
  kit.at(kit.box(width, h, d, wall, { r: 0.15, roughness: 0.88 }), 0, h / 2, 0, g);
  kit.at(kit.box(width + 0.4, 0.8, d + 0.4, P.stone, { r: 0.1 }), 0, 0.4, 0, g);
  kit.at(kit.box(width + 0.8, 0.6, d + 0.8, trim, { r: 0.12 }), 0, h + 0.3, 0, g);
  kit.at(kit.box(width + 0.4, 0.3, 0.4, trim, { r: 0.08 }), 0, 5.6, d / 2 + 0.1, g); // storey band
  const front = d / 2 + 0.05;
  // Pilasters.
  for (let i = 0; i <= 6; i += 1) {
    const x = -width / 2 + 0.6 + (i * (width - 1.2)) / 6;
    if (Math.abs(x) < 4.5) continue;
    kit.at(kit.box(0.6, h - 0.8, 0.3, trim, { r: 0.08 }), x, h / 2 + 0.2, front + 0.1, g);
  }
  for (const y of [3.2, 8.4]) {
    for (let i = 0; i < 6; i += 1) {
      const x = -width / 2 + 2.6 + i * ((width - 5.2) / 5);
      if (Math.abs(x) < 5) continue;
      kit.at(windowUnit(kit, { w: 2.2, h: 2.6, frame: P.white, shutters: null }), x, y, front + 0.1, g);
    }
  }
  // Central tower with clock.
  const towerW = 8;
  const towerH = 19;
  kit.at(kit.box(towerW, towerH, d + 1, P.peach, { r: 0.15, roughness: 0.88 }), 0, towerH / 2, 0.5, g);
  const towerFront = 0.5 + (d + 1) / 2;
  kit.at(kit.box(towerW + 0.8, 0.6, d + 1.8, trim, { r: 0.12 }), 0, towerH + 0.3, 0.5, g);
  kit.at(kit.box(towerW + 0.4, 0.35, 0.4, trim, { r: 0.08 }), 0, 11.6, towerFront, g);
  for (const s of [-1, 1]) kit.at(kit.box(0.7, towerH - 1, 0.35, trim, { r: 0.08 }), s * (towerW / 2 - 0.15), towerH / 2, towerFront + 0.05, g);
  // Decorative brick courses around the clock.
  for (const y of [12.4, 18.0]) kit.at(kit.box(towerW - 1.2, 0.25, 0.2, P.brick, { r: 0.06 }), 0, y, towerFront + 0.05, g);
  const towerRoof = prism(kit, towerW + 1.4, d + 2.4, 4.5, roof, { roughness: 0.75 });
  kit.at(towerRoof, 0, towerH + 0.5, 0.5, g);
  kit.at(kit.box(0.3, 2.2, 0.3, P.butter, { r: 0.1, metalness: 0.4 }), 0, towerH + 5.6, 0.5, g);
  const clk = clock(kit, { radius: 2.4 });
  kit.at(clk.group, 0, 15.2, towerFront + 0.3, g);
  // Arched entrance.
  kit.at(kit.box(5.2, 6.2, 0.4, trim, { r: 0.15 }), 0, 3.4, towerFront + 0.1, g);
  for (const s of [-1, 1]) kit.at(door(kit, { color: P.turquoise, frame: P.white, w: 1.9, h: 4.6 }), s * 1.1, 0.6, towerFront + 0.3, g);
  kit.at(kit.box(7, 0.4, 2.4, P.stone, { r: 0.06 }), 0, 0.2, towerFront + 1.2, g);
  kit.at(kit.box(6, 0.4, 1.6, P.stone, { r: 0.06 }), 0, 0.6, towerFront + 0.9, g);
  // Name sign.
  const tex = signTexture({ width: 1024, height: 160, bg: P.white, border: P.navy, lines: [{ text: name, size: 76, color: P.navy }] });
  const panel = kit.box(14, 1.6, 0.25, P.white, { r: 0.1 });
  const face = plane(kit, 13.8, 1.5, kit.mat('#FFFFFF', { map: tex, roughness: 0.6 }));
  face.position.z = 0.13;
  panel.add(face);
  kit.at(panel, 0, 8.6, towerFront + 0.35, g);
  g.userData.clockCenter = [0, 15.2, towerFront + 0.3];
  return { group: g, clock: clk };
}

// ---------------------------------------------------------------------------
// Vehicles
// ---------------------------------------------------------------------------

/** Yellow school bus, length along +X (front at +X). Driver side is +Z. */
export function schoolBus(kit) {
  const g = group('schoolBus');
  const L = 17;
  const H = 6.2;
  const W = 5.4;
  const yellow = P.busYellow;
  const black = '#22252E';
  const chrome = { metalness: 0.7, roughness: 0.25 };
  const front = L / 2 + 2.8; // front face of the hood
  // Body, white roof cap, hood.
  kit.at(kit.box(L, H - 1.2, W, yellow, { r: 0.5, roughness: 0.5 }), 0, 1.2 + (H - 1.2) / 2, 0, g);
  kit.at(kit.box(L - 0.6, 0.35, W - 0.5, '#FFF6DC', { r: 0.16 }), 0, H + 0.05, 0, g);
  kit.at(kit.box(3.2, 2.6, W - 0.4, yellow, { r: 0.45, roughness: 0.5 }), L / 2 + 1.2, 2.5, 0, g);
  // Black stripes (rub rails) wrapping the body.
  for (const y of [2.35, 3.25, 4.2]) kit.at(kit.box(L + 0.12, 0.2, W + 0.12, black, { r: 0.08 }), 0, y, 0, g);
  kit.at(kit.box(L + 0.12, 0.45, W + 0.12, black, { r: 0.12 }), 0, 1.35, 0, g); // skirt
  // Bumpers.
  kit.at(kit.box(0.5, 0.6, W + 0.3, black, { r: 0.15 }), front + 0.2, 1.15, 0, g);
  kit.at(kit.box(0.5, 0.6, W + 0.3, black, { r: 0.15 }), -L / 2 - 0.2, 1.3, 0, g);
  // Side windows: dark band, panes with a sliding-sash bar.
  for (const s of [-1, 1]) {
    const z = s * (W / 2 + 0.02);
    kit.at(kit.box(L - 1.2, 1.95, 0.06, black, { r: 0.1 }), -0.4, 5.05, z, g);
    for (let i = 0; i < 6; i += 1) {
      const x = -L / 2 + 1.7 + i * 2.35;
      kit.at(kit.box(1.85, 1.6, 0.08, '#A9DCF2', { r: 0.12, roughness: 0.12, metalness: 0.15 }), x, 5.05, z + s * 0.03, g);
      kit.at(kit.box(1.9, 0.12, 0.1, yellow, { r: 0.04 }), x, 5.25, z + s * 0.06, g);
      kit.at(kit.box(1.5, 0.35, 0.02, '#E8F8FF', { r: 0.05, roughness: 0.05 }), x - 0.1, 5.55, z + s * 0.08, g).rotation.z = 0.25;
    }
    // SCHOOL BUS lettering between the stripes.
    const tex = signTexture({ width: 512, height: 96, bg: P.busYellow, radius: 8, lines: [{ text: 'SCHOOL BUS', size: 64, color: black, weight: 900 }] });
    const face = kit.mesh(kit.geo('plane|5.4|0.78', () => new THREE.PlaneGeometry(5.4, 0.78)), kit.mat('#FFFFFF', { map: tex, roughness: 0.5 }), { cast: false });
    face.position.set(-1.2, 3.73, s * (W / 2 + 0.05));
    if (s < 0) face.rotation.y = Math.PI;
    g.add(face);
    // Mirrors on long arms.
    kit.at(kit.box(1.1, 0.08, 0.08, black, { r: 0.03 }), front - 0.5, 3.9, s * (W / 2 + 0.35), g);
    kit.at(kit.box(0.2, 0.9, 0.45, black, { r: 0.08 }), front, 3.75, s * (W / 2 + 0.7), g);
    // Red/amber warning lights on the front corners.
    kit.at(kit.ball(0.24, '#FF5A5A', { emissive: new THREE.Color('#FF2A2A'), emissiveIntensity: 0.35 }), L / 2 + 0.08, 6.65, s * 2.2, g);
    kit.at(kit.ball(0.24, '#FFB23A', { emissive: new THREE.Color('#FF9A10'), emissiveIntensity: 0.35 }), L / 2 + 0.08, 6.65, s * 1.6, g);
  }
  // Stop arm on the driver side.
  const stopTex = signTexture({ width: 128, height: 128, bg: '#E03A3A', border: '#FFFFFF', radius: 30, lines: [{ text: 'STOP', size: 40, color: '#FFFFFF', weight: 900 }] });
  const stop = kit.mesh(kit.geo('stopdisc', () => new THREE.CircleGeometry(0.62, 8)), kit.mat('#FFFFFF', { map: stopTex, roughness: 0.5 }), { cast: false });
  stop.rotation.z = Math.PI / 8;
  kit.at(stop, L / 2 - 1.6, 4.65, W / 2 + 0.14, g);
  // Front: windshield (two panes + wipers), destination board, grille, headlights.
  for (const s of [-1, 1]) {
    kit.at(kit.box(0.1, 2.0, W / 2 - 0.55, '#A9DCF2', { r: 0.12, roughness: 0.12, metalness: 0.15 }), L / 2 + 0.03, 5.0, s * (W / 4 - 0.05), g);
    const wiper = kit.at(kit.box(0.05, 1.2, 0.07, black, { r: 0.02 }), L / 2 + 0.1, 4.55, s * 1.2, g);
    wiper.rotation.x = s * 0.5;
  }
  kit.at(kit.box(0.12, 2.0, 0.18, black, { r: 0.04 }), L / 2 + 0.04, 5.0, 0, g);
  const frontTex = signTexture({ width: 512, height: 110, bg: P.busYellow, border: black, radius: 10, lines: [{ text: 'SCHOOL BUS', size: 70, color: black, weight: 900 }] });
  const board = kit.mesh(kit.geo('plane|4.4|0.9', () => new THREE.PlaneGeometry(4.4, 0.9)), kit.mat('#FFFFFF', { map: frontTex, roughness: 0.5 }), { cast: false });
  board.rotation.y = Math.PI / 2;
  kit.at(board, L / 2 + 0.03, 6.45, 0, g);
  kit.at(kit.box(0.2, 1.7, 2.5, black, { r: 0.1 }), front + 0.02, 2.35, 0, g);
  for (let i = 0; i < 5; i += 1) kit.at(kit.box(0.12, 0.1, 2.3, '#D7DCE3', { r: 0.03, ...chrome }), front + 0.12, 1.75 + i * 0.3, 0, g);
  for (const s of [-1, 1]) {
    const ring = kit.mesh(kit.geo('hlring', () => new THREE.TorusGeometry(0.42, 0.09, 8, 24)), kit.mat('#D7DCE3', chrome));
    ring.rotation.y = Math.PI / 2;
    kit.at(ring, front + 0.06, 2.55, s * 1.85, g);
    const lamp = kit.ball(0.38, '#FFF8E0', { emissive: new THREE.Color('#FFF2C0'), emissiveIntensity: 0.6, roughness: 0.2 });
    lamp.scale.x = 0.38 * 0.45;
    kit.at(lamp, front + 0.04, 2.55, s * 1.85, g);
    kit.at(kit.box(0.1, 0.28, 0.55, '#FFB23A', { r: 0.06, emissive: new THREE.Color('#FF9A10'), emissiveIntensity: 0.3 }), front + 0.06, 1.75, s * 1.85, g);
  }
  // Rear tail lights and emergency door.
  for (const s of [-1, 1]) kit.at(kit.box(0.1, 0.5, 0.5, '#E03A3A', { r: 0.08, emissive: new THREE.Color('#C01818'), emissiveIntensity: 0.3 }), -L / 2 - 0.04, 2.5, s * 2.0, g);
  kit.at(kit.box(0.08, 3.6, 2.2, black, { r: 0.1 }), -L / 2 - 0.02, 3.9, 0, g);
  kit.at(kit.box(0.1, 1.5, 1.8, '#A9DCF2', { r: 0.1, roughness: 0.12 }), -L / 2 - 0.04, 5.0, 0, g);
  // Wheels with hubs and lug nuts, under black wheel arches.
  const wheels = [];
  for (const x of [-L / 2 + 3, L / 2 - 0.6]) {
    for (const s of [-1, 1]) {
      const arch = kit.mesh(kit.geo('arch', () => new THREE.TorusGeometry(1.35, 0.16, 8, 20, Math.PI)), kit.mat(black, { roughness: 0.6 }));
      arch.position.set(x, 1.15, s * (W / 2 + 0.02));
      g.add(arch);
      const wheel = new THREE.Group();
      const tire = kit.cylinder(1.15, 1.15, 0.8, '#2B2E38', { seg: 28, roughness: 0.9 });
      tire.rotation.x = Math.PI / 2;
      wheel.add(tire);
      const hub = kit.cylinder(0.62, 0.62, 0.84, '#D7DCE3', { seg: 20, ...chrome });
      hub.rotation.x = Math.PI / 2;
      wheel.add(hub);
      const cap = kit.cylinder(0.24, 0.24, 0.9, '#9AA3AF', { seg: 12, ...chrome });
      cap.rotation.x = Math.PI / 2;
      wheel.add(cap);
      for (let k = 0; k < 6; k += 1) {
        const a = (k / 6) * Math.PI * 2;
        const nut = kit.ball(0.07, '#6B7380', chrome);
        nut.position.set(Math.cos(a) * 0.42, Math.sin(a) * 0.42, s * 0.44);
        wheel.add(nut);
      }
      wheel.position.set(x, 1.15, s * (W / 2 - 0.25));
      g.add(wheel);
      wheels.push(wheel);
    }
  }
  const shadow = contactShadow(kit, 1, 0.45);
  shadow.scale.set(L + 5, W + 2.5, 1);
  shadow.position.x = 1.2;
  g.add(shadow);
  g.userData.wheels = wheels;
  g.userData.wheelRadius = 1.15;
  return g;
}

// ---------------------------------------------------------------------------
// Ice cream
// ---------------------------------------------------------------------------

/** Ice cream scoop with a drippy rim. */
export function scoop(kit, { color = P.pink, radius = 0.62 } = {}) {
  const g = group('scoop');
  const top = kit.ball(radius, color, { roughness: 0.55 });
  top.scale.y = radius * 0.92;
  g.add(top);
  const rim = kit.mesh(kit.geo(`drip|${radius}`, () => new THREE.TorusGeometry(radius * 0.88, radius * 0.22, 10, 24)), kit.mat(color, { roughness: 0.55 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -radius * 0.42;
  g.add(rim);
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const drip = kit.ball(radius * 0.2, color, { roughness: 0.55 });
    drip.scale.y = radius * 0.34;
    drip.position.set(Math.cos(a) * radius * 0.85, -radius * 0.62, Math.sin(a) * radius * 0.85);
    g.add(drip);
  }
  return g;
}

let waffleTex = null;
function waffleTexture() {
  if (waffleTex) return waffleTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#E8B06C';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#C98544';
  g.lineWidth = 7;
  for (let i = -256; i < 512; i += 40) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke();
    g.beginPath(); g.moveTo(i, 256); g.lineTo(i + 256, 0); g.stroke();
  }
  waffleTex = new THREE.CanvasTexture(c);
  waffleTex.colorSpace = THREE.SRGBColorSpace;
  return waffleTex;
}

/** Waffle cone, tip down, origin at the rim centre. */
export function cone(kit, { height = 1.6, radius = 0.55 } = {}) {
  const g = group('cone');
  const c = kit.mesh(kit.geo(`cone|${radius}|${height}`, () => new THREE.CylinderGeometry(radius, 0.06, height, 20)), kit.mat('#FFFFFF', { map: waffleTexture(), roughness: 0.85 }));
  c.position.y = -height / 2;
  g.add(c);
  const rim = kit.mesh(kit.geo(`conerim|${radius}`, () => new THREE.TorusGeometry(radius, 0.08, 8, 24)), kit.mat('#D4924D', { roughness: 0.85 }));
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  return g;
}

/** Sprinkles: small coloured capsules scattered in a box (instanced). */
export function sprinkles(kit, { count = 26, spread = [1.8, 2.6, 1.2], seed = 3 } = {}) {
  const colors = [P.pink, P.butter, P.sky, P.mint, P.lavender, P.white];
  const geometry = kit.roundedBox(0.09, 0.26, 0.09, 0.04);
  const material = kit.mat('#FFFFFF', { roughness: 0.5 });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < count; i += 1) {
    e.set(rnd() * 3, rnd() * 3, rnd() * 3);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3((rnd() - 0.5) * spread[0], (rnd() - 0.5) * spread[1], (rnd() - 0.5) * spread[2]), q, new THREE.Vector3(1, 1, 1));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
  }
  mesh.castShadow = false;
  mesh.name = 'sprinkles';
  return mesh;
}

/** Pastel-pink ice cream kiosk with striped awning and a giant cone sign. Faces +Z. */
export function iceCreamStand(kit) {
  const g = group('iceCreamStand');
  const W = 9;
  const D = 5;
  const pink = P.bubblegum;
  // Counter body.
  kit.at(kit.box(W, 3.6, D, pink, { r: 0.25, roughness: 0.7 }), 0, 1.8, 0, g);
  kit.at(kit.box(W + 0.4, 0.4, D + 0.4, P.white, { r: 0.15 }), 0, 3.8, 0, g);
  kit.at(kit.box(W + 0.2, 0.5, D + 0.2, P.rose, { r: 0.15 }), 0, 0.25, 0, g);
  // Front panel stripes and badge.
  for (let i = 0; i < 7; i += 1) kit.at(kit.box(0.35, 2.6, 0.1, P.white, { r: 0.06 }), -W / 2 + 1 + i * ((W - 2) / 6), 1.9, D / 2 + 0.05, g);
  // Glass display with tubs.
  kit.at(kit.box(W - 1.2, 0.25, 1.8, P.white, { r: 0.08 }), 0, 4.1, 0.9, g);
  const flavours = [P.pink, P.mint, P.butter, P.lavender, '#8B5A3C', P.white];
  flavours.forEach((c, i) => {
    const x = -W / 2 + 1.4 + i * ((W - 2.8) / 5);
    kit.at(kit.box(1.0, 0.35, 1.0, '#C9D3DC', { r: 0.08, metalness: 0.4, roughness: 0.3 }), x, 4.35, 0.9, g);
    const s = kit.ball(0.42, c, { roughness: 0.55 });
    s.scale.y = 0.4 * 0.8;
    kit.at(s, x, 4.58, 0.9, g);
  });
  // Back wall + posts + roof.
  kit.at(kit.box(W, 4.6, 0.4, P.cream, { r: 0.1 }), 0, 6.1, -D / 2 + 0.2, g);
  for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) kit.at(kit.box(0.4, 4.6, 0.4, P.white, { r: 0.12 }), x, 6.1, D / 2 - 0.3, g);
  kit.at(kit.box(W + 0.8, 0.5, D + 0.8, P.white, { r: 0.18 }), 0, 8.6, 0, g);
  // Striped awning sloping out over the front.
  const tex = stripeTexture(P.pink, P.white, 12);
  const awning = plane(kit, W + 1.2, 2.6, kit.mat('#FFFFFF', { map: tex, side: THREE.DoubleSide, roughness: 0.8 }), { cast: true });
  awning.rotation.x = -1.05;
  kit.at(awning, 0, 8.0, D / 2 + 1.0, g);
  for (let i = 0; i < 12; i += 1) {
    const scallop = kit.mesh(kit.geo('scallop2', () => new THREE.CircleGeometry(0.44, 14, 0, Math.PI)), kit.mat(i % 2 ? P.white : P.pink, { side: THREE.DoubleSide }), { cast: false });
    scallop.rotation.z = Math.PI;
    kit.at(scallop, -W / 2 - 0.6 + (i + 0.5) * ((W + 1.2) / 12), 7.38, D / 2 + 2.12, g);
  }
  // Menu board on the back wall.
  const menu = signTexture({ width: 512, height: 256, bg: '#3B4A78', radius: 18, lines: [{ text: 'SCOOPS', size: 60, color: P.butter }, { text: 'mint · berry · lemon', size: 34, color: '#FFFFFF', weight: 600 }, { text: '$2', size: 48, color: P.pink }] });
  const board = plane(kit, 4.2, 2.1, kit.mat('#FFFFFF', { map: menu, roughness: 0.7 }));
  kit.at(board, 1.6, 6.4, -D / 2 + 0.42, g);
  // Name sign on the roof.
  const nameTex = signTexture({ width: 1024, height: 220, bg: P.white, border: P.rose, radius: 60, lines: [{ text: 'ICE CREAM', size: 130, color: P.rose }] });
  const sign = kit.box(7.6, 1.7, 0.3, P.white, { r: 0.3 });
  const signFace = plane(kit, 7.4, 1.6, kit.mat('#FFFFFF', { map: nameTex, roughness: 0.6 }));
  signFace.position.z = 0.16;
  sign.add(signFace);
  kit.at(sign, -1.0, 9.85, 0.8, g);
  // Giant decorative cone on the roof.
  const big = new THREE.Group();
  const bigCone = cone(kit, { height: 3.2, radius: 1.1 });
  big.add(bigCone);
  const s1 = scoop(kit, { color: P.pink, radius: 1.15 });
  s1.position.y = 0.7;
  big.add(s1);
  const s2 = scoop(kit, { color: P.mint, radius: 0.95 });
  s2.position.set(0.1, 2.0, 0);
  big.add(s2);
  kit.at(kit.ball(0.32, '#E63950', { roughness: 0.3 }), 0.1, 3.05, 0.1, big);
  big.position.set(3.4, 12.2, 0.6);
  big.rotation.z = -0.12;
  g.add(big);
  kit.at(kit.box(0.3, 1.4, 0.3, P.white, { r: 0.1 }), 3.4, 9.4, 0.6, g);
  g.userData.counterHeight = 4.0;
  return g;
}

// ---------------------------------------------------------------------------
// Basketball
// ---------------------------------------------------------------------------

let ballTex = null;
function basketballTexture() {
  if (ballTex) return ballTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#E06A2C';
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 900; i += 1) {
    g.fillStyle = `rgba(120,40,10,${0.05 + (i % 7) * 0.015})`;
    g.fillRect((i * 97) % 512, (i * 53) % 256, 2, 2);
  }
  g.strokeStyle = '#2A1A14';
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); g.stroke();
  for (const x of [128, 384]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  for (const x of [0, 256]) {
    g.beginPath(); g.ellipse(x + 128, 128, 90, 128, 0, -Math.PI / 2, Math.PI / 2); g.stroke();
  }
  ballTex = new THREE.CanvasTexture(c);
  ballTex.colorSpace = THREE.SRGBColorSpace;
  return ballTex;
}

export function basketball(kit, { radius = 0.62 } = {}) {
  const g = group('basketball');
  const m = kit.mesh(kit.geo('sph|32|20', () => new THREE.SphereGeometry(1, 32, 20)), kit.mat('#FFFFFF', { map: basketballTexture(), roughness: 0.75, grade: false }));
  m.scale.setScalar(radius);
  g.add(m);
  return g;
}

/** Hoop on a pole, backboard facing +Z. Rim centre at userData.rim. */
export function basketballHoop(kit, { pole = P.navy, board = P.white, rimColor = '#FF4D6D' } = {}) {
  const g = group('basketballHoop');
  kit.at(kit.box(1.2, 0.5, 1.2, pole, { r: 0.12 }), 0, 0.25, -1.2, g);
  kit.at(kit.box(0.5, 11, 0.5, pole, { r: 0.15, metalness: 0.3, roughness: 0.45 }), 0, 5.7, -1.2, g);
  const arm = kit.box(0.4, 0.4, 1.8, pole, { r: 0.12, metalness: 0.3 });
  kit.at(arm, 0, 10.6, -0.4, g);
  kit.at(kit.box(6, 3.6, 0.25, board, { r: 0.15, roughness: 0.3 }), 0, 11, 0.5, g);
  kit.at(kit.box(2.4, 1.7, 0.05, rimColor, { r: 0.04 }), 0, 10.35, 0.66, g);
  kit.at(kit.box(2.0, 1.3, 0.06, board, { r: 0.04 }), 0, 10.35, 0.67, g);
  kit.at(kit.box(6.2, 0.18, 0.3, P.sky, { r: 0.06 }), 0, 12.85, 0.5, g);
  const rim = kit.mesh(kit.geo('rim', () => new THREE.TorusGeometry(0.95, 0.07, 8, 32)), kit.mat(rimColor, { metalness: 0.4, roughness: 0.35 }));
  rim.rotation.x = Math.PI / 2;
  kit.at(rim, 0, 9.55, 1.6, g);
  const netTex = chainLinkTexture().clone();
  netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
  netTex.repeat.set(6, 2);
  netTex.needsUpdate = true;
  const net = kit.mesh(kit.geo('net', () => new THREE.CylinderGeometry(0.92, 0.6, 1.4, 20, 1, true)), kit.mat('#FFFFFF', { map: netTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }), { cast: false });
  kit.at(net, 0, 8.85, 1.6, g);
  g.userData.rim = [0, 9.55, 1.6];
  return g;
}

/** Simple blocky bird; wings set by flap(k), k in [-1, 1]. */
export function bird(kit, { color = P.babyBlue } = {}) {
  const g = group('bird');
  kit.at(kit.box(0.9, 0.55, 0.55, color, { r: 0.2 }), 0, 0, 0, g);
  kit.at(kit.box(0.45, 0.45, 0.45, color, { r: 0.18 }), 0.55, 0.22, 0, g);
  kit.at(kit.box(0.24, 0.1, 0.12, P.butter, { r: 0.04 }), 0.85, 0.18, 0, g);
  kit.at(kit.box(0.35, 0.08, 0.4, color, { r: 0.03 }), -0.55, 0.08, 0, g).rotation.z = 0.3;
  for (const s of [-1, 1]) {
    const eye = kit.ball(0.05, '#1E2230');
    kit.at(eye, 0.7, 0.3, s * 0.2, g);
  }
  const wings = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    const w = kit.box(0.6, 0.06, 0.9, '#FFFFFF', { r: 0.03 });
    w.position.z = s * 0.45;
    pivot.add(w);
    pivot.position.set(0, 0.15, s * 0.2);
    g.add(pivot);
    return { pivot, s };
  });
  g.userData.flap = (k) => { for (const { pivot, s } of wings) pivot.rotation.x = s * 0.9 * k; };
  g.userData.flap(0.8);
  return g;
}

// ---------------------------------------------------------------------------
// Handheld
// ---------------------------------------------------------------------------

/**
 * Smartphone held upright, screen facing +Z, centred at the origin.
 * userData.screen is the screen material (its map can be swapped for a live
 * feed); userData.setUI(name) shows an overlay: 'play' (paused video with a
 * big play button and caption), 'none'.
 */
export function phone(kit, { color = '#262A3A', caption = 'Yesterday 7:59 AM' } = {}) {
  const g = group('phone');
  const W = 0.56;
  const H = 1.0;
  kit.at(kit.box(W, H, 0.07, color, { r: 0.06, roughness: 0.35, metalness: 0.4, grade: false }), 0, 0, 0, g);
  kit.at(kit.box(0.2, 0.2, 0.04, '#11131B', { r: 0.05, grade: false }), -0.12, 0.33, -0.05, g);
  const screen = new THREE.MeshBasicMaterial({ color: '#FFFFFF', map: lockScreenTexture(), fog: false });
  const s = kit.mesh(kit.geo(`plane|${W - 0.06}|${H - 0.08}`, () => new THREE.PlaneGeometry(W - 0.06, H - 0.08)), screen, { cast: false, receive: false });
  s.position.z = 0.037;
  g.add(s);
  const uiMat = new THREE.MeshBasicMaterial({ map: phoneUiTexture(caption), transparent: true, depthWrite: false, fog: false });
  const ui = kit.mesh(kit.geo(`plane|${W - 0.06}|${H - 0.08}`, () => new THREE.PlaneGeometry(W - 0.06, H - 0.08)), uiMat, { cast: false, receive: false });
  ui.position.z = 0.04;
  ui.renderOrder = 3;
  ui.visible = false;
  g.add(ui);
  screen.userData.defaultMap = screen.map;
  g.userData.screen = screen;
  g.userData.screenMesh = s;
  g.userData.setUI = (name) => { ui.visible = name === 'play'; };
  return g;
}

let lockTex = null;
function lockScreenTexture() {
  if (lockTex) return lockTex;
  const c = document.createElement('canvas');
  c.width = 270; c.height = 480;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 270, 480);
  grad.addColorStop(0, '#6D5BFF'); grad.addColorStop(1, '#FF77A9');
  g.fillStyle = grad; g.fillRect(0, 0, 270, 480);
  lockTex = new THREE.CanvasTexture(c);
  lockTex.colorSpace = THREE.SRGBColorSpace;
  return lockTex;
}

const uiTextures = new Map();
function phoneUiTexture(caption) {
  if (uiTextures.has(caption)) return uiTextures.get(caption);
  const c = document.createElement('canvas');
  c.width = 270; c.height = 480;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(10,12,20,0.28)';
  g.fillRect(0, 0, 270, 480);
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.beginPath(); g.arc(135, 240, 46, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#20232F';
  g.beginPath(); g.moveTo(121, 214); g.lineTo(121, 266); g.lineTo(162, 240); g.closePath(); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, 404, 270, 76);
  g.fillStyle = '#FFFFFF';
  g.font = '700 22px "DejaVu Sans", Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText(caption, 135, 440);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(24, 456, 222, 5);
  g.fillStyle = '#FF4D6D';
  g.fillRect(24, 456, 40, 5);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  uiTextures.set(caption, tex);
  return tex;
}
