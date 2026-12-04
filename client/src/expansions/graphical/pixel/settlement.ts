/**
 * A Wander settlement (village, town or city) as raised isometric pixel
 * districts: the same districts, names and walls as the classic settlement
 * map. The party stands in the district it's in; the districts next to it are
 * the click targets for a walk, exactly as on the classic map.
 */
import { Canvas, P, axialDir, clockLight, weatherLayer, type WorldClock, heroLook, hash, rng, shade, type Drawing, type Pt } from "./engine";

export interface SDistrict { q: number; r: number; kind: string; name: string }
export interface SettlementInput {
  name: string;
  kind: string;
  flavor: string;
  at: { q: number; r: number };
  districts: SDistrict[];
  canMove: boolean;
  heroClass?: string | null;
  /** Wander's travel clock and weather, when the run keeps one. */
  clock?: WorldClock | null;
  seed?: string;
  /** What a district offers, for its hover label. */
  hint?: (kind: string) => string | undefined;
}

const S = 52;
const SQUASH = 0.56;
const Z = 12;
const hexDist = (aq: number, ar: number, bq: number, br: number) => (Math.abs(aq - bq) + Math.abs(aq + ar - bq - br) + Math.abs(ar - br)) / 2;
const DIRS = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]] as const; // pointy-top edges 0..5, starting top-right

const GROUND: Record<string, string> = {
  fields: "#a8c050", docks: P.water, fishmarket: P.water2, ferry: P.water, boardwalk: P.swamp,
  lumberyard: "#4b8a3a", lodge: "#4b8a3a", mine: "#9a958a", forge: "#8a7a6a", caravanserai: P.sand, cistern: P.sand,
  noble: "#c8d8a0", slums: "#9c8a6a", keep: "#a8a49a", temple: "#d8d4c4", square: P.path, market: P.path2, gate: P.path,
};
const FLAVOR: Record<string, string> = { plains: P.grass, forest: "#4b8a3a", mountain: "#8a8a7a", swamp: P.swamp, desert: P.sand, ocean: P.grass };

