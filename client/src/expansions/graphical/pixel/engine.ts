/**
 * The isometric pixel-art drawing kit for the Everdice Graphical expansion.
 *
 * Pure functions, no React: a scene builder calls these to push flat SVG
 * shapes (already painter-sorted by the caller), text, and light pools onto a
 * Canvas, and a tiny React component draws the result. Everything snaps to a
 * 4px grid with hard dark outlines, which is what makes it read as pixel art.
 */

export interface Shape { d: string; fill: string; stroke: string; sw: number; op: number }
export interface Txt { x: number; y: number; t: string; fill: string; size: number }
/** A pool of light cut out of the darkness, plus a warm glow drawn over it. */
export interface Light { x: number; y: number; rx: number; ry: number; gx: number; gy: number }
/** A clickable region (a tile, a hex, a figure), in screen pixels. */
export interface Hit { id: string; points: [number, number][] }
/**
 * A hover label over a figure or an item. `forward` names the click target
 * underneath (a square, a hex), so a label never swallows a click.
 */
export interface Tip { points: [number, number][]; label: string; sub?: string; forward?: string }

export interface Drawing {
  w: number;
  h: number;
  bg: string;
  shapes: Shape[];
  texts: Txt[];
  lights: Light[];
  /** How dark the unlit parts are (0 = no darkness layer). */
  darkness: number;
  darkColor: string;
  hits: Hit[];
  tips: Tip[];
  alt: string;
}

export const P = {
  sky: "#5fcde4", hill: "#4b8a3a", grass: "#6abe30", grass2: "#5cad2a", path: "#d9a066", path2: "#c8925a",
  stone: "#9badb7", stone2: "#847e87", wood: "#8f563b", wood2: "#a86a45", plank: "#b07a4f", plank2: "#9c6b44",
  wall: "#c9a27a", roofA: "#ac3232", roofB: "#5b6ee1", roofC: "#8f563b", leaf: "#37946e", leaf2: "#2a7a58",
  trunk: "#663931", dark: "#222034", line: "#1b1a2a", skin: "#eec39a", gold: "#fbf236", fire: "#ff9a3c",
  fire2: "#fbf236", water: "#3f7fe0", water2: "#5b8ef0", glass: "#9ee6f5", floorD: "#45444f", floorD2: "#3b3a45",
  dstone: "#5d5a68", sand: "#e3c27a", sand2: "#d4b06a", snow: "#e8eef2", swamp: "#5e7a3a", swamp2: "#4f6a30",
  foe: "#ac3232", gob: "#99e550", bone: "#e6dcc4", rot: "#7f9a6a", fur: "#7a5a3a", party: "#7fb2ff",
} as const;

/** Lighten (k > 0) or darken (k < 0) a #rrggbb colour. */
export function shade(hex: string, k: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k));
  return "#" + ch.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("");
}

