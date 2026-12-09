// Everdice 3D: builds the world. Three areas share one scene at different offsets:
// the overworld (Millbrook, the east road, the goblin camp, the Barrow Mouth),
// the Gilded Flagon's taproom, and the Barrow beneath the hill.
// One tile = one 5-foot square = one world unit.
import * as THREE from "three";

// ── noise ───────────────────────────────────────────────────────────────────
function hash2(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, s, o = 4) => { let t = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { t += a * vnoise(x * f, y * f, s + i); a *= 0.5; f *= 2; } return t; };
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

const C = (h) => new THREE.Color(h);
const PAL = {
  water: C(0x3f7fe0), sand: C(0xe3c27a), grass: C(0x6abe30), grass2: C(0x5cad2a), forest: C(0x3f8a34), road: C(0xc8925a),
  rock: C(0x8a8578), rock2: C(0x9a958a), snow: C(0xe8eef2), dirt: C(0x8f6a48), plank: C(0xb07a4f), plank2: C(0x9c6b44),
  stone: C(0x55535f), stone2: C(0x4a4954), wall: C(0x6a6878),
};

/** An Area: a tile grid with heights and blockers, placed at an offset in the scene. */
class Area {
  constructor(name, w, h, ox, oz) { this.name = name; this.w = w; this.h = h; this.ox = ox; this.oz = oz; this.heights = new Float32Array(w * h); this.block = new Uint8Array(w * h); this.indoor = false; this.group = new THREE.Group(); this.group.position.set(ox, 0, oz); }
  in(x, z) { return x >= 0 && z >= 0 && x < this.w && z < this.h; }
  hAt(x, z) { return this.in(x, z) ? this.heights[z * this.w + x] : 0; }
  blocked(x, z) { return !this.in(x, z) || this.block[z * this.w + x] > 0; }
  setBlock(x, z, v = 1) { if (this.in(x, z)) this.block[z * this.w + x] = v; }
  world(x, z) { return new THREE.Vector3(this.ox + x + 0.5, this.hAt(x, z), this.oz + z + 0.5); }
}