export function buildSettlement(inp: SettlementInput): Drawing {
  const flat = (q: number, r: number) => ({ x: S * Math.sqrt(3) * (q + r / 2), y: S * 1.5 * r * SQUASH });
  const xs = inp.districts.map((d) => flat(d.q, d.r).x), ys = inp.districts.map((d) => flat(d.q, d.r).y);
  const pad = 40, top = 150;
  const minX = Math.min(...xs) - S - pad, maxX = Math.max(...xs) + S + pad;
  const minY = Math.min(...ys) - S * SQUASH - top, maxY = Math.max(...ys) + S * SQUASH + 60;
  const W = Math.round(maxX - minX), H = Math.round(maxY - minY);
  const at = (q: number, r: number) => { const f = flat(q, r); return { x: f.x - minX, y: f.y - minY }; };
  const c = new Canvas(0, 0);
  const light = inp.clock ? clockLight(inp.clock.hour) : "day";
  const sky = light === "night" ? "#1b2040" : light === "dusk" ? "#b8587a" : light === "dawn" ? "#f2a65a"
    : inp.flavor === "desert" ? "#f0d890" : inp.flavor === "swamp" ? "#9db8a0" : P.sky;
  c.rect(0, 0, W, H, sky, { stroke: "none", sw: 0 });
  const hill = inp.flavor === "desert" ? "#d0a860" : inp.flavor === "mountain" ? "#6f6a78" : P.hill;
  c.poly([[0, 90], [W * 0.25, 60], [W * 0.5, 84], [W * 0.75, 50], [W, 80], [W, H], [0, H]], hill, { stroke: "none", sw: 0 });
  c.rect(0, 170, W, H - 170, shade(hill, -0.25), { stroke: "none", sw: 0 });

  const verts = (cx: number, cy: number, z: number): Pt[] => Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    return [cx + S * Math.cos(a), cy + S * SQUASH * Math.sin(a) - z] as Pt;
  });
  const cells = new Set(inp.districts.map((d) => `${d.q},${d.r}`));
  const walled = inp.kind !== "village";
  const sorted = [...inp.districts].sort((a, b) => at(a.q, a.r).y - at(b.q, b.r).y || at(a.q, a.r).x - at(b.q, b.r).x);
  const base = FLAVOR[inp.flavor] ?? P.grass;

  for (const d of sorted) {
    const { x, y } = at(d.q, d.r);
    const fill = GROUND[d.kind] ?? ((d.q + d.r) % 2 ? base : shade(base, -0.08));
    const t6 = verts(x, y, Z), b6 = verts(x, y, 0);
    c.poly([t6[0], t6[1], b6[1], b6[0]], shade(fill, -0.5), { sw: 1 });
    c.poly([t6[1], t6[2], b6[2], b6[1]], shade(fill, -0.35), { sw: 1 });
    c.poly([t6[2], t6[3], b6[3], b6[2]], shade(fill, -0.5), { sw: 1 });
    const here = d.q === inp.at.q && d.r === inp.at.r;
    c.poly(t6, fill, { sw: here ? 3 : 1, stroke: here ? "#ffffff" : P.line });
    // Walls (towns, cities) or a fence (villages) on every outside edge.
    for (let e = 0; e < 6; e++) {
      // vertex e and e+1 bound the edge facing DIRS[(e + 5) % 6] for these angles
      const [dq, dr] = DIRS[e];
      if (cells.has(`${d.q + dq},${d.r + dr}`)) continue;
      const a = t6[(e + 5) % 6], b = t6[e];
      if (walled) {
        const h = 14;
        c.poly([a, b, [b[0], b[1] - h], [a[0], a[1] - h]], e >= 1 && e <= 3 ? "#9badb7" : "#847e87", { sw: 1 });
      } else {
        for (let t = 0; t <= 1.001; t += 0.25) { const px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t; c.line([[px, py], [px, py - 10]], P.trunk, 3); }
        c.line([[a[0], a[1] - 7], [b[0], b[1] - 7]], P.wood2, 2);
      }
    }
    district(c, d, x, y - Z, hash(`${inp.seed ?? inp.name}:${d.q},${d.r}`));
  }

  // The party, in the district it's in.
  const cur = inp.districts.find((d) => d.q === inp.at.q && d.r === inp.at.r);
  if (cur) {
    const { x, y } = at(cur.q, cur.r);
    const fc = new Canvas(x - 34, y - Z + 18);
    fc.figure(0, 0, heroLook(inp.heroClass), { s: 1.2, ring: "#ffffff", tip: { label: "You", sub: `In ${cur.name}` } });
    c.shapes.push(...fc.shapes);
    c.tips.push(...fc.tips);
  }
  // Names, on top, and a hover label over each district's buildings.
  for (const d of sorted) {
    const { x, y } = at(d.q, d.r);
    const near = inp.canMove && hexDist(d.q, d.r, inp.at.q, inp.at.r) === 1;
    c.tipBox(x + (d.q === inp.at.q && d.r === inp.at.r ? 14 : 0), y - Z - 50, y - Z + 10, 30, d.name, inp.hint?.(d.kind), near ? `d:${d.q},${d.r}` : undefined);
    c.text(x, y - Z + 30, d.name.toUpperCase().slice(0, 18), d.q === inp.at.q && d.r === inp.at.r ? P.gold : "#ffffff", 7);
  }
  if (inp.canMove) {
    for (const d of inp.districts) {
      if (hexDist(d.q, d.r, inp.at.q, inp.at.r) !== 1) continue;
      const { x, y } = at(d.q, d.r);
      c.poly(verts(x, y, Z), "none", { stroke: P.gold, sw: 3, op: 0.9 });
      const dir = axialDir(d.q - inp.at.q, d.r - inp.at.r);
      if (dir) c.text(x, y - Z + 44, dir, P.gold, 9);
      c.hits.push({ id: `d:${d.q},${d.r}`, points: verts(x, y, Z) });
    }
  }
  if (inp.clock) weatherLayer(c, W, H, inp.clock.weather, inp.districts.length);
  if (light !== "day") {
    // Lamps in the windows, and the party's own light.
    for (const d of inp.districts) { const { x, y } = at(d.q, d.r); c.light(x, y - Z - 12, 60, 36, 0.5); }
  }
  c.compass(W - 56, 56, [0, -1], [1, 0], 20);
  return c.drawing(W, H, sky, `Pixel map of ${inp.name}, a ${inp.kind}, with ${inp.districts.length} districts. You're in ${cur?.name ?? "town"}.`, light === "night" ? 0.55 : light === "day" ? 0 : 0.22, light === "night" ? "#05060f" : "#3a1a30");
}

