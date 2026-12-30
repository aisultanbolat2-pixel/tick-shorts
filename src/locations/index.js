/**
 * Location registry. Each location is a compact film set: only what its shots
 * see. build(kit) returns { group, focus: [x,y,z], shadowRadius, update(worldTime) }.
 *
 * Coordinates are local to the location; the episode stage shows one location
 * at a time.
 */
import * as THREE from 'three';
import { PALETTE as P, courtTexture } from '../library/materials.js';
import {
  tree, bush, planter, lampPost, bench, hydrant, mailbox, streetSign, picketFence, chainFence,
  house, schoolBuilding, iceCreamStand, basketballHoop, bird,
} from '../library/props.js';
import { ground, slab, cloudBank, fallingPetals, swayer, place } from './common.js';

function bunting(kit, from, to, colors, count = 14, sag = 0.8) {
  const g = new THREE.Group();
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const geo = kit.geo('flag', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.35, 0); s.lineTo(0.35, 0); s.lineTo(0, -0.7); s.closePath();
    return new THREE.ShapeGeometry(s);
  });
  for (let i = 0; i < count; i += 1) {
    const u = (i + 0.5) / count;
    const p = a.clone().lerp(b, u);
    p.y -= sag * 4 * u * (1 - u);
    const f = kit.mesh(geo, kit.mat(colors[i % colors.length], { side: THREE.DoubleSide, roughness: 0.8 }), { cast: false });
    f.position.copy(p);
    f.lookAt(p.clone().add(new THREE.Vector3(0, 0, 1)));
    g.add(f);
  }
  return g;
}

