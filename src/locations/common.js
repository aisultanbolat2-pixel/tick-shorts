/**
 * common.js - shared set-dressing helpers for locations: ground planes,
 * sky clouds, falling petals and gentle tree sway. All ambient motion takes
 * the world clock, so it stops when time freezes.
 */
import * as THREE from 'three';
import { PALETTE as P, speckleTexture } from '../library/materials.js';
import { cloud } from '../library/props.js';

export function ground(kit, { color = P.grass, size = 400, y = -0.4 } = {}) {
  const m = kit.mesh(kit.geo(`ground|${size}`, () => new THREE.PlaneGeometry(size, size)), kit.mat(color, { roughness: 0.95 }), { cast: false });
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}

/** Flat slab with an optional repeated speckle texture. */
export function slab(kit, w, h, d, color, { speckle = null, repeat = 8, r = 0.04 } = {}) {
  if (!speckle) return kit.box(w, h, d, color, { r, cast: false });
  const tex = speckleTexture(color, speckle, { seed: Math.round(w + d) }).clone();
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, w / repeat), Math.max(1, d / repeat));
  tex.needsUpdate = true;
  return kit.box(w, h, d, '#FFFFFF', { r, map: tex, roughness: 0.92, cast: false });
}

/** A bank of stylised clouds far in the background. Returns { group, update }. */
export function cloudBank(kit, placements) {
  const g = new THREE.Group();
  g.name = 'clouds';
  const items = placements.map(([x, y, z, s, speed = 0.6]) => {
    const c = cloud(kit, { scale: s });
    c.position.set(x, y, z);
    g.add(c);
    return { c, x, speed };
  });
  return {
    group: g,
    update(worldTime) {
      for (const it of items) it.c.position.x = it.x + it.speed * worldTime;
    },
  };
}

/** Instanced falling petals/leaves inside a box. Returns { mesh, update }. */
export function fallingPetals(kit, { center = [0, 0, 0], size = [10, 8, 6], count = 30, colors = [P.pink, P.bubblegum, P.white], seed = 7 } = {}) {
  const geometry = kit.roundedBox(0.28, 0.05, 0.2, 0.02);
  const material = kit.mat('#FFFFFF', { roughness: 0.7, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.castShadow = false;
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const petals = Array.from({ length: count }, (_, i) => ({
    x: (rnd() - 0.5) * size[0], z: (rnd() - 0.5) * size[2], y0: rnd() * size[1],
    fall: 0.6 + rnd() * 0.6, sway: 0.3 + rnd() * 0.5, f: 1 + rnd() * 2, ph: rnd() * 6.28,
    color: colors[i % colors.length],
  }));
  petals.forEach((p, i) => mesh.setColorAt(i, new THREE.Color(p.color)));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3();
  function update(worldTime) {
    petals.forEach((p, i) => {
      const y = ((p.y0 - p.fall * worldTime) % size[1] + size[1]) % size[1];
      v.set(center[0] + p.x + p.sway * Math.sin(p.f * worldTime + p.ph), center[1] + y, center[2] + p.z + 0.3 * Math.cos(p.f * worldTime + p.ph));
      e.set(p.ph + worldTime * p.f, p.ph * 0.5 + worldTime, Math.sin(worldTime * p.f + p.ph));
      q.setFromEuler(e);
      m.compose(v, q, one);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { mesh, update };
}

/** Gentle wind sway for a list of tree groups. */
export function swayer(trees) {
  const base = trees.map((t) => ({ t, rz: t.rotation.z, rx: t.rotation.x, ph: t.position.x * 0.37 + t.position.z * 0.11 }));
  return (worldTime) => {
    for (const b of base) {
      b.t.rotation.z = b.rz + 0.018 * Math.sin(worldTime * 1.3 + b.ph);
      b.t.rotation.x = b.rx + 0.012 * Math.sin(worldTime * 1.1 + b.ph * 1.7);
    }
  };
}

export function place(object, x, y, z, rotY = 0, parent = null) {
  object.position.set(x, y, z);
  object.rotation.y = rotY;
  if (parent) parent.add(object);
  return object;
}