/** A small stable hash, so the same place always gets the same trees and roofs. */
export function hash(s: string | number): number {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rng(seed: number): () => number {
  let a = seed || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export type Pt = [number, number];
type Style = { stroke?: string; sw?: number; op?: number };
const FLAT: Style = { stroke: "none", sw: 0 };

export class Canvas {
  shapes: Shape[] = [];
  texts: Txt[] = [];
  lights: Light[] = [];
  hits: Hit[] = [];
  tips: Tip[] = [];
  /** Tile size: TW wide, TH deep, TZ per unit of height. */
  constructor(public ox = 480, public oy = 120, public TW = 40, public TH = 20, public TZ = 40) {}

  static snap = (n: number) => Math.round(n / 4) * 4;

  I = (x: number, y: number, z = 0): Pt => [this.ox + (x - y) * this.TW, this.oy + (x + y) * this.TH - z * this.TZ];

  poly(pts: Pt[], fill: string, o: Style = {}) {
    const s = Canvas.snap;
    this.shapes.push({ d: "M" + pts.map((p) => `${s(p[0])},${s(p[1])}`).join("L") + "Z", fill, stroke: o.stroke ?? P.line, sw: o.sw ?? 2, op: o.op ?? 1 });
  }
  line(pts: Pt[], color: string, w: number, op = 1) {
    const s = Canvas.snap;
    this.shapes.push({ d: "M" + pts.map((p) => `${s(p[0])},${s(p[1])}`).join("L"), fill: "none", stroke: color, sw: w, op });
  }
  ring(cx: number, cy: number, rx: number, ry: number, n = 10): Pt[] {
    return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as Pt; });
  }
  circ(cx: number, cy: number, rx: number, ry: number, fill: string, o?: Style) { this.poly(this.ring(cx, cy, rx, ry), fill, o); }
  rect(x: number, y: number, w: number, h: number, fill: string, o?: Style) { this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, o); }
  text(x: number, y: number, t: string, fill = "#ffffff", size = 12) { this.texts.push({ x: Canvas.snap(x), y: Canvas.snap(y), t, fill, size }); }
  light(x: number, y: number, rx: number, ry: number, glow = 0.75) { this.lights.push({ x, y, rx, ry, gx: rx * glow, gy: ry * glow }); }

  tilePts(x: number, y: number, z = 0): Pt[] { return [this.I(x, y, z), this.I(x + 1, y, z), this.I(x + 1, y + 1, z), this.I(x, y + 1, z)]; }
  tile(x: number, y: number, fill: string, o?: Style, z = 0) { this.poly(this.tilePts(x, y, z), fill, o); }
  /** A block: its south face, east face and top. */
  box(x: number, y: number, w: number, d: number, h: number, top: string, south: string, east: string, o: Style = {}) {
    const I = this.I;
    this.poly([I(x, y + d), I(x + w, y + d), I(x + w, y + d, h), I(x, y + d, h)], south, o);
    this.poly([I(x + w, y), I(x + w, y + d), I(x + w, y + d, h), I(x + w, y, h)], east, o);
    this.poly([I(x, y, h), I(x + w, y, h), I(x + w, y + d, h), I(x, y + d, h)], top, o);
  }
  shadow(x: number, y: number, r: number) { const [cx, cy] = this.I(x, y); this.circ(cx + 4, cy + 2, r * 1.3, r * 0.6, "#000000", { ...FLAT, op: 0.25 }); }
  hpBar(cx: number, top: number, pct: number, color: string) {
    const p = Math.max(0, Math.min(1, pct));
    this.rect(cx - 16, top, 32, 6, P.dark, { stroke: "#ffffff", sw: 1 });
    if (p > 0) this.rect(cx - 15, top + 1, 30 * p, 4, color, FLAT);
  }

  // ── scenery ───────────────────────────────────────────────────────────────
  tree(x: number, y: number, s = 1, pine = false) {
    const [bx, by] = this.I(x, y);
    this.shadow(x, y, 20 * s);
    this.rect(bx - 5 * s, by - 30 * s, 10 * s, 30 * s, P.trunk);
    if (pine) {
      this.poly([[bx - 26 * s, by - 24 * s], [bx, by - 84 * s], [bx + 26 * s, by - 24 * s]], P.leaf2);
      this.poly([[bx - 20 * s, by - 48 * s], [bx, by - 96 * s], [bx + 20 * s, by - 48 * s]], P.leaf);
      return;
    }
    this.circ(bx, by - 52 * s, 30 * s, 28 * s, P.leaf);
    this.circ(bx - 10 * s, by - 62 * s, 13 * s, 11 * s, shade(P.leaf, 0.2), FLAT);
    this.circ(bx + 10 * s, by - 44 * s, 12 * s, 9 * s, P.leaf2, FLAT);
  }
  rock(x: number, y: number, s = 1) {
    const [cx, cy] = this.I(x, y);
    this.poly([[cx - 22 * s, cy], [cx - 14 * s, cy - 16 * s], [cx + 8 * s, cy - 20 * s], [cx + 20 * s, cy - 6 * s], [cx + 10 * s, cy + 6 * s]], P.stone);
    this.poly([[cx - 14 * s, cy - 16 * s], [cx + 8 * s, cy - 20 * s], [cx + 2 * s, cy - 10 * s]], shade(P.stone, 0.25), FLAT);
  }
  /** A house: walls, a gable roof, a door and a window. */
  house(x: number, y: number, w: number, d: number, h: number, roof: string, wall: string = P.wall) {
    const I = this.I;
    this.box(x, y, w, d, h, shade(wall, 0.1), wall, shade(wall, -0.22));
    const ridgeH = h + Math.min(w, d) * 0.7;
    const r1 = I(x, y + d / 2, ridgeH), r2 = I(x + w, y + d / 2, ridgeH);
    this.poly([I(x - 0.1, y + d + 0.1, h), I(x + w + 0.1, y + d + 0.1, h), r2, r1], roof);
    this.poly([I(x + w + 0.1, y + d + 0.1, h), I(x + w + 0.1, y - 0.1, h), r2], shade(roof, -0.25));
    const [dx, dy] = I(x + w * 0.35, y + d);
    this.rect(dx - 7, dy - 24, 14, 24, P.trunk);
    const [wx, wy] = I(x + w * 0.75, y + d, h * 0.55);
    this.rect(wx - 6, wy - 6, 12, 12, P.gold);
  }
  tower(x: number, y: number, h: number, roof: string = P.roofA) {
    const I = this.I;
    this.box(x, y, 1, 1, h, P.stone, P.stone, shade(P.stone, -0.25));
    const ap = I(x + 0.5, y + 0.5, h + 1.4);
    this.poly([I(x - 0.1, y + 1.1, h), I(x + 1.1, y + 1.1, h), ap], roof);
    this.poly([I(x + 1.1, y - 0.1, h), I(x + 1.1, y + 1.1, h), ap], shade(roof, -0.25));
    const [wx, wy] = I(x + 0.5, y + 1, h * 0.65);
    this.rect(wx - 4, wy - 12, 8, 12, P.dark);
  }
  well(x: number, y: number) {
    const I = this.I;
    this.box(x, y, 0.6, 0.6, 0.5, P.dark, P.stone, shade(P.stone, -0.25));
    this.line([I(x + 0.05, y + 0.55, 0.5), I(x + 0.05, y + 0.55, 1.4)], P.trunk, 3);
    this.line([I(x + 0.55, y + 0.05, 0.5), I(x + 0.55, y + 0.05, 1.4)], P.trunk, 3);
    this.poly([I(x - 0.2, y + 0.3, 1.3), I(x + 0.3, y - 0.2, 1.7), I(x + 0.8, y + 0.3, 1.3), I(x + 0.3, y + 0.8, 1.3)], P.roofB);
  }
  campfire(x: number, y: number) {
    const [cx, cy] = this.I(x, y);
    this.line([[cx - 12, cy + 2], [cx + 12, cy - 4]], P.trunk, 4);
    this.line([[cx - 12, cy - 4], [cx + 12, cy + 2]], P.trunk, 4);
    this.poly([[cx - 8, cy], [cx + 8, cy], [cx, cy - 20]], P.fire);
    this.poly([[cx - 4, cy], [cx + 4, cy], [cx, cy - 11]], P.fire2, FLAT);
    this.light(cx, cy, 160, 96);
  }
  chest(x: number, y: number, open = false) {
    this.box(x - 0.4, y - 0.3, 0.8, 0.6, 0.55, P.wood2, P.wood, shade(P.wood, -0.25));
    const [gx, gy] = this.I(x, y + 0.3, 0.3);
    this.rect(gx - 3, gy - 6, 6, 6, P.gold, FLAT);
    if (open) { const [sx, sy] = this.I(x, y, 0.8); this.poly([[sx, sy - 10], [sx + 4, sy - 6], [sx, sy - 2], [sx - 4, sy - 6]], "#ffffff", FLAT); }
  }
  bones(x: number, y: number) {
    const [cx, cy] = this.I(x, y);
    this.line([[cx - 14, cy], [cx + 10, cy - 4]], P.bone, 4);
    this.line([[cx - 4, cy + 6], [cx + 12, cy + 2]], P.bone, 3);
    this.rect(cx + 12, cy - 12, 10, 10, P.bone, { sw: 1 });
  }
  torch(x: number, y: number, z: number) {
    const [cx, cy] = this.I(x, y, z);
    this.line([[cx, cy], [cx, cy - 16]], P.trunk, 4);
    this.poly([[cx - 6, cy - 16], [cx + 6, cy - 16], [cx, cy - 30]], P.fire);
    this.poly([[cx - 3, cy - 16], [cx + 3, cy - 16], [cx, cy - 23]], P.fire2, FLAT);
    this.light(cx, cy + 20, 170, 100);
  }

  // ── figures ───────────────────────────────────────────────────────────────
  /**
   * A pixel figure standing at grid (x, y). Returns the point just above its
   * head, for HP bars and labels.
   */
  figure(x: number, y: number, look: Look, o: FigOpts = {}): Pt {
    const [bx, by] = this.I(x, y, o.z ?? 0);
    const s = (o.s ?? 1.25) * (look.scale ?? 1);
    if (o.ring) this.circ(bx, by, 22 * s, 10 * s, "none", { stroke: o.ring, sw: 3 });
    this.circ(bx + 3, by + 2, 13 * s, 5 * s, "#000000", { ...FLAT, op: 0.3 });
    const op = o.faded ? 0.45 : 1;
    const before = this.shapes.length;
    const top = drawLook(this, bx, by, s, look, !!o.seated);
    if (op < 1) for (let i = before; i < this.shapes.length; i++) this.shapes[i].op *= op;
    if (o.tip) this.tipBox(bx, top[1] - 4, by + 4, 14 * s * (look.body === "brute" ? 1.5 : look.body === "beast" ? 1.4 : 1), o.tip.label, o.tip.sub, o.tip.forward);
    return top;
  }

  /** A hover label over the box from `top` to `bottom`, `half` wide each side of cx. */
  tipBox(cx: number, top: number, bottom: number, half: number, label: string, sub?: string, forward?: string) {
    this.tips.push({ points: [[cx - half, top], [cx + half, top], [cx + half, bottom], [cx - half, bottom]], label, sub, forward });
  }
  /** A hover label over a spot on the ground at grid (x, y), reaching `h` px up. */
  tipAt(x: number, y: number, h: number, half: number, label: string, sub?: string, forward?: string) {
    const [cx, cy] = this.I(x, y);
    this.tipBox(cx, cy - h, cy + 8, half, label, sub, forward);
  }

  /**
   * A pixel compass rose. `north` and `east` are screen directions (they need
   * not be square: on an isometric grid north points up and to the right).
   */
  compass(cx: number, cy: number, north: Pt, east: Pt, r = 26) {
    const n = norm(north), e = norm(east);
    const pt = (v: Pt, k: number): Pt => [cx + v[0] * k, cy + v[1] * k];
    this.circ(cx, cy, r + 8, r + 8, "#222034", { stroke: "#ffffff", sw: 2, op: 0.85 });
    const side = (v: Pt, w: Pt, fill: string) => this.poly([pt(v, r), pt(w, 5), [cx, cy], pt(w, -5)], fill, { sw: 1 });
    side(n, e, P.foe); side([-n[0], -n[1]], e, "#c0cbdc"); side(e, n, "#c0cbdc"); side([-e[0], -e[1]], n, "#c0cbdc");
    const lab = (v: Pt, t: string, fill: string) => { const [x, y] = pt(v, r + 18); this.text(x, y + 4, t, fill, 10); };
    lab(n, "N", P.gold); lab(e, "E", "#ffffff"); lab([-n[0], -n[1]], "S", "#ffffff"); lab([-e[0], -e[1]], "W", "#ffffff");
  }

  drawing(w: number, h: number, bg: string, alt: string, dark = 0, darkColor = "#05040a"): Drawing {
    return { w, h, bg, shapes: this.shapes, texts: this.texts, lights: this.lights, darkness: dark, darkColor, hits: this.hits, tips: this.tips, alt };
  }
}

