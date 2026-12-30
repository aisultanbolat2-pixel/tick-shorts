/**
 * episodeStage.js - data-driven stage for version-2 episodes.
 *
 * The episode JSON (episodes/<ep>/storyboard.json with "version": 2) owns the
 * story: which locations exist, who and what is in them (cast), how each
 * shot's camera moves, how Tick acts, and global events such as a time freeze.
 * This module only interprets that data; nothing here is episode-specific.
 *
 * Every frame is a pure function of absolute time t:
 *   world clock    stops at timeFreeze events and runs again at timeResume
 *                  events (episode.startFrozen starts the episode frozen)
 *   cast & props   evaluated on the world clock (so they freeze), unless
 *                  clock: "real" or they are attached to Tick
 *   Tick rigs      on real time (a "freezeAt" actor keeps his body still
 *                  from then on; only his eyes stay live)
 *   camera         keyframes in absolute time, optionally relative to an actor
 *
 * Two ways to put Tick on screen:
 *   shot.tick         per-shot performance (ep_02 style)
 *   episode.actors    episode-level performances on a rig ("tick", "twin", ...)
 *                     that every shot in the same location sees, so the same
 *                     action can be covered from several cameras.
 */
import * as THREE from 'three';
import { createKit, PALETTE } from '../library/materials.js';
import { createLighting } from '../library/lighting.js';
import { createScreenPulse, createSparkle, createRecordingLook } from '../library/effects.js';
import * as PROPS from '../library/props.js';
import { createNPC } from '../library/npcs.js';
import { buildLocation } from '../locations/index.js';
import { TICK_EXPRESSIONS, blendExpression } from '../character/TickAsset.js';

import {
  DEG, EASES, numberAt, stringAt, blendedString, keysWith, expandKeys, inWindows, makePath, pointOnPath,
  headingOnPath, lerpAngle, createWorldClock, cameraAt,
} from './tracks.js';

export { EASES, numberAt, stringAt, createWorldClock, cameraAt } from './tracks.js';

function resolveColor(v) {
  return typeof v === 'string' && PALETTE[v] ? PALETTE[v] : v;
}