export function buildWorld(scene) {
  const areas = {}, interact = [], windows = [], lights = [], torches = [];
  const std = (color, o = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...o });

  // ── Overworld ─────────────────────────────────────────────────────────────
  const W = 160, H = 160;
  const ow = new Area("overworld", W, H, 0, 0);
  areas.overworld = ow;
  const TOWN = { x: 60, z: 82, r: 17 }, CAMP = { x: 117, z: 68, r: 7 }, MOUND = { x: 131, z: 80, r: 8 }, LAKE = { x: 28, z: 60, r: 13 };
  const roadZ = (x) => 82 - 3 * smooth(70, 124, x);
  const onRoad = (x, z) => (x >= 62 && x <= 125 && Math.abs(z - roadZ(x)) < 1.3) || (Math.abs(x - 60) < 1.3 && z <= 70 && z >= 30);
  const vh = new Float32Array((W + 1) * (H + 1));
  for (let z = 0; z <= H; z++) for (let x = 0; x <= W; x++) {
    let h = fbm(x / 28, z / 28, 11) * 9 - 2.2;
    h += 9 * smooth(30, 0, z);                         // mountains to the north
    h -= 10 * smooth(136, 156, z);                     // the sea to the south
    h -= 6 * smooth(6, 0, x) + 6 * smooth(154, 160, x); // and on either side
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z); h -= 7 * smooth(LAKE.r, LAKE.r - 6, dl);
    const dm = Math.hypot(x - MOUND.x, z - MOUND.z); h = Math.max(h, 2.4 + 4.2 * smooth(MOUND.r, 1, dm) - 0.3);
    const dt = Math.hypot(x - TOWN.x, z - TOWN.z); h = h + (2.2 - h) * smooth(TOWN.r, TOWN.r - 6, dt);
    const dc = Math.hypot(x - CAMP.x, z - CAMP.z); h = h + (2.6 - h) * smooth(CAMP.r, CAMP.r - 3, dc);
    if (onRoad(x, z) || onRoad(x - 1, z) || onRoad(x, z - 1)) h = h + (2.3 + 0.004 * (x - 60) - h) * 0.85;
    vh[z * (W + 1) + x] = h;
  }
  const V = (x, z) => vh[z * (W + 1) + x];
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const a = V(x, z), b = V(x + 1, z), c = V(x, z + 1), d = V(x + 1, z + 1);
    const avg = (a + b + c + d) / 4, slope = Math.max(a, b, c, d) - Math.min(a, b, c, d);
    ow.heights[z * W + x] = Math.max(avg, 0.15);
    if (avg < 0.35 || slope > 1.6 || avg > 8.5) ow.setBlock(x, z);
  }
  // Terrain mesh, flat-shaded, one colour per tile.
  {
    const pos = [], col = [];
    const tileCol = (x, z) => {
      const h = ow.heights[z * W + x], c0 = new THREE.Color();
      if (onRoad(x + 0.5, z + 0.5)) return c0.copy(PAL.road).offsetHSL(0, 0, (hash2(x, z, 3) - 0.5) * 0.04);
      if (h < 0.5) return c0.copy(PAL.sand);
      if (h < 0.9) return c0.copy(PAL.sand).lerp(PAL.grass, 0.4);
      if (h > 7.5) return c0.copy(PAL.snow);
      if (h > 5.6) return c0.copy((x + z) % 2 ? PAL.rock : PAL.rock2);
      if (Math.hypot(x - CAMP.x, z - CAMP.z) < 5) return c0.copy(PAL.dirt).lerp(PAL.grass, 0.3);
      const g = (x + z) % 2 ? PAL.grass : PAL.grass2;
      return c0.copy(g).offsetHSL(0, 0, (hash2(x, z, 5) - 0.5) * 0.05).lerp(PAL.forest, smooth(0.45, 0.7, fbm(x / 14, z / 14, 99)) * 0.6);
    };
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const a = [x, V(x, z), z], b = [x + 1, V(x + 1, z), z], c = [x, V(x, z + 1), z + 1], d = [x + 1, V(x + 1, z + 1), z + 1];
      const t = tileCol(x, z);
      for (const p of [a, c, b, b, c, d]) { pos.push(...p); col.push(t.r, t.g, t.b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.receiveShadow = true; m.name = "terrain";
    ow.group.add(m);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(W * 3, H * 3), new THREE.MeshLambertMaterial({ color: PAL.water, transparent: true, opacity: 0.82 }));
    water.rotation.x = -Math.PI / 2; water.position.set(W / 2, 0.3, H / 2); water.name = "water";
    ow.group.add(water);
  }

  // Buildings: walls, a gable roof, a door, windows that light up at night.
  const roofGeo = (w, d, rh) => {
    const g = new THREE.BufferGeometry();
    const v = [0, 0, 0, w, 0, 0, w / 2, rh, 0, 0, 0, d, w, 0, d, w / 2, rh, d];
    const i = [0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4];
    const pos = []; for (const k of i) pos.push(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]);
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  };
  const winMat = new THREE.MeshLambertMaterial({ color: 0x4a4030, emissive: 0x000000 });
  windows.push(winMat);
  function building(x0, z0, w, d, h, wall, roof, door, label) {
    const y = ow.hAt(x0 + Math.floor(w / 2), z0 + Math.floor(d / 2));
    const b = new THREE.Group(); b.position.set(x0, y, z0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(wall)); body.position.set(w / 2, h / 2, d / 2); body.castShadow = true; body.receiveShadow = true;
    const r = new THREE.Mesh(roofGeo(w + 0.6, d + 0.6, 1.6), std(roof)); r.position.set(-0.3, h, -0.3); r.castShadow = true;
    b.add(body, r);
    for (let i = 1; i < w; i += 2) { const wi = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.05), winMat); wi.position.set(i + 0.5, h * 0.6, d + 0.03); b.add(wi); }
    if (door) { const dm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.4, 0.06), std(0x663931)); dm.position.set(door.x - x0 + 0.5, 0.7, d + 0.04); b.add(dm); }
    ow.group.add(b);
    for (let zz = z0; zz < z0 + d; zz++) for (let xx = x0; xx < x0 + w; xx++) ow.setBlock(xx, zz, 2);
    if (label) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.08), std(0x8f563b)); s.position.set(w / 2, h - 0.2, d + 0.12); b.add(s);
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.25, 0.1), std(0xfbf236, { emissive: 0x3a3000 })); s2.position.set(w / 2, h - 0.2, d + 0.16); b.add(s2);
    }
    return b;
  }
  building(50, 72, 8, 5, 2.4, 0xc9a27a, 0xac3232, { x: 54 }, "The Gilded Flagon");
  building(67, 69, 6, 6, 3.2, 0xe8dcc0, 0x5b6ee1, { x: 69 }, null); // temple
  { const t = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3, 1.2), std(0xe8dcc0)); t.position.set(70, ow.hAt(70, 71) + 4.6, 71.5); ow.group.add(t);
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.9, 0.15), std(0xfbf236)); c1.position.set(70, ow.hAt(70, 71) + 6.5, 71.5); ow.group.add(c1); }
  building(46, 86, 4, 4, 2, 0xc9a27a, 0x8f563b, { x: 47 });
  building(64, 90, 5, 4, 2, 0xc9a27a, 0xac3232, { x: 66 });
  building(73, 84, 4, 4, 2, 0xb8b0a0, 0x5b6ee1, { x: 74 });
  building(40, 76, 4, 3, 1.8, 0xc9a27a, 0x8f563b, { x: 41 });
  building(56, 92, 4, 4, 2, 0xb8b0a0, 0xac3232, { x: 57 });
  // The well in the square.
  { const y = ow.hAt(60, 82); const w0 = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.8, 8), std(0x9badb7)); w0.position.set(60.5, y + 0.4, 82.5);
    const r0 = new THREE.Mesh(new THREE.ConeGeometry(1, 0.7, 4), std(0x5b6ee1)); r0.position.set(60.5, y + 2, 82.5); r0.rotation.y = Math.PI / 4;
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), std(0x663931)); p1.position.set(59.9, y + 1.1, 82.5); const p2 = p1.clone(); p2.position.x = 61.1;
    ow.group.add(w0, r0, p1, p2); ow.setBlock(60, 82, 2);
    interact.push({ area: "overworld", x: 60, z: 82, kind: "sign", name: "The well", text: "Cold, clear water. Someone has scratched a goblin's face into the stones, and a warning: EAST ROAD NOT SAFE." }); }
  // Market stalls.
  [[63, 78, 0xd95763], [65, 78, 0xfbf236]].forEach(([x, z, c]) => {
    const y = ow.hAt(x, z); const t = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 0.9), std(0xa86a45)); t.position.set(x + 0.5, y + 0.35, z + 0.5);
    const aw = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 1.2), std(c)); aw.position.set(x + 0.5, y + 1.6, z + 0.5); aw.rotation.x = 0.2;
    ow.group.add(t, aw); ow.setBlock(x, z, 2);
  });
  // A fence and fields for Hobb's farm.
  for (let x = 38; x < 48; x++) for (let z = 92; z < 100; z++) if ((x + z) % 2 === 0 && ow.hAt(x, z) > 0.6) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.5, 0.15), std(0x9acd32)); s.position.set(x + 0.5, ow.hAt(x, z) + 0.25, z + 0.5); ow.group.add(s);
  }

  // Trees, as instances: oaks and pines, kept off the town, road, camp and fields.
  {
    const spots = [];
    for (let z = 2; z < H - 2; z++) for (let x = 2; x < W - 2; x++) {
      const h = ow.hAt(x, z);
      if (ow.blocked(x, z) || h < 1 || h > 6.5) continue;
      if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.r + 1 || Math.hypot(x - CAMP.x, z - CAMP.z) < CAMP.r + 1 || Math.hypot(x - MOUND.x, z - MOUND.z) < MOUND.r + 2) continue;
      if (onRoad(x + 0.5, z + 0.5) || onRoad(x + 2, z + 0.5) || onRoad(x - 1, z + 0.5) || (x >= 37 && x <= 48 && z >= 91 && z <= 100)) continue;
      const dense = fbm(x / 14, z / 14, 99);
      const p = dense > 0.55 ? 0.42 : dense > 0.45 ? 0.12 : 0.025;
      if (hash2(x, z, 77) < p) spots.push([x, z, h, h > 4.2 || hash2(x, z, 8) < 0.35]);
    }
    const n = spots.length, trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 1, 5), std(0x663931), n);
    const oaks = spots.filter((s) => !s[3]), pines = spots.filter((s) => s[3]);
    const oak = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.85, 0), std(0x37946e), oaks.length);
    const pine = new THREE.InstancedMesh(new THREE.ConeGeometry(0.7, 2, 6), std(0x2a7a58), pines.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    let oi = 0, pi = 0;
    spots.forEach(([x, z, h, isPine], i) => {
      const s = 0.8 + hash2(x, z, 9) * 0.5, jx = x + 0.5 + (hash2(x, z, 1) - 0.5) * 0.3, jz = z + 0.5 + (hash2(x, z, 2) - 0.5) * 0.3;
      m4.compose(new THREE.Vector3(jx, h + 0.5 * s, jz), q, sc.set(s, s, s)); trunk.setMatrixAt(i, m4);
      if (isPine) { m4.compose(new THREE.Vector3(jx, h + 1.7 * s, jz), q, sc.set(s, s, s)); pine.setMatrixAt(pi++, m4); }
      else { m4.compose(new THREE.Vector3(jx, h + 1.5 * s, jz), q.setFromEuler(new THREE.Euler(0, hash2(x, z, 4) * 6, 0)), sc.set(s, s * 0.95, s)); oak.setMatrixAt(oi++, m4); q.identity(); }
      ow.setBlock(x, z, 3);
    });
    for (const im of [trunk, oak, pine]) { im.castShadow = true; im.instanceMatrix.needsUpdate = true; ow.group.add(im); }
  }

  // The goblin camp: tents, a fire, a stolen-hen coop.
  {
    const y = ow.hAt(CAMP.x, CAMP.z);
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 5), new THREE.MeshBasicMaterial({ color: 0xff9a3c })); fire.position.set(CAMP.x + 0.5, y + 0.4, CAMP.z + 0.5);
    ow.group.add(fire); torches.push(fire); ow.setBlock(CAMP.x, CAMP.z, 2);
    const fl = new THREE.PointLight(0xff9a3c, 2.5, 9, 1.6); fl.position.set(CAMP.x + 0.5, y + 1.2, CAMP.z + 0.5); ow.group.add(fl); lights.push(fl);
    [[CAMP.x - 3, CAMP.z - 2], [CAMP.x + 2, CAMP.z - 3]].forEach(([x, z]) => {
      const t = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.5, 4), std(0x8a7a5a)); t.position.set(x + 0.5, ow.hAt(x, z) + 0.75, z + 0.5); t.rotation.y = Math.PI / 4;
      ow.group.add(t); ow.setBlock(x, z, 2);
    });
    const coop = new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 1), std(0xa86a45)); coop.position.set(CAMP.x + 3.5, ow.hAt(CAMP.x + 3, CAMP.z + 1) + 0.3, CAMP.z + 1.5); ow.group.add(coop); ow.setBlock(CAMP.x + 3, CAMP.z + 1, 2);
    interact.push({ area: "overworld", x: CAMP.x + 3, z: CAMP.z + 1, kind: "sign", name: "A crude coop", text: "Six of Millbrook's hens, alive and very cross. Captain Mara will want to know.", flag: "hens_found" });
  }
  // The Barrow Mouth: a stone arch in the side of the mound.
  {
    const x = 124, z = 80, y = ow.hAt(x, z);
    const arch = new THREE.Group(); arch.position.set(x + 0.5, y, z + 0.5);
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.4, 0.6), std(0x847e87)); p1.position.set(0.3, 1.2, -1.1);
    const p2 = p1.clone(); p2.position.z = 1.1;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 2.9), std(0x847e87)); lintel.position.set(0.3, 2.6, 0);
    const dark = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 1.6), new THREE.MeshBasicMaterial({ color: 0x05040a })); dark.position.set(0.65, 1.1, 0);
    arch.add(p1, p2, lintel, dark); ow.group.add(arch);
    for (let zz = z - 1; zz <= z + 1; zz++) ow.setBlock(x + 1, zz, 2);
    ow.block[z * W + x] = 0;
  }
  scene.add(ow.group);

  // ── The Gilded Flagon (interior) ──────────────────────────────────────────
  const tv = new Area("tavern", 14, 11, 1000, 1000); tv.indoor = true; areas.tavern = tv;
  {
    const g = tv.group;
    for (let z = 0; z < tv.h; z++) for (let x = 0; x < tv.w; x++) {
      const edge = x === 0 || z === 0 || x === tv.w - 1 || z === tv.h - 1;
      tv.heights[z * tv.w + x] = 0;
      if (edge) { tv.setBlock(x, z, 2); const tall = z === 0 || x === 0; if (z === tv.h - 1 && x === 6) continue;
        const w = new THREE.Mesh(new THREE.BoxGeometry(1, tall ? 2.6 : 0.4, 1), std(tall ? 0xc9a27a : 0xa88a6a)); w.position.set(x + 0.5, tall ? 1.3 : 0.2, z + 0.5); g.add(w); }
      else { const f = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), std((x + z) % 2 ? 0xb07a4f : 0x9c6b44)); f.position.set(x + 0.5, -0.05, z + 0.5); f.receiveShadow = true; g.add(f); }
    }
    tv.block[(tv.h - 1) * tv.w + 6] = 0; // the door
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4, 0.9, 0.8), std(0xa86a45)); bar.position.set(10, 0.45, 2.5); g.add(bar);
    for (let x = 8; x < 12; x++) tv.setBlock(x, 2, 2);
    for (let i = 0; i < 8; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.35, 0.15), std([0x76428a, 0x37946e, 0xac3232, 0xfbf236][i % 4])); b.position.set(8.3 + i * 0.45, 1.6, 0.6); g.add(b); }
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(4, 0.1, 0.4), std(0x8f563b)); shelf.position.set(10, 1.4, 0.6); g.add(shelf);
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.8, 2), std(0x847e87)); hearth.position.set(0.9, 0.9, 5); g.add(hearth); tv.setBlock(1, 4, 2); tv.setBlock(1, 5, 2);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 5), new THREE.MeshBasicMaterial({ color: 0xff9a3c })); flame.position.set(1.3, 0.35, 5); g.add(flame); torches.push(flame);
    const fl = new THREE.PointLight(0xffa040, 3, 10, 1.4); fl.position.set(2, 1.2, 5); g.add(fl); lights.push(fl);
    const lamp = new THREE.PointLight(0xffd080, 2, 12, 1.4); lamp.position.set(7, 2.2, 6); g.add(lamp); lights.push(lamp);
    [[4, 6], [8, 7], [4, 3]].forEach(([x, z]) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 10), std(0xa86a45)); t.position.set(x + 0.5, 0.75, z + 0.5);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 6), std(0x663931)); leg.position.set(x + 0.5, 0.35, z + 0.5);
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.18, 6), std(0xe6c06a)); mug.position.set(x + 0.7, 0.9, z + 0.4);
      g.add(t, leg, mug); tv.setBlock(x, z, 2);
    });
    [[12, 8], [12, 7]].forEach(([x, z]) => { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.8, 8), std(0x8f563b)); k.position.set(x + 0.5, 0.4, z + 0.5); g.add(k); tv.setBlock(x, z, 2); });
    const stair = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, 2), std(0x8f563b)); stair.position.set(12.5, 0.6, 4.5); g.add(stair); tv.setBlock(12, 4, 2); tv.setBlock(12, 5, 2);
    interact.push({ area: "tavern", x: 12, z: 4, kind: "sign", name: "Stairs to the rooms", text: "The rooms upstairs are Agna's to rent. Ask her about a ROOM." });
    scene.add(g);
  }

  // ── The Barrow (dungeon) ──────────────────────────────────────────────────
  const MAP = [
    "##########################################",
    "#.....######...........####..............#",
    "#.....######...........####..............#",
    "#.E...+....^........s..D..+..............#",
    "#.....######...........####..............#",
    "#.....######...........####..............#",
    "###S##########.#############.............#",
    "###.##########.#############.............#",
    "###.##########.#############..........P..#",
    "###.##########.#############.............#",
    "###.######.........#########.............#",
    "###.######.........#############.#########",
    "###.######.......c.#############.#########",
    "#........#.........#############.#########",
    "#........#############################...#",
    "#........#############################...#",
    "#....k...#################################",
    "#........#################################",
    "##########################################",
  ];
  const DW = MAP[0].length, DH = MAP.length;
  const bw = new Area("barrow", DW, DH, 2000, 2000); bw.indoor = true; bw.dark = true; areas.barrow = bw;
  {
    const g = bw.group;
    const floorMat = std(0x45444f), floor2 = std(0x3b3a45), wallMat = std(0x5d5a68), capMat = std(0x3a3846);
    let nWall = 0; const wallSpots = [];
    for (let z = 0; z < DH; z++) for (let x = 0; x < DW; x++) {
      const ch = MAP[z][x];
      if (ch === "#") {
        bw.setBlock(x, z, 2);
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dz]) => MAP[z + dz]?.[x + dx] && MAP[z + dz][x + dx] !== "#");
        if (near) { wallSpots.push([x, z]); nWall++; }
        continue;
      }
      const f = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), (x * 7 + z * 3) % 5 === 0 ? floor2 : floorMat); f.position.set(x + 0.5, -0.05, z + 0.5); f.receiveShadow = true; g.add(f);
    }
    const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 2.2, 1), wallMat, nWall);
    const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.02, 0.08, 1.02), capMat, nWall);
    const m4 = new THREE.Matrix4();
    wallSpots.forEach(([x, z], i) => { m4.makeTranslation(x + 0.5, 1.1, z + 0.5); walls.setMatrixAt(i, m4); m4.makeTranslation(x + 0.5, 2.22, z + 0.5); caps.setMatrixAt(i, m4); });
    walls.castShadow = true; walls.receiveShadow = true; g.add(walls, caps);
    const sconce = (x, z) => {
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 5), new THREE.MeshBasicMaterial({ color: 0xff9a3c })); t.position.set(x, 1.6, z); g.add(t); torches.push(t);
      const l = new THREE.PointLight(0xff9a3c, 1.6, 7, 1.8); l.position.set(x, 1.5, z); g.add(l); lights.push(l);
    };
    sconce(3.5, 1.1); sconce(19.5, 1.1); sconce(38.5, 1.1);
    for (let z = 0; z < DH; z++) for (let x = 0; x < DW; x++) {
      const ch = MAP[z][x];
      if (ch === "E") {
        const st = new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 1), std(0x7c7888)); st.position.set(x + 0.5, 0.3, z - 0.5); g.add(st);
        interact.push({ area: "barrow", x, z, kind: "door", name: "Stairs up to daylight", to: { area: "overworld", x: 122, z: 80 } });
      }
      if (ch === "+") { const d = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.8, 1), std(0x663931)); d.position.set(x + 0.5, 0.9, z + 0.5); g.add(d); d.userData.open = true; d.rotation.y = 1.2; }
      if (ch === "D") {
        const d = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.9, 1), std(0x4a2a1a)); d.position.set(x + 0.5, 0.95, z + 0.5); g.add(d);
        bw.setBlock(x, z, 4);
        interact.push({ area: "barrow", x, z, kind: "lockdoor", name: "An iron-bound door", dc: 15, forceDc: 17, mesh: d });
      }
      if (ch === "S") {
        const d = new THREE.Mesh(new THREE.BoxGeometry(1, 2.2, 1), wallMat); d.position.set(x + 0.5, 1.1, z + 0.5); g.add(d);
        bw.setBlock(x, z, 4);
        interact.push({ area: "barrow", x, z, kind: "secret", name: "A loose stone", dc: 15, mesh: d, hidden: true });
      }
      if (ch === "^") interact.push({ area: "barrow", x, z, kind: "trap", name: "A pressure plate", dc: 14, save: { a: "dex", dc: 12, dmg: "2d6", type: "piercing" }, hidden: true });
      if (ch === "c" || ch === "k") {
        const chest = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.55), std(0xa86a45)); body.position.y = 0.25;
        const lid = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.57), std(0x8f563b)); lid.position.y = 0.55;
        const lock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.05), std(0xfbf236)); lock.position.set(0, 0.35, 0.29);
        chest.add(body, lid, lock); chest.position.set(x + 0.5, 0, z + 0.5); g.add(chest); bw.setBlock(x, z, 2);
        interact.push({ area: "barrow", x, z, kind: "chest", name: ch === "k" ? "An old cache, half buried" : "A locked chest", dc: ch === "k" ? 10 : 12, lid,
          loot: ch === "k" ? { gold: 60, items: [{ id: "potion", name: "Potion of Healing", qty: 2 }, { id: "ring", name: "Ring of Protection (+1 AC)", qty: 1 }] } : { gold: 35, items: [{ id: "potion", name: "Potion of Healing", qty: 1 }] } });
      }
      if (ch === "P") {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.6, 0.2), std(0x663931)); post.position.set(x + 0.9, 0.8, z + 0.5); g.add(post);
      }
    }
    bw.MAP = MAP;
    scene.add(g);
  }

  // Doors between areas.
  interact.push({ area: "overworld", x: 54, z: 77, kind: "door", name: "The Gilded Flagon", to: { area: "tavern", x: 6, z: 9 } });
  interact.push({ area: "tavern", x: 6, z: 10, kind: "door", name: "Out to Millbrook", to: { area: "overworld", x: 54, z: 78 } });
  interact.push({ area: "overworld", x: 124, z: 80, kind: "door", name: "The Barrow Mouth", to: { area: "barrow", x: 2, z: 3 }, needs: null });
  interact.push({ area: "overworld", x: 69, z: 75, kind: "sign", name: "Temple of the Morning Lord", text: "Brother Aldo keeps the doors open to all. Healing for those in need, for an offering." });
  interact.push({ area: "overworld", x: 60, z: 70, kind: "sign", name: "Signpost", text: "North: Highpass (closed for winter). East: the old road to the Barrow Mouth. Travellers, keep to the road by day." });
  { const y = ow.hAt(60, 70); const p = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.6, 0.15), std(0x663931)); p.position.set(60.5, y + 0.8, 70.5);
    const s = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 0.08), std(0xc9a27a)); s.position.set(60.9, y + 1.35, 70.5); ow.group.add(p, s); ow.setBlock(60, 70, 2); }

  return { areas, interact, windows, lights, torches, TOWN, CAMP, MOUND };
}
