/**
 * TickAsset.js - animation controller for the approved GLB Tick
 * (assets/characters/tick.glb). The model itself is never modified: no
 * geometry, proportions, colours or materials change. This module only poses
 * the rigid joint hierarchy, plus two animation-only helpers:
 *   - skin-coloured eyelids (invisible while the eyes are open) so blinks and
 *     squints close the eye instead of squashing eye and pupil;
 *   - an emissive copy of the chest pause-bar material for the cyan glow.
 *
 * Every pose is a pure function of absolute time plus options, so any frame can
 * be rendered in any order with identical results.
 */
import {
  Group, Quaternion, Vector3, Mesh, CircleGeometry, PlaneGeometry, MeshStandardMaterial,
  MeshBasicMaterial, Color, CanvasTexture, AdditiveBlending,
} from 'three';
import { loadGLB } from '../library/assets.js';

export const TICK_EMOTIONS = ['neutral', 'happy', 'scared', 'angry', 'surprised'];
const motions = ['idle', 'walk', 'run', 'talk', 'shocked', 'sneak', 'jump'];
const { sin, cos, min, max, abs, PI, exp } = Math;
const clamp01 = (v) => min(1, max(0, v));

/**
 * Facial expression channels. Emotions are presets; episodes may blend them
 * (blendExpression) or use the extra presets for finer acting.
 *   browY/browAsym  brow height (model units) / per-side offset (+ = Tick's left)
 *   browTilt        inner-brow angle per side; browBase constant tilt
 *   eyeScale        uniform eye scale (never non-uniform, so no squashing)
 *   lid             resting upper-lid closure 0..1 (squint)
 *   smileX/Y/Tilt   mouth line shape; negative smileY is a frown
 *   gasp/gaspX/Y    open-mouth amount and shape
 *   headTilt        head roll
 */
export const TICK_EXPRESSIONS = Object.freeze({
  neutral: { browY: 0, browAsym: 4, browTilt: 0, browBase: 0.04, eyeScale: 1, lid: 0.04, smileX: 1, smileY: 1, smileTilt: 0, gasp: 0, gaspX: 1, gaspY: 1, headTilt: 0 },
  happy: { browY: 4, browAsym: 0, browTilt: 0, browBase: 0.08, eyeScale: 1, lid: 0.1, smileX: 1.18, smileY: 1.33, smileTilt: 0, gasp: 0, gaspX: 1, gaspY: 1, headTilt: -0.085 },
  scared: { browY: 9, browAsym: 0, browTilt: -0.42, browBase: 0.04, eyeScale: 1.06, lid: 0, smileX: 1, smileY: 1, smileTilt: 0, gasp: 1, gaspX: 0.82, gaspY: 0.61, headTilt: 0.1 },
  angry: { browY: -4, browAsym: 0, browTilt: 0.33, browBase: 0.04, eyeScale: 1, lid: 0.3, smileX: 1, smileY: -0.81, smileTilt: 0, gasp: 0, gaspX: 1, gaspY: 1, headTilt: 0 },
  surprised: { browY: 9, browAsym: 0, browTilt: -0.17, browBase: 0.04, eyeScale: 1.08, lid: 0, smileX: 1, smileY: 1, smileTilt: 0, gasp: 1, gaspX: 1, gaspY: 1, headTilt: 0 },
  // Extra acting presets (not storyboard tickEmotion values).
  curious: { browY: 6, browAsym: 5, browTilt: -0.1, browBase: 0.04, eyeScale: 1.03, lid: 0, smileX: 0.95, smileY: 0.85, smileTilt: 0, gasp: 0, gaspX: 1, gaspY: 1, headTilt: 0.05 },
  smirk: { browY: 2, browAsym: 8, browTilt: 0.1, browBase: 0.06, eyeScale: 1, lid: 0.16, smileX: 1.15, smileY: 1.5, smileTilt: 0.09, gasp: 0, gaspX: 1, gaspY: 1, headTilt: -0.07 },
});

