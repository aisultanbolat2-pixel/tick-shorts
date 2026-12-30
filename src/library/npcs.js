/**
 * npcs.js - blocky Roblox-style background characters.
 *
 * createNPC(kit, look) builds a jointed figure (hips, torso, head, arms, legs)
 * facing +Z with feet at y = 0, and returns
 *   { group, pose(name, t, params), poseBlend(a, b, k, t, params), setMood,
 *     handPosition, hand(side), look, scale }.
 * Poses are pure functions of time, so the episode stage can freeze an NPC by
 * simply passing the frozen world time. poseBlend() mixes two poses joint by
 * joint so actions change without popping.
 *
 * look: { skin, shirt, pants, shoes, hair, hairStyle: short|bun|cap|long|none,
 *         cap, accessory: backpack|apron|headband|none, accent, bow, mood,
 *         number, scale }
 * moods: neutral | happy | surprised | focused | serious | worried | blink | talk
 */
import * as THREE from 'three';
import { PALETTE, npcFaceTexture, signTexture } from './materials.js';

const P = PALETTE;

export const NPC_LOOKS = Object.freeze({
  kid_backpack_pink: { skin: '#F2C29B', shirt: P.sky, pants: '#5468A8', shoes: P.white, hair: '#4A2E22', hairStyle: 'short', accessory: 'backpack', accent: P.pink, scale: 0.82 },
  kid_backpack_yellow: { skin: '#C98F67', shirt: P.pink, pants: P.navy, shoes: P.white, hair: '#24170F', hairStyle: 'bun', accessory: 'backpack', accent: P.butter, scale: 0.8 },
  adult_jogger: { skin: '#F6CFAE', shirt: P.mint, pants: '#4B5470', shoes: P.white, hair: '#C99A5B', hairStyle: 'short', scale: 1 },
  adult_mint: { skin: '#E2B08A', shirt: P.lavender, pants: '#3E4766', shoes: '#3E4766', hair: '#2A1E19', hairStyle: 'cap', cap: P.turquoise, scale: 1 },
  vendor: { skin: '#F4C7A2', shirt: P.white, pants: P.navy, shoes: P.dark, hair: '#6B3F2A', hairStyle: 'cap', cap: P.pink, accessory: 'apron', accent: P.pink, scale: 1 },
  baller: { skin: '#B97E58', shirt: P.lavender, pants: P.lavender, shoes: P.white, hair: '#1E1612', hairStyle: 'short', accessory: 'headband', accent: P.white, number: '23', scale: 0.95 },
  // Recurring story characters.
  best_friend: { skin: '#E9B48A', shirt: '#2FBF71', pants: '#34437A', shoes: P.white, hair: '#5A3A22', hairStyle: 'cap', cap: '#3D7BFF', accessory: 'backpack', accent: '#FFD145', scale: 0.82 },
  girl_purple: { skin: '#F1C09A', shirt: '#8B4DF0', pants: '#45337E', shoes: P.white, hair: '#3B2418', hairStyle: 'long', bow: '#E2C6FF', accent: '#E2C6FF', scale: 0.8 },
  kid_mint: { skin: '#D9A27A', shirt: P.mint, pants: '#4B5470', shoes: P.white, hair: '#2B1B12', hairStyle: 'short', accessory: 'backpack', accent: P.sky, scale: 0.8 },
  adult_butter: { skin: '#F3C9A8', shirt: P.butter, pants: '#3E4766', shoes: P.dark, hair: '#7A4B2E', hairStyle: 'bun', scale: 1 },
});

export const NPC_POSES = Object.freeze(['idle', 'walk', 'run', 'reach', 'jump_shot', 'jump_pass', 'wave', 'surprised', 'talk', 'walk_wave', 'phone_show', 'phone_look', 'point']);

