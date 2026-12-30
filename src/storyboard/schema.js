/**
 * storyboard.json schema + validator.
 *
 * This is the machine-readable form of the contract documented in
 * .kiro/steering/tick-animation.md (section 3, "Strict storyboard.json format").
 * The enum value lists and the 1.5-2.5s scene-duration rule MUST stay exactly in
 * sync with that guide, which is the source of truth.
 *
 * Uses only built-in JavaScript so it can run offline with zero third-party
 * dependencies (required by `npm run validate`).
 */

/** Allowed values for `cameraPreset`. */
export const CAMERA_PRESETS = Object.freeze([
  'snap_zoom',
  'wide_establish',
  'over_shoulder',
  'dutch_angle',
  'close_up',
  // Added for version-2 episodes (explicit camera keys describe the move).
  'orbit',
  'push_in',
  'tracking',
]);

/** Allowed values for `tickAction`. */
export const TICK_ACTIONS = Object.freeze([
  'idle',
  'walk',
  'run',
  'talk',
  'shocked',
  'sneak',
  'jump',
]);

/** Allowed values for `tickEmotion`. */
export const TICK_EMOTIONS = Object.freeze([
  'neutral',
  'happy',
  'scared',
  'angry',
  'surprised',
]);

/** Movement actions that trigger bunny-ear bob/sway (directing rule 3). */
export const MOVEMENT_ACTIONS = Object.freeze(['walk', 'run', 'sneak']);

/** Minimum and maximum scene duration in seconds (directing rule 1). */
export const MIN_SCENE_DURATION = 1.5;
export const MAX_SCENE_DURATION = 2.5;

/** The exact set of required fields on every scene. */
export const REQUIRED_SCENE_FIELDS = Object.freeze([
  'startTime',
  'endTime',
  'location',
  'cameraPreset',
  'tickAction',
  'tickEmotion',
  'subtitleText',
  'sfx',
]);

// Small epsilon so floating-point arithmetic (e.g. 7.9 - 5.8) does not trip the
// duration bounds or the consecutiveness check.
const EPSILON = 1e-6;

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isString(value) {
  return typeof value === 'string';
}

/**
 * Validate a parsed storyboard (an array of scene objects).
 *
 * @param {unknown} data Parsed JSON from a storyboard.json file.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateStoryboard(data) {
  if (!Array.isArray(data)) {
    return { valid: false, errors: ['storyboard must be a JSON array of scenes'] };
  }
  const errors = validateShots(data, []);
  return { valid: errors.length === 0, errors };
}

/**
 * Shared scene/shot checks. `optionalFields` lists extra keys a shot may have
 * (version-2 episodes); the legacy array format allows none.
 */
function validateShots(data, optionalFields) {
  const errors = [];

  if (data.length < 1) {
    errors.push('storyboard must contain at least one scene');
  }

  let prevEndTime = null;

  data.forEach((scene, index) => {
    const where = `scene[${index}]`;

    if (scene === null || typeof scene !== 'object' || Array.isArray(scene)) {
      errors.push(`${where} must be an object`);
      return;
    }

    // Required fields present, and no unexpected extra fields.
    for (const field of REQUIRED_SCENE_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(scene, field)) {
        errors.push(`${where} is missing required field "${field}"`);
      }
    }
    for (const field of Object.keys(scene)) {
      if (!REQUIRED_SCENE_FIELDS.includes(field) && !optionalFields.includes(field)) {
        errors.push(`${where} has unexpected field "${field}"`);
      }
    }

    // Field types.
    if (!isNumber(scene.startTime)) {
      errors.push(`${where}.startTime must be a finite number`);
    }
    if (!isNumber(scene.endTime)) {
      errors.push(`${where}.endTime must be a finite number`);
    }
    if (!isString(scene.location)) {
      errors.push(`${where}.location must be a string`);
    }
    if (!isString(scene.subtitleText)) {
      errors.push(`${where}.subtitleText must be a string`);
    }
    if (!isString(scene.sfx)) {
      errors.push(`${where}.sfx must be a string (use "" for none)`);
    }

    // Enum fields.
    if (!CAMERA_PRESETS.includes(scene.cameraPreset)) {
      errors.push(
        `${where}.cameraPreset "${scene.cameraPreset}" is not one of: ${CAMERA_PRESETS.join(', ')}`,
      );
    }
    if (!TICK_ACTIONS.includes(scene.tickAction)) {
      errors.push(
        `${where}.tickAction "${scene.tickAction}" is not one of: ${TICK_ACTIONS.join(', ')}`,
      );
    }
    if (!TICK_EMOTIONS.includes(scene.tickEmotion)) {
      errors.push(
        `${where}.tickEmotion "${scene.tickEmotion}" is not one of: ${TICK_EMOTIONS.join(', ')}`,
      );
    }

    // Duration + ordering checks (only when both times are valid numbers).
    if (isNumber(scene.startTime) && isNumber(scene.endTime)) {
      const duration = scene.endTime - scene.startTime;

      if (duration <= 0) {
        errors.push(`${where} endTime must be greater than startTime`);
      } else if (
        duration < MIN_SCENE_DURATION - EPSILON ||
        duration > MAX_SCENE_DURATION + EPSILON
      ) {
        errors.push(
          `${where} duration ${duration.toFixed(3)}s must be between ` +
            `${MIN_SCENE_DURATION} and ${MAX_SCENE_DURATION} seconds`,
        );
      }

      if (prevEndTime === null) {
        if (Math.abs(scene.startTime - 0) > EPSILON) {
          errors.push(`${where}.startTime must be 0 for the first scene`);
        }
      } else if (Math.abs(scene.startTime - prevEndTime) > EPSILON) {
        errors.push(
          `${where}.startTime ${scene.startTime} must equal the previous scene's ` +
            `endTime ${prevEndTime} (scenes must be consecutive and non-overlapping)`,
        );
      }

      prevEndTime = scene.endTime;
    }
  });

  return errors;
}

