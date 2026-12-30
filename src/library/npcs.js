/**
 * npcs.js - blocky Roblox-style background characters.
 *
 * createNPC(kit, look) builds a jointed figure (hips, torso, head, arms, legs)
 * facing +Z with feet at y = 0, and returns { group, pose(name, t, params) }.
 * Poses are pure functions of time, so the episode stage can freeze an NPC by
 * simply passing the frozen world time.
 *
 * look: { skin, shirt, pants, shoes, hair, hairStyle: short|bun|cap|none,
 *         cap, accessory: backpack|apron|none, accent, mood, number, scale }
 * moods: neutral | happy | surprised | focused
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
});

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
  const faceMaterial = (mood) => kit.mat('#FFFFFF', { map: npcFaceTexture(mood, look.skin), roughness: 0.75 });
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

  body.scale.setScalar(look.scale ?? 1);
  let mood = look.mood ?? 'neutral';

  function setMood(m) {
    if (m === mood) return;
    mood = m;
    face.material = faceMaterial(m);
  }

  /**
   * Pose the figure. name: idle | walk | run | reach | jump_shot | jump_pass | wave | surprised.
   * params: { phase, height (jump), lean, mood }
   */
  function pose(name, t = 0, params = {}) {
    const breath = Math.sin(t * 1.9 + (params.phase ?? 0));
    hips.position.y = LEG;
    hips.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    root.position.y = root.userData.baseY ?? root.position.y;
    for (const a of arms) a.rotation.set(0, 0, 0);
    for (const l of legs) l.rotation.set(0, 0, 0);
    arms[0].rotation.z = -0.08;
    arms[1].rotation.z = 0.08;
    torso.rotation.x = 0.02 * breath;
    if (name === 'walk' || name === 'run') {
      const run = name === 'run';
      const p = t * (run ? 11 : 7.2) + (params.phase ?? 0);
      const a = run ? 0.85 : 0.5;
      legs[0].rotation.x = a * Math.sin(p);
      legs[1].rotation.x = -a * Math.sin(p);
      arms[0].rotation.x = -a * 0.9 * Math.sin(p);
      arms[1].rotation.x = a * 0.9 * Math.sin(p);
      hips.position.y = LEG + (run ? 0.16 : 0.08) * Math.abs(Math.cos(p));
      torso.rotation.x = run ? 0.18 : 0.05;
      torso.rotation.y = 0.08 * Math.sin(p);
      head.rotation.y = -0.06 * Math.sin(p);
    } else if (name === 'reach') {
      torso.rotation.x = 0.2;
      arms[0].rotation.set(-1.55, 0, 0.12);
      arms[1].rotation.set(-1.9, 0, -0.1);
      head.rotation.x = -0.25;
      legs[0].rotation.x = -0.25;
      legs[1].rotation.x = 0.2;
    } else if (name === 'jump_shot') {
      const h = params.height ?? 2.2;
      root.position.y = (root.userData.baseY ?? 0) + h;
      torso.rotation.x = -0.12;
      arms[1].rotation.set(-2.85, 0, -0.12);
      arms[0].rotation.set(-2.35, 0, 0.35);
      legs[0].rotation.x = -0.55;
      legs[1].rotation.x = 0.35;
      head.rotation.x = -0.32;
    } else if (name === 'jump_pass') {
      // Mid-air pass: both arms pushed forward and slightly down, legs tucked.
      root.position.y = (root.userData.baseY ?? 0) + (params.height ?? 0.7);
      torso.rotation.x = 0.16;
      arms[0].rotation.set(-1.25, 0, -0.18);
      arms[1].rotation.set(-1.2, 0, 0.18);
      legs[0].rotation.x = -0.75;
      legs[1].rotation.x = 0.45;
      head.rotation.x = 0.05;
    } else if (name === 'surprised') {
      arms[0].rotation.set(-0.4, 0, -0.7);
      arms[1].rotation.set(-0.4, 0, 0.7);
      torso.rotation.x = -0.1;
      head.rotation.x = -0.1;
    } else if (name === 'wave') {
      arms[1].rotation.set(0, 0, 2.6 + 0.3 * Math.sin(t * 9));
    }
    if (params.lean) torso.rotation.x += params.lean;
    if (params.headYaw) head.rotation.y += params.headYaw;
    if (params.mood) setMood(params.mood);
  }

  /** World-space position of a hand ('L' | 'R'). */
  function handPosition(side, target = new THREE.Vector3()) {
    root.updateMatrixWorld(true);
    return arms[side === 'L' ? 0 : 1].localToWorld(target.set(0, -1.9, 0));
  }

  pose('idle', 0);
  return { group: root, pose, setMood, handPosition, look };
}
