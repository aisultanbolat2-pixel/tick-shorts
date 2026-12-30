/**
 * Tick - the fixed hero.
 *
 * This is the single, reusable source of Tick's appearance. Per the steering
 * guide (.kiro/steering/tick-animation.md, section 2), Tick must be 100%
 * identical in every episode, so his colors, dimensions and part layout are
 * frozen constants here and nothing per-episode may override them. Episodes
 * import this module UNCHANGED.
 *
 * `three` and the RoundedBoxGeometry addon are passed into createTick() rather
 * than imported statically. The render page (src/render/scene.html) resolves
 * them from an import map and hands them in. This keeps the module free of a
 * hard static dependency at parse time (the offline validator only needs Node).
 *
 * Orientation: Tick faces +Z, +Y is up, feet rest on y = 0 of his group.
 * "Viewer's left" (when looking at Tick's face) is -X.
 *
 * Exposes:
 *   - createTick(THREE, { RoundedBoxGeometry }) -> { group, setEmotion, update, getEmotion }
 *   - TICK_COLORS, TICK_DIMENSIONS (frozen canon)
 */

import { createFaceTextures, FACE_EMOTIONS } from './face.js';

/** Frozen color palette (canon). */
export const TICK_COLORS = Object.freeze({
  hoodie: '#FF5A00', // bright orange hoodie (canon)
  hoodieBand: '#F05000', // orange ribbed waistband, a touch deeper for readability
  hoodInner: '#C94400', // shaded inside of the hood
  cuff: '#111113', // black ribbed sleeve cuffs
  cuffRib: '#26262A',
  logoDisc: '#0B0B0C', // black chest circle
  logoMark: '#FFFFFF', // white pause symbol ||
  earInner: '#FFB074', // peach inner ear
  skin: '#F3B98C', // warm skin tone
  hair: '#2A1B14', // dark messy hair / fringe
  pants: '#1C1C1E', // black cargo pants
  pocket: '#26262A', // cargo pocket body
  pocketFlap: '#303035', // cargo pocket flap
  pocketButton: '#55555C',
  soleWhite: '#F5F5F2', // sneaker sole, toe cap, laces
  shoeUpper: '#FF5A00', // sneaker upper + tongue
  shoeSide: '#111113', // black side panels
});

/** Frozen dimensions (Three.js world units). Total height ~3.6 without ears. */
export const TICK_DIMENSIONS = Object.freeze({
  shoe: Object.freeze({ w: 0.54, d: 0.86, soleH: 0.12, upperH: 0.2 }),
  leg: Object.freeze({ w: 0.48, h: 1.14, d: 0.5, x: 0.27, bottom: 0.26 }),
  torso: Object.freeze({ w: 1.16, h: 1.22, d: 0.62, bottom: 1.38 }),
  arm: Object.freeze({ w: 0.34, h: 0.92, d: 0.36, cuffH: 0.18, handSize: 0.3 }),
  head: Object.freeze({ w: 0.92, h: 0.9, d: 0.86 }),
  face: Object.freeze({ size: 0.72, y: -0.07 }),
  logo: Object.freeze({ radius: 0.27, y: 0.62 }), // y measured from torso bottom
  ear: Object.freeze({ w: 0.26, h: 0.9, d: 0.16, x: 0.27 }),
  roundness: 0.08, // default bevel radius for blocky parts
});

/** Movement actions, kept in sync with the storyboard schema. */
const MOVEMENT_ACTIONS = new Set(['walk', 'run', 'sneak']);

/** Fixed rest pose of the ears (radians). Viewer's-left ear upright, right ear bent. */
const EAR_REST = Object.freeze({
  left: Object.freeze({ x: -0.06, z: 0.1 }),
  right: Object.freeze({ x: -0.04, z: -0.22 }),
  rightFold: -2.05, // upper half of the right ear folded down/outward
});

/**
 * Build Tick and return a controller.
 *
 * @param {object} THREE The three module.
 * @param {{ RoundedBoxGeometry: Function }} addons three/addons RoundedBoxGeometry class.
 */