function resolveOptions(options = {}) {
  const out = {};
  for (const [k, v] of Object.entries(options)) out[k] = resolveColor(v);
  return out;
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
  phone: PROPS.phone,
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
  const keys = expandKeys(def.keys ?? []);
  // Walks: "path" (one) or "paths" (several, by start time) at a constant speed.
  const walks = [...(def.paths ?? []), ...(def.path ? [def.path] : [])]
    .map((p) => ({ from: p.from ?? 0, speed: p.speed ?? 1.6, ...makePath(p.points) }))
    .sort((a, b) => a.from - b.from);
  return { def, object, npc, base, heading, shadow, keys, walks, materials: collectMaterials(object) };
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
 * @param {{ tick, rigs, width, height, renderer }} options  tick = GLB hero
 *        controller; rigs = { name: controller } for episode.actors (the hero
 *        is always available as rigs.tick).
 * @returns {{ scene, camera, renderFrame(frame), info }}
 */
export function createEpisodeStage(episode, { tick, rigs: extraRigs = {}, width, height, renderer }) {
  const fps = episode.fps ?? 30;
  const kit = createKit();
  const scene = new THREE.Scene();
  const lighting = createLighting(scene, episode.lighting ?? 'sunny_morning');
  renderer.toneMappingExposure = lighting.exposure;
  // PCF honours shadow.radius (PCFSoft ignores it): softer edges at the same cost.
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 900);
  scene.add(camera);
  const events = episode.events ?? [];
  const clock = createWorldClock(events, !!episode.startFrozen);
  const pulses = events.filter((e) => e.pulse !== false && (e.pulse || e.type === 'timeFreeze')).map((e) => ({ event: e, fx: createScreenPulse(camera, e.pulse) }));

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
  // Set props that can be "cheated" out of a shot when they block the view
  // (episode.clearOccluders): small static props, not ground, roads or buildings.
  const castObjects = new Set(Object.values(castById).map((e) => e.object));
  for (const loc of Object.values(locations)) {
    loc.props = [];
    loc.group.updateMatrixWorld(true);
    for (const child of loc.group.children) {
      if (castObjects.has(child) || child.name === 'contactShadow') continue;
      const box = new THREE.Box3().setFromObject(child);
      if (box.isEmpty()) continue;
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      if (sphere.radius > 7) continue;
      loc.props.push({ object: child, sphere });
    }
  }
  // Props held by an NPC ride on its arm pivot (the hand centre is (0,-1.72,0)).
  for (const e of Object.values(castById)) {
    const h = e.def.holdBy;
    if (!h) continue;
    const holder = castById[h.id];
    if (!holder?.npc) throw new Error(`holdBy: ${e.def.id} needs an NPC "${h.id}"`);
    const arm = holder.npc.hand(h.hand ?? 'R');
    arm.add(e.object);
    const s = 1 / holder.npc.scale;
    e.object.scale.setScalar((e.def.scale ?? 1) * s);
    const o = h.offset ?? [0, -1.9, 0.3];
    e.object.position.set(o[0], o[1], o[2]);
    const r = h.rotation ?? [90, 0, 0];
    e.object.rotation.set(r[0] * DEG, r[1] * DEG, r[2] * DEG);
    e.held = true;
  }

  // Rigs (GLB Tick controllers) + their contact shadows.
  const rigs = { tick, ...extraRigs };
  const rigShadows = {};
  for (const [name, rig] of Object.entries(rigs)) {
    if (!rig) continue;
    scene.add(rig.group);
    rigShadows[name] = PROPS.contactShadow(kit, 1.5, 0.5);
    scene.add(rigShadows[name]);
  }
  const actors = (episode.actors ?? []).map((a) => {
    if (!rigs[a.rig ?? 'tick']) throw new Error(`Actor ${a.id}: unknown rig "${a.rig}"`);
    return {
      def: a,
      rig: rigs[a.rig ?? 'tick'],
      rigName: a.rig ?? 'tick',
      keys: expandKeys(a.keys ?? []),
      paths: (a.paths ?? []).map((p) => ({ from: p.from, ...makePath(p.points) })).sort((x, y) => x.from - y.from),
    };
  });
  const actorById = Object.fromEntries(actors.map((a) => [a.def.id, a]));

  const sparkles = {};
  for (const shot of episode.shots) {
    for (const fx of shot.effects ?? []) {
      if (fx.type === 'sparkle' && !sparkles[fx.id]) {
        sparkles[fx.id] = createSparkle();
        scene.add(sparkles[fx.id].object);
      }
    }
  }

  // Live screens: a shot can show another moment of the episode on a prop's
  // screen (e.g. a phone playing a recording), rendered into a texture.
  const needsFeed = episode.shots.some((s) => s.feed);
  const needsRecording = episode.shots.some((s) => s.look === 'recording');
  const feedW = 288;
  const feedH = 512;
  const feedTarget = needsFeed ? new THREE.WebGLRenderTarget(feedW, feedH, { type: THREE.HalfFloatType }) : null;
  const feedCamera = new THREE.PerspectiveCamera(40, feedW / feedH, 0.1, 900);
  const recordingMain = needsRecording ? createRecordingLook(renderer, width, height) : null;
  const recordingFeed = needsFeed ? createRecordingLook(renderer, feedW, feedH) : null;
  const feedPlain = needsFeed ? new THREE.WebGLRenderTarget(feedW, feedH, { type: THREE.HalfFloatType, samples: 4 }) : null;
  let feedTime = null;

  const tmp = new THREE.Vector3();
  const frozenTint = new THREE.Color('#BFDDEB');
  const white = new THREE.Color('#FFFFFF');

  function shotAt(t) {
    for (const s of episode.shots) if (t >= s.startTime && t < s.endTime) return s;
    return episode.shots[episode.shots.length - 1];
  }

  /** Shared channel evaluation for a Tick performance (pure). */
  function performanceOptions(keys, t, tb, fallbackAction, emotion, blinks) {
    const action = stringAt(keys, 'action', tb, fallbackAction);
    const exKeys = keysWith(keys, 'expression').filter((k) => k.t <= tb + 1e-9);
    const fallback = TICK_EXPRESSIONS[emotion] ?? TICK_EXPRESSIONS.neutral;
    let expression = fallback;
    if (exKeys.length) {
      const cur = exKeys[exKeys.length - 1];
      const prev = exKeys.length > 1 ? exKeys[exKeys.length - 2].expression : fallback;
      const w = Math.min(1, Math.max(0, (tb - cur.t) / (cur.blend ?? 0.25)));
      expression = blendExpression(prev, cur.expression, EASES.inOut(w));
    }
    // Eyes run on live time; the head follows the body clock.
    const lookX = numberAt(keys, 'lookX', t, 0);
    const lookY = numberAt(keys, 'lookY', t, 0);
    const poseWeight = numberAt(keys, 'poseWeight', tb, 0);
    const pose = {};
    if (poseWeight > 0) {
      for (const ch of ['armRX', 'armRZ', 'armLX', 'armLZ', 'elbowR', 'elbowL']) {
        const chKeys = keys.filter((k) => k.pose && k.pose[ch] !== undefined).map((k) => ({ t: k.t, ease: k.ease, v: k.pose[ch] }));
        if (chKeys.length) pose[ch] = { v: numberAt(chKeys, 'v', tb, 0), w: poseWeight };
      }
    }
    const ik = {};
    for (const side of ['L', 'R']) {
      const w = numberAt(keys, `ik${side}`, tb, 0);
      if (w > 0) {
        ik[side] = {
          w,
          target: stringAt(keys, `ik${side}Target`, tb, 'chest').value,
          from: stringAt(keys, `ik${side}From`, tb, undefined).value,
          press: numberAt(keys, `ik${side}Press`, tb, 1),
        };
      }
    }
    return {
      action: action.value,
      actionTime: Math.max(0, tb - Math.max(action.time, 0)),
      actionStart: action.time,
      moveAmount: numberAt(keys, 'moveAmount', tb, 1),
      emotion,
      expression,
      lookX,
      lookY,
      headX: 0.85 * numberAt(keys, 'lookX', tb - 0.12, 0) + numberAt(keys, 'headX', tb, 0),
      headY: 0.6 * numberAt(keys, 'lookY', tb - 0.1, 0) + numberAt(keys, 'headY', tb, 0),
      headXLag: 0.85 * numberAt(keys, 'lookX', tb - 0.3, 0) + numberAt(keys, 'headX', tb - 0.18, 0),
      glow: numberAt(keys, 'glow', tb, 0),
      sit: numberAt(keys, 'sit', tb, 0),
      pupilScale: numberAt(keys, 'pupilScale', t, 1),
      bodyTime: tb < t ? tb : undefined,
      blinks,
      pose: {
        armRX: pose.armRX, armRZ: pose.armRZ, armLX: pose.armLX, armLZ: pose.armLZ,
        elbowR: pose.elbowR, elbowL: pose.elbowL,
      },
      ik,
    };
  }

  /** Tick's state for a legacy per-shot performance at time t (pure). */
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
    const options = performanceOptions(keys, t, t, shot.tickAction, shot.tickEmotion, def.blinks);
    options.actionTime = Math.max(0, t - Math.max(options.actionStart, shot.startTime));
    delete options.actionStart;
    delete options.bodyTime;
    return { position, heading, options };
  }

  /** An episode-level actor's state at time t (pure), or null if not on set. */
  function actorStateAt(actor, t, location) {
    const def = actor.def;
    if ((def.location ?? location) !== location || !inWindows(def.visible, t)) return null;
    const keys = actor.keys;
    const tb = def.freezeAt !== undefined && t > def.freezeAt ? def.freezeAt : t;
    const blinks = def.blinks ?? (tb < t ? [] : undefined);
    const options = performanceOptions(keys, t, tb, 'idle', def.emotion ?? 'neutral', blinks);
    delete options.actionStart;
    if (def.seatHeight !== undefined) options.seatHeight = def.seatHeight;

    // Position: latest path that has started, unless a later position key wins.
    let heading = (def.heading ?? 0) * DEG;
    let position = def.position ?? [0, 0, 0];
    const path = [...actor.paths].reverse().find((p) => p.from <= tb + 1e-9);
    const posKeys = keysWith(keys, 'px');
    const lastPosKey = [...posKeys].reverse().find((k) => k.t <= tb + 1e-9);
    if (path && !(lastPosKey && lastPosKey.t > path.from)) {
      let d = 0;
      const steps = Math.ceil((tb - path.from) * 240);
      const h = steps > 0 ? (tb - path.from) / steps : 0;
      for (let i = 0; i < steps && d < path.length; i += 1) {
        const tm = path.from + (i + 0.5) * h;
        const fade = Math.min(1, Math.max(0, (path.length - d) / 0.5 + 0.08));
        d += actor.rig.groundSpeed(tm, {
          action: stringAt(keys, 'action', tm, 'idle').value, moveAmount: numberAt(keys, 'moveAmount', tm, 1) * fade,
        }) * h;
      }
      const remaining = path.length - d;
      options.moveAmount *= Math.min(1, Math.max(0, remaining / 0.5));
      const [x, z] = pointOnPath(path, d);
      position = [x, def.position?.[1] ?? 0, z];
      heading = headingOnPath(path, d);
    } else if (posKeys.length) {
      position = [numberAt(keys, 'px', tb, position[0]), numberAt(keys, 'py', tb, position[1] ?? 0), numberAt(keys, 'pz', tb, position[2])];
    }
    const hKeys = keysWith(keys, 'heading');
    if (hKeys.length && hKeys[0].t <= tb + 1e-9 && (!path || hKeys.some((k) => k.t >= path.from && k.t <= tb + 1e-9))) {
      heading = numberAt(keys, 'heading', tb, 0) * DEG;
    }
    return { position, heading, options };
  }

  function npcPoseAt(e, wt, t) {
    const { def, keys } = e;
    const kt = def.clock === 'real' ? t : wt;
    const pb = blendedString(keys, 'pose', kt, def.pose ?? 'idle', 0.3);
    const mood = stringAt(keys, 'mood', kt, def.mood ?? 'neutral').value;
    let moodNow = mood;
    if (mood === 'talk') moodNow = Math.floor(kt * 7.5) % 2 ? 'talk' : 'happy';
    for (const b of def.blinks ?? []) if (kt >= b && kt < b + 0.14) moodNow = 'blink';
    return {
      a: pb.a, b: pb.b, k: pb.k, mood: moodNow,
      headYaw: numberAt(keys, 'headYaw', kt, def.headYaw ?? 0) * DEG,
      headPitch: numberAt(keys, 'headPitch', kt, 0) * DEG,
      lean: numberAt(keys, 'lean', kt, def.lean ?? 0),
    };
  }

  function updateEntity(e, t, worldTime, tickHand) {
    const { def, object, npc, base, heading } = e;
    const wt = def.clock === 'real' ? t : worldTime;
    object.visible = inWindows(def.visible, t);
    if (e.shadow) e.shadow.visible = object.visible;
    if (!object.visible) return;
    if (e.held) {
      if (object.userData.setUI) object.userData.setUI(stringAt(e.keys, 'ui', wt, def.ui ?? 'none').value);
      return;
    }
    const motion = def.motion ?? {};
    let distance = 0;
    let walking = false;
    let yaw = heading;
    const walk = e.walks.length ? ([...e.walks].reverse().find((w) => w.from <= wt + 1e-9) ?? null) : null;
    if (walk) {
      distance = Math.min(walk.length, (wt - walk.from) * walk.speed);
      walking = distance < walk.length - 1e-6;
      const [x, z] = pointOnPath(walk, distance);
      object.position.set(x, base.y, z);
      yaw = headingOnPath(walk, distance, 0.4);
    } else if (e.walks.length) {
      const [x, z] = pointOnPath(e.walks[0], 0);
      object.position.set(x, base.y, z);
    } else if (motion.type === 'linear') {
      const v = motion.velocity;
      object.position.set(base.x + v[0] * wt, base.y + v[1] * wt, base.z + v[2] * wt);
      distance = Math.hypot(v[0], v[2]) * wt;
    } else if (motion.type === 'walk') {
      distance = (motion.speed ?? 1.5) * wt;
      object.position.set(base.x + Math.sin(heading) * distance, base.y, base.z + Math.cos(heading) * distance);
    } else if (keysWith(e.keys, 'px').length) {
      object.position.set(numberAt(e.keys, 'px', wt, base.x), numberAt(e.keys, 'py', wt, base.y), numberAt(e.keys, 'pz', wt, base.z));
    }
    // Heading keys win once one has passed since the current walk started.
    const hk = keysWith(e.keys, 'heading');
    const lastHk = [...hk].reverse().find((k) => k.t <= wt + 1e-9);
    if (lastHk && !walking && (!walk || lastHk.t >= walk.from)) yaw = numberAt(e.keys, 'heading', wt, 0) * DEG;
    if (!def.rotation) object.rotation.y = yaw;
    if (npc) {
      object.userData.baseY = base.y;
      if (e.walks.length) {
        // Walk cycle follows the distance covered; settle into the keyed pose on arrival.
        const cycle = (d) => d / (1.5 * npc.scale);
        const st = npcPoseAt(e, wt, t);
        const params = { phase: def.phase ?? 0, mood: st.mood, headYaw: st.headYaw, headPitch: st.headPitch, lean: st.lean };
        const calm = (n) => (n === 'walk' || n === 'walk_wave' ? 'idle' : n);
        if (walk && walking) {
          npc.pose(st.b === 'walk_wave' ? 'walk_wave' : 'walk', cycle(distance), params);
        } else {
          const arrive = walk ? walk.from + walk.length / walk.speed : -Infinity;
          const settle = walk ? EASES.inOut(Math.min(1, Math.max(0, (wt - arrive) / 0.3))) : 1;
          if (settle < 1) npc.poseBlend('walk', calm(st.b), settle, wt, params, cycle(walk.length));
          else npc.poseBlend(calm(st.a), calm(st.b), st.k, wt, params);
        }
      } else if (e.keys.length) {
        const st = npcPoseAt(e, wt, t);
        npc.poseBlend(st.a, st.b, st.k, wt, { phase: def.phase ?? 0, height: def.jumpHeight, mood: st.mood, lean: st.lean, headYaw: st.headYaw, headPitch: st.headPitch });
      } else {
        npc.pose(def.pose ?? (motion.type === 'walk' ? 'walk' : 'idle'), wt, {
          phase: def.phase ?? 0, height: def.jumpHeight, mood: def.mood, lean: def.lean, headYaw: (def.headYaw ?? 0) * DEG,
        });
      }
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

  /** Pose everything for time t (no rendering). Returns { shot, actorStates }. */
  function poseAt(t) {
    const shot = shotAt(t);
    const world = clock(t);
    kit.setFreeze(world.grade);
    lighting.setFreeze(world.grade);

    for (const [name, loc] of Object.entries(locations)) loc.group.visible = name === shot.location;
    const loc = locations[shot.location];
    loc.update(world.worldTime);

    for (const [name, rig] of Object.entries(rigs)) {
      if (!rig) continue;
      rig.group.visible = false;
      rigShadows[name].visible = false;
    }

    // Legacy per-shot Tick.
    const state = tickStateAt(shot, t);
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
      tick.setPalmStar?.(shot.tick.palmStar ?? null);
      tick.group.visible = true;
      rigShadows.tick.visible = true;
      tick.group.position.set(...state.position);
      tick.group.rotation.y = state.heading;
      tick.sample(t, state.options);
      rigShadows.tick.position.set(state.position[0], state.position[1] + 0.02, state.position[2]);
      tickHand = {
        heading: state.heading,
        contact,
        now: grab ? tick.handPoint(shot.tick.hand ?? 'R', grab.def.attach.reach ?? 0.5, new THREE.Vector3()) : null,
      };
    }

    // Episode-level actors in this location.
    const actorStates = {};
    for (const actor of actors) {
      const st = actorStateAt(actor, t, shot.location);
      if (!st) continue;
      if (actor.rig.group.visible) throw new Error(`Rig "${actor.rigName}" is used twice at t=${t.toFixed(2)} (actor ${actor.def.id})`);
      actorStates[actor.def.id] = st;
      const rig = actor.rig;
      rig.setPalmStar?.(actor.def.palmStar ?? null);
      rig.group.visible = true;
      rig.group.position.set(...st.position);
      rig.group.rotation.y = st.heading;
      rig.sample(t, st.options);
      const sh = rigShadows[actor.rigName];
      sh.visible = true;
      sh.position.set(st.position[0], 0.02, st.position[2]);
      sh.scale.setScalar((st.options.sit ?? 0) > 0.5 ? 2.4 : 3);
    }

    for (const e of loc.cast) {
      e.frozenGrade = world.grade;
      updateEntity(e, t, world.worldTime, tickHand);
    }
    // Per-shot cheat: characters listed in shot.hide are kept out of frame.
    for (const id of shot.hide ?? []) {
      if (castById[id]) { castById[id].object.visible = false; if (castById[id].shadow) castById[id].shadow.visible = false; }
      const a = actorById[id];
      if (a && actorStates[id]) { a.rig.group.visible = false; rigShadows[a.rigName].visible = false; }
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
    const rel = shot.camera.relativeTo;
    let anchor = [0, 0, 0];
    if (rel === 'tick' && state) anchor = state.position;
    else if (rel && actorStates[rel]) anchor = actorStates[rel].position;
    const shake = shot.camera.shake ?? 0;
    const sf = shot.camera.shakeFreq ?? 1;
    camera.fov = pose.fov;
    camera.position.set(
      pose.position[0] + anchor[0] + shake * (Math.sin(t * 1.3 * sf) + 0.4 * Math.sin(t * 3.1 * sf + 1)),
      pose.position[1] + anchor[1] + shake * 0.7 * Math.sin(t * 1.7 * sf + 0.5),
      pose.position[2] + anchor[2],
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(
      pose.target[0] + anchor[0] + shake * 0.6 * Math.sin(t * 2.3 * sf + 2),
      pose.target[1] + anchor[1] + shake * 0.5 * Math.sin(t * 2.9 * sf),
      pose.target[2] + anchor[2],
    );
    if (pose.roll) camera.rotateZ(pose.roll * DEG);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // Hide set props standing between the camera and what it looks at.
    if (episode.clearOccluders && shot.clearOccluders !== false) {
      const from = camera.position;
      const to = tmp.set(pose.target[0] + anchor[0], pose.target[1] + anchor[1], pose.target[2] + anchor[2]);
      const seg = to.clone().sub(from);
      const len = seg.length();
      seg.normalize();
      for (const p of loc.props) {
        const rel = p.sphere.center.clone().sub(from);
        const along = rel.dot(seg);
        const dist = rel.addScaledVector(seg, -along).length();
        p.object.visible = !(along > 0 && along < len - 0.5 && dist < p.sphere.radius * 0.8 + 0.3);
      }
    }

    // Shadows follow the shot.
    const firstActor = Object.values(actorStates)[0];
    const focus = shot.shadowFocus ?? (state ? [state.position[0], 0, state.position[2]] : firstActor ? [firstActor.position[0], 0, firstActor.position[2]] : loc.focus);
    lighting.focus(focus, shot.shadowRadius ?? loc.shadowRadius);

    // Effects: a pulse only plays inside the shot where its event fires.
    for (const { event, fx } of pulses) {
      if (shot.startTime <= event.time && event.time < shot.endTime) {
        let center = [0, 0.1];
        const origin = event.origin && actorById[event.origin] && actorStates[event.origin] ? actorById[event.origin] : null;
        if (origin) {
          origin.rig.chestPoint(tmp).project(camera);
          center = [tmp.x, tmp.y];
        } else if (state) {
          tmp.set(state.position[0], state.position[1] + 2.6, state.position[2]).project(camera);
          center = [tmp.x, tmp.y];
        }
        fx.set(t - event.time, center, width / height);
      } else {
        fx.set(-1);
      }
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
      else if (actorById[fx.target]) actorById[fx.target].rig.chestPoint(s.object.position);
      if (fx.offset) s.object.position.add(tmp.set(...fx.offset));
      const k = Math.sin((age / dur) * Math.PI);
      s.set(k, (fx.size ?? 2) * (0.6 + 0.4 * k));
    }
    lastDebug = { t, shot: shot.location, tick: state ? tick.debug?.() : null, actors: Object.fromEntries(Object.entries(actorStates).map(([k, v]) => [k, v.position.map((x) => +x.toFixed(2))])) };
    if (grab && tickHand) {
      const r = (v) => v.toArray().map((x) => +x.toFixed(2));
      lastDebug.grab = { ball: r(grab.object.position), contact: r(tickHand.contact) };
    }
    return { shot };
  }

  function recordingInfo(shot, t, frame) {
    const rec = shot.recording ?? {};
    return { caption: rec.caption ?? 'YESTERDAY 7:59 AM', seconds: (rec.clockStart ?? 0) + (t - (rec.from ?? shot.startTime)), frame };
  }

  function renderFrame(frame) {
    const t = frame / fps;
    const shot = shotAt(t);
    let screenProp = null;
    if (shot.feed) {
      // Render the source moment into the feed texture first.
      const ts = shot.feed.time + (shot.feed.rate ?? 0) * (t - shot.startTime);
      screenProp = castById[shot.feed.target];
      if (feedTime !== ts) {
        const src = poseAt(ts).shot;
        feedCamera.copy(camera, false);
        feedCamera.aspect = feedW / feedH;
        feedCamera.updateProjectionMatrix();
        if (src.look === 'recording') recordingFeed.render(scene, feedCamera, recordingInfo(src, ts, Math.round(ts * fps)), feedTarget);
        else {
          renderer.setRenderTarget(feedPlain);
          renderer.clear();
          renderer.render(scene, feedCamera);
          renderer.setRenderTarget(null);
        }
        feedTime = ts;
      }
    }
    poseAt(t);
    for (const e of Object.values(castById)) {
      const scr = e.object.userData.screen;
      if (!scr) continue;
      let map = scr.userData.defaultMap;
      if (e === screenProp) map = shotAt(shot.feed.time).look === 'recording' ? feedTarget.texture : feedPlain.texture;
      if (scr.map !== map) { scr.map = map; scr.needsUpdate = true; }
    }
    if (shot.look === 'recording') recordingMain.render(scene, camera, recordingInfo(shot, t, frame), null);
    else renderer.render(scene, camera);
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
