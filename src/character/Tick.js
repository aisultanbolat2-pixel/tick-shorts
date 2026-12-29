/**
 * Tick - the fixed hero.
 *
 * This is the single, reusable source of Tick's appearance. Per the steering
 * guide (.kiro/steering/tick-animation.md, section 2), Tick must be 100%
 * identical in every episode, so his colors and dimensions are frozen constants
 * here and nothing per-episode may override them. Episodes import this module
 * UNCHANGED.
 *
 * `three` is passed into createTick() rather than imported statically. The render
 * page (src/render/scene.html) resolves `three` from an import map and hands it
 * in. This keeps the module usable in contexts where three is loaded differently
 * and avoids a hard static dependency at parse time.
 *
 * Exposes:
 *   - createTick(THREE)            -> { group, setEmotion, update, ... }
 *   - TICK_COLORS, TICK_DIMENSIONS  (frozen canon)
 */

import { createFaceTextures, FACE_EMOTIONS } from './face.js';

/**
 * Frozen color palette. The orange hoodie hex is canon and must never change
 * per episode.
 */
export const TICK_COLORS = Object.freeze({
  hoodie: '#E8732C', // orange hooded hoodie (canon)
  hood: '#D2641F', // slightly darker orange for the hood
  earOuter: '#E8732C', // bunny ears match the hoodie
  earInner: '#F6B894', // soft pink-ish inner ear
  skin: '#F2C7A0', // head/face panel base
  hands: '#F2C7A0',
  legs: '#3A3A44', // dark trousers
  shoes: '#241B16',
});

/**
 * Frozen dimensions (Three.js world units). Blocky/voxel proportions.
 */
export const TICK_DIMENSIONS = Object.freeze({
  head: Object.freeze({ w: 1.0, h: 1.0, d: 1.0 }),
  body: Object.freeze({ w: 1.1, h: 1.3, d: 0.7 }),
  arm: Object.freeze({ w: 0.32, h: 1.0, d: 0.32 }),
  leg: Object.freeze({ w: 0.4, h: 1.0, d: 0.4 }),
  hood: Object.freeze({ w: 1.2, h: 1.1, d: 1.2 }),
  ear: Object.freeze({ w: 0.26, h: 0.9, d: 0.18 }),
  faceSize: 0.9, // size of the 2D face plane on the front of the head
});

/** Movement actions, kept in sync with the storyboard schema. */
const MOVEMENT_ACTIONS = new Set(['walk', 'run', 'sneak']);

function makeBox(THREE, dims, colorHex) {
  const geo = new THREE.BoxGeometry(dims.w, dims.h, dims.d);
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(colorHex) });
  return new THREE.Mesh(geo, mat);
}

/**
 * Build Tick and return a controller.
 *
 * @param {object} THREE The three module.
 * @returns {{
 *   group: import('three').Group,
 *   setEmotion: (emotion: string) => void,
 *   update: (dt: number, opts?: { isMoving?: boolean, action?: string }) => void,
 *   getEmotion: () => string,
 * }}
 */