// ---------------------------------------------------------------------------
// Version-2 episodes
// ---------------------------------------------------------------------------
//
// { "version": 2, "title", "fps": 30, "duration", "lighting",
//   "events": [{ "type": "timeFreeze", "time", "gradeIn", "pulse" }],
//   "locations": { "<name>": { "cast": [ { "id", "prop" | "npc", "position", ... } ] } },
//   "shots": [ <legacy scene fields> + "camera" (required), "tick", "effects",
//              "review", "shadowFocus", "shadowRadius", "note" ] }
// Shots keep the 1.5-2.5 s rule and all legacy enums.

/** Locations implemented in src/locations/index.js (keep in sync). */
export const V2_LOCATIONS = Object.freeze(['school_street', 'ice_cream_stand', 'school_clock', 'basketball_court']);

/** Expression presets in src/character/TickAsset.js (keep in sync). */
export const TICK_EXPRESSION_NAMES = Object.freeze([...TICK_EMOTIONS, 'curious', 'smirk', 'alarmed', 'cold', 'grin', 'dread']);

/** NPC poses in src/library/npcs.js (keep in sync). */
export const NPC_POSE_NAMES = Object.freeze(['idle', 'walk', 'run', 'reach', 'jump_shot', 'jump_pass', 'wave', 'surprised', 'talk', 'walk_wave', 'phone_show', 'phone_look', 'point']);

export const V2_SHOT_FIELDS = Object.freeze(['camera', 'tick', 'effects', 'review', 'shadowFocus', 'shadowRadius', 'note', 'feed', 'look', 'recording', 'clearOccluders', 'hide']);
const V2_EVENT_TYPES = Object.freeze(['timeFreeze', 'timeResume']);
const SHOT_LOOKS = Object.freeze(['recording']);

export function isEpisodeV2(data) {
  return data !== null && typeof data === 'object' && !Array.isArray(data) && data.version === 2;
}

function isVec3(v) {
  return Array.isArray(v) && v.length === 3 && v.every(isNumber);
}

function validateWindows(w, where) {
  if (w === undefined) return [];
  if (!Array.isArray(w) || !w.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNumber) && p[0] < p[1])) {
    return [`${where} must be [[from, to], ...] with from < to`];
  }
  return [];
}

