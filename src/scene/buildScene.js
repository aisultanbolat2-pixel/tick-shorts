/**
 * buildScene - turn one storyboard scene into a renderable Three.js scene.
 *
 * Builds a small "In This Town" street set (asphalt with markings, sidewalk,
 * blocky houses, street lamp, blocky trees) under a gradient sky with sun,
 * hemisphere light, soft shadows and light atmospheric fog. Tick is added via
 * the canonical createTick() factory and the PerspectiveCamera is configured
 * for the chosen cameraPreset at the fixed vertical 9:16 aspect (1080/1920).
 *
 * `three` and RoundedBoxGeometry are injected so this module has no static
 * three dependency; the render page provides them. Call configureRenderer()
 * on the WebGLRenderer before rendering (shadows, tone mapping, color space).
 *
 * Layout (world units, +Z toward the default camera):
 *   - Tick stands at the origin on the sidewalk.
 *   - Sidewalk: z in [-3.5, 2], top at y = 0.
 *   - Road (asphalt): z in [2, 9], top at y = -0.15 (curb drop).
 *   - Houses line the back of the sidewalk, z ~ -6.
 */

import { createTick } from '../character/Tick.js';

/** Fixed output aspect for 1080x1920 (9:16). */
export const RENDER_WIDTH = 1080;
export const RENDER_HEIGHT = 1920;
export const RENDER_ASPECT = RENDER_WIDTH / RENDER_HEIGHT;

/** Movement actions (kept in sync with the storyboard schema). */
const MOVEMENT_ACTIONS = new Set(['walk', 'run', 'sneak']);

/**
 * Camera presets. Tick is ~4.3 units tall (ears included), feet at y = 0.
 * Every preset sits a little to the side so Tick's 3D volume always reads.
 * wide_establish is the default 3/4 starting angle: off to the side and
 * slightly below head height, looking a touch upward along the street.
 */
const CAMERA_PRESETS = {
  wide_establish: { position: [4.6, 1.6, 8.2], target: [-0.4, 2.0, 0], fov: 44 },
  snap_zoom: { position: [1.7, 2.6, 4.4], target: [0, 2.7, 0], fov: 34 },
  over_shoulder: { position: [-1.6, 3.6, -3.2], target: [1.0, 2.0, 4.0], fov: 50 },
  dutch_angle: { position: [-3.4, 1.4, 5.6], target: [0, 2.3, 0], fov: 46, roll: 0.22 },
  close_up: { position: [1.1, 3.0, 2.8], target: [0, 3.0, 0], fov: 32 },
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
 * Configure a WebGLRenderer for the canonical look: soft PCF shadows, ACES
 * tone mapping and sRGB output. Must be called once before rendering.
 */
export function configureRenderer(THREE, renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  return renderer;
}

// ---------------------------------------------------------------------------
// Set-building helpers
// ---------------------------------------------------------------------------

function makeKit(THREE, RoundedBoxGeometry) {
  const materials = new Map();
  function mat(hex, extra = {}) {
    const key = `${hex}|${JSON.stringify(extra)}`;
    if (!materials.has(key)) {
      materials.set(key, new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.85, metalness: 0, ...extra }));
    }
    return materials.get(key);
  }
  function box(w, h, d, hex, { radius = 0, extra } = {}) {
    const geo =
      radius > 0
        ? new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, Math.min(w, h, d) / 2 - 0.001))
        : new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat(hex, extra));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
  function at(mesh, x, y, z, parent) {
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  return { mat, box, at };
}