export interface FigOpts { z?: number; s?: number; ring?: string; seated?: boolean; faded?: boolean; tip?: { label: string; sub?: string; forward?: string } }

function norm(v: Pt): Pt { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }

/** Compass words for a screen-independent direction, for labels: "northeast" etc. */
export const DIR_WORD: Record<string, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };

/** Pointy-top axial neighbour (dq, dr) to a compass point, as the classic hex maps draw them (north up). */
export function axialDir(dq: number, dr: number): string | null {
  return ({ "1,-1": "NE", "1,0": "E", "0,1": "SE", "-1,1": "SW", "-1,0": "W", "0,-1": "NW" } as Record<string, string>)[`${dq},${dr}`] ?? null;
}

/** What Wander's travel clock says (shared/wander/travel.ts TravelState). */
export interface WorldClock { day: number; hour: number; weather: "clear" | "overcast" | "rain" | "fog" | "storm" }

export function clockLight(hour: number): "day" | "dawn" | "dusk" | "night" {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 20 || h < 5) return "night";
  if (h < 7) return "dawn";
  if (h >= 18) return "dusk";
  return "day";
}

export function clockText(c: WorldClock): string {
  const h = ((Math.floor(c.hour) % 24) + 24) % 24;
  const m = Math.round((c.hour - Math.floor(c.hour)) * 60) % 60;
  const w = { clear: "Clear", overcast: "Overcast", rain: "Rain", fog: "Fog", storm: "Storm" }[c.weather] ?? c.weather;
  return `Day ${c.day} · ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} · ${w}`;
}

