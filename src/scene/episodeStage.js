/**
 * episodeStage.js - data-driven stage for version-2 episodes.
 *
 * The episode JSON (episodes/<ep>/storyboard.json with "version": 2) owns the
 * story: which locations exist, who and what is in them (cast), how each
 * shot's camera moves, how Tick acts, and global events such as a time freeze.
 * This module only interprets that data; nothing here is episode-specific.
 *
 * Every frame is a pure function of absolute time t:
 *   world clock    = t, or the freeze time once a timeFreeze event fired
 *   cast & props   evaluated on the world clock (so they freeze), unless
 *                  clock: "real" or they are attached to Tick
 *   Tick           always on real time (he can still move)
 *   camera         keyframes in absolute time, optionally relative to Tick
 */
import * as THREE from 'three';
import { createKit, PALETTE } from '../library/materials.js';
import { createLighting } from '../library/lighting.js';
import { createScreenPulse, createSparkle, timeFreezeState } from '../library/effects.js';
import * as PROPS from '../library/props.js';
import { createNPC } from '../library/npcs.js';
import { buildLocation } from '../locations/index.js';
import { TICK_EXPRESSIONS, blendExpression } from '../character/TickAsset.js';

const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// Keyframe tracks
// ---------------------------------------------------------------------------

export const EASES = {
  linear: (u) => u,
  inOut: (u) => u * u * (3 - 2 * u),
  in: (u) => u * u * u,
  out: (u) => 1 - (1 - u) ** 3,
  hold: () => 0,
};

function ease(name) {
  return EASES[name ?? 'inOut'] ?? EASES.inOut;
}

/** Keys that define `field`, in time order. */
function keysWith(keys, field) {
  return keys.filter((k) => k[field] !== undefined);
}

/** Interpolated number at time t; holds the first/last value outside the keys. */
export function numberAt(keys, field, t, fallback) {
  const ks = keysWith(keys, field);
  if (!ks.length) return fallback;
  if (t <= ks[0].t) return ks[0][field];
  for (let i = 1; i < ks.length; i += 1) {
    if (t < ks[i].t) {
      const a = ks[i - 1];
      const b = ks[i];
      const u = ease(b.ease)((t - a.t) / Math.max(1e-6, b.t - a.t));
      return a[field] + (b[field] - a[field]) * u;
    }
  }
  return ks[ks.length - 1][field];
}

/** Last value of a string field at or before t. */
export function stringAt(keys, field, t, fallback) {
  let value = fallback;
  let time = -Infinity;
  for (const k of keysWith(keys, field)) {
    if (k.t <= t + 1e-9) {
      value = k[field];
      time = k.t;
    }
  }
  return { value, time };
}

const lerp = (a, b, u) => a + (b - a) * u;
const lerp3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];

function resolveColor(v) {
  return typeof v === 'string' && PALETTE[v] ? PALETTE[v] : v;
}

function resolveOptions(options = {}) {
  const out = {};
  for (const [k, v] of Object.entries(options)) out[k] = resolveColor(v);
  return out;
}

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

function keyPosition(k) {
  if (k.orbit) {
    const { center, radius, angle, height } = k.orbit;
    return [center[0] + Math.sin(angle * DEG) * radius, center[1] + height, center[2] + Math.cos(angle * DEG) * radius];
  }
  return k.position;
}