/** Vertical gradient sky dome (not fogged, not lit). */
function makeSky(THREE) {
  const geo = new THREE.SphereGeometry(90, 32, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#2F7BE0') },
      midColor: { value: new THREE.Color('#8CC8FF') },
      horizonColor: { value: new THREE.Color('#DCEAF6') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(-0.05, 0.25, h));
        col = mix(col, topColor, smoothstep(0.25, 0.9, h));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(geo, material);
  sky.name = 'sky';
  sky.renderOrder = -1;
  return sky;
}

function buildStreet(THREE, kit) {
  const { box, at } = kit;
  const street = new THREE.Group();
  street.name = 'street';

  // Grass base far around the set.
  const grass = box(200, 0.2, 200, '#6FAE4E');
  grass.castShadow = false;
  at(grass, 0, -0.35, 0, street);

  // Asphalt road running along X.
  at(box(80, 0.2, 7, '#3B3E45', { extra: { roughness: 0.95 } }), 0, -0.25, 5.5, street);
  // Dashed yellow center line.
  for (let x = -38; x <= 38; x += 3) {
    if (x > -8.5 && x < -1) continue; // keep the crosswalk clear
    at(box(1.6, 0.02, 0.18, '#F4C430', { extra: { roughness: 0.7 } }), x, -0.14, 5.5, street);
  }
  // White edge lines.
  at(box(80, 0.02, 0.12, '#EDEDED'), 0, -0.14, 2.35, street);
  at(box(80, 0.02, 0.12, '#EDEDED'), 0, -0.14, 8.65, street);
  // Zebra crosswalk.
  for (let i = 0; i < 6; i += 1) {
    at(box(0.5, 0.02, 5.6, '#F2F2F2'), -7 + i * 0.95, -0.14, 5.5, street);
  }

  // Sidewalk with paving tiles and a curb.
  at(box(80, 0.2, 5.5, '#B9B4AB'), 0, -0.1, -0.75, street);
  at(box(80, 0.24, 0.3, '#D8D3CA', { radius: 0.05 }), 0, -0.08, 2.0, street); // curb
  for (let x = -38; x <= 38; x += 1.6) {
    at(box(0.04, 0.012, 5.5, '#A39E95'), x, 0.002, -0.75, street); // tile seams
  }
  at(box(80, 0.012, 0.04, '#A39E95'), 0, 0.002, -0.75, street);

  // Far side of the road: second sidewalk strip + curb.
  at(box(80, 0.2, 3, '#B9B4AB'), 0, -0.1, 10.5, street);
  at(box(80, 0.24, 0.3, '#D8D3CA', { radius: 0.05 }), 0, -0.08, 9.0, street);

  return street;
}

function buildHouse(THREE, kit, { x, z, w, h, d, wall, roof, door, trim, rotY = 0 }) {
  const { box, at } = kit;
  const house = new THREE.Group();
  house.name = 'house';

  at(box(w, h, d, wall, { radius: 0.06 }), 0, h / 2, 0, house);
  // Foundation strip.
  at(box(w + 0.1, 0.3, d + 0.1, '#7D7770'), 0, 0.15, 0, house);

  // Gabled blocky roof built from stacked slabs (stepped voxel look).
  const roofSteps = 4;
  for (let i = 0; i < roofSteps; i += 1) {
    const t = i / roofSteps;
    at(box(w + 0.5, 0.42, (d + 0.6) * (1 - t * 0.85), roof, { radius: 0.06 }), 0, h + 0.21 + i * 0.4, 0, house);
  }
  at(box(0.5, 1.0, 0.5, '#8A5A44', { radius: 0.04 }), w * 0.28, h + 1.3, -d * 0.15, house); // chimney

  // Front face windows and door (+Z face).
  const front = d / 2 + 0.03;
  const winY = [h * 0.32, h * 0.72];
  const winX = [-w * 0.3, w * 0.3];
  for (const wy of winY) {
    for (const wx of winX) {
      if (wy === winY[0] && wx === winX[0]) continue; // door goes here
      at(box(1.1, 1.1, 0.08, trim, { radius: 0.03 }), wx, wy, front, house);
      at(box(0.9, 0.9, 0.06, '#9ED6F2', { extra: { roughness: 0.15, metalness: 0.1, emissive: new THREE.Color('#203A48'), emissiveIntensity: 0.25 } }), wx, wy, front + 0.03, house);
      at(box(0.07, 0.9, 0.08, trim), wx, wy, front + 0.05, house);
      at(box(0.9, 0.07, 0.08, trim), wx, wy, front + 0.05, house);
      at(box(1.25, 0.1, 0.22, trim, { radius: 0.03 }), wx, wy - 0.6, front + 0.08, house); // sill
    }
  }
  // Door with frame, knob and step.
  const doorX = winX[0];
  at(box(1.2, 2.2, 0.08, trim, { radius: 0.03 }), doorX, 1.2, front, house);
  at(box(1.0, 2.0, 0.08, door, { radius: 0.03 }), doorX, 1.15, front + 0.04, house);
  at(box(0.12, 0.12, 0.1, '#E2B44B', { extra: { metalness: 0.6, roughness: 0.35 } }), doorX + 0.35, 1.1, front + 0.1, house);
  at(box(1.5, 0.15, 0.6, '#9A948C'), doorX, 0.07, front + 0.3, house);

  house.position.set(x, 0, z);
  house.rotation.y = rotY;
  return house;
}

function buildStreetLamp(THREE, kit, x, z) {
  const { box, at } = kit;
  const lamp = new THREE.Group();
  lamp.name = 'streetLamp';
  const metal = { extra: { metalness: 0.5, roughness: 0.45 } };
  at(box(0.5, 0.3, 0.5, '#2E3238', { radius: 0.05, ...metal }), 0, 0.15, 0, lamp);
  at(box(0.18, 5.2, 0.18, '#2E3238', { radius: 0.04, ...metal }), 0, 2.8, 0, lamp);
  at(box(1.3, 0.14, 0.16, '#2E3238', { radius: 0.04, ...metal }), 0.55, 5.35, 0, lamp);
  at(box(0.6, 0.3, 0.45, '#2E3238', { radius: 0.06, ...metal }), 1.15, 5.2, 0, lamp);
  const bulb = box(0.42, 0.08, 0.32, '#FFF4C8', { extra: { emissive: new THREE.Color('#FFE7A0'), emissiveIntensity: 1.2 } });
  bulb.castShadow = false;
  at(bulb, 1.15, 5.03, 0, lamp);
  lamp.position.set(x, 0, z);
  return lamp;
}

function buildTree(THREE, kit, x, z, scale = 1) {
  const { box, at } = kit;
  const tree = new THREE.Group();
  tree.name = 'tree';
  at(box(0.45, 2.2, 0.45, '#7A4E2D', { radius: 0.05 }), 0, 1.1, 0, tree);
  // Voxel canopy: fixed cluster of rounded leaf blocks.
  const LEAVES = [
    [0, 2.9, 0, 2.2, 1.6, 2.2, '#4E9A3A'],
    [0.7, 3.5, 0.3, 1.4, 1.2, 1.4, '#5BAE44'],
    [-0.6, 3.6, -0.3, 1.4, 1.2, 1.4, '#468C34'],
    [0.1, 4.2, 0, 1.3, 1.0, 1.3, '#62B84A'],
  ];
  for (const [lx, ly, lz, w, h, d, c] of LEAVES) {
    at(box(w, h, d, c, { radius: 0.12 }), lx, ly, lz, tree);
  }
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);
  return tree;
}