/** Rain, fog, storm or cloud over the whole picture. */
export function weatherLayer(c: Canvas, w: number, h: number, weather: WorldClock["weather"], seed = 7) {
  const r = rng(seed);
  if (weather === "overcast" || weather === "rain" || weather === "storm") c.rect(0, 0, w, h, "#5a6070", { stroke: "none", sw: 0, op: weather === "storm" ? 0.3 : 0.16 });
  if (weather === "rain" || weather === "storm") {
    const n = Math.round((w * h) / (weather === "storm" ? 2600 : 4200));
    for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h; c.line([[x, y], [x - 6, y + 18]], "#cbdbfc", 2, 0.55); }
  }
  if (weather === "storm") { const x = w * (0.2 + r() * 0.6); c.line([[x, 0], [x - 20, 60], [x + 6, 70], [x - 18, 140]], "#fbf236", 3, 0.9); }
  if (weather === "fog") for (let i = 0; i < 6; i++) c.rect(0, h * (0.15 + i * 0.14), w, h * 0.08, "#e8eef2", { stroke: "none", sw: 0, op: 0.22 });
}

/** HP as a word, the way a table describes a foe without giving the number. */
export function hpWord(pct: number | null | undefined): string | undefined {
  if (pct == null) return undefined;
  if (pct <= 0) return "Down";
  if (pct <= 0.25) return "Badly hurt";
  if (pct <= 0.5) return "Bloodied";
  if (pct < 1) return "Wounded";
  return "Unhurt";
}