export function createNPC(kit, lookOrName = 'adult_jogger', overrides = {}) {
  const look = { ...(typeof lookOrName === 'string' ? NPC_LOOKS[lookOrName] : lookOrName), ...overrides };
  if (!look.skin) throw new Error(`Unknown NPC look ${lookOrName}`);
  const root = new THREE.Group();
  root.name = 'npc';
  const body = new THREE.Group(); // scaled figure
  root.add(body);

  const LEG = 2.0;
  const hips = new THREE.Group();
  hips.position.y = LEG;
  body.add(hips);

  const torso = new THREE.Group();
  hips.add(torso);
  kit.at(kit.box(1.9, 2.0, 1.0, look.shirt, { r: 0.12 }), 0, 1.0, 0, torso);
  if (look.number) {
    const tex = signTexture({ width: 256, height: 256, bg: look.shirt, radius: 0, lines: [{ text: look.number, size: 150, color: P.white }] });
    const face = kit.mesh(kit.geo('plane|1.2|1.2', () => new THREE.PlaneGeometry(1.2, 1.2)), kit.mat('#FFFFFF', { map: tex, roughness: 0.7 }), { cast: false });
    face.position.set(0, 1.05, 0.51);
    torso.add(face);
  }
  if (look.accessory === 'backpack') {
    kit.at(kit.box(1.5, 1.6, 0.7, look.accent, { r: 0.2 }), 0, 1.05, -0.8, torso);
    kit.at(kit.box(1.1, 0.6, 0.25, P.white, { r: 0.1 }), 0, 0.65, -1.2, torso);
    for (const x of [-0.55, 0.55]) kit.at(kit.box(0.18, 1.7, 0.08, look.accent, { r: 0.04 }), x, 1.15, 0.52, torso);
  }
  if (look.accessory === 'apron') {
    kit.at(kit.box(1.7, 2.2, 0.08, look.accent, { r: 0.04 }), 0, 0.5, 0.53, torso);
    kit.at(kit.box(0.9, 0.5, 0.05, P.white, { r: 0.04 }), 0, 0.3, 0.58, torso);
  }

  const neck = new THREE.Group();
  neck.position.y = 2.0;
  torso.add(neck);
  const head = new THREE.Group();
  neck.add(head);
  kit.at(kit.box(1.25, 1.2, 1.15, look.skin, { r: 0.18 }), 0, 0.62, 0, head);
  const faceMaterials = new Map();
  const faceMaterial = (mood) => {
    if (!faceMaterials.has(mood)) faceMaterials.set(mood, kit.mat('#FFFFFF', { map: npcFaceTexture(mood, look.skin), roughness: 0.75 }));
    return faceMaterials.get(mood);
  };
  const face = kit.mesh(kit.geo('plane|1.02|1.0', () => new THREE.PlaneGeometry(1.02, 1.0)), faceMaterial(look.mood ?? 'neutral'), { cast: false });
  face.position.set(0, 0.6, 0.58);
  head.add(face);
  if (look.hairStyle !== 'none') {
    kit.at(kit.box(1.33, 0.42, 1.23, look.hair, { r: 0.16 }), 0, 1.15, -0.02, head);
    kit.at(kit.box(1.33, 0.9, 0.3, look.hair, { r: 0.12 }), 0, 0.85, -0.5, head);
    kit.at(kit.box(1.1, 0.2, 0.22, look.hair, { r: 0.08 }), -0.1, 1.0, 0.52, head);
  }
  if (look.hairStyle === 'bun') kit.at(kit.ball(0.36, look.hair), 0, 1.5, -0.25, head);
  if (look.hairStyle === 'cap') {
    kit.at(kit.box(1.38, 0.45, 1.28, look.cap, { r: 0.18 }), 0, 1.3, 0, head);
    kit.at(kit.box(1.2, 0.1, 0.7, look.cap, { r: 0.04 }), 0, 1.12, 0.8, head);
  }
  if (look.hairStyle === 'long') {
    // Shoulder-length hair: long back panel, side locks framing the face, a bow.
    kit.at(kit.box(1.4, 1.75, 0.34, look.hair, { r: 0.14 }), 0, 0.42, -0.5, head);
    for (const s of [-1, 1]) kit.at(kit.box(0.24, 1.25, 0.62, look.hair, { r: 0.1 }), s * 0.69, 0.52, -0.08, head);
    kit.at(kit.box(1.3, 0.26, 0.24, look.hair, { r: 0.1 }), 0.08, 1.02, 0.54, head);
    if (look.bow) {
      const bow = new THREE.Group();
      for (const s of [-1, 1]) kit.at(kit.box(0.36, 0.3, 0.12, look.bow, { r: 0.1 }), s * 0.2, 0, 0, bow).rotation.z = s * 0.35;
      kit.at(kit.box(0.14, 0.16, 0.16, look.bow, { r: 0.05 }), 0, 0, 0.02, bow);
      bow.position.set(0.42, 1.32, 0.12);
      bow.rotation.z = -0.25;
      head.add(bow);
    }
  }
  if (look.accessory === 'headband') kit.at(kit.box(1.32, 0.22, 1.22, look.accent, { r: 0.08 }), 0, 1.0, 0, head);

  function limb(x, y, w, h, d, top, bottom, bottomH, parent) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    kit.at(kit.box(w, h - bottomH, d, top, { r: 0.12 }), 0, -(h - bottomH) / 2, 0, pivot);
    kit.at(kit.box(w * 1.02, bottomH, d * 1.02, bottom, { r: 0.12 }), 0, -h + bottomH / 2, 0, pivot);
    parent.add(pivot);
    return pivot;
  }
  const arms = [-1, 1].map((s) => limb(s * 1.42, 1.95, 0.9, 2.0, 0.92, look.shirt, look.skin, 0.55, torso));
  const legs = [-1, 1].map((s) => limb(s * 0.48, 0, 0.92, LEG, 0.98, look.pants, look.shoes, 0.42, hips));

  const scale = look.scale ?? 1;
  body.scale.setScalar(scale);
  let mood = look.mood ?? 'neutral';

  function setMood(m) {
    if (m === mood) return;
    mood = m;
    face.material = faceMaterial(m);
  }

  // A pose is a plain joint-angle state so two poses can be blended.
  const zero = () => [0, 0, 0];
  function blankState() {
    return { lift: 0, hipsY: LEG, hips: zero(), torso: zero(), head: zero(), arms: [[0, 0, -0.08], [0, 0, 0.08]], legs: [zero(), zero()] };
  }

  /** Joint state for a named pose at time t (pure). */
  function poseState(name, t = 0, params = {}) {
    const st = blankState();
    const breath = Math.sin(t * 1.9 + (params.phase ?? 0));
    st.torso[0] = 0.02 * breath;
    const walkCycle = (run) => {
      const p = t * (run ? 11 : 7.2) + (params.phase ?? 0);
      const a = run ? 0.85 : 0.5;
      st.legs[0][0] = a * Math.sin(p);
      st.legs[1][0] = -a * Math.sin(p);
      st.arms[0][0] = -a * 0.9 * Math.sin(p);
      st.arms[1][0] = a * 0.9 * Math.sin(p);
      st.hipsY = LEG + (run ? 0.16 : 0.08) * Math.abs(Math.cos(p));
      st.torso[0] = run ? 0.18 : 0.05;
      st.torso[1] = 0.08 * Math.sin(p);
      st.head[1] = -0.06 * Math.sin(p);
    };
    if (name === 'walk' || name === 'run') {
      walkCycle(name === 'run');
    } else if (name === 'walk_wave') {
      walkCycle(false);
      st.arms[1] = [-0.25, 0, 2.55 + 0.32 * Math.sin(t * 10)];
      st.head[2] = 0.08;
    } else if (name === 'reach') {
      st.torso[0] = 0.2;
      st.arms[0] = [-1.55, 0, 0.12];
      st.arms[1] = [-1.9, 0, -0.1];
      st.head[0] = -0.25;
      st.legs[0][0] = -0.25;
      st.legs[1][0] = 0.2;
    } else if (name === 'jump_shot') {
      st.lift = params.height ?? 2.2;
      st.torso[0] = -0.12;
      st.arms[1] = [-2.85, 0, -0.12];
      st.arms[0] = [-2.35, 0, 0.35];
      st.legs[0][0] = -0.55;
      st.legs[1][0] = 0.35;
      st.head[0] = -0.32;
    } else if (name === 'jump_pass') {
      // Mid-air pass: both arms pushed forward and slightly down, legs tucked.
      st.lift = params.height ?? 0.7;
      st.torso[0] = 0.16;
      st.arms[0] = [-1.25, 0, -0.18];
      st.arms[1] = [-1.2, 0, 0.18];
      st.legs[0][0] = -0.75;
      st.legs[1][0] = 0.45;
      st.head[0] = 0.05;
    } else if (name === 'surprised') {
      st.arms[0] = [-0.4, 0, -0.7];
      st.arms[1] = [-0.4, 0, 0.7];
      st.torso[0] = -0.1;
      st.head[0] = -0.1;
    } else if (name === 'wave') {
      st.arms[1] = [-0.2, 0, 2.6 + 0.3 * Math.sin(t * 9)];
      st.head[2] = 0.06;
    } else if (name === 'talk') {
      st.arms[1] = [-0.55 + 0.18 * Math.sin(t * 4.6), 0, 0.2 + 0.08 * Math.sin(t * 3.1)];
      st.arms[0] = [-0.15 + 0.08 * Math.sin(t * 3.7 + 1), 0, -0.12];
      st.head[0] = 0.05 * Math.sin(t * 6.2);
      st.head[2] = 0.05 * Math.sin(t * 2.3);
      st.torso[1] = 0.05 * Math.sin(t * 2.1);
    } else if (name === 'phone_show') {
      // Left hand holds a phone up at arm's length, screen facing forward.
      st.arms[0] = [-1.42, 0, 0.18];
      st.arms[1] = [-0.12, 0, 0.1];
      st.torso[0] = 0.04;
      st.head[0] = 0.06;
    } else if (name === 'phone_look') {
      st.arms[0] = [-1.05, 0, 0.42];
      st.arms[1] = [-0.75, 0, -0.32];
      st.head[0] = 0.32;
    } else if (name === 'point') {
      st.arms[1] = [-1.5, 0, -0.05];
      st.torso[1] = -0.08;
    }
    if (params.lean) st.torso[0] += params.lean;
    if (params.headYaw) st.head[1] += params.headYaw;
    if (params.headPitch) st.head[0] += params.headPitch;
    return st;
  }

  function apply(st) {
    root.position.y = (root.userData.baseY ?? root.position.y) + st.lift;
    hips.position.y = st.hipsY;
    hips.rotation.set(...st.hips);
    torso.rotation.set(...st.torso);
    head.rotation.set(...st.head);
    arms.forEach((a, i) => a.rotation.set(...st.arms[i]));
    legs.forEach((l, i) => l.rotation.set(...st.legs[i]));
  }

  const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  function blendStates(a, b, k) {
    return {
      lift: a.lift + (b.lift - a.lift) * k,
      hipsY: a.hipsY + (b.hipsY - a.hipsY) * k,
      hips: mix3(a.hips, b.hips, k),
      torso: mix3(a.torso, b.torso, k),
      head: mix3(a.head, b.head, k),
      arms: [mix3(a.arms[0], b.arms[0], k), mix3(a.arms[1], b.arms[1], k)],
      legs: [mix3(a.legs[0], b.legs[0], k), mix3(a.legs[1], b.legs[1], k)],
    };
  }

  /**
   * Pose the figure. name: one of NPC_POSES.
   * params: { phase, height (jump), lean, headYaw, headPitch, mood }
   */
  function pose(name, t = 0, params = {}) {
    apply(poseState(name, t, params));
    if (params.mood) setMood(params.mood);
  }

  /** Blend pose a -> b by k (0..1) at time t (pose a may use its own time tA). */
  function poseBlend(a, b, k, t = 0, params = {}, tA = t) {
    if (k >= 1 || (a === b && tA === t)) return pose(b, t, params);
    if (k <= 0) return pose(a, tA, params);
    apply(blendStates(poseState(a, tA, params), poseState(b, t, params), k));
    if (params.mood) setMood(params.mood);
  }

  /** World-space position of a hand ('L' | 'R'). */
  function handPosition(side, target = new THREE.Vector3()) {
    root.updateMatrixWorld(true);
    return arms[side === 'L' ? 0 : 1].localToWorld(target.set(0, -1.9, 0));
  }

  /** The arm pivot a held prop is parented to; the hand centre is at (0, -1.72, 0). */
  function hand(side) {
    return arms[side === 'L' ? 0 : 1];
  }

  pose('idle', 0);
  return { group: root, pose, poseBlend, setMood, handPosition, hand, look, scale };
}