export function validateEpisode(data) {
  if (!isEpisodeV2(data)) return { valid: false, errors: ['episode must be an object with "version": 2'] };
  const errors = [];
  if (!Array.isArray(data.shots) || data.shots.length === 0) {
    return { valid: false, errors: ['episode.shots must be a non-empty array'] };
  }
  errors.push(...validateShots(data.shots, V2_SHOT_FIELDS));
  if (data.fps !== undefined && data.fps !== 30) errors.push('episode.fps must be 30');
  const last = data.shots[data.shots.length - 1];
  if (!isNumber(data.duration)) errors.push('episode.duration must be a number');
  else if (isNumber(last.endTime) && Math.abs(data.duration - last.endTime) > EPSILON) {
    errors.push(`episode.duration ${data.duration} must equal the last shot's endTime ${last.endTime}`);
  }

  for (const [i, ev] of (data.events ?? []).entries()) {
    if (!V2_EVENT_TYPES.includes(ev.type)) errors.push(`events[${i}].type must be one of: ${V2_EVENT_TYPES.join(', ')}`);
    if (!isNumber(ev.time) || ev.time < 0 || ev.time > data.duration) errors.push(`events[${i}].time must be within the episode`);
  }
  if (data.startFrozen !== undefined && typeof data.startFrozen !== 'boolean') errors.push('episode.startFrozen must be a boolean');

  const castIds = new Set();
  for (const [name, loc] of Object.entries(data.locations ?? {})) {
    if (!V2_LOCATIONS.includes(name)) errors.push(`locations.${name} is not a known location (${V2_LOCATIONS.join(', ')})`);
    for (const [i, c] of (loc.cast ?? []).entries()) {
      const where = `locations.${name}.cast[${i}]`;
      if (!isString(c.id) || !c.id) errors.push(`${where}.id must be a non-empty string`);
      else if (castIds.has(c.id)) errors.push(`${where}.id "${c.id}" is duplicated`);
      else castIds.add(c.id);
      if (!!c.prop === !!c.npc) errors.push(`${where} needs exactly one of "prop" or "npc"`);
      if (c.position !== undefined && !isVec3(c.position)) errors.push(`${where}.position must be [x, y, z]`);
      if (c.attach && (!isNumber(c.attach.time) || c.attach.to !== 'tick.hand')) errors.push(`${where}.attach needs { to: "tick.hand", time }`);
      errors.push(...validateWindows(c.visible, `${where}.visible`));
      for (const [j, k] of (c.keys ?? []).entries()) {
        if (!isNumber(k.t)) errors.push(`${where}.keys[${j}].t must be a number`);
        if (k.pose !== undefined && !NPC_POSE_NAMES.includes(k.pose)) errors.push(`${where}.keys[${j}].pose "${k.pose}" is not one of: ${NPC_POSE_NAMES.join(', ')}`);
      }
      if (c.pose !== undefined && c.npc && !NPC_POSE_NAMES.includes(c.pose)) errors.push(`${where}.pose "${c.pose}" is not one of: ${NPC_POSE_NAMES.join(', ')}`);
      if (c.path && (!Array.isArray(c.path.points) || c.path.points.length < 2)) errors.push(`${where}.path.points needs at least two [x, z] points`);
    }
  }
  for (const [name, loc] of Object.entries(data.locations ?? {})) {
    for (const [i, c] of (loc.cast ?? []).entries()) {
      if (c.holdBy && !castIds.has(c.holdBy.id)) errors.push(`locations.${name}.cast[${i}].holdBy.id "${c.holdBy.id}" is not a cast id`);
    }
  }

  // Episode-level actors on GLB rigs.
  const rigNames = new Set(['tick', ...Object.keys(data.rigs ?? {})]);
  const actorIds = new Set();
  for (const [i, a] of (data.actors ?? []).entries()) {
    const where = `actors[${i}]`;
    if (!isString(a.id) || !a.id) errors.push(`${where}.id must be a non-empty string`);
    else if (actorIds.has(a.id) || castIds.has(a.id)) errors.push(`${where}.id "${a.id}" is duplicated`);
    else actorIds.add(a.id);
    if (!rigNames.has(a.rig ?? 'tick')) errors.push(`${where}.rig "${a.rig}" is not "tick" or a key of episode.rigs`);
    if (a.location !== undefined && !V2_LOCATIONS.includes(a.location)) errors.push(`${where}.location "${a.location}" is not one of: ${V2_LOCATIONS.join(', ')}`);
    if (a.position !== undefined && !isVec3(a.position)) errors.push(`${where}.position must be [x, y, z]`);
    if (a.emotion !== undefined && !TICK_EMOTIONS.includes(a.emotion)) errors.push(`${where}.emotion must be one of: ${TICK_EMOTIONS.join(', ')}`);
    errors.push(...validateWindows(a.visible, `${where}.visible`));
    for (const [j, k] of (a.keys ?? []).entries()) {
      const kw = `${where}.keys[${j}]`;
      if (!isNumber(k.t)) errors.push(`${kw}.t must be a number`);
      if (k.action !== undefined && !TICK_ACTIONS.includes(k.action)) errors.push(`${kw}.action "${k.action}" is not one of: ${TICK_ACTIONS.join(', ')}`);
      if (k.expression !== undefined && !TICK_EXPRESSION_NAMES.includes(k.expression)) errors.push(`${kw}.expression "${k.expression}" is not one of: ${TICK_EXPRESSION_NAMES.join(', ')}`);
      if (k.position !== undefined && !isVec3(k.position)) errors.push(`${kw}.position must be [x, y, z]`);
    }
    for (const [j, p] of (a.paths ?? []).entries()) {
      if (!isNumber(p.from) || !Array.isArray(p.points) || p.points.length < 2) errors.push(`${where}.paths[${j}] needs { from, points: [[x, z], ...] }`);
    }
  }

  data.shots.forEach((shot, i) => {
    const where = `shots[${i}]`;
    if (!V2_LOCATIONS.includes(shot.location)) errors.push(`${where}.location "${shot.location}" is not one of: ${V2_LOCATIONS.join(', ')}`);
    const cam = shot.camera;
    if (!cam || !Array.isArray(cam.keys) || cam.keys.length === 0) {
      errors.push(`${where}.camera.keys must be a non-empty array`);
    } else {
      cam.keys.forEach((k, j) => {
        const kw = `${where}.camera.keys[${j}]`;
        if (!isNumber(k.t)) errors.push(`${kw}.t must be a number`);
        if (!isVec3(k.target)) errors.push(`${kw}.target must be [x, y, z]`);
        if (!isVec3(k.position) && !(k.orbit && isVec3(k.orbit.center))) errors.push(`${kw} needs position [x, y, z] or orbit { center, radius, angle, height }`);
      });
    }
    if (shot.tick && shot.tick.visible !== false) {
      if (!isVec3(shot.tick.position)) errors.push(`${where}.tick.position must be [x, y, z]`);
      for (const [j, k] of (shot.tick.keys ?? []).entries()) {
        const kw = `${where}.tick.keys[${j}]`;
        if (!isNumber(k.t)) errors.push(`${kw}.t must be a number`);
        if (k.action !== undefined && !TICK_ACTIONS.includes(k.action)) errors.push(`${kw}.action "${k.action}" is not one of: ${TICK_ACTIONS.join(', ')}`);
        if (k.expression !== undefined && !TICK_EXPRESSION_NAMES.includes(k.expression)) errors.push(`${kw}.expression "${k.expression}" is not one of: ${TICK_EXPRESSION_NAMES.join(', ')}`);
      }
    }
    if (shot.review !== undefined && !(isNumber(shot.review) && shot.review >= shot.startTime && shot.review < shot.endTime)) {
      errors.push(`${where}.review must be a time inside the shot`);
    }
    for (const [j, fx] of (shot.effects ?? []).entries()) {
      if (fx.type !== 'sparkle') errors.push(`${where}.effects[${j}].type must be "sparkle"`);
      if (fx.target !== undefined && !castIds.has(fx.target) && !actorIds.has(fx.target)) errors.push(`${where}.effects[${j}].target "${fx.target}" is not a cast or actor id`);
    }
    if (shot.look !== undefined && !SHOT_LOOKS.includes(shot.look)) errors.push(`${where}.look must be one of: ${SHOT_LOOKS.join(', ')}`);
    if (shot.feed !== undefined) {
      if (!isNumber(shot.feed.time)) errors.push(`${where}.feed.time must be a number`);
      else if (shot.feed.time >= shot.startTime && shot.feed.time < shot.endTime) errors.push(`${where}.feed.time must point outside its own shot`);
      if (!castIds.has(shot.feed.target)) errors.push(`${where}.feed.target "${shot.feed.target}" is not a cast id`);
    }
    if (isString(shot.camera?.relativeTo) && shot.camera.relativeTo !== 'tick' && !actorIds.has(shot.camera.relativeTo)) {
      errors.push(`${where}.camera.relativeTo "${shot.camera.relativeTo}" is not "tick" or an actor id`);
    }
  });

  return { valid: errors.length === 0, errors };
}
