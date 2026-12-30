/**
 * tracks.js - pure timeline math shared by the episode stage and offline
 * tools (no three.js import, so Node scripts can use it directly):
 * keyframe channels, time windows, ground paths, the world clock and the
 * keyframed camera.
 */
export const DEG = Math.PI / 180;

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

export function ease(name) {
  return EASES[name ?? 'inOut'] ?? EASES.inOut;
}

export const keyCache = new WeakMap();
/** Keys that define `field`, in time order (cached per key array). */
export function keysWith(keys, field) {
  let m = keyCache.get(keys);
  if (!m) { m = new Map(); keyCache.set(keys, m); }
  if (!m.has(field)) m.set(field, keys.filter((k) => k[field] !== undefined));
  return m.get(field);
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

/** Value of a string field at t plus the previous one and the blend weight. */
export function blendedString(keys, field, t, fallback, defaultBlend = 0.25) {
  const ks = keysWith(keys, field).filter((k) => k.t <= t + 1e-9);
  if (!ks.length) return { a: fallback, b: fallback, k: 1, time: -Infinity };
  const cur = ks[ks.length - 1];
  const prev = ks.length > 1 ? ks[ks.length - 2][field] : fallback;
  const w = Math.min(1, Math.max(0, (t - cur.t) / Math.max(1e-6, cur.blend ?? defaultBlend)));
  return { a: prev, b: cur[field], k: EASES.inOut(w), time: cur.t };
}

/** Expand `position: [x, y, z]` keys into px/py/pz channels (once per array). */
export function expandKeys(keys = []) {
  for (const k of keys) {
    if (Array.isArray(k.position) && k.px === undefined) {
      [k.px, k.py, k.pz] = k.position;
    }
  }
  return keys;
}

/** Time windows [[from, to], ...]; undefined means always. */
export function inWindows(windows, t) {
  if (!windows) return true;
  return windows.some(([a, b]) => t >= a - 1e-9 && t < b - 1e-9);
}

export const lerp = (a, b, u) => a + (b - a) * u;
export const lerp3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];

// ---------------------------------------------------------------------------
// Paths: polylines on the ground walked at a given distance
// ---------------------------------------------------------------------------

export function makePath(points) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [x0, z0] = points[i - 1];
    const [x1, z1] = points[i];
    const len = Math.hypot(x1 - x0, z1 - z0);
    seg.push({ x0, z0, x1, z1, len, start: total });
    total += len;
  }
  return { points, seg, length: total };
}

export function pointOnPath(path, d) {
  const dd = Math.min(Math.max(0, d), path.length);
  for (const s of path.seg) {
    if (dd <= s.start + s.len + 1e-9) {
      const u = s.len > 0 ? (dd - s.start) / s.len : 0;
      return [s.x0 + (s.x1 - s.x0) * u, s.z0 + (s.z1 - s.z0) * u];
    }
  }
  const last = path.points[path.points.length - 1];
  return [last[0], last[1]];
}

/** Heading (radians) of the path around distance d, smoothed over corners. */
export function headingOnPath(path, d, window = 0.6) {
  const a = pointOnPath(path, Math.min(d, path.length - 0.02) - window);
  const b = pointOnPath(path, Math.min(d, path.length - 0.02) + window);
  const p0 = path.points[0];
  const p1 = path.points[path.points.length - 1];
  let dx = b[0] - a[0];
  let dz = b[1] - a[1];
  if (Math.hypot(dx, dz) < 1e-6) { dx = p1[0] - p0[0]; dz = p1[1] - p0[1]; }
  return Math.atan2(dx, dz);
}

/** Interpolate between angles (radians) the short way round. */
export function lerpAngle(a, b, u) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * u;
}

// ---------------------------------------------------------------------------
// World clock
// ---------------------------------------------------------------------------

/**
 * Freeze/resume events -> world time, freeze grade and pulse ages.
 * events: [{ type: 'timeFreeze' | 'timeResume', time, gradeIn, pulse }]
 */
export function createWorldClock(events = [], startFrozen = false) {
  const evs = events.filter((e) => e.type === 'timeFreeze' || e.type === 'timeResume').slice().sort((a, b) => a.time - b.time);
  return function at(t) {
    let world = 0;
    let running = !startFrozen;
    let last = 0;
    let current = null;
    for (const e of evs) {
      if (e.time > t + 1e-9) break;
      if (running) world += e.time - last;
      running = e.type === 'timeResume';
      last = e.time;
      current = e;
    }
    if (running) world += t - last;
    let grade = startFrozen ? 1 : 0;
    if (current) {
      const dur = current.gradeIn ?? 0.3;
      const k = dur > 0 ? Math.min(1, Math.max(0, (t - current.time) / dur)) : 1;
      const s = k * k * (3 - 2 * k);
      grade = current.type === 'timeFreeze' ? s : 1 - s;
    }
    return { worldTime: world, grade, frozen: !running };
  };
}

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

export function keyPosition(k) {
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

