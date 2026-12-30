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
        gl_FragColor = vec4(uColor * (ring * 0.45 + flash + edge), 1.0);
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
