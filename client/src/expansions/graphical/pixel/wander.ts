/**
 * The Wander hex crawl as raised isometric pixel hexes. Same hexes, same
 * terrain (shared/wander/terrain.ts), same route and markers as the classic
 * map; the party stands on the hex it's on, and the six neighbours are the
 * click targets for a move, exactly as on the classic map.
 */
import { Canvas, P, axialDir, clockLight, weatherLayer, type WorldClock, heroLook, rng, shade, hash, type Drawing, type Pt } from "./engine";

export type WTerrain = "plains" | "forest" | "mountain" | "swamp" | "desert" | "ocean";
export interface WHex { q: number; r: number; explored: boolean; isCurrent: boolean; isAdjacent: boolean; terrain: WTerrain }
export interface WGlyph { glyph: string; title?: string; label?: string }

export const TERRAIN_WORD: Record<WTerrain, string> = { plains: "Plains", forest: "Forest", mountain: "Mountains", swamp: "Swamp", desert: "Desert", ocean: "Coast & sea" };

export interface WanderInput {
  hexes: WHex[];
  current: { q: number; r: number };
  route: string[];
  glyphAt: (h: WHex) => WGlyph | null;
  canMove: boolean;
  sight?: number;
  view?: number;
  heroClass?: string | null;
  /** Wander's travel clock and weather, when the run keeps one. */
  clock?: WorldClock | null;
}

const S = 34;
const SQUASH = 0.56;
const TOP: Record<WTerrain, [string, string]> = {
  plains: [P.grass, P.grass2], forest: ["#4b8a3a", "#437d33"], mountain: ["#9a958a", "#8a8578"],
  swamp: [P.swamp, P.swamp2], desert: [P.sand, P.sand2], ocean: [P.water, P.water2],
};
const RISE: Record<WTerrain, number> = { ocean: 4, swamp: 8, plains: 12, desert: 12, forest: 14, mountain: 22 };

export const hexDist = (aq: number, ar: number, bq: number, br: number) => (Math.abs(aq - bq) + Math.abs(aq + ar - bq - br) + Math.abs(ar - br)) / 2;

