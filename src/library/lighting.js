/**
 * lighting.js - lighting presets, gradient sky and fog for the episode stage.
 *
 * A preset describes the warm key (sun), sky/ground fill, cool rim and the
 * sky gradient. Every colour has a "frozen" counterpart; setFreeze(k) blends
 * toward it for the time-freeze colour-temperature shift.
 */
import * as THREE from 'three';

export const LIGHTING_PRESETS = Object.freeze({
  sunny_morning: {
    sun: { color: '#FFE2B8', intensity: 3.15, direction: [0.55, 1.0, 0.65] },
    hemi: { sky: '#CFE8FF', ground: '#EBD2B4', intensity: 0.82 },
    rim: { color: '#CDEBFF', intensity: 1.25, direction: [-0.6, 0.55, -0.8] },
    sky: { top: '#3F95E8', mid: '#8FCBFA', horizon: '#FDEBDD' },
    fog: { color: '#EEE8EC', density: 0.014 },
    exposure: 1.0,
    frozen: {
      sun: '#F4F2EE', hemiSky: '#D8F0FF', hemiGround: '#E3DED6', rim: '#A8F2FF',
      skyTop: '#4499E2', skyMid: '#96D2F7', skyHorizon: '#E9F4F6', fog: '#E8F0F2',
      sunIntensity: 2.95,
    },
  },
});

function makeSky(preset) {
  const uniforms = {
    topColor: { value: new THREE.Color(preset.sky.top) },
    midColor: { value: new THREE.Color(preset.sky.mid) },
    horizonColor: { value: new THREE.Color(preset.sky.horizon) },
  };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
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
        vec3 col = mix(horizonColor, midColor, smoothstep(-0.02, 0.22, h));
        col = mix(col, topColor, smoothstep(0.22, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), material);
  sky.name = 'sky';
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return { sky, uniforms };
}

/**
 * Add lights, sky and fog for a preset to `scene`.
 * Returns { setFreeze(k), focus(target, radius), sun, rim, hemi, sky }.
 * `focus` re-aims the sun's shadow frustum at the current shot so a small
 * shadow map stays sharp.
 */
export function createLighting(scene, presetName = 'sunny_morning') {
  const preset = LIGHTING_PRESETS[presetName];
  if (!preset) throw new Error(`Unknown lighting preset ${presetName}`);

  const hemi = new THREE.HemisphereLight(preset.hemi.sky, preset.hemi.ground, preset.hemi.intensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(preset.sun.color, preset.sun.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 3.5; // soft edges with PCFShadowMap (set by the episode stage)
  scene.add(sun, sun.target);

  const rim = new THREE.DirectionalLight(preset.rim.color, preset.rim.intensity);
  scene.add(rim, rim.target);

  const { sky, uniforms } = makeSky(preset);
  scene.add(sky);
  scene.fog = new THREE.FogExp2(preset.fog.color, preset.fog.density);
  scene.background = new THREE.Color(preset.sky.horizon);

  const sunDir = new THREE.Vector3(...preset.sun.direction).normalize();
  const rimDir = new THREE.Vector3(...preset.rim.direction).normalize();

  function focus(target, radius = 12) {
    const c = new THREE.Vector3(...target);
    sun.target.position.copy(c);
    sun.position.copy(c).addScaledVector(sunDir, 40);
    const cam = sun.shadow.camera;
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = 1; cam.far = 90;
    cam.updateProjectionMatrix();
    rim.target.position.copy(c);
    rim.position.copy(c).addScaledVector(rimDir, 30);
    sky.position.copy(c).setY(0);
  }

  const base = {
    sun: new THREE.Color(preset.sun.color), hemiSky: new THREE.Color(preset.hemi.sky),
    hemiGround: new THREE.Color(preset.hemi.ground), rim: new THREE.Color(preset.rim.color),
    skyTop: new THREE.Color(preset.sky.top), skyMid: new THREE.Color(preset.sky.mid),
    skyHorizon: new THREE.Color(preset.sky.horizon), fog: new THREE.Color(preset.fog.color),
  };
  const frozen = Object.fromEntries(Object.entries(base).map(([k]) => [k, new THREE.Color(preset.frozen[k])]));

  function setFreeze(k) {
    const mix = (key, target) => target.copy(base[key]).lerp(frozen[key], k);
    mix('sun', sun.color);
    mix('hemiSky', hemi.color);
    mix('hemiGround', hemi.groundColor);
    mix('rim', rim.color);
    mix('skyTop', uniforms.topColor.value);
    mix('skyMid', uniforms.midColor.value);
    mix('skyHorizon', uniforms.horizonColor.value);
    mix('fog', scene.fog.color);
    scene.background.copy(uniforms.horizonColor.value);
    sun.intensity = preset.sun.intensity + (preset.frozen.sunIntensity - preset.sun.intensity) * k;
  }

  setFreeze(0);
  focus([0, 0, 0]);
  return { setFreeze, focus, sun, rim, hemi, sky, exposure: preset.exposure };
}