/** Camera pose for a shot camera spec at time t. */
export function cameraAt(spec, t) {
  const keys = spec.keys;
  let a = keys[0];
  let b = keys[0];
  let u = 0;
  if (t > keys[0].t) {
    b = keys[keys.length - 1];
    a = b;
    for (let i = 1; i < keys.length; i += 1) {
      if (t < keys[i].t) {
        a = keys[i - 1];
        b = keys[i];
        u = ease(b.ease ?? spec.ease)((t - a.t) / Math.max(1e-6, b.t - a.t));
        break;
      }
    }
  }
  let position;
  if (a.orbit && b.orbit) {
    position = keyPosition({
      orbit: {
        center: lerp3(a.orbit.center, b.orbit.center, u),
        radius: lerp(a.orbit.radius, b.orbit.radius, u),
        angle: lerp(a.orbit.angle, b.orbit.angle, u),
        height: lerp(a.orbit.height, b.orbit.height, u),
      },
    });
  } else {
    position = lerp3(keyPosition(a), keyPosition(b), u);
  }
  return {
    position,
    target: lerp3(a.target, b.target, u),
    fov: lerp(a.fov ?? 40, b.fov ?? 40, u),
    roll: lerp(a.roll ?? 0, b.roll ?? 0, u),
  };
}

// ---------------------------------------------------------------------------
// Cast
// ---------------------------------------------------------------------------

const PROP_BUILDERS = {
  schoolBus: PROPS.schoolBus,
  scoop: PROPS.scoop,
  cone: PROPS.cone,
  basketball: PROPS.basketball,
  bird: PROPS.bird,
  sprinkles: PROPS.sprinkles,
  tree: PROPS.tree,
  bush: PROPS.bush,
  bench: PROPS.bench,
  planter: PROPS.planter,
  hydrant: PROPS.hydrant,
  mailbox: PROPS.mailbox,
  lampPost: PROPS.lampPost,
  streetSign: PROPS.streetSign,
};

function buildEntity(kit, def) {
  let object;
  let npc = null;
  if (def.npc) {
    npc = createNPC(kit, def.npc, resolveOptions(def.look));
    object = npc.group;
  } else if (def.prop) {
    const builder = PROP_BUILDERS[def.prop];
    if (!builder) throw new Error(`Unknown prop "${def.prop}" for cast member ${def.id}`);
    object = builder(kit, resolveOptions(def.options));
  } else {
    throw new Error(`Cast member ${def.id} needs "prop" or "npc"`);
  }
  object.name = def.id;
  const base = new THREE.Vector3(...(def.position ?? [0, 0, 0]));
  const heading = (def.heading ?? 0) * DEG;
  if (def.rotation) object.rotation.set(def.rotation[0] * DEG, def.rotation[1] * DEG, def.rotation[2] * DEG);
  else object.rotation.y = heading;
  if (def.scale) object.scale.setScalar(def.scale);
  object.position.copy(base);
  object.userData.baseY = base.y;
  const shadow = def.groundShadow ? PROPS.contactShadow(kit, def.groundShadow, def.groundShadowStrength ?? 0.42) : null;
  return { def, object, npc, base, heading, shadow, materials: collectMaterials(object) };
}

function collectMaterials(object) {
  const set = new Set();
  object.traverse((o) => { if (o.isMesh) set.add(o.material); });
  return [...set];
}

// ---------------------------------------------------------------------------
// Stage
// ---------------------------------------------------------------------------

/**
 * @param {object} episode  Parsed version-2 storyboard.
 * @param {{ tick, width, height, renderer }} options  tick = GLB controller.
 * @returns {{ scene, camera, renderFrame(frame), info }}
 */
