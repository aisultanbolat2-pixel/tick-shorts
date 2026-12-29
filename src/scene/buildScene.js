/**
 * buildScene - turn one storyboard scene into a renderable Three.js scene.
 *
 * Given a single scene object from storyboard.json, this builds a THREE.Scene
 * with lighting and a ground/location placeholder, adds Tick via the canonical
 * createTick() factory, and configures a PerspectiveCamera for the chosen
 * cameraPreset at the fixed vertical 9:16 aspect (1080/1920). The scene's
 * tickAction/tickEmotion are applied to the Tick instance.
 *
 * `three` is injected so this module has no static three dependency; the render
 * page provides it.
 */

import { createTick } from '../character/Tick.js';

/** Fixed output aspect for 1080x1920 (9:16). */
export const RENDER_WIDTH = 1080;
export const RENDER_HEIGHT = 1920;
export const RENDER_ASPECT = RENDER_WIDTH / RENDER_HEIGHT;

/** Movement actions (kept in sync with the storyboard schema). */
const MOVEMENT_ACTIONS = new Set(['walk', 'run', 'sneak']);

/**
 * Camera presets. Each returns a position + lookAt target + fov. Tick stands
 * near the origin (feet on the ground plane, ~3 units tall), so targets aim at
 * his upper body/head.
 */
const CAMERA_PRESETS = {
  wide_establish: { position: [0, 3.2, 9.0], target: [0, 2.0, 0], fov: 50 },
  snap_zoom: { position: [0, 2.6, 4.2], target: [0, 2.4, 0], fov: 38 },
  over_shoulder: { position: [1.6, 3.0, 3.4], target: [-0.4, 2.2, 0], fov: 46 },
  dutch_angle: { position: [-2.0, 2.8, 5.0], target: [0, 2.2, 0], fov: 48, roll: 0.22 },
  close_up: { position: [0, 3.4, 3.0], target: [0, 3.4, 0], fov: 34 },
};

function applyPreset(THREE, camera, presetName) {
  const preset = CAMERA_PRESETS[presetName] ?? CAMERA_PRESETS.wide_establish;
  camera.fov = preset.fov;
  camera.position.set(...preset.position);
  camera.up.set(0, 1, 0);
  camera.lookAt(new THREE.Vector3(...preset.target));
  if (preset.roll) {
    // Dutch angle: roll the camera about its view axis.
    camera.rotateZ(preset.roll);
  }
  camera.updateProjectionMatrix();
  return preset;
}

/**
 * Build the scene for a storyboard scene object.
 *
 * @param {object} THREE The three module.
 * @param {object} sceneData One scene from storyboard.json.
 * @returns {{
 *   scene: import('three').Scene,
 *   camera: import('three').PerspectiveCamera,
 *   tick: ReturnType<typeof createTick>,
 *   update: (dt: number) => void,
 * }}
 */
export function buildScene(THREE, sceneData = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fd0ff');

  // ---- Lighting ----
  const ambient = new THREE.AmbientLight(0xffffff, 0.75);
  scene.add(ambient);

  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(4, 8, 6);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xffffff, 0.4);
  fill.position.set(-5, 4, 2);
  scene.add(fill);

  // ---- Ground / location placeholder ----
  const groundGeo = new THREE.PlaneGeometry(40, 40);
  const groundMat = new THREE.MeshStandardMaterial({ color: '#6c8f5a' });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.name = 'ground';
  scene.add(ground);

  // A simple labeled block standing in for the location set.
  const locationBlock = new THREE.Mesh(
    new THREE.BoxGeometry(6, 4, 1),
    new THREE.MeshStandardMaterial({ color: '#b98a5e' }),
  );
  locationBlock.position.set(0, 2, -4);
  locationBlock.name = `location:${sceneData.location ?? 'unknown'}`;
  scene.add(locationBlock);

  // ---- Tick ----
  const tick = createTick(THREE);
  scene.add(tick.group);

  if (sceneData.tickEmotion) {
    tick.setEmotion(sceneData.tickEmotion);
  }

  const action = sceneData.tickAction ?? 'idle';
  const isMoving = MOVEMENT_ACTIONS.has(action);

  // ---- Camera (fixed 9:16 aspect) ----
  const camera = new THREE.PerspectiveCamera(50, RENDER_ASPECT, 0.1, 100);
  applyPreset(THREE, camera, sceneData.cameraPreset);

  // Per-frame update closure that feeds action into Tick's ear motion.
  function update(dt) {
    tick.update(dt, { isMoving, action });
  }

  return { scene, camera, tick, update };
}

export default buildScene;
export { CAMERA_PRESETS };