/**
 * Build the scene for a storyboard scene object.
 *
 * @param {object} THREE The three module.
 * @param {object} sceneData One scene from storyboard.json.
 * @param {{ RoundedBoxGeometry: Function }} addons three/addons RoundedBoxGeometry class.
 */
export function buildScene(THREE, sceneData = {}, addons = {}) {
  const { RoundedBoxGeometry } = addons;
  if (typeof RoundedBoxGeometry !== 'function') {
    throw new Error('buildScene requires { RoundedBoxGeometry } from three/addons/geometries/RoundedBoxGeometry.js');
  }
  const kit = makeKit(THREE, RoundedBoxGeometry);

  const scene = new THREE.Scene();
  scene.name = `location:${sceneData.location ?? 'unknown'}`;
  scene.background = new THREE.Color('#BFE0FF');
  scene.fog = new THREE.FogExp2('#DCEAF6', 0.018);
  scene.add(makeSky(THREE));

  // ---- Lighting ----
  const hemi = new THREE.HemisphereLight('#CFE8FF', '#6E8A4E', 0.9);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#FFF1DA', 2.6);
  sun.position.set(9, 16, 10);
  sun.target.position.set(0, 1.5, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun);
  scene.add(sun.target);

  // Soft cool rim light from behind so Tick's silhouette separates from the set.
  const rim = new THREE.DirectionalLight('#BFD8FF', 0.6);
  rim.position.set(-6, 6, -8);
  scene.add(rim);

  // ---- Town street set ----
  scene.add(buildStreet(THREE, kit));
  scene.add(buildHouse(THREE, kit, { x: -7.2, z: -6.2, w: 5.2, h: 4.6, d: 4.2, wall: '#F2A65A', roof: '#B5482F', door: '#6B3E26', trim: '#FFF6E8' }));
  scene.add(buildHouse(THREE, kit, { x: -0.6, z: -7.0, w: 5.6, h: 5.4, d: 4.4, wall: '#6FB7E8', roof: '#3E4C6E', door: '#C0392B', trim: '#FFFFFF' }));
  scene.add(buildHouse(THREE, kit, { x: 6.4, z: -6.4, w: 4.8, h: 4.2, d: 4.0, wall: '#F7D774', roof: '#2F7A57', door: '#2B5F8A', trim: '#FFFDF5' }));
  scene.add(buildHouse(THREE, kit, { x: -6, z: 15.5, w: 5, h: 4.4, d: 4, wall: '#E98A9A', roof: '#7A3B52', door: '#3B2A20', trim: '#FFFFFF', rotY: Math.PI }));
  scene.add(buildStreetLamp(THREE, kit, 2.6, 1.4));
  scene.add(buildTree(THREE, kit, -3.6, -2.4, 1.0));
  scene.add(buildTree(THREE, kit, 10.2, -3.0, 1.15));
  scene.add(buildTree(THREE, kit, -12.0, -2.8, 1.1));
  scene.add(buildTree(THREE, kit, 4.0, 11.0, 1.0));

  // ---- Tick ----
  const tick = createTick(THREE, { RoundedBoxGeometry });
  // Slight turn toward the default 3/4 camera.
  tick.group.rotation.y = 0.35;
  scene.add(tick.group);

  if (sceneData.tickEmotion) {
    tick.setEmotion(sceneData.tickEmotion);
  }

  const action = sceneData.tickAction ?? 'idle';
  const isMoving = MOVEMENT_ACTIONS.has(action);

  // ---- Camera (fixed 9:16 aspect) ----
  const camera = new THREE.PerspectiveCamera(50, RENDER_ASPECT, 0.1, 200);
  applyPreset(THREE, camera, sceneData.cameraPreset);

  // Per-frame update closure that feeds action into Tick's ear motion.
  function update(dt) {
    tick.update(dt, { isMoving, action });
  }

  return { scene, camera, tick, update };
}

export default buildScene;
export { CAMERA_PRESETS };
