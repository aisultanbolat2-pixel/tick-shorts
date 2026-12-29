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
  const errors = [];

  if (!Array.isArray(data)) {
    return { valid: false, errors: ['storyboard must be a JSON array of scenes'] };
  }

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
      if (!REQUIRED_SCENE_FIELDS.includes(field)) {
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

  return { valid: errors.length === 0, errors };
}