export function buildWander(inp: WanderInput): Drawing {
  const sight = inp.sight ?? 3;
  const view = Math.ceil(inp.view ?? 4.5);
  const { q: cq, r: cr } = inp.current;
  const shown = inp.hexes.filter((h) => hexDist(h.q, h.r, cq, cr) <= view);
  const flat = (q: number, r: number) => ({ x: S * Math.sqrt(3) * (q - cq + (r - cr) / 2), y: S * 1.5 * (r - cr) * SQUASH });
  const xs = shown.map((h) => flat(h.q, h.r).x), ys = shown.map((h) => flat(h.q, h.r).y);
  const pad = 40, top = 120;
  const minX = Math.min(0, ...xs) - S - pad, maxX = Math.max(0, ...xs) + S + pad;
  const minY = Math.min(0, ...ys) - S * SQUASH - top, maxY = Math.max(0, ...ys) + S * SQUASH + 50;
  const W = Math.round(maxX - minX), H = Math.round(maxY - minY);
  const at = (q: number, r: number) => { const f = flat(q, r); return { x: f.x - minX, y: f.y - minY }; };

  const c = new Canvas(0, 0);
  c.rect(0, 0, W, H, "#141a2a", { stroke: "none", sw: 0 });
  const verts = (cx: number, cy: number, z: number): Pt[] => Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    return [cx + S * Math.cos(a), cy + S * SQUASH * Math.sin(a) - z] as Pt;
  });

  const sorted = [...shown].sort((a, b) => at(a.q, a.r).y - at(b.q, b.r).y || at(a.q, a.r).x - at(b.q, b.r).x);
  const known = (h: WHex) => h.explored || hexDist(h.q, h.r, cq, cr) <= sight;
  for (const h of sorted) {
    const { x, y } = at(h.q, h.r);
    const k = known(h);
    if (!k) {
      c.poly(verts(x, y, 0), "#1f2638", { stroke: "#2c3450", sw: 1 });
      continue;
    }
    const z = RISE[h.terrain];
    const [ta, tb] = TOP[h.terrain];
    const fill = (h.q + h.r) % 2 ? ta : tb;
    const top6 = verts(x, y, z), base6 = verts(x, y, 0);
    const side = shade(fill, -0.35), side2 = shade(fill, -0.5);
    // the three faces you can see: right, front-right, front-left
    c.poly([top6[0], top6[1], base6[1], base6[0]], side2, { sw: 1 });
    c.poly([top6[1], top6[2], base6[2], base6[1]], side, { sw: 1 });
    c.poly([top6[2], top6[3], base6[3], base6[2]], side2, { sw: 1 });
    c.poly(top6, h.explored ? fill : shade(fill, -0.25), { sw: h.isCurrent ? 3 : 1, stroke: h.isCurrent ? "#ffffff" : P.line });
    const cy = y - z;
    const r = rng(hash(`${h.q},${h.r}`));
    if (h.terrain === "forest") {
      for (let i = 0; i < 3; i++) { const dx = (r() - 0.5) * 30, dy = (r() - 0.5) * 12; drawMiniTree(c, x + dx, cy + dy + 2, r() > 0.5); }
    } else if (h.terrain === "mountain") {
      c.poly([[x - 22, cy + 6], [x - 4, cy - 30], [x + 14, cy + 6]], "#847e87");
      c.poly([[x - 9, cy - 20], [x - 4, cy - 30], [x + 1, cy - 20]], P.snow, { sw: 1 });
      c.poly([[x + 2, cy + 6], [x + 14, cy - 16], [x + 24, cy + 6]], "#6f6a78");
    } else if (h.terrain === "swamp") {
      c.circ(x - 8, cy + 2, 10, 4, P.water, { sw: 1 });
      c.line([[x + 10, cy + 4], [x + 10, cy - 10]], P.leaf2, 2);
      c.line([[x + 14, cy + 4], [x + 15, cy - 8]], P.leaf2, 2);
    } else if (h.terrain === "desert") {
      c.poly([[x - 20, cy + 6], [x - 6, cy - 4], [x + 8, cy + 6]], P.sand2, { sw: 1 });
    } else if (h.terrain === "ocean") {
      c.line([[x - 12, cy], [x - 6, cy - 3], [x, cy]], "#cbdbfc", 2, 0.8);
      c.line([[x + 4, cy + 6], [x + 10, cy + 3], [x + 16, cy + 6]], "#cbdbfc", 2, 0.8);
    } else if (r() > 0.6) {
      c.rect(x + (r() - 0.5) * 24, cy + (r() - 0.5) * 8, 4, 4, P.gold, { stroke: "none", sw: 0 });
    }
    const g = inp.glyphAt(h);
    const fwd = inp.canMove && h.isAdjacent && !h.isCurrent ? `h:${h.q},${h.r}` : undefined;
    if (g && !h.isCurrent) {
      if (g.label) {
        miniTown(c, x, cy);
        c.text(x, cy + 26, g.label.toUpperCase().slice(0, 16), "#ffffff", 8);
        c.tipBox(x, cy - 24, cy + 12, 26, g.label, g.title ?? TERRAIN_WORD[h.terrain], fwd);
      } else {
        c.line([[x + 12, cy + 4], [x + 12, cy - 26]], P.trunk, 3);
        c.rect(x + 12, cy - 30, 18, 14, "#f4ebd6", { sw: 2 });
        c.text(x + 21, cy - 19, g.glyph, P.line, 10);
        c.tipBox(x + 21, cy - 32, cy + 4, 14, g.title ?? "Something here", TERRAIN_WORD[h.terrain], fwd);
      }
    }
  }

  // The route walked, as a dotted red trail.
  const ok = new Set(shown.map((h) => `${h.q},${h.r}`));
  const terr = new Map<string, WTerrain>(shown.map((h) => [`${h.q},${h.r}`, h.terrain]));
  let prev: { q: number; r: number } | null = null;
  for (const key of inp.route) {
    const [q, r] = key.split(",").map(Number);
    if (prev && ok.has(key) && ok.has(`${prev.q},${prev.r}`) && hexDist(prev.q, prev.r, q, r) === 1) {
      const a = at(prev.q, prev.r), b = at(q, r);
      const za = RISE[terr.get(`${prev.q},${prev.r}`) ?? "plains"], zb = RISE[terr.get(key) ?? "plains"];
      for (let t = 0.2; t < 0.9; t += 0.2) c.rect(a.x + (b.x - a.x) * t - 2, a.y - za + (b.y - zb - a.y + za) * t - 2, 4, 4, "#d95763", { stroke: "none", sw: 0 });
    }
    prev = { q, r };
  }

  // The party.
  const cur = shown.find((h) => h.isCurrent);
  if (cur) {
    const { x, y } = at(cur.q, cur.r);
    const z = RISE[cur.terrain];
    const figC = new Canvas(x, y - z);
    figC.figure(0, 0, heroLook(inp.heroClass), { s: 1.1, tip: { label: "You", sub: [inp.heroClass, TERRAIN_WORD[cur.terrain]].filter(Boolean).join(" · ") } });
    c.shapes.push(...figC.shapes);
    c.tips.push(...figC.tips);
  }

  if (inp.canMove) {
    for (const h of shown) {
      if (!h.isAdjacent || h.isCurrent) continue;
      const { x, y } = at(h.q, h.r);
      const z = RISE[h.terrain];
      c.poly(verts(x, y, z), "none", { stroke: P.gold, sw: 2, op: 0.9 });
      const dir = axialDir(h.q - cq, h.r - cr);
      if (dir) c.text(x, y - z + 4, dir, P.gold, 9);
      c.hits.push({ id: `h:${h.q},${h.r}`, points: verts(x, y, z) });
    }
  }
  const light = inp.clock ? clockLight(inp.clock.hour) : "day";
  if (inp.clock) weatherLayer(c, W, H, inp.clock.weather, cq * 31 + cr);
  if (cur && light !== "day") { const { x, y } = at(cur.q, cur.r); c.light(x, y - 20, light === "night" ? 170 : 300, light === "night" ? 110 : 190, 0.4); }
  c.compass(W - 56, 56, [0, -1], [1, 0], 20);
  return c.drawing(W, H, "#141a2a", `Pixel map of the wilds around the party. Standing on ${cur?.terrain ?? "unknown"} country.`, light === "night" ? 0.62 : light === "day" ? 0 : 0.25, light === "night" ? "#05060f" : "#3a1a30");
}

function drawMiniTree(c: Canvas, x: number, y: number, pine: boolean) {
  c.rect(x - 2, y - 8, 4, 8, P.trunk, { sw: 1 });
  if (pine) c.poly([[x - 9, y - 6], [x, y - 28], [x + 9, y - 6]], P.leaf2, { sw: 1 });
  else c.circ(x, y - 15, 10, 10, P.leaf, { sw: 1 });
}

function miniTown(c: Canvas, x: number, y: number) {
  const hut = (hx: number, hy: number, roof: string) => {
    c.rect(hx - 8, hy - 10, 16, 10, P.wall, { sw: 1 });
    c.poly([[hx - 11, hy - 10], [hx, hy - 20], [hx + 11, hy - 10]], roof, { sw: 1 });
  };
  hut(x - 12, y + 2, P.roofA);
  hut(x + 10, y - 2, P.roofB);
  hut(x, y + 8, P.roofC);
}