export type Body = "person" | "goblin" | "skeleton" | "beast" | "brute";
export type Gear = "sword" | "staff" | "dagger" | "mace" | "bow" | "lute" | "club" | "torch" | "none";
export type Hat = "helm" | "wizard" | "hood" | "crown" | "feather" | "cap" | "none";

/** How a figure is painted. */
export interface Look {
  body: Body;
  color: string;
  skin?: string;
  gear?: Gear;
  hat?: Hat;
  shield?: boolean;
  holy?: boolean;
  apron?: boolean;
  scale?: number;
}

function drawLook(c: Canvas, bx: number, by: number, s: number, L: Look, seated: boolean): Pt {
  const skin = L.skin ?? P.skin;
  const col = L.color;
  if (L.body === "beast") {
    c.rect(bx - 16 * s, by - 16 * s, 30 * s, 12 * s, col);
    c.rect(bx + 10 * s, by - 24 * s, 12 * s, 11 * s, col);
    c.poly([[bx + 12 * s, by - 24 * s], [bx + 14 * s, by - 30 * s], [bx + 17 * s, by - 24 * s]], col);
    c.rect(bx + 17 * s, by - 21 * s, 2 * s, 2 * s, P.gold, FLAT);
    c.line([[bx - 12 * s, by - 4 * s], [bx - 12 * s, by]], shade(col, -0.3), 3);
    c.line([[bx + 8 * s, by - 4 * s], [bx + 8 * s, by]], shade(col, -0.3), 3);
    c.line([[bx - 16 * s, by - 14 * s], [bx - 22 * s, by - 20 * s]], col, 3);
    return [bx, by - 32 * s];
  }
  if (L.body === "goblin") {
    c.poly([[bx - 7 * s, by], [bx - 8 * s, by - 16 * s], [bx, by - 20 * s], [bx + 8 * s, by - 16 * s], [bx + 7 * s, by]], col);
    c.rect(bx - 6 * s, by - 31 * s, 12 * s, 11 * s, P.gob);
    c.poly([[bx - 6 * s, by - 28 * s], [bx - 14 * s, by - 32 * s], [bx - 6 * s, by - 24 * s]], P.gob);
    c.poly([[bx + 6 * s, by - 28 * s], [bx + 14 * s, by - 32 * s], [bx + 6 * s, by - 24 * s]], P.gob);
    c.rect(bx - 4 * s, by - 28 * s, 3 * s, 2 * s, P.gold, FLAT);
    gear(c, bx, by, s, L.gear ?? "dagger", by - 20 * s);
    return [bx, by - 36 * s];
  }
  if (L.body === "skeleton") {
    c.line([[bx - 4 * s, by], [bx - 3 * s, by - 14 * s]], P.bone, 3);
    c.line([[bx + 4 * s, by], [bx + 3 * s, by - 14 * s]], P.bone, 3);
    c.rect(bx - 6 * s, by - 26 * s, 12 * s, 12 * s, P.bone);
    c.line([[bx - 6 * s, by - 22 * s], [bx + 6 * s, by - 22 * s]], P.line, 1);
    c.rect(bx - 5 * s, by - 35 * s, 10 * s, 9 * s, P.bone);
    c.rect(bx - 3 * s, by - 32 * s, 2 * s, 2 * s, P.line, FLAT);
    c.rect(bx + 1 * s, by - 32 * s, 2 * s, 2 * s, P.line, FLAT);
    gear(c, bx, by, s, L.gear ?? "sword", by - 26 * s);
    return [bx, by - 38 * s];
  }
  const big = L.body === "brute";
  const k = big ? 1.5 : 1;
  const h = seated ? 0.7 : 1;
  const bodyTop = by - 22 * s * h * k;
  c.poly([[bx - 8 * s * k, by], [bx - 9 * s * k, bodyTop], [bx + 9 * s * k, bodyTop], [bx + 8 * s * k, by]], col);
  c.poly([[bx - 8 * s * k, by], [bx - 9 * s * k, bodyTop], [bx - 3 * s * k, bodyTop], [bx - 3 * s * k, by]], shade(col, -0.25), FLAT);
  if (L.apron) c.rect(bx - 6 * s, by - 18 * s, 12 * s, 16 * s, "#eeeeee", FLAT);
  if (L.holy) { c.line([[bx, by - 18 * s * h], [bx, by - 6 * s * h]], P.gold, 3); c.line([[bx - 4 * s, by - 14 * s * h], [bx + 4 * s, by - 14 * s * h]], P.gold, 3); }
  const hw = 6 * s * k, hh = 11 * s * k;
  c.rect(bx - hw, bodyTop - hh, hw * 2, hh, L.hat === "hood" ? col : skin);
  if (L.hat === "hood") c.rect(bx - 3 * s, bodyTop - hh + 4 * s, 7 * s, 5 * s, skin, FLAT);
  else c.rect(bx + 1 * s * k, bodyTop - hh + 4 * s * k, 2 * s, 2 * s, P.line, FLAT);
  const headTop = bodyTop - hh;
  switch (L.hat) {
    case "helm": c.rect(bx - hw - 1 * s, headTop, hw * 2 + 2 * s, 4 * s, "#c9cdd1"); break;
    case "wizard": c.poly([[bx - 9 * s, headTop + 1 * s], [bx + 1 * s, headTop - 18 * s], [bx + 9 * s, headTop + 1 * s]], col); break;
    case "crown": c.poly([[bx - 6 * s, headTop], [bx - 6 * s, headTop - 6 * s], [bx - 2 * s, headTop - 3 * s], [bx + 2 * s, headTop - 7 * s], [bx + 6 * s, headTop - 3 * s], [bx + 6 * s, headTop]], P.gold); break;
    case "feather": c.poly([[bx - 7 * s, headTop + 1 * s], [bx + 9 * s, headTop + 1 * s], [bx + 3 * s, headTop - 5 * s]], col); c.line([[bx + 6 * s, headTop - 2 * s], [bx + 12 * s, headTop - 10 * s]], P.gold, 2); break;
    case "cap": c.rect(bx - hw, headTop - 2 * s, hw * 2, 4 * s, shade(col, 0.3)); break;
  }
  if (L.shield && !seated) c.rect(bx - 15 * s * k, by - 20 * s * k, 10 * s * k, 14 * s * k, shade(col, 0.25));
  if (!seated) gear(c, bx, by, s * k, L.gear ?? "none", bodyTop);
  return [bx, headTop - (L.hat === "wizard" ? 20 : 4) * s];
}

