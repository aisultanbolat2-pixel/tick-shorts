/**
 * effects.js - lightweight visual effects (no post-processing passes, so they
 * stay cheap under SwiftShader).
 *
 *   createScreenPulse(camera)   full-frame cyan ring + flash drawn on a quad
 *                               parked in front of the camera
 *   createSparkle(kit)          small additive glint (touch / magic accents)
 *   timeFreezeState(t, event)   freeze progress helpers for a timeFreeze event
 */
import * as THREE from 'three';

/**
 * Cyan time-freeze pulse. set(age, centerNdc) where age is seconds since the
 * freeze; invisible when age < 0 or past the pulse duration.
 */
export function createScreenPulse(camera, { duration = 0.6, color = '#5FF2FF' } = {}) {
  const uniforms = {
    uAge: { value: -1 },
    uDuration: { value: duration },
    uCenter: { value: new THREE.Vector2(0, 0) },
    uAspect: { value: 9 / 16 },
    uColor: { value: new THREE.Color(color) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec2 vNdc;
      void main() {
        vNdc = position.xy * 2.0;
        gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAge;
      uniform float uDuration;
      uniform vec2 uCenter;
      uniform float uAspect;
      uniform vec3 uColor;
      varying vec2 vNdc;
      void main() {
        float u = clamp(uAge / uDuration, 0.0, 1.0);
        vec2 d = vNdc - uCenter;
        d.x *= uAspect;
        float r = length(d);
        float radius = mix(0.05, 2.2, 1.0 - pow(1.0 - u, 2.2));
        float ring = exp(-pow((r - radius) / mix(0.05, 0.16, u), 2.0)) * (1.0 - u);
        float flash = 0.06 * exp(-uAge * 9.0);
        float edge = 0.035 * smoothstep(0.6, 1.4, r) * (1.0 - u);
        gl_FragColor = vec4(uColor * (ring * 0.32 + flash + edge), 1.0);
      }
    `,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  quad.frustumCulled = false;
  quad.renderOrder = 1000;
  quad.visible = false;
  camera.add(quad);

  function set(age, centerNdc = [0, 0], aspect = 9 / 16) {
    quad.visible = age >= 0 && age <= duration;
    uniforms.uAge.value = age;
    uniforms.uCenter.value.set(centerNdc[0], centerNdc[1]);
    uniforms.uAspect.value = aspect; // NDC x spans the (narrower) width
  }
  return { quad, set };
}

let sparkleTex = null;
function sparkleTexture() {
  if (sparkleTex) return sparkleTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.2, 'rgba(140,250,255,0.8)');
  grad.addColorStop(1, 'rgba(0,210,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(220,255,255,0.9)';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(64, 6); g.lineTo(64, 122); g.moveTo(6, 64); g.lineTo(122, 64); g.stroke();
  sparkleTex = new THREE.CanvasTexture(c);
  return sparkleTex;
}

/** Billboard glint. set(strength, size). */
export function createSparkle() {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sparkleTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  sprite.visible = false;
  return {
    object: sprite,
    set(strength, size = 1) {
      sprite.visible = strength > 0.01;
      sprite.material.opacity = Math.min(1, strength);
      sprite.scale.setScalar(size);
    },
  };
}

/** Freeze helpers for a { type: 'timeFreeze', time, gradeIn } event. */
export function timeFreezeState(t, event) {
  if (!event) return { frozen: false, worldTime: t, grade: 0, age: -1 };
  const age = t - event.time;
  const gradeIn = event.gradeIn ?? 0.3;
  const k = Math.min(1, Math.max(0, age / gradeIn));
  return {
    frozen: age >= 0,
    worldTime: Math.min(t, event.time),
    grade: k * k * (3 - 2 * k),
    age,
  };
}

// ---------------------------------------------------------------------------
// Camcorder look (phone recording)
// ---------------------------------------------------------------------------

function recordingUiCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Phone-recording look: the scene is rendered into an HDR target, then a
 * full-frame pass grades it (warmer, a little faded, vignette, scanlines,
 * fine noise, slight colour fringing) and lays a REC interface on top.
 *
 *   const rec = createRecordingLook(renderer, w, h)
 *   rec.render(scene, camera, { caption, seconds, frame }, outputTarget|null)
 *
 * Rendering to the screen applies tone mapping in the pass; rendering into a
 * target keeps linear HDR so a material showing it (a phone screen) tone-maps
 * it once.
 */
export function createRecordingLook(renderer, width, height) {
  const sceneTarget = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
  const ui = recordingUiCanvas(width, height);
  const uiTex = new THREE.CanvasTexture(ui);
  uiTex.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: sceneTarget.texture },
      tUi: { value: uiTex },
      uRes: { value: new THREE.Vector2(width, height) },
      uSeed: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform sampler2D tUi;
      uniform vec2 uRes;
      uniform float uSeed;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
      void main() {
        vec2 d = vUv - 0.5;
        vec2 off = d * 0.004;
        vec3 c;
        c.r = texture2D(tScene, vUv + off).r;
        c.g = texture2D(tScene, vUv).g;
        c.b = texture2D(tScene, vUv - off).b;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l), c, 0.8) * vec3(1.05, 1.0, 0.88) + vec3(0.012, 0.01, 0.0);
        float v = length(d * vec2(1.0, 1.2)) * 1.35;
        c *= mix(1.0, 0.5, smoothstep(0.45, 1.05, v));
        c *= 0.965 + 0.035 * sin(vUv.y * uRes.y * 1.6);
        c += (hash(floor(vUv * uRes * 0.5)) - 0.5) * 0.035 * (0.3 + l);
        gl_FragColor = vec4(max(c, 0.0), 1.0);
        #include <tonemapping_fragment>
        vec4 u = texture2D(tUi, vUv);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, pow(u.rgb, vec3(2.2)), u.a);
        #include <colorspace_fragment>
      }
    `,
  });
  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let lastKey = '';
  function drawUi({ caption = 'YESTERDAY 7:59 AM', seconds = 0, frame = 0 }) {
    const recOn = Math.floor(seconds * 1.6) % 2 === 0;
    const key = `${caption}|${Math.floor(seconds)}|${recOn}`;
    if (key === lastKey) return;
    lastKey = key;
    const g = ui.getContext('2d');
    const w = ui.width;
    const h = ui.height;
    const u = w / 540;
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 4 * u;
    const m = 34 * u;
    const L = 46 * u;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]]) {
      g.beginPath(); g.moveTo(x, y + sy * L); g.lineTo(x, y); g.lineTo(x + sx * L, y); g.stroke();
    }
    const font = '"DejaVu Sans", Arial, sans-serif';
    g.font = `700 ${28 * u}px ${font}`;
    g.textBaseline = 'middle';
    g.fillStyle = '#FFFFFF';
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = 6 * u;
    if (recOn) {
      g.fillStyle = '#FF3B3B';
      g.beginPath(); g.arc(m + 34 * u, m + 46 * u, 11 * u, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#FFFFFF';
    g.fillText('REC', m + 54 * u, m + 47 * u);
    const s = Math.floor(seconds);
    const tc = `00:00:${String(s % 60).padStart(2, '0')}`;
    g.textAlign = 'right';
    g.fillText(tc, w - m - 22 * u, m + 47 * u);
    g.textAlign = 'left';
    g.font = `700 ${24 * u}px ${font}`;
    g.fillText(caption, m + 22 * u, h - m - 40 * u);
    // Battery.
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 3 * u;
    g.strokeRect(w - m - 78 * u, h - m - 54 * u, 50 * u, 26 * u);
    g.fillStyle = '#FFFFFF';
    g.fillRect(w - m - 28 * u, h - m - 46 * u, 5 * u, 10 * u);
    g.fillRect(w - m - 74 * u, h - m - 50 * u, 30 * u, 18 * u);
    g.shadowBlur = 0;
    uiTex.needsUpdate = true;
  }

  function render(scene, camera, info = {}, output = null) {
    drawUi(info);
    material.uniforms.uSeed.value = (info.frame ?? 0) * 0.618;
    renderer.setRenderTarget(sceneTarget);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(output);
    renderer.render(quadScene, quadCamera);
    renderer.setRenderTarget(null);
  }
  return { render, target: sceneTarget };
}