// ---------------------------------------------------------------------------
// school_street: suburban street outside Sunny Hills Elementary.
// Street runs along X. Near sidewalk z in [-3, 4] (top y = 0), road z in
// [-12.25, -3.25] (top y = -0.25), far sidewalk z in [-18, -12.75].
// ---------------------------------------------------------------------------
function schoolStreet(kit) {
  const g = new THREE.Group();
  g.name = 'location:school_street';
  g.add(ground(kit));

  // Near sidewalk with tile seams and curb.
  g.add(place(slab(kit, 140, 0.4, 7, P.sidewalk, { speckle: '#9C958C', repeat: 6 }), 0, -0.2, 0.5));
  for (let x = -70; x <= 70; x += 2.4) g.add(place(kit.box(0.06, 0.02, 7, '#C4BDB4', { r: 0, cast: false }), x, 0.005, 0.5));
  g.add(place(kit.box(140, 0.02, 0.06, '#C4BDB4', { r: 0, cast: false }), 0, 0.005, 0.5));
  g.add(place(kit.box(140, 0.5, 0.5, P.curb, { r: 0.1, cast: false }), 0, -0.2, -3.0));
  // Road with markings.
  g.add(place(slab(kit, 140, 0.3, 9, P.asphalt, { speckle: '#2E323C', repeat: 5 }), 0, -0.4, -7.75));
  for (let x = -70; x <= 70; x += 4.5) g.add(place(kit.box(2.4, 0.02, 0.22, P.butter, { r: 0, cast: false }), x, -0.24, -7.75));
  for (const z of [-3.7, -11.8]) g.add(place(kit.box(140, 0.02, 0.16, P.asphaltLine, { r: 0, cast: false }), 0, -0.24, z));
  for (let i = 0; i < 8; i += 1) g.add(place(kit.box(0.8, 0.02, 7.6, P.asphaltLine, { r: 0, cast: false }), -20 + i * 1.5, -0.235, -7.75));
  // Far curb + sidewalk.
  g.add(place(kit.box(140, 0.5, 0.5, P.curb, { r: 0.1, cast: false }), 0, -0.2, -12.5));
  g.add(place(slab(kit, 140, 0.4, 5.3, P.sidewalk, { speckle: '#9C958C', repeat: 6 }), 0, -0.2, -15.4));

  // School across the street with its yard.
  const school = schoolBuilding(kit, { width: 32 });
  g.add(place(school.group, -14, 0, -27));
  g.add(place(slab(kit, 36, 0.1, 3.2, P.grass), -14, -0.05, -19.7));
  for (const [x0, x1] of [[-31, -17.5], [-10.5, 4]]) {
    const f = picketFence(kit, { length: x1 - x0 });
    g.add(place(f, (x0 + x1) / 2, 0, -18.3));
  }
  for (const x of [-28, -22, -6, 0]) g.add(place(bush(kit, { color: P.leafLight, flowers: x % 4 ? P.pink : P.butter, scale: 1.1 }), x, 0, -20.2));

  // Neighbouring houses.
  g.add(place(house(kit, { w: 11, h: 9, d: 8, wall: P.babyBlue, roof: P.navy, trim: P.white, doorColor: P.pink, shutters: P.white, flowerBox: P.pink }), 12, 0, -25));
  g.add(place(house(kit, { w: 10, h: 8.5, d: 8, wall: P.mint, roof: P.rose, trim: P.cream, doorColor: P.butter, awning: [P.butter, P.white], sign: 'BAKERY', storeys: 2 }), 25, 0, -24.5));
  g.add(place(house(kit, { w: 10, h: 9, d: 8, wall: P.lavender, roof: P.navy, trim: P.white, doorColor: P.turquoise, shutters: P.bubblegum, flowerBox: P.turquoise }), -38, 0, -25));
  g.add(place(house(kit, { w: 11, h: 8, d: 8, wall: P.butter, roof: P.turquoiseDeep, trim: P.white, doorColor: P.sky, shutters: P.sky }), -51, 0, -25));

  // Trees and street furniture.
  const trees = [];
  const addTree = (x, z, opts) => { const t = tree(kit, opts); trees.push(t); g.add(place(t, x, 0, z)); };
  addTree(-2.5, -17, { variant: 'blossom', scale: 1.05, seed: 1 });
  addTree(5.5, -17.2, { variant: 'green', scale: 1.0, seed: 2 });
  addTree(-26.5, -17.2, { variant: 'green', scale: 1.1, seed: 0 });
  addTree(-13, 5.5, { variant: 'blossom', scale: 1.1, seed: 2 });
  addTree(-25, 5.8, { variant: 'mint', scale: 1.0, seed: 1 });
  addTree(19, -17.3, { variant: 'blossom', scale: 0.95, seed: 0 });
  g.add(place(streetSign(kit, { kind: 'school' }), -8, 0, 3.4, 0.5));
  g.add(place(hydrant(kit), -5.5, 0, 3.2));
  g.add(place(planter(kit, { length: 3.2 }), -17, 0, 3.4));
  g.add(place(bench(kit), -20.5, 0, 3.1, Math.PI));
  g.add(place(lampPost(kit), -19, 0, -2.4));
  g.add(place(lampPost(kit), 15, 0, -2.4));
  g.add(place(lampPost(kit), 3, 0, -13.4));
  g.add(place(mailbox(kit), 9, 0, -14.2));
  g.add(place(streetSign(kit, { kind: 'street', text: 'MAPLE ST' }), -22, 0, -13.3));
  g.add(place(bench(kit, { color: P.sky }), 13, 0, -16.8));
  g.add(place(planter(kit, { length: 3, color: P.pink, flowers: [P.butter, P.white, P.lavender] }), -1, 0, -13.6));

  const clouds = cloudBank(kit, [
    [-40, 38, -140, 3.2, 0.8], [10, 48, -170, 4, 0.6], [55, 34, -130, 2.8, 0.9], [-80, 45, -160, 3.6, 0.7],
  ]);
  g.add(clouds.group);
  const petals = fallingPetals(kit, { center: [-6, 0.3, -14], size: [20, 9, 8], count: 34 });
  g.add(petals.mesh);
  const petalsNear = fallingPetals(kit, { center: [-10, 0.3, 3], size: [14, 9, 6], count: 18, seed: 11 });
  g.add(petalsNear.mesh);
  const birds = [bird(kit), bird(kit, { color: P.white })];
  birds.forEach((b, i) => g.add(place(b, -8 + i * 4, 15 + i * 1.6, -9 - i * 2)));
  const sway = swayer(trees);

  return {
    group: g,
    focus: [0, 0, -4],
    shadowRadius: 22,
    update(worldTime) {
      clouds.update(worldTime);
      petals.update(worldTime);
      petalsNear.update(worldTime);
      sway(worldTime);
      birds.forEach((b, i) => {
        b.position.x = -8 + i * 4 + 3.2 * worldTime;
        b.position.y = 15 + i * 1.6 + 0.3 * Math.sin(worldTime * 3 + i);
        b.userData.flap(Math.sin(worldTime * 14 + i * 1.7));
      });
    },
  };
}