export function createTick(THREE, addons = {}) {
  const { RoundedBoxGeometry } = addons;
  if (typeof RoundedBoxGeometry !== 'function') {
    throw new Error(
      'createTick requires { RoundedBoxGeometry } from three/addons/geometries/RoundedBoxGeometry.js ' +
        'so Tick is built identically in every render.',
    );
  }

  const C = TICK_COLORS;
  const D = TICK_DIMENSIONS;

  // ---- shared helpers -------------------------------------------------------
  const materials = new Map();
  function mat(hex, extra = {}) {
    const key = `${hex}|${JSON.stringify(extra)}`;
    if (!materials.has(key)) {
      materials.set(
        key,
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: 0.75,
          metalness: 0,
          ...extra,
        }),
      );
    }
    return materials.get(key);
  }

  function rbox(w, h, d, hex, radius = D.roundness, extra) {
    const r = Math.min(radius, Math.min(w, h, d) / 2 - 0.002);
    const geo = new RoundedBoxGeometry(w, h, d, 4, Math.max(r, 0.001));
    return new THREE.Mesh(geo, mat(hex, extra));
  }

  function place(mesh, x, y, z, parent, name) {
    mesh.position.set(x, y, z);
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
  }

  const group = new THREE.Group();
  group.name = 'Tick';

  // ---- sneakers ------------------------------------------------------------
  function makeSneaker(sign) {
    const s = D.shoe;
    const shoe = new THREE.Group();
    shoe.name = sign < 0 ? 'shoeLeft' : 'shoeRight';
    place(rbox(s.w, s.soleH, s.d, C.soleWhite, 0.045), 0, s.soleH / 2, 0, shoe, 'sole');
    place(rbox(s.w - 0.04, s.upperH, s.d - 0.1, C.shoeUpper, 0.07), 0, s.soleH + s.upperH / 2 - 0.02, -0.03, shoe, 'upper');
    place(rbox(s.w - 0.03, 0.15, 0.24, C.soleWhite, 0.06), 0, s.soleH + 0.06, s.d / 2 - 0.13, shoe, 'toeCap');
    // Black side panels on both sides of the upper.
    for (const side of [-1, 1]) {
      place(
        rbox(0.03, 0.13, 0.42, C.shoeSide, 0.012),
        side * (s.w / 2 - 0.01),
        s.soleH + 0.09,
        -0.06,
        shoe,
        'sidePanel',
      );
    }
    const tongue = place(rbox(0.26, 0.18, 0.1, C.shoeUpper, 0.04), 0, s.soleH + s.upperH + 0.03, 0.08, shoe, 'tongue');
    tongue.rotation.x = -0.35;
    // White laces across the top of the upper.
    for (let i = 0; i < 3; i += 1) {
      const lace = place(
        rbox(0.3, 0.028, 0.045, C.soleWhite, 0.012),
        0,
        s.soleH + s.upperH - 0.005 + i * 0.012,
        0.24 - i * 0.09,
        shoe,
        'lace',
      );
      lace.rotation.x = -0.12;
    }
    shoe.position.set(sign * D.leg.x, 0, 0.07);
    return shoe;
  }
  group.add(makeSneaker(-1));
  group.add(makeSneaker(1));

  // ---- cargo pants -----------------------------------------------------------
  function makeLeg(sign) {
    const L = D.leg;
    const leg = new THREE.Group();
    leg.name = sign < 0 ? 'legLeft' : 'legRight';
    place(rbox(L.w, L.h, L.d, C.pants, 0.07), 0, L.h / 2, 0, leg, 'pantLeg');
    // Bulky side cargo pocket with a flap on the outer thigh.
    const outerX = sign * (L.w / 2 + 0.045);
    place(rbox(0.1, 0.34, 0.34, C.pocket, 0.035), outerX, L.h * 0.52, 0.0, leg, 'cargoPocket');
    const flap = place(rbox(0.13, 0.1, 0.38, C.pocketFlap, 0.03), outerX + sign * 0.012, L.h * 0.52 + 0.19, 0.0, leg, 'cargoFlap');
    flap.rotation.z = sign * 0.08;
    place(rbox(0.04, 0.05, 0.05, C.pocketButton, 0.015), outerX + sign * 0.075, L.h * 0.52 + 0.16, 0.0, leg, 'pocketButton');
    leg.position.set(sign * L.x, L.bottom, 0);
    return leg;
  }
  group.add(makeLeg(-1));
  group.add(makeLeg(1));

  // ---- hoodie torso ----------------------------------------------------------
  const T = D.torso;
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.y = T.bottom;
  group.add(torso);

  place(rbox(T.w, T.h, T.d, C.hoodie, 0.1), 0, T.h / 2, 0, torso, 'hoodieBody');
  // Orange ribbed waistband at the bottom.
  place(rbox(T.w + 0.04, 0.16, T.d + 0.04, C.hoodieBand, 0.06), 0, 0.06, 0, torso, 'waistband');
  for (let i = -5; i <= 5; i += 1) {
    place(rbox(0.035, 0.15, 0.02, C.hoodieBand, 0.008), i * 0.1, 0.06, T.d / 2 + 0.025, torso, 'waistRib');
  }
  // Chest logo: big black circle with a white pause symbol ||.
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(D.logo.radius, D.logo.radius, 0.03, 64),
    mat(C.logoDisc),
  );
  disc.rotation.x = Math.PI / 2;
  place(disc, 0, D.logo.y, T.d / 2 + 0.012, torso, 'logoDisc');
  for (const side of [-1, 1]) {
    place(rbox(0.075, 0.25, 0.03, C.logoMark, 0.02), side * 0.068, D.logo.y, T.d / 2 + 0.03, torso, 'logoPauseBar');
  }

  // ---- arms with black ribbed cuffs -------------------------------------------
  function makeArm(sign) {
    const A = D.arm;
    const arm = new THREE.Group();
    arm.name = sign < 0 ? 'armLeft' : 'armRight';
    // Pivot at the shoulder.
    arm.position.set(sign * (T.w / 2 + A.w / 2 + 0.01), T.bottom + T.h - 0.12, 0);
    arm.rotation.z = sign * 0.07;
    place(rbox(A.w, A.h, A.d, C.hoodie, 0.09), 0, -A.h / 2 + 0.06, 0, arm, 'sleeve');
    const cuffY = -A.h + 0.06 - A.cuffH / 2 + 0.02;
    place(rbox(A.w + 0.02, A.cuffH, A.d + 0.02, C.cuff, 0.04), 0, cuffY, 0, arm, 'cuff');
    // Vertical knit ribs around the cuff.
    for (let i = -2; i <= 2; i += 1) {
      const o = i * 0.065;
      place(rbox(0.022, A.cuffH - 0.02, 0.016, C.cuffRib, 0.006), o, cuffY, (A.d + 0.02) / 2 + 0.006, arm, 'cuffRib');
      place(rbox(0.022, A.cuffH - 0.02, 0.016, C.cuffRib, 0.006), o, cuffY, -(A.d + 0.02) / 2 - 0.006, arm, 'cuffRib');
      place(rbox(0.016, A.cuffH - 0.02, 0.022, C.cuffRib, 0.006), (A.w + 0.02) / 2 + 0.006, cuffY, o, arm, 'cuffRib');
      place(rbox(0.016, A.cuffH - 0.02, 0.022, C.cuffRib, 0.006), -(A.w + 0.02) / 2 - 0.006, cuffY, o, arm, 'cuffRib');
    }
    place(rbox(A.handSize, A.handSize, A.handSize, C.skin, 0.08), 0, cuffY - A.cuffH / 2 - A.handSize / 2 + 0.03, 0, arm, 'hand');
    return arm;
  }
  group.add(makeArm(-1));
  group.add(makeArm(1));

  // ---- head, hair, face --------------------------------------------------------
  const H = D.head;
  const headGroup = new THREE.Group();
  headGroup.name = 'head';
  headGroup.position.y = T.bottom + T.h + 0.06 + H.h / 2;
  group.add(headGroup);

  place(rbox(H.w, H.h, H.d, C.skin, 0.12), 0, 0, 0, headGroup, 'headBox');

  // 2D Canvas face decal, lit like the head so it sits on the 3D surface.
  const faceTextures = createFaceTextures(THREE);
  const faceMaterial = new THREE.MeshStandardMaterial({
    map: faceTextures.neutral,
    transparent: true,
    roughness: 0.75,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(D.face.size, D.face.size), faceMaterial);
  // Only the drawn features (not the transparent square) cast shadows.
  const faceDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: faceTextures.neutral,
    alphaTest: 0.5,
  });
  facePlane.customDepthMaterial = faceDepthMaterial;
  place(facePlane, 0, D.face.y, H.d / 2 + 0.004, headGroup, 'face');

  // Messy dark fringe sticking out from under the hood (fixed, deterministic tufts).
  const HAIR_TUFTS = [
    // [x, y, z, w, h, d, rotX, rotZ]
    [-0.3, 0.33, 0.4, 0.22, 0.24, 0.12, -0.35, 0.35],
    [-0.13, 0.3, 0.43, 0.2, 0.3, 0.11, -0.3, -0.15],
    [0.04, 0.32, 0.43, 0.22, 0.28, 0.11, -0.3, 0.2],
    [0.2, 0.3, 0.42, 0.2, 0.3, 0.11, -0.32, -0.3],
    [0.33, 0.34, 0.4, 0.18, 0.22, 0.12, -0.35, -0.5],
    [-0.42, 0.14, 0.3, 0.1, 0.32, 0.18, 0, 0.12],
    [0.42, 0.14, 0.3, 0.1, 0.32, 0.18, 0, -0.12],
    [0, 0.4, 0.36, 0.86, 0.14, 0.16, -0.2, 0],
  ];
  for (const [x, y, z, w, h, d, rx, rz] of HAIR_TUFTS) {
    const tuft = place(rbox(w, h, d, C.hair, 0.045), x, y, z, headGroup, 'hairTuft');
    tuft.rotation.set(rx, 0, rz);
  }

  // ---- volumetric hood wrapped around the head --------------------------------------
  const hood = new THREE.Group();
  hood.name = 'hood';
  headGroup.add(hood);
  place(rbox(1.14, 1.08, 0.16, C.hoodie, 0.07), 0, 0.04, -0.51, hood, 'hoodBack');
  place(rbox(1.16, 0.18, 1.0, C.hoodie, 0.08), 0, 0.55, -0.06, hood, 'hoodTop');
  for (const side of [-1, 1]) {
    place(rbox(0.17, 1.0, 1.0, C.hoodie, 0.08), side * 0.55, 0.0, -0.06, hood, 'hoodSide');
    // Puffy rolled rim framing the face.
    place(rbox(0.21, 0.98, 0.22, C.hoodie, 0.1), side * 0.545, -0.02, 0.44, hood, 'hoodRimSide');
    // Shaded inner lining visible just inside the rim.
    place(rbox(0.04, 0.86, 0.3, C.hoodInner, 0.015), side * 0.47, -0.02, 0.3, hood, 'hoodLining');
  }
  place(rbox(1.3, 0.22, 0.22, C.hoodie, 0.1), 0, 0.53, 0.44, hood, 'hoodRimTop');
  place(rbox(1.04, 0.04, 0.3, C.hoodInner, 0.015), 0, 0.455, 0.3, hood, 'hoodLiningTop');
  // Collar where the hood meets the shoulders.
  place(rbox(1.12, 0.17, 0.8, C.hoodie, 0.08), 0, -0.52, -0.02, hood, 'hoodCollar');

  // ---- bunny ears on the hood ----------------------------------------------------
  const E = D.ear;
  function earSegment(h, parent) {
    place(rbox(E.w, h, E.d, C.hoodie, 0.07), 0, h / 2, 0, parent, 'earOuter');
    place(rbox(E.w * 0.58, h * 0.74, 0.03, C.earInner, 0.012), 0, h / 2 + 0.01, E.d / 2 + 0.004, parent, 'earInner');
  }

  // Viewer's-left ear (-X): standing straight up.
  const earLeft = new THREE.Group();
  earLeft.name = 'earLeft';
  earLeft.position.set(-E.x, 0.6, -0.08);
  earSegment(E.h, earLeft);
  hood.add(earLeft);

  // Viewer's-right ear (+X): lower half upright, upper half asymmetrically folded down.
  const earRight = new THREE.Group();
  earRight.name = 'earRight';
  earRight.position.set(E.x, 0.6, -0.08);
  const lowerH = E.h * 0.46;
  earSegment(lowerH, earRight);
  const earRightFold = new THREE.Group();
  earRightFold.name = 'earRightFold';
  earRightFold.position.y = lowerH - 0.04;
  earSegment(E.h * 0.56, earRightFold);
  earRight.add(earRightFold);
  hood.add(earRight);

  // Every Tick mesh casts and receives shadows.
  group.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  // ---- controller state ------------------------------------------------------------
  let currentEmotion = 'neutral';
  let elapsed = 0;
  const springs = {
    leftX: { a: 0, v: 0 },
    leftZ: { a: 0, v: 0 },
    rightX: { a: 0, v: 0 },
    rightZ: { a: 0, v: 0 },
    fold: { a: 0, v: 0 },
  };

  function applyEarPose() {
    earLeft.rotation.set(EAR_REST.left.x + springs.leftX.a, 0, EAR_REST.left.z + springs.leftZ.a);
    earRight.rotation.set(EAR_REST.right.x + springs.rightX.a, 0, EAR_REST.right.z + springs.rightZ.a);
    earRightFold.rotation.z = EAR_REST.rightFold + springs.fold.a;
  }
  applyEarPose();

  /** Swap the 2D face layer to match the given emotion. */
  function setEmotion(emotion) {
    if (!FACE_EMOTIONS.includes(emotion)) {
      // Unknown emotions fall back to neutral; the storyboard validator is the gatekeeper.
      emotion = 'neutral';
    }
    currentEmotion = emotion;
    faceMaterial.map = faceTextures[emotion];
    faceMaterial.needsUpdate = true;
    faceDepthMaterial.map = faceTextures[emotion];
    faceDepthMaterial.needsUpdate = true;
  }

  function getEmotion() {
    return currentEmotion;
  }

  function stepSpring(s, target, k, c, h) {
    const acc = k * (target - s.a) - c * s.v;
    s.v += acc * h;
    s.a += s.v * h;
  }

  /**
   * Advance animation. Both ears get a light, springy (underdamped) sway at all
   * times, stronger and faster while Tick moves (directing rule 3). Integration
   * uses fixed sub-steps, so a given dt sequence always yields the same pose.
   *
   * @param {number} dt Delta time in seconds.
   * @param {{ isMoving?: boolean, action?: string }} [opts]
   */
  function update(dt, opts = {}) {
    let moving = opts.isMoving;
    if (moving === undefined && typeof opts.action === 'string') {
      moving = MOVEMENT_ACTIONS.has(opts.action);
    }

    let amp = 0.035; // idle: gentle breathing sway
    let speed = 2.2;
    if (moving) {
      switch (opts.action) {
        case 'run':
          amp = 0.24;
          speed = 12;
          break;
        case 'sneak':
          amp = 0.08;
          speed = 4;
          break;
        default: // walk or generic movement
          amp = 0.15;
          speed = 8;
          break;
      }
    }

    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (let i = 0; i < steps; i += 1) {
      elapsed += h;
      const p = elapsed * speed;
      stepSpring(springs.leftX, amp * Math.sin(p), 90, 7, h);
      stepSpring(springs.leftZ, amp * 0.6 * Math.sin(p * 0.5 + 0.7), 90, 7, h);
      stepSpring(springs.rightX, amp * Math.sin(p + 0.5), 90, 7, h);
      stepSpring(springs.rightZ, -amp * 0.6 * Math.sin(p * 0.5 + 1.1), 90, 7, h);
      // The folded tip lags behind and flops a bit more.
      stepSpring(springs.fold, springs.rightX.a * 1.6, 70, 5, h);
    }
    applyEarPose();
  }

  return { group, setEmotion, update, getEmotion };
}

export default createTick;