/** Linear blend of two expressions (names or channel objects). */
export function blendExpression(a, b, k) {
  const A = typeof a === 'string' ? TICK_EXPRESSIONS[a] : a;
  const B = typeof b === 'string' ? TICK_EXPRESSIONS[b] : b;
  if (!A || !B) throw Error(`Unknown Tick expression ${!A ? a : b}`);
  const out = {};
  for (const key of Object.keys(A)) out[key] = A[key] + (B[key] - A[key]) * k;
  return out;
}

/** Locomotion gaits: leg swing amplitude (rad), cycle speed (rad/s), crouch, lean. */
export const TICK_GAITS = Object.freeze({
  walk: { A: 0.42, omega: 8.4, crouch: 0, lean: 0 },
  run: { A: 0.76, omega: 13, crouch: 0, lean: 0.14 },
  sneak: { A: 0.24, omega: 5.4, crouch: 1, lean: 0 },
});

// Rig constants (model units): hip->knee, knee->shoe, crouch offsets.
const THIGH = 180;
const SHIN = 264;
const CROUCH_LEG = -0.51;
const CROUCH_KNEE = 0.86;

/** Deterministic hash in [0, 1). */
function hash(n) {
  const x = sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Lid closure 0..1 for a blink starting at time b. */
function blinkCurve(d) {
  if (d < 0 || d > 0.26) return 0;
  if (d < 0.06) { const u = d / 0.06; return u * u; }
  if (d < 0.1) return 1;
  const u = (d - 0.1) / 0.16;
  return 1 - u * u * (3 - 2 * u);
}

/**
 * Natural blink closure at absolute time t. `blinks` (array of start times)
 * replaces the automatic schedule when given; automatic blinks come every
 * 1.9-3.9 s with an occasional double blink.
 */
export function blinkAt(t, blinks) {
  let c = 0;
  if (Array.isArray(blinks)) {
    for (const b of blinks) c = max(c, blinkCurve(t - b));
    return c;
  }
  const n0 = Math.floor((t - 0.8) / 2.9);
  for (let n = n0 - 1; n <= n0 + 1; n += 1) {
    const b = 0.8 + n * 2.9 + hash(n);
    c = max(c, blinkCurve(t - b));
    if (hash(n + 101) < 0.2) c = max(c, blinkCurve(t - b - 0.3));
  }
  return c;
}

/** Load the GLB once per page (cached) and return the 'Tick' node template. */
export async function loadTickTemplate(url) {
  const gltf = await loadGLB(url);
  return gltf.scene.getObjectByName('Tick');
}

/** Eyelid material: the face skin material, clipped below a moving lid line. */
function makeLidMaterial(skin) {
  const material = new MeshStandardMaterial({
    color: skin.color.clone(), roughness: skin.roughness, metalness: skin.metalness,
  });
  material.userData.cut = { value: 1 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCut = material.userData.cut;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLidY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLidY = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLidY;\nuniform float uCut;')
      .replace('void main() {', 'void main() {\n  if (vLidY < uCut) discard;');
  };
  material.customProgramCacheKey = () => 'tick-lid';
  return material;
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // Halo ring: clear in the middle so the pause bars stay readable.
  grad.addColorStop(0, 'rgba(0,200,255,0)');
  grad.addColorStop(0.42, 'rgba(0,210,255,0.05)');
  grad.addColorStop(0.62, 'rgba(40,225,255,0.55)');
  grad.addColorStop(1, 'rgba(0,200,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

export function tickFromTemplate(template) {
  if (!template) throw Error('Missing Tick GLB template');
  const group = new Group();
  const model = template.clone(true);
  group.add(model);
  group.name = 'TickController';
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const get = (n) => { const a = model.getObjectByName(n); if (!a) throw Error('Missing Tick node ' + n); return a; };
  const rig = get('Rig'), body = get('Spine'), head = get('Head');
  const smile = get('Smile'), gasp = get('Gasp'), footCenter = new Vector3(0, -75.5, 38);
  const scale = model.scale.y;

  // Skin material from the face block (largest skin-coloured mesh on the head).
  let skin = null;
  head.children.forEach((c) => {
    if (c.isMesh && c.material.color && c.material.color.r > 0.9 && c.material.color.g > 0.35 && c.material.color.g < 0.6) skin = c.material;
  });
  if (!skin) throw Error('Tick face skin material not found');
  const lidMaterial = makeLidMaterial(skin);
  const lashMaterial = new MeshStandardMaterial({ color: new Color(0.06, 0.02, 0.015), roughness: 0.8 });

  // Chest pause bars: white meshes directly under the spine. Their shared
  // material (also used by sclera/shoes) is cloned so only the bars glow.
  const glowColor = new Color('#18C8E8');
  const glowTint = new Color('#0B6F8A');
  const barMaterials = [];
  body.children.forEach((c) => {
    if (c.isMesh && c.material.color && c.material.color.r > 0.9 && c.material.color.g > 0.9 && c.position.z > 100) {
      c.material = c.material.clone();
      c.material.emissive = glowColor.clone();
      c.material.emissiveIntensity = 0;
      c.material.userData.baseColor = c.material.color.clone();
      barMaterials.push(c.material);
    }
  });
  const glowSprite = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({
    map: makeGlowTexture(), transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0,
  }));
  glowSprite.position.set(0, 226, 140);
  glowSprite.scale.set(420, 420, 1);
  glowSprite.renderOrder = 5;
  glowSprite.visible = false;
  glowSprite.castShadow = false;
  body.add(glowSprite);

  const limbs = [-1, 1].map((s) => {
    const f = (n) => get(n + (s < 0 ? 'L' : 'R'));
    const leg = f('Leg'), knee = f('Knee'), shoe = f('Shoe');
    const rest = leg.quaternion.clone().multiply(knee.quaternion).multiply(shoe.quaternion);
    const eye = f('Eye');
    const lid = new Mesh(new CircleGeometry(1, 40), lidMaterial);
    lid.position.set(0, 2, 12.2);
    lid.scale.set(31.5, 32.5, 1);
    lid.castShadow = false;
    const lash = new Mesh(new PlaneGeometry(2, 1), lashMaterial);
    lash.position.set(0, 2, 12.5);
    lash.castShadow = false;
    eye.add(lid, lash);
    return {
      s, leg, knee, shoe, rest, eye, lid, lash, pupil: f('Pupil'), brow: f('Brow'), ear: f('Ear'),
      arm: f('Arm'), elbow: f('Elbow'),
    };
  });
  const point = new Vector3(), q = new Quaternion();
  let elapsed = 0, local = 0, emotion = 'neutral', last = { action: 'idle' };

  function gaitOf(action, amount) {
    const g = TICK_GAITS[action];
    return g ? { ...g, A: g.A * amount, crouch: g.crouch * amount, lean: g.lean * amount } : { A: 0, omega: 8.4, crouch: 0, lean: 0 };
  }

  function overrideAngle(auto, o) {
    if (o === undefined || o === null) return auto;
    const w = o.w ?? 1;
    return auto + (o.v - auto) * w;
  }

  function draw(t, options, phaseTime) {
    const action = options.action ?? 'idle';
    if (!motions.includes(action)) throw Error('Unknown Tick action ' + action);
    const ex = options.expression ?? TICK_EXPRESSIONS[emotion];
    const amount = options.moveAmount ?? 1;
    const gait = gaitOf(action, amount);
    const running = action === 'run', talk = action === 'talk';
    const react = action === 'shocked' || (options.react ?? (!options.expression && emotion === 'surprised'))
      ? exp(-6 * phaseTime) * sin(phaseTime * 14) : 0;
    const shockArms = action === 'shocked' ? 1 : (options.shockArms ?? 0);
    const fear = emotion === 'scared' && !options.expression ? 1 : 0;
    const phase = t * gait.omega;
    const stride = gait.A;
    const crouch = gait.crouch;
    const jump = action === 'jump' ? max(0, min(1, (phaseTime - 0.09) / 0.74)) : 0;
    const airborne = 4 * jump * (1 - jump);
    const lookX = max(-1, min(1, options.lookX ?? 0));
    const lookY = max(-1, min(1, options.lookY ?? 0));
    const headX = options.headX ?? lookX * 0.85;
    const headY = options.headY ?? lookY * 0.6;
    const headXLag = options.headXLag ?? headX;
    // Slow breathing: ~3.4 s cycle.
    const breath = sin((2 * PI * t) / 3.4);

    body.rotation.set(
      crouch * 0.22 + gait.lean + 0.012 * breath - 0.12 * react,
      0.105 * stride * sin(phase),
      0.045 * stride * cos(phase),
    );
    body.position.y = 520 + 2.2 * breath + 9 * react;
    head.position.z = 12;
    head.rotation.order = 'YXZ';
    head.rotation.set(
      -body.rotation.x * 0.59 + 0.012 * sin(1.9 * t) - 0.09 * shockArms - 0.35 * headY + (talk ? 0.03 * sin(5 * t) : 0),
      0.34 * headX - 0.62 * body.rotation.y,
      0.025 * sin(t * 1.7) + ex.headTilt + react * 0.15,
    );

    // Mouth.
    const open = talk ? 0.18 + 0.8 * abs(sin(12 * t)) : 0;
    const gaspAmount = max(ex.gasp, open > 0.37 ? 1 : 0);
    gasp.visible = gaspAmount > 0.15;
    if (open > 0.37) gasp.scale.set(1.55, open, 1);
    else gasp.scale.set(ex.gaspX * (0.6 + 0.4 * gaspAmount), ex.gaspY * (0.6 + 0.4 * gaspAmount), 1);
    smile.visible = !gasp.visible;
    smile.scale.set(ex.smileX, ex.smileY, 1);
    smile.rotation.z = ex.smileTilt;

    // Chest glow.
    const glow = clamp01(options.glow ?? 0);
    for (const m of barMaterials) {
      m.color.copy(m.userData.baseColor).lerp(glowTint, 0.92 * glow);
      m.emissiveIntensity = 0.75 * glow;
    }
    glowSprite.visible = glow > 0.01;
    glowSprite.material.opacity = 0.6 * glow;

    const closure = max(ex.lid, blinkAt(t, options.blinks));
    const cut = 1 - 2 * closure;
    lidMaterial.userData.cut.value = cut;
    let lowest = Infinity;
    const pose = options.pose ?? {};
    for (const { s, leg, knee, shoe, rest, eye, lid, lash, pupil, brow, ear, arm, elbow } of limbs) {
      const side = s < 0 ? 'L' : 'R';
      eye.scale.setScalar(ex.eyeScale);
      lid.visible = closure > 0.01;
      lash.visible = closure > 0.06;
      const chord = Math.sqrt(max(0, 1 - cut * cut));
      lash.position.y = 2 + cut * 32.5;
      lash.scale.set(31.5 * chord + 1.5, 2.6, 1);
      pupil.position.x = -6 * s + 9 * lookX;
      pupil.position.y = 5 * lookY;
      brow.position.y = 30 + ex.browY + s * ex.browAsym + 3 * react;
      brow.rotation.z = ex.browTilt * s + ex.browBase;

      // Ears: idle sway, breathing, step bounce and head-turn follow-through.
      ear.rotation.x = 0.03 * sin(t * 2.1 + s * 0.4) + 0.02 * cos(t * 3.7 + s) - 0.02 * breath
        + 0.07 * stride * sin(2 * phase - 0.9 + s * 0.3) + 0.15 * react + 0.19 * airborne;
      ear.rotation.y = -0.55 * (headX - headXLag);
      ear.rotation.z = 0.03 * cos(t * 2.9 + s * 0.56) + 0.1 * stride * cos(phase - 0.6)
        + s * (0.17 * react - 0.12 * airborne);

      const armX = -s * stride * sin(phase) * 0.9 - 0.06 - 0.18 * shockArms;
      const armZ = s * (0.138 + 0.012 * breath + 0.21 * shockArms + airborne * 0.94 + 0.12 * fear);
      arm.rotation.set(overrideAngle(armX, pose['arm' + side + 'X']), 0, overrideAngle(armZ, pose['arm' + side + 'Z']));
      const elbowX = -(running ? 0.74 : talk ? 0.32 + 0.14 * s * sin(t * 4.4) : 0.08 + 0.12 * stride);
      elbow.rotation.x = overrideAngle(elbowX, pose['elbow' + side]);

      leg.rotation.order = 'ZXY';
      leg.rotation.x = stride * s * sin(phase) + crouch * CROUCH_LEG - airborne * 0.44;
      // The swing leg (moving forward) bends; the stance leg stays straight so
      // the planted foot pushes the body forward.
      knee.rotation.x = stride * max(0, -s * cos(phase)) * (running ? 1.32 : 0.74) + crouch * CROUCH_KNEE + airborne * 0.68;
      q.copy(leg.quaternion).multiply(knee.quaternion).invert().multiply(rest);
      shoe.quaternion.copy(q);
      point.copy(footCenter);
      for (const j of [shoe, knee, leg]) point.applyQuaternion(j.quaternion).add(j.position);
      lowest = min(lowest, point.y);
    }
    rig.position.y = -lowest + 205 * airborne;
  }

  function sample(t, options = {}) {
    if (!Number.isFinite(t) || t < 0) throw Error('Invalid sample time');
    if (options.emotion !== undefined) {
      if (!TICK_EMOTIONS.includes(options.emotion)) throw Error('Bad Tick emotion');
      emotion = options.emotion;
    }
    elapsed = t; local = options.actionTime ?? t; last = { ...options }; draw(elapsed, last, local);
  }
  function update(dt, options = {}) {
    if (!Number.isFinite(dt) || dt < 0) throw Error('Invalid dt');
    if ((options.action ?? 'idle') !== (last.action ?? 'idle')) local = 0;
    sample(elapsed + dt, { ...options, actionTime: local + dt });
  }
  function setEmotion(e) {
    if (!TICK_EMOTIONS.includes(e)) throw Error('Unknown Tick emotion ' + e);
    emotion = e; draw(elapsed, last, local);
  }

  /**
   * Ground speed (world units/s) that keeps the stance foot planted at time t.
   * The stance leg rotates rigidly about the hip, so the body advances by the
   * leg's effective horizontal lever times the stance leg's angular speed.
   */
  function groundSpeed(t, { action = 'idle', moveAmount = 1 } = {}) {
    const gait = gaitOf(action, moveAmount);
    if (!gait.A) return 0;
    const a = gait.crouch * CROUCH_LEG;
    const lever = THIGH * cos(a) + SHIN * cos(a + gait.crouch * CROUCH_KNEE);
    return lever * scale * gait.A * gait.omega * abs(cos(t * gait.omega));
  }

  /**
   * Distance travelled between absolute times t0 and t1 with the planted-foot
   * speed above (closed form of its integral, so it is frame-order independent).
   */
  function travel(t0, t1, { action = 'idle', moveAmount = 1 } = {}) {
    const gait = gaitOf(action, moveAmount);
    if (!gait.A) return 0;
    const a = gait.crouch * CROUCH_LEG;
    const lever = THIGH * cos(a) + SHIN * cos(a + gait.crouch * CROUCH_KNEE);
    // F(x) = integral of |cos| from 0 to x.
    const F = (x) => { const k = Math.floor((x + PI / 2) / PI); return 2 * k + (k % 2 === 0 ? 1 : -1) * sin(x); };
    return lever * scale * gait.A * (F(t1 * gait.omega) - F(t0 * gait.omega));
  }

  const handLocal = new Vector3();
  /** World position of Tick's hand ('L' or 'R') for the current pose. */
  function handPosition(side, target = new Vector3()) {
    group.updateMatrixWorld(true);
    const elbow = get('Elbow' + side);
    return elbow.localToWorld(target.copy(handLocal.set(0, -185, 0)));
  }

  /** World point `reach` units beyond the hand centre along the forearm. */
  function handPoint(side, reach = 0, target = new Vector3()) {
    group.updateMatrixWorld(true);
    return get('Elbow' + side).localToWorld(target.set(0, -185 - reach / scale, 0));
  }

  sample(0);
  return { group, handPoint, update, setEmotion, getEmotion: () => emotion, sample, groundSpeed, travel, handPosition, scale,
    debug: () => ({ bars: barMaterials.length, glow: barMaterials[0]?.emissiveIntensity ?? null, lid: lidMaterial.userData.cut.value }) };
}