// ---------------------------------------------------------------------------
// ice_cream_stand: small plaza with the pink kiosk facing +Z at the origin.
// ---------------------------------------------------------------------------
function iceCreamPlaza(kit) {
  const g = new THREE.Group();
  g.name = 'location:ice_cream_stand';
  g.add(ground(kit, { color: P.grass }));
  g.add(place(slab(kit, 60, 0.3, 40, '#EADFD6', { speckle: '#B9AA9E', repeat: 5 }), 0, -0.15, 6));
  // Checker tiles in front of the stand.
  for (let i = -6; i <= 6; i += 1) {
    for (let j = 0; j < 6; j += 1) {
      if ((i + j) % 2) g.add(place(kit.box(1.9, 0.02, 1.9, '#F6D5E0', { r: 0, cast: false }), i * 2, 0.005, 3.6 + j * 2));
    }
  }
  g.add(place(iceCreamStand(kit), 0, 0, 0));
  g.add(place(planter(kit, { length: 2.6, color: P.turquoise }), -7.2, 0, 2.6));
  g.add(place(planter(kit, { length: 2.6, color: P.turquoise }), 7.2, 0, 2.6));
  g.add(place(bunting(kit, [-14, 11, -2], [14, 11, -2], [P.pink, P.butter, P.sky, P.mint, P.white], 22, 1.2)));
  // Umbrella table.
  const table = new THREE.Group();
  table.add(place(kit.cylinder(0.08, 0.08, 6, P.white, { seg: 8 }), 0, 3, 0));
  const umb = kit.mesh(kit.geo('umb', () => new THREE.ConeGeometry(3.2, 1.3, 12, 1, true)), kit.mat(P.butter, { side: THREE.DoubleSide, roughness: 0.8 }));
  table.add(place(umb, 0, 6.2, 0));
  table.add(place(kit.cylinder(1.4, 1.4, 0.15, P.white, { seg: 20 }), 0, 2.4, 0));
  table.add(place(kit.cylinder(0.12, 0.3, 2.4, P.white, { seg: 10 }), 0, 1.2, 0));
  g.add(place(table, -10.5, 0, 7));
  const trees = [];
  for (const [x, z, v, s] of [[-14, -6, 'blossom', 1.2], [13, -5, 'green', 1.25], [18, 6, 'mint', 1.1], [-19, 8, 'green', 1.1]]) {
    const t = tree(kit, { variant: v, scale: s, seed: Math.abs(x) % 3 });
    trees.push(t);
    g.add(place(t, x, 0, z));
  }
  g.add(place(house(kit, { w: 12, h: 9, d: 8, wall: P.sky, roof: P.navy, trim: P.white, doorColor: P.butter, shutters: P.white, flowerBox: P.pink }), -6, 0, -22));
  g.add(place(house(kit, { w: 11, h: 10, d: 8, wall: P.lemon, roof: P.rose, trim: P.white, doorColor: P.turquoise, awning: [P.turquoise, P.white], sign: 'TOYS' }), 9, 0, -21));
  g.add(place(lampPost(kit, { color: P.turquoiseDeep }), 9.5, 0, 4.5));
  const clouds = cloudBank(kit, [[-30, 36, -120, 3, 0.8], [25, 42, -140, 3.6, 0.6], [70, 30, -110, 2.6, 0.9]]);
  g.add(clouds.group);
  const sway = swayer(trees);
  return { group: g, focus: [0, 2, 3], shadowRadius: 16, update(w) { clouds.update(w); sway(w); } };
}

// ---------------------------------------------------------------------------
// school_clock: the school facade and clock tower, framed for close-ups.
// ---------------------------------------------------------------------------
function schoolClock(kit) {
  const g = new THREE.Group();
  g.name = 'location:school_clock';
  g.add(ground(kit));
  g.add(place(slab(kit, 60, 0.3, 30, P.sidewalk, { speckle: '#9C958C', repeat: 6 }), 0, -0.15, 16));
  const school = schoolBuilding(kit, { width: 32 });
  g.add(place(school.group, 0, 0, 0));
  const trees = [];
  for (const [x, z, v, s] of [[-12, 8, 'blossom', 1.25], [12.5, 8.5, 'green', 1.3], [-21, 6, 'green', 1.2], [21, 6, 'blossom', 1.1]]) {
    const t = tree(kit, { variant: v, scale: s, seed: Math.abs(x) % 3 });
    trees.push(t);
    g.add(place(t, x, 0, z));
  }
  for (const x of [-6, 6]) g.add(place(bush(kit, { color: P.leafLight, flowers: P.pink, scale: 1.2 }), x, 0, 7.5));
  // Flag pole with a pastel flag.
  g.add(place(kit.cylinder(0.12, 0.14, 16, '#D9DEE5', { seg: 10, metalness: 0.5, roughness: 0.4 }), 16, 8, 10));
  const flag = kit.box(3.2, 2, 0.06, P.sky, { r: 0.03 });
  g.add(place(flag, 17.7, 14.6, 10));
  const birds = [bird(kit), bird(kit, { color: P.white }), bird(kit, { color: P.bubblegum })];
  // Frozen mid-flight inside the clock close-up, in front of the tower.
  const birdSpots = [[-2.1, 18.6, 9.0], [2.1, 12.4, 8.6], [1.2, 20.2, 8.2]];
  birds.forEach((b, i) => {
    g.add(place(b, ...birdSpots[i], [0.35, Math.PI - 0.4, 0.2][i]));
    b.scale.setScalar(1.35);
    b.userData.flap([0.9, -0.6, 0.3][i]);
    b.rotation.z = [0.15, -0.1, 0.25][i];
  });
  const clouds = cloudBank(kit, [[-30, 40, -90, 3.2, 0.8], [20, 52, -110, 3.8, 0.6], [55, 34, -80, 2.4, 0.9]]);
  g.add(clouds.group);
  const sway = swayer(trees);
  return { group: g, focus: [0, 8, 4], shadowRadius: 20, clockCenter: school.group.userData.clockCenter, update(w) { clouds.update(w); sway(w); } };
}