export function createTick(THREE) {
  const D = TICK_DIMENSIONS;
  const group = new THREE.Group();
  group.name = 'Tick';

  // ---- Body ----
  const body = makeBox(THREE, D.body, TICK_COLORS.hoodie);
  body.position.y = D.body.h / 2 + D.leg.h;
  body.name = 'body';
  group.add(body);

  // ---- Head ----
  const headGroup = new THREE.Group();
  headGroup.name = 'head';
  headGroup.position.y = body.position.y + D.body.h / 2 + D.head.h / 2;

  const head = makeBox(THREE, D.head, TICK_COLORS.skin);
  head.name = 'headBox';
  headGroup.add(head);

  // Hood wrapping the back/top of the head.
  const hood = makeBox(THREE, D.hood, TICK_COLORS.hood);
  hood.name = 'hood';
  hood.position.set(0, 0.08, -0.12);
  headGroup.add(hood);

  // ---- 2D face layer (canvas-texture plane on the front of the head) ----
  const faceTextures = createFaceTextures(THREE);
  const faceMaterial = new THREE.MeshBasicMaterial({
    map: faceTextures.neutral,
    transparent: true,
  });
  const faceGeo = new THREE.PlaneGeometry(D.faceSize, D.faceSize);
  const facePlane = new THREE.Mesh(faceGeo, faceMaterial);
  facePlane.name = 'face';
  // Just in front of the head's front face (+Z is "forward" / toward camera).
  facePlane.position.set(0, 0, D.head.d / 2 + 0.01);
  headGroup.add(facePlane);

  // ---- Bunny ears on the hood ----
  const earsGroup = new THREE.Group();
  earsGroup.name = 'ears';
  earsGroup.position.y = D.head.h / 2 + 0.1;

  function makeEar(sign) {
    const ear = new THREE.Group();
    ear.name = sign < 0 ? 'earLeft' : 'earRight';
    const outer = makeBox(THREE, D.ear, TICK_COLORS.earOuter);
    outer.position.y = D.ear.h / 2;
    const inner = makeBox(
      THREE,
      { w: D.ear.w * 0.5, h: D.ear.h * 0.7, d: D.ear.d * 0.6 },
      TICK_COLORS.earInner,
    );
    inner.position.set(0, D.ear.h / 2, D.ear.d * 0.3);
    ear.add(outer);
    ear.add(inner);
    ear.position.x = sign * 0.26;
    return ear;
  }

  const earLeft = makeEar(-1);
  const earRight = makeEar(1);
  earsGroup.add(earLeft);
  earsGroup.add(earRight);
  headGroup.add(earsGroup);

  group.add(headGroup);

  // ---- Arms ----
  function makeArm(sign) {
    const arm = makeBox(THREE, D.arm, TICK_COLORS.hoodie);
    arm.name = sign < 0 ? 'armLeft' : 'armRight';
    arm.position.set(sign * (D.body.w / 2 + D.arm.w / 2), body.position.y, 0);
    return arm;
  }
  group.add(makeArm(-1));
  group.add(makeArm(1));

  // ---- Legs ----
  function makeLeg(sign) {
    const leg = makeBox(THREE, D.leg, TICK_COLORS.legs);
    leg.name = sign < 0 ? 'legLeft' : 'legRight';
    leg.position.set(sign * (D.leg.w / 2 + 0.03), D.leg.h / 2, 0);
    return leg;
  }
  group.add(makeLeg(-1));
  group.add(makeLeg(1));

  // ---- Controller state ----
  let currentEmotion = 'neutral';
  let elapsed = 0;

  /** Swap the 2D face layer to match the given emotion. */
  function setEmotion(emotion) {
    if (!FACE_EMOTIONS.includes(emotion)) {
      // Unknown emotions fall back to neutral rather than throwing, keeping the
      // render robust. The storyboard validator is the real gatekeeper.
      emotion = 'neutral';
    }
    currentEmotion = emotion;
    faceMaterial.map = faceTextures[emotion];
    faceMaterial.needsUpdate = true;
  }

  function getEmotion() {
    return currentEmotion;
  }

  /**
   * Advance animation. Applies subtle bunny-ear bob/sway while Tick is moving
   * (directing rule 3). Pass either `isMoving` or an `action` string.
   *
   * @param {number} dt Delta time in seconds.
   * @param {{ isMoving?: boolean, action?: string }} [opts]
   */
  function update(dt, opts = {}) {
    elapsed += dt;

    let moving = opts.isMoving;
    if (moving === undefined && typeof opts.action === 'string') {
      moving = MOVEMENT_ACTIONS.has(opts.action);
    }

    // Amplitude/speed scale with the action: bigger/faster for run, small/slow
    // for sneak, medium for walk.
    let amp = 0;
    let speed = 0;
    if (moving) {
      switch (opts.action) {
        case 'run':
          amp = 0.28;
          speed = 12;
          break;
        case 'sneak':
          amp = 0.08;
          speed = 4;
          break;
        default: // walk or generic movement
          amp = 0.16;
          speed = 8;
          break;
      }
    }

    const phase = elapsed * speed;
    // Bob (rotate forward/back about X) and sway (about Z), mirrored per ear.
    earLeft.rotation.x = amp * Math.sin(phase);
    earRight.rotation.x = amp * Math.sin(phase + Math.PI * 0.15);
    earLeft.rotation.z = amp * 0.5 * Math.sin(phase * 0.5);
    earRight.rotation.z = -amp * 0.5 * Math.sin(phase * 0.5);
  }

  return { group, setEmotion, update, getEmotion };
}

export default createTick;