export function createEpisodeStage(episode, { tick, width, height, renderer }) {
  const fps = episode.fps ?? 30;
  const kit = createKit();
  const scene = new THREE.Scene();
  const lighting = createLighting(scene, episode.lighting ?? 'sunny_morning');
  renderer.toneMappingExposure = lighting.exposure;
  // PCF honours shadow.radius (PCFSoft ignores it): softer edges at the same cost.
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 900);
  scene.add(camera);
  const pulse = createScreenPulse(camera, episode.events?.find((e) => e.type === 'timeFreeze')?.pulse);
  const freezeEvent = episode.events?.find((e) => e.type === 'timeFreeze') ?? null;

  // Locations and their cast, built once.
  const locations = {};
  const castById = {};
  const usedLocations = [...new Set(episode.shots.map((s) => s.location))];
  for (const name of usedLocations) {
    const loc = buildLocation(name, kit);
    loc.group.visible = false;
    scene.add(loc.group);
    const cast = (episode.locations?.[name]?.cast ?? []).map((def) => buildEntity(kit, def));
    for (const e of cast) {
      loc.group.add(e.object);
      if (e.shadow) loc.group.add(e.shadow);
      castById[e.def.id] = e;
    }
    locations[name] = { ...loc, cast };
  }

  // Tick + his contact shadow.
  scene.add(tick.group);
  const tickShadow = PROPS.contactShadow(kit, 1.5, 0.5);
  scene.add(tickShadow);

  const sparkles = {};
  for (const shot of episode.shots) {
    for (const fx of shot.effects ?? []) {
      if (fx.type === 'sparkle' && !sparkles[fx.id]) {
        sparkles[fx.id] = createSparkle();
        scene.add(sparkles[fx.id].object);
      }
    }
  }

  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const frozenTint = new THREE.Color('#BFDDEB');
  const white = new THREE.Color('#FFFFFF');

  function shotAt(t) {
    for (const s of episode.shots) if (t >= s.startTime && t < s.endTime) return s;
    return episode.shots[episode.shots.length - 1];
  }

  /** Tick's state for a shot at time t (pure). */
  function tickStateAt(shot, t) {
    const def = shot.tick;
    if (!def || def.visible === false) return null;
    const keys = def.keys ?? [];
    const actionAt = (time) => stringAt(keys, 'action', time, shot.tickAction).value;
    const amountAt = (time) => numberAt(keys, 'moveAmount', time, 1);
    // Planted-foot travel integrated from the start of the shot.
    let distance = 0;
    const t0 = shot.startTime;
    const steps = Math.ceil((t - t0) * 240);
    const h = steps > 0 ? (t - t0) / steps : 0;
    for (let i = 0; i < steps; i += 1) {
      const tm = t0 + (i + 0.5) * h;
      distance += tick.groundSpeed(tm, { action: actionAt(tm), moveAmount: amountAt(tm) }) * h;
    }
    const heading = (def.heading ?? 0) * DEG;
    const p = def.position ?? [0, 0, 0];
    const position = [p[0] + Math.sin(heading) * distance, p[1] ?? 0, p[2] + Math.cos(heading) * distance];

    const action = stringAt(keys, 'action', t, shot.tickAction);
    // Expression: blend from the previous expression key to the current one.
    const exKeys = keysWith(keys, 'expression').filter((k) => k.t <= t + 1e-9);
    const fallback = TICK_EXPRESSIONS[shot.tickEmotion];
    let expression = fallback;
    if (exKeys.length) {
      const cur = exKeys[exKeys.length - 1];
      const prev = exKeys.length > 1 ? exKeys[exKeys.length - 2].expression : fallback;
      const w = Math.min(1, Math.max(0, (t - cur.t) / (cur.blend ?? 0.25)));
      expression = blendExpression(prev, cur.expression, EASES.inOut(w));
    }
    const lookX = (time) => numberAt(keys, 'lookX', time, 0);
    const lookY = (time) => numberAt(keys, 'lookY', time, 0);
    const poseWeight = numberAt(keys, 'poseWeight', t, 0);
    const pose = {};
    if (poseWeight > 0) {
      for (const ch of ['armRX', 'armRZ', 'armLX', 'armLZ', 'elbowR', 'elbowL']) {
        const chKeys = keys.filter((k) => k.pose && k.pose[ch] !== undefined).map((k) => ({ t: k.t, ease: k.ease, v: k.pose[ch] }));
        if (chKeys.length) pose[ch] = { v: numberAt(chKeys, 'v', t, 0), w: poseWeight };
      }
    }
    return {
      position,
      heading,
      options: {
        action: action.value,
        actionTime: Math.max(0, t - Math.max(action.time, shot.startTime)),
        moveAmount: amountAt(t),
        emotion: shot.tickEmotion,
        expression,
        lookX: lookX(t),
        lookY: lookY(t),
        headX: 0.85 * lookX(t - 0.12),
        headY: 0.6 * lookY(t - 0.1),
        headXLag: 0.85 * lookX(t - 0.3),
        glow: numberAt(keys, 'glow', t, 0),
        blinks: def.blinks,
        pose: {
          armRX: pose.armRX, armRZ: pose.armRZ, armLX: pose.armLX, armLZ: pose.armLZ,
          elbowR: pose.elbowR, elbowL: pose.elbowL,
        },
      },
    };
  }

  function updateEntity(e, t, worldTime, tickHand) {
    const { def, object, npc, base, heading } = e;
    const wt = def.clock === 'real' ? t : worldTime;
    const motion = def.motion ?? {};
    let distance = 0;
    if (motion.type === 'linear') {
      const v = motion.velocity;
      object.position.set(base.x + v[0] * wt, base.y + v[1] * wt, base.z + v[2] * wt);
      distance = Math.hypot(v[0], v[2]) * wt;
    } else if (motion.type === 'walk') {
      distance = (motion.speed ?? 1.5) * wt;
      object.position.set(base.x + Math.sin(heading) * distance, base.y, base.z + Math.cos(heading) * distance);
    }
    if (npc) {
      npc.pose(def.pose ?? (motion.type === 'walk' ? 'walk' : 'idle'), wt, {
        phase: def.phase ?? 0, height: def.jumpHeight, mood: def.mood, lean: def.lean, headYaw: (def.headYaw ?? 0) * DEG,
      });
    }
    if (object.userData.wheels) {
      for (const w of object.userData.wheels) w.rotation.z = -distance / object.userData.wheelRadius;
    }
    if (object.userData.flap) object.userData.flap(def.flap ?? Math.sin(wt * 14 + (def.phase ?? 0)));

    // Attachment to Tick's hand. The prop is frozen at the exact point the
    // hand reaches at the contact time, then follows the hand rigidly.
    let alive = 0;
    if (def.attach && tickHand) {
      const anchor = t >= def.attach.time ? tickHand.now : tickHand.contact;
      object.position.copy(object.parent.worldToLocal(anchor.clone()));
      if (t >= def.attach.time) {
        alive = Math.min(1, (t - def.attach.time) / 0.15);
        object.rotation.set(0, heading + (def.attach.spin ?? 0) * (t - def.attach.time), 0);
      }
    }
    if (def.aliveAfterAttach) {
      for (const m of e.materials) m.color.copy(white).lerp(frozenTint, e.frozenGrade * (1 - alive));
    }
    if (e.shadow) {
      e.shadow.position.set(object.position.x, (def.groundY ?? 0) + 0.02, object.position.z);
    }
  }

  let lastDebug = null;
  function renderFrame(frame) {
    const t = frame / fps;
    const shot = shotAt(t);
    const freeze = timeFreezeState(t, freezeEvent);
    kit.setFreeze(freeze.grade);
    lighting.setFreeze(freeze.grade);

    for (const [name, loc] of Object.entries(locations)) loc.group.visible = name === shot.location;
    const loc = locations[shot.location];
    loc.update(freeze.worldTime);

    // Tick.
    const state = tickStateAt(shot, t);
    tick.group.visible = !!state;
    tickShadow.visible = !!state;
    let tickHand = null;
    const grab = loc.cast.find((e) => e.def.attach);
    let contact = null;
    if (state && grab) {
      // Pose Tick at the contact moment to find where the prop must hang.
      const at = tickStateAt(shot, grab.def.attach.time);
      tick.group.position.set(...at.position);
      tick.group.rotation.y = at.heading;
      tick.sample(grab.def.attach.time, at.options);
      contact = tick.handPoint(shot.tick.hand ?? 'R', grab.def.attach.reach ?? 0.5, new THREE.Vector3());
    }
    if (state) {
      tick.group.position.set(...state.position);
      tick.group.rotation.y = state.heading;
      tick.sample(t, state.options);
      tickShadow.position.set(state.position[0], state.position[1] + 0.02, state.position[2]);
      tickHand = {
        heading: state.heading,
        contact,
        now: grab ? tick.handPoint(shot.tick.hand ?? 'R', grab.def.attach.reach ?? 0.5, new THREE.Vector3()) : null,
      };
    }

    for (const e of loc.cast) {
      e.frozenGrade = freeze.grade;
      updateEntity(e, t, freeze.worldTime, tickHand);
    }
    // NPCs whose hand must sit next to another cast member (e.g. a frozen
    // player releasing a ball): shift the whole figure to meet it.
    for (const e of loc.cast) {
      const r = e.def.reachTo;
      if (!r || !e.npc || !castById[r.target]) continue;
      const goal = castById[r.target].object.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(...(r.offset ?? [0, 0, 0])));
      const hand = e.npc.handPosition(r.hand ?? 'R', new THREE.Vector3());
      e.object.position.add(goal.sub(hand));
      if (e.shadow) e.shadow.position.set(e.object.position.x, (e.def.groundY ?? 0) + 0.02, e.object.position.z);
      e.object.updateMatrixWorld(true);
    }

    // Camera.
    const pose = cameraAt(shot.camera, t);
    const anchor = shot.camera.relativeTo === 'tick' && state ? state.position : [0, 0, 0];
    const shake = shot.camera.shake ?? 0;
    camera.fov = pose.fov;
    camera.position.set(
      pose.position[0] + anchor[0] + shake * (Math.sin(t * 1.3) + 0.4 * Math.sin(t * 3.1 + 1)),
      pose.position[1] + anchor[1] + shake * 0.7 * Math.sin(t * 1.7 + 0.5),
      pose.position[2] + anchor[2],
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(pose.target[0] + anchor[0], pose.target[1] + anchor[1], pose.target[2] + anchor[2]);
    if (pose.roll) camera.rotateZ(pose.roll * DEG);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // Shadows follow the shot.
    const focus = shot.shadowFocus ?? (state ? [state.position[0], 0, state.position[2]] : loc.focus);
    lighting.focus(focus, shot.shadowRadius ?? loc.shadowRadius);

    // Effects: the freeze pulse only plays inside the shot where it fires.
    if (freezeEvent && shot.startTime <= freezeEvent.time && freezeEvent.time < shot.endTime) {
      let center = [0, 0.1];
      if (state) {
        tmp.set(state.position[0], state.position[1] + 2.6, state.position[2]).project(camera);
        center = [tmp.x, tmp.y];
      }
      pulse.set(freeze.age, center, width / height);
    } else {
      pulse.set(-1);
    }
    for (const s of Object.values(sparkles)) s.set(0);
    for (const fx of shot.effects ?? []) {
      if (fx.type !== 'sparkle') continue;
      const age = t - fx.time;
      const dur = fx.duration ?? 0.4;
      const s = sparkles[fx.id];
      if (age < 0 || age > dur) continue;
      const target = castById[fx.target];
      if (target) target.object.getWorldPosition(s.object.position);
      const k = Math.sin((age / dur) * Math.PI);
      s.set(k, (fx.size ?? 2) * (0.6 + 0.4 * k));
    }

    renderer.render(scene, camera);
    lastDebug = { t, shot: shot.location, tick: state ? tick.debug?.() : null };
    if (grab && tickHand) {
      const r = (v) => v.toArray().map((x) => +x.toFixed(2));
      lastDebug.grab = { ball: r(grab.object.position), contact: r(tickHand.contact) };
    }
    return shot;
  }

  const duration = episode.duration ?? episode.shots[episode.shots.length - 1].endTime;
  return {
    scene,
    camera,
    renderFrame,
    debug: () => lastDebug,
    info: { fps, duration, frameCount: Math.round(duration * fps) },
  };
}