/** The buildings of one district, drawn around the top-centre (x, y) of its hex. */
function district(c: Canvas, d: SDistrict, x: number, y: number, seed: number) {
  const r = rng(seed);
  const house = (hx: number, hy: number, w: number, h: number, roof: string, wall: string = P.wall) => {
    c.rect(hx - w / 2, hy - h, w, h, wall, { sw: 2 });
    c.rect(hx - w / 2, hy - h, w / 3, h, shade(wall, -0.18), { stroke: "none", sw: 0 });
    c.poly([[hx - w / 2 - 4, hy - h], [hx, hy - h - w * 0.6], [hx + w / 2 + 4, hy - h]], roof);
    c.rect(hx - 3, hy - 10, 6, 10, P.trunk, { sw: 1 });
  };
  const roofs = [P.roofA, P.roofB, P.roofC];
  const R = () => roofs[Math.floor(r() * 3)];
  switch (d.kind) {
    case "tavern":
      house(x - 4, y + 4, 40, 24, P.roofA);
      c.line([[x + 18, y - 14], [x + 28, y - 14]], P.trunk, 3); c.rect(x + 22, y - 12, 10, 8, P.gold, { sw: 1 });
      c.rect(x - 14, y - 12, 6, 6, P.gold, { sw: 1 });
      break;
    case "inn":
      house(x, y + 4, 36, 34, P.roofB); c.rect(x - 12, y - 22, 6, 6, P.gold, { sw: 1 }); c.rect(x + 6, y - 22, 6, 6, P.gold, { sw: 1 });
      break;
    case "temple":
      house(x, y + 4, 34, 26, "#7a8fa3", "#f1e6c8"); c.line([[x, y - 42], [x, y - 58]], P.gold, 3); c.line([[x - 5, y - 52], [x + 5, y - 52]], P.gold, 3);
      break;
    case "keep": case "guild":
      c.rect(x - 14, y - 44, 28, 48, P.stone, { sw: 2 }); c.rect(x - 14, y - 44, 9, 48, shade(P.stone, -0.2), { stroke: "none", sw: 0 });
      for (let i = 0; i < 4; i++) c.rect(x - 14 + i * 8, y - 50, 5, 6, P.stone, { sw: 1 });
      if (d.kind === "guild") c.rect(x - 4, y - 36, 8, 12, P.roofB, { sw: 1 }); else c.rect(x - 3, y - 30, 6, 10, P.dark, { sw: 1 });
      break;
    case "gate":
      [-18, 18].forEach((dx) => { c.rect(x + dx - 8, y - 36, 16, 40, P.stone, { sw: 2 }); c.poly([[x + dx - 10, y - 36], [x + dx, y - 48], [x + dx + 10, y - 36]], P.roofA); });
      c.rect(x - 10, y - 26, 20, 6, P.stone, { sw: 1 });
      break;
    case "market": case "fishmarket": case "caravanserai":
      for (let i = 0; i < 3; i++) { const sx = x - 22 + i * 22, sy = y + (i % 2) * 6; c.rect(sx - 8, sy - 10, 16, 10, P.wood2, { sw: 1 }); c.poly([[sx - 11, sy - 10], [sx + 11, sy - 10], [sx + 8, sy - 18], [sx - 8, sy - 18]], ["#d95763", "#fbf236", "#5b6ee1"][i]); }
      break;
    case "smithy": case "forge":
      house(x - 8, y + 4, 30, 20, P.roofC, P.stone2); c.rect(x + 14, y - 6, 10, 6, "#3b3a45", { sw: 1 });
      c.poly([[x + 16, y - 6], [x + 22, y - 6], [x + 19, y - 16]], P.fire); c.light(x + 19, y - 8, 50, 30, 0.6);
      break;
    case "square": case "well": case "cistern":
      c.circ(x, y, 18, 9, P.stone, { sw: 2 }); c.circ(x, y - 2, 12, 5, P.water, { sw: 1 });
      if (d.kind === "square") c.line([[x, y - 2], [x, y - 18]], P.glass, 3);
      break;
    case "notice":
      c.line([[x - 8, y + 2], [x - 8, y - 22]], P.trunk, 3); c.line([[x + 8, y + 2], [x + 8, y - 22]], P.trunk, 3); c.rect(x - 12, y - 28, 24, 14, "#f4ebd6", { sw: 2 });
      house(x + 26, y + 10, 20, 14, R());
      break;
    case "stables":
      house(x - 6, y + 4, 40, 20, P.roofC, P.wood2);
      c.rect(x + 18, y - 4, 16, 8, P.fur, { sw: 1 }); c.rect(x + 30, y - 10, 6, 6, P.fur, { sw: 1 });
      break;
    case "library":
      house(x, y + 4, 34, 28, P.roofB, "#c9b89a"); c.rect(x - 10, y - 18, 20, 4, P.gold, { sw: 1 });
      break;
    case "noble":
      house(x, y + 6, 40, 30, P.gold, "#e8dcc0"); c.circ(x - 26, y + 4, 6, 4, P.leaf, { sw: 1 }); c.circ(x + 26, y + 4, 6, 4, P.leaf, { sw: 1 });
      break;
    case "slums":
      for (let i = 0; i < 4; i++) house(x - 24 + i * 16 + r() * 4, y + 6 - (i % 2) * 8, 12, 10, "#847e87", "#9c8a6a");
      break;
    case "docks": case "ferry": case "boardwalk":
      c.rect(x - 24, y - 4, 48, 8, P.wood2, { sw: 1 });
      for (let i = 0; i < 4; i++) c.line([[x - 20 + i * 13, y + 4], [x - 20 + i * 13, y + 10]], P.trunk, 3);
      if (d.kind !== "boardwalk") { c.poly([[x + 4, y - 14], [x + 28, y - 14], [x + 22, y - 6], [x + 10, y - 6]], P.wood); c.line([[x + 16, y - 14], [x + 16, y - 34]], P.trunk, 2); c.poly([[x + 17, y - 32], [x + 27, y - 18], [x + 17, y - 18]], "#f4ebd6", { sw: 1 }); }
      break;
    case "mine":
      c.poly([[x - 26, y + 4], [x - 10, y - 26], [x + 12, y - 30], [x + 28, y + 4]], P.stone2); c.poly([[x - 6, y + 4], [x - 6, y - 10], [x + 6, y - 14], [x + 6, y + 4]], P.dark, { sw: 1 });
      break;
    case "lumberyard":
      for (let i = 0; i < 3; i++) c.rect(x - 20, y - 4 - i * 6, 30, 6, P.wood2, { sw: 1 });
      c.rect(x + 18, y - 22, 6, 22, P.trunk, { sw: 1 }); c.circ(x + 21, y - 30, 14, 12, P.leaf);
      break;
    case "lodge":
      house(x, y + 4, 36, 20, P.roofC, P.wood2); c.circ(x + 28, y - 18, 12, 11, P.leaf2);
      break;
    case "fields":
      for (let i = 0; i < 4; i++) c.line([[x - 26 + i * 6, y + 6 - i * 3], [x + 6 + i * 6, y - 10 - i * 3]], "#6a8a2a", 3);
      house(x + 22, y + 4, 18, 14, R());
      break;
    default: // homes and anything new
      house(x - 16, y + 6, 22, 16, R()); house(x + 12, y + 2, 20, 18, R());
      if (r() > 0.4) house(x - 2, y + 14, 18, 12, R());
  }
}