// ---------------------------------------------------------------------------
// basketball_court: turquoise school court; hoop at z = -8 facing +Z.
// ---------------------------------------------------------------------------
function basketballCourt(kit) {
  const g = new THREE.Group();
  g.name = 'location:basketball_court';
  g.add(ground(kit));
  g.add(place(slab(kit, 40, 0.3, 36, P.bubblegum), 0, -0.15, 2));
  const court = kit.mesh(kit.geo('court', () => new THREE.PlaneGeometry(24, 24)), kit.mat('#FFFFFF', { roughness: 0.7, map: courtTexture() }), { cast: false });
  court.rotation.x = -Math.PI / 2;
  court.position.set(0, 0.01, 2);
  g.add(court);
  const hoop = basketballHoop(kit);
  g.add(place(hoop, 0, 0, -9.6));
  for (const [x, z, ry, len] of [[0, -12.5, 0, 34], [-17, 2, Math.PI / 2, 30], [17, 2, Math.PI / 2, 30]]) {
    g.add(place(chainFence(kit, { length: len, height: 5.5 }), x, 0, z, ry));
  }
  const school = schoolBuilding(kit, { width: 36, wall: P.peach });
  g.add(place(school.group, -4, 0, -34));
  const trees = [];
  for (const [x, z, v, s] of [[-21, -16, 'green', 1.3], [19, -17, 'blossom', 1.2], [24, -4, 'mint', 1.2], [-24, 0, 'blossom', 1.15]]) {
    const t = tree(kit, { variant: v, scale: s, seed: Math.abs(x) % 3 });
    trees.push(t);
    g.add(place(t, x, 0, z));
  }
  // Bleacher bench and ball rack along the side.
  const bleacher = new THREE.Group();
  for (let i = 0; i < 3; i += 1) {
    bleacher.add(place(kit.box(9, 0.3, 1.1, [P.sky, P.butter, P.pink][i], { r: 0.08 }), 0, 0.8 + i * 0.9, -i * 1.1));
    bleacher.add(place(kit.box(9, 0.8 + i * 0.9, 0.2, P.metal, { r: 0.04 }), 0, (0.8 + i * 0.9) / 2, -i * 1.1 - 0.45));
  }
  g.add(place(bleacher, 13.5, 0, -6, -Math.PI / 2));
  g.add(place(bench(kit, { color: P.butter }), -13, 0, -4, Math.PI / 2));
  const mural = kit.box(12, 4, 0.3, P.lavender, { r: 0.1 });
  g.add(place(mural, 8, 2, -12.2));
  for (let i = 0; i < 5; i += 1) g.add(place(kit.ball(0.7, [P.butter, P.pink, P.sky, P.mint, P.white][i]), 3.5 + i * 2.2, 2 + Math.sin(i) * 0.6, -12.0));
  const clouds = cloudBank(kit, [[-30, 38, -120, 3, 0.8], [30, 46, -140, 3.8, 0.6], [70, 32, -110, 2.6, 0.9]]);
  g.add(clouds.group);
  const sway = swayer(trees);
  return { group: g, focus: [0, 2, -2], shadowRadius: 16, update(w) { clouds.update(w); sway(w); } };
}

export const LOCATIONS = Object.freeze({
  school_street: schoolStreet,
  ice_cream_stand: iceCreamPlaza,
  school_clock: schoolClock,
  basketball_court: basketballCourt,
});

export function buildLocation(name, kit) {
  const builder = LOCATIONS[name];
  if (!builder) throw new Error(`Unknown location "${name}" (known: ${Object.keys(LOCATIONS).join(', ')})`);
  return builder(kit);
}