function gear(c: Canvas, bx: number, by: number, s: number, g: Gear, bodyTop: number) {
  switch (g) {
    case "sword": c.line([[bx + 11 * s, by - 10 * s], [bx + 16 * s, by - 40 * s]], "#e6e6e6", 4); c.line([[bx + 8 * s, by - 14 * s], [bx + 14 * s, by - 14 * s]], P.gold, 3); break;
    case "dagger": c.line([[bx + 9 * s, by - 8 * s], [bx + 14 * s, by - 24 * s]], "#c9cdd1", 3); break;
    case "mace": c.line([[bx + 11 * s, by - 6 * s], [bx + 13 * s, by - 30 * s]], P.trunk, 3); c.rect(bx + 9 * s, by - 36 * s, 8 * s, 8 * s, "#c9cdd1"); break;
    case "club": c.line([[bx + 12 * s, by - 6 * s], [bx + 18 * s, by - 34 * s]], P.trunk, 6); break;
    case "staff": c.line([[bx + 12 * s, by], [bx + 13 * s, bodyTop - 26 * s]], P.trunk, 3); c.rect(bx + 10 * s, bodyTop - 32 * s, 6 * s, 6 * s, P.glass); break;
    case "bow": c.line([[bx + 10 * s, by - 34 * s], [bx + 15 * s, by - 18 * s], [bx + 10 * s, by - 4 * s]], P.trunk, 3); c.line([[bx + 10 * s, by - 34 * s], [bx + 10 * s, by - 4 * s]], "#dddddd", 1); break;
    case "lute": c.rect(bx - 16 * s, by - 20 * s, 12 * s, 10 * s, P.wood2); c.line([[bx - 6 * s, by - 16 * s], [bx + 4 * s, by - 28 * s]], P.trunk, 3); break;
    case "torch": c.line([[bx + 10 * s, by - 6 * s], [bx + 12 * s, by - 34 * s]], P.trunk, 4); c.poly([[bx + 8 * s, by - 34 * s], [bx + 16 * s, by - 34 * s], [bx + 12 * s, by - 46 * s]], P.fire); c.poly([[bx + 10 * s, by - 34 * s], [bx + 14 * s, by - 34 * s], [bx + 12 * s, by - 40 * s]], P.fire2, { stroke: "none", sw: 0 }); break;
  }
}

// ── who looks like what ─────────────────────────────────────────────────────

const HERO: Array<[RegExp, Look]> = [
  [/paladin|knight/, { body: "person", color: "#c9cdd1", hat: "helm", gear: "sword", shield: true, holy: true }],
  [/barbarian/, { body: "person", color: "#8f563b", gear: "club", hat: "none" }],
  [/fighter|guard|soldier|warrior/, { body: "person", color: "#5b6ee1", hat: "helm", gear: "sword", shield: true }],
  [/wizard|sorcer|mage|witch/, { body: "person", color: "#76428a", hat: "wizard", gear: "staff" }],
  [/warlock/, { body: "person", color: "#45283c", hat: "hood", gear: "staff" }],
  [/rogue|thief|assassin/, { body: "person", color: "#37946e", hat: "hood", gear: "dagger" }],
  [/ranger|hunter|scout/, { body: "person", color: "#4b692f", hat: "hood", gear: "bow" }],
  [/monk/, { body: "person", color: "#df7126", hat: "none", gear: "none" }],
  [/druid/, { body: "person", color: "#6abe30", hat: "hood", gear: "staff" }],
  [/cleric|priest|healer/, { body: "person", color: "#e8dcc0", hat: "none", gear: "mace", holy: true }],
  [/bard|minstrel/, { body: "person", color: "#d95763", hat: "feather", gear: "lute" }],
  [/artificer/, { body: "person", color: "#8a6f30", hat: "cap", gear: "mace" }],
];

/** A party member from their class (or name, if the class is missing). */
export function heroLook(cls: string | null | undefined): Look {
  const a = String(cls ?? "").toLowerCase();
  for (const [re, look] of HERO) if (re.test(a)) return look;
  return { body: "person", color: "#8f563b", hat: "none", gear: "sword" };
}

/** A foe from its stat-block key or name. Same buckets as the tabletop figurines. */
export function foeLook(name: string, art?: string | null): Look {
  const a = `${art ?? ""} ${name}`.toLowerCase();
  if (/skelet/.test(a)) return { body: "skeleton", color: P.bone };
  if (/zombie|ghoul|ghast|wight|mummy/.test(a)) return { body: "person", color: "#4a5a3a", skin: P.rot, gear: "none" };
  if (/ghost|specter|wraith|banshee/.test(a)) return { body: "person", color: "#cbdbfc", skin: "#e4ecff", hat: "hood" };
  if (/lich|vampire|necromancer/.test(a)) return { body: "person", color: "#45283c", skin: "#d8d0e0", hat: "crown", gear: "staff" };
  if (!/owlbear/.test(a) && /wolf|rat\b|rat_|bear|boar|spider|dog|hyena|cat\b|panther|lion|ape\b|bat\b|snake|crocodile|horse|beetle|worg|mastiff|elk|stirge/.test(a)) {
    return { body: "beast", color: /spider|beetle/.test(a) ? "#3b3a45" : /bear/.test(a) ? "#663931" : /rat/.test(a) ? "#847e87" : P.fur };
  }
  if (/ogre|troll|giant|minotaur|owlbear|ettin|golem/.test(a)) return { body: "brute", color: /troll/.test(a) ? "#4b692f" : "#8f563b", skin: /troll|ogre/.test(a) ? "#8aa468" : P.skin, gear: "club" };
  if (/goblin|kobold|imp|sprite/.test(a)) return { body: "goblin", color: P.foe, gear: /archer|bow|scout/.test(a) ? "bow" : "dagger" };
  if (/hobgoblin|bugbear|orc/.test(a)) return { body: "person", color: P.foe, skin: /orc/.test(a) ? "#8aa468" : "#df7126", hat: "helm", gear: "sword" };
  if (/captain|chief|boss|leader|lord|noble|knight/.test(a)) return { body: "person", color: P.foe, hat: "crown", gear: "sword" };
  if (/priest|cult|mage|acolyte|shaman/.test(a)) return { body: "person", color: "#45283c", hat: "hood", gear: "staff" };
  if (/archer|bow|sniper/.test(a)) return { body: "person", color: P.foe, hat: "hood", gear: "bow" };
  return { body: "person", color: P.foe, hat: "hood", gear: "sword" };
}

export const NPC_LOOKS: Record<string, Look> = {
  barkeep: { body: "person", color: "#8f563b", apron: true, hat: "cap" },
  villager: { body: "person", color: "#df7126", hat: "none" },
  elder: { body: "person", color: "#847e87", hat: "none", gear: "staff" },
  patronA: { body: "person", color: "#5b6ee1" },
  patronB: { body: "person", color: "#d95763" },
  patronC: { body: "person", color: "#847e87" },
  bard: { body: "person", color: "#d95763", hat: "feather", gear: "lute" },
};
