/**
 * The campaign's own local map (the persistent "dungeon map": a tile grid with
 * the party's square, used for dungeons, caves, castles, forests and towns),
 * drawn tile for tile as an isometric pixel scene around where the party
 * stands. When the story moves the party, the server moves playerPosition on
 * this map, and the picture moves with it.
 *
 * North is up on the classic map (y decreasing), so up and to the right here.
 */
import { sameName, type PresentNpc } from "./present";
import { Canvas, P, foeLook, heroLook, hpWord, NPC_LOOKS, shade, type Drawing, type Pt } from "./engine";
import type { SceneFigure, SceneLight } from "./scenes";

export interface LocalTile { type: string; explored?: boolean; visible?: boolean; content?: string; narrative?: { shortDescription?: string } | null }
export interface LocalEntity { id: string; type: string; name: string; x: number; y: number; hp?: number; maxHp?: number }
export interface LocalMap {
  width: number;
  height: number;
  tiles: LocalTile[][];
  entities?: LocalEntity[] | null;
  playerPosition?: { x: number; y: number } | null;
  name?: string;
  environment?: string;
  lighting?: string;
  currentRoom?: { name?: string; type?: string; description?: string } | null;
}

export interface LocalInput {
  map: LocalMap;
  /** People the narration put here that the map doesn't hold (present.ts). */
  npcs?: PresentNpc[];
  /** From the campaign view's map theme (Forest, Cave, Castle, Crypt...), when the map itself doesn't say. */
  environment?: string | null;
  party: SceneFigure[];
  foes?: SceneFigure[];
  me?: string | null;
  light?: SceneLight | null;
}

const RX = 6, RY = 5; // how far around the party to draw

type Look = { floor: [string, string]; wall: string; wallTop: string; outdoor: boolean; bg: string };
const ENV: Record<string, Look> = {
  dungeon: { floor: [P.floorD, P.floorD2], wall: P.dstone, wallTop: shade(P.dstone, -0.35), outdoor: false, bg: "#0b0a12" },
  crypt: { floor: ["#3a3a4a", "#34343f"], wall: "#4a4a5a", wallTop: "#2a2a36", outdoor: false, bg: "#0b0a12" },
  castle: { floor: ["#5a5a6a", "#52525f"], wall: "#7c7888", wallTop: "#5c5868", outdoor: false, bg: "#0f0e17" },
  temple: { floor: ["#8a8696", "#7c7888"], wall: "#9badb7", wallTop: "#7a8fa3", outdoor: false, bg: "#0f0e17" },
  cave: { floor: ["#4a3f36", "#42382f"], wall: "#6b5a4a", wallTop: "#4a3d30", outdoor: false, bg: "#0b0a12" },
  underground: { floor: ["#4a3f36", "#42382f"], wall: "#6b5a4a", wallTop: "#4a3d30", outdoor: false, bg: "#0b0a12" },
  sewer: { floor: ["#3a4a3a", "#334233"], wall: "#4a5a4a", wallTop: "#2a3a2a", outdoor: false, bg: "#0b0a12" },
  ruins: { floor: ["#6a9a3a", "#5f8d33"], wall: P.stone, wallTop: shade(P.stone, 0.1), outdoor: true, bg: P.sky },
  forest: { floor: ["#4b8a3a", "#437d33"], wall: P.leaf, wallTop: P.leaf, outdoor: true, bg: "#7fc9d9" },
  swamp: { floor: [P.swamp, P.swamp2], wall: P.leaf2, wallTop: P.leaf2, outdoor: true, bg: "#9db8a0" },
  desert: { floor: [P.sand, P.sand2], wall: "#c9a060", wallTop: "#d8b070", outdoor: true, bg: "#f0d890" },
  mountain: { floor: ["#8a8a7a", "#7c7c6c"], wall: P.stone2, wallTop: shade(P.stone2, 0.15), outdoor: true, bg: "#a8c8e8" },
  town: { floor: [P.path, P.path2], wall: P.wall, wallTop: P.roofA, outdoor: true, bg: P.sky },
  ice: { floor: [P.snow, "#dbe3ea"], wall: "#c0c8d0", wallTop: P.snow, outdoor: true, bg: "#cbdbfc" },
  volcano: { floor: ["#5a2a1a", "#4f2416"], wall: "#2a1a0a", wallTop: "#3a2414", outdoor: true, bg: "#3a1a10" },
};

export function envKey(mapEnv?: string | null, themeType?: string | null): string {
  const a = String(mapEnv ?? "").toLowerCase(), b = String(themeType ?? "").toLowerCase();
  for (const k of [a, b]) if (ENV[k]) return k;
  return a === "town" || b === "town" ? "town" : "dungeon";
}

const TILE_NAME: Record<string, string> = {
  door: "A door", door_locked: "A locked door", secret_door: "A hidden passage", trap: "Something odd about this spot",
  treasure: "A chest", stairs_up: "Stairs up", stairs_down: "Stairs down", water: "Water", lava: "Lava", pit: "A pit",
  well: "A well", tavern: "A tavern", building: "A building", market: "A market", bridge: "A bridge", oasis: "An oasis",
  underground_lake: "An underground lake", stalactite: "Stalactites", rubble: "Rubble", bog: "Bog", reeds: "Reeds",
};

export function buildLocalMap(inp: LocalInput): Drawing {
  const m = inp.map;
  const key = envKey(m.environment, inp.environment);
  const L = ENV[key];
  const pos = m.playerPosition ?? { x: Math.floor(m.width / 2), y: Math.floor(m.height / 2) };
  const x0 = Math.max(0, pos.x - RX), x1 = Math.min(m.width - 1, pos.x + RX);
  const y0 = Math.max(0, pos.y - RY), y1 = Math.min(m.height - 1, pos.y + RY);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const TW = 36, TH = 18, TZ = 36;
  const W = Math.max(640, (w + h) * TW + 80), H = Math.max(420, (w + h) * TH + 200);
  const c = new Canvas(h * TW + 40 + (W - ((w + h) * TW + 80)) / 2, 150, TW, TH, TZ);
  const I = (x: number, y: number, z = 0) => c.I(x - x0, y - y0, z);
  const tileAt = (x: number, y: number) => m.tiles?.[y]?.[x];
  const seen = (t?: LocalTile) => !!t && (t.explored || t.visible);
  const solid = (t?: LocalTile) => !!t && ["wall", "rock", "tree", "dense_forest", "building", "fence", "dune"].includes(t.type);

  c.rect(0, 0, W, H, L.bg, { stroke: "none", sw: 0 });
  const tilePts = (x: number, y: number, z = 0): Pt[] => [I(x, y, z), I(x + 1, y, z), I(x + 1, y + 1, z), I(x, y + 1, z)];

  // The ground.
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = tileAt(x, y);
    if (!seen(t)) { c.poly(tilePts(x, y), L.outdoor ? shade(L.floor[1], -0.6) : "#141320", { stroke: "#1f1e2a", sw: 1 }); continue; }
    let fill = (x + y) % 2 ? L.floor[0] : L.floor[1];
    const ty = t!.type;
    if (ty === "water" || ty === "underground_lake" || ty === "oasis") fill = (x + y) % 2 ? P.water : P.water2;
    else if (ty === "lava") fill = "#e05a20";
    else if (ty === "pit") fill = "#05040a";
    else if (ty === "path" || ty === "road" || ty === "corridor") fill = L.outdoor ? ((x + y) % 2 ? P.path : P.path2) : shade(fill, 0.08);
    else if (ty === "mud" || ty === "bog") fill = "#5a4a2a";
    else if (ty === "sand" || ty === "dune") fill = P.sand;
    else if (ty === "grass" || ty === "clearing") fill = (x + y) % 2 ? P.grass : P.grass2;
    c.poly(tilePts(x, y), fill, { stroke: L.outdoor ? "rgba(255,255,255,0.12)" : shade(L.floor[1], -0.3), sw: 1 });
    if (ty === "trap" && t!.explored) { const [px, py] = I(x + 0.5, y + 0.5); c.poly([[px, py - 8], [px + 16, py], [px, py + 8], [px - 16, py]], "#55535f", { stroke: P.foe, sw: 2 }); }
    if (ty === "lava") c.light(I(x + 0.5, y + 0.5)[0], I(x + 0.5, y + 0.5)[1], 80, 50, 0.5);
  }

  // What stands up, back to front.
  const items: Array<{ k: number; f: () => void }> = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = tileAt(x, y);
    if (!seen(t)) continue;
    const ty = t!.type;
    const label = t!.narrative?.shortDescription || t!.content || TILE_NAME[ty];
    const k = x + y;
    if (solid(t)) {
      // Walls nearer the viewer than the party are kept low so they don't hide anyone.
      const near = x + y > pos.x + pos.y;
      // Outdoors a "wall" square is whatever bounds the place: trees in a forest or swamp, houses in a town.
      const ty2 = ty === "wall" && (key === "forest" || key === "swamp") ? "tree" : ty === "wall" && key === "town" ? "building" : ty;
      if (ty2 === "tree" || ty2 === "dense_forest") items.push({ k: k + 0.5, f: () => { const [bx, by] = I(x + 0.5, y + 0.5); const sub = new Canvas(bx, by); sub.tree(0, 0, near ? 0.55 : 0.85, ty === "dense_forest" || (x * 7 + y * 3) % 3 === 0); c.shapes.push(...sub.shapes); } });
      else if (ty2 === "building") items.push({ k: k, f: () => { const sub = new Canvas(...I(x, y), TW, TH, TZ); sub.house(0.05, 0.05, 0.9, 0.9, near ? 0.5 : 1, P.roofA); c.shapes.push(...sub.shapes); c.tipBox(I(x + 0.5, y + 0.5)[0], I(x + 0.5, y + 0.5)[1] - 50, I(x + 0.5, y + 0.5)[1] + 8, 20, label || "A building"); } });
      else items.push({ k, f: () => { const sub = new Canvas(...I(x, y), TW, TH, TZ); sub.box(0, 0, 1, 1, near ? 0.3 : ty === "fence" ? 0.5 : 1.5, L.wallTop, L.wall, shade(L.wall, -0.25), { stroke: "#25232e", sw: 1 }); c.shapes.push(...sub.shapes); } });
      continue;
    }
    const at = I(x + 0.5, y + 0.5);
    const tip = (h: number, half: number) => { if (label) c.tipBox(at[0], at[1] - h, at[1] + 8, half, label); };
    if (ty === "door" || ty === "door_locked" || (ty === "secret_door" && t!.explored)) {
      items.push({ k: k + 0.2, f: () => { c.rect(at[0] - 10, at[1] - 34, 20, 34, ty === "door_locked" ? "#8f2a2a" : ty === "secret_door" ? "#55535f" : P.wood, { sw: 2 }); c.rect(at[0] + 4, at[1] - 18, 3, 3, P.gold, { stroke: "none", sw: 0 }); tip(40, 14); } });
    } else if (ty === "treasure") {
      items.push({ k: k + 0.3, f: () => { const sub = new Canvas(...I(x, y), TW, TH, TZ); sub.chest(0.5, 0.5); c.shapes.push(...sub.shapes); tip(30, 18); } });
    } else if (ty === "stairs_up" || ty === "stairs_down") {
      items.push({ k: k + 0.3, f: () => { for (let i = 0; i < 3; i++) c.rect(at[0] - 14 + i * 3, at[1] - 4 - (ty === "stairs_up" ? i * 7 : -i * 2), 22 - i * 4, 6, ty === "stairs_up" ? "#9a958a" : "#45444f", { sw: 1 }); tip(30, 16); } });
    } else if (ty === "well") {
      items.push({ k: k + 0.3, f: () => { const sub = new Canvas(...I(x, y), TW, TH, TZ); sub.well(0.2, 0.2); c.shapes.push(...sub.shapes); tip(40, 16); } });
    } else if (ty === "stalactite" || ty === "rubble" || ty === "rock") {
      items.push({ k: k + 0.3, f: () => { c.poly([[at[0] - 8, at[1]], [at[0], at[1] - 22], [at[0] + 8, at[1]]], L.wall); tip(24, 10); } });
    } else if (ty === "reeds") {
      items.push({ k: k + 0.3, f: () => { for (let i = -1; i <= 1; i++) c.line([[at[0] + i * 5, at[1]], [at[0] + i * 6, at[1] - 16]], P.leaf2, 2); } });
    } else if (label && (ty === "water" || ty === "lava" || ty === "pit" || ty === "trap")) {
      c.tipBox(at[0], at[1] - 10, at[1] + 10, 18, label);
    }
  }

  // Who's here: the party on and around its square, and the map's own entities.
  const free: Pt[] = [[0, 0], [-1, 0], [0, 1], [-1, 1], [1, 1], [0, -1]];
  const taken = new Set<string>();
  let pi = 0;
  for (const m2 of inp.party.slice(0, 6)) {
    let spot: Pt | null = null;
    for (; pi < free.length; pi++) {
      const sx = pos.x + free[pi][0], sy = pos.y + free[pi][1];
      const t = tileAt(sx, sy);
      if (t && !solid(t) && !taken.has(`${sx},${sy}`)) { spot = [sx, sy]; taken.add(`${sx},${sy}`); pi++; break; }
    }
    if (!spot) spot = [pos.x, pos.y];
    const [sx, sy] = spot;
    const isMe = !!inp.me && m2.name === inp.me;
    items.push({ k: sx + sy + 0.6, f: () => {
      const sub = new Canvas(...I(sx + 0.5, sy + 0.5), TW, TH, TZ);
      const top = sub.figure(0, 0, heroLook(m2.cls), { s: 1, ring: isMe ? "#ffffff" : undefined, faded: m2.out,
        tip: { label: `${m2.name}${isMe ? " (you)" : ""}`, sub: [m2.cls, m2.out ? "Down" : m2.hpPct != null ? `${Math.round(m2.hpPct * 100)}% HP` : null].filter(Boolean).join(" · ") } });
      c.shapes.push(...sub.shapes); c.tips.push(...sub.tips);
      if (m2.hpPct != null && !m2.out) c.hpBar(top[0], top[1] - 10, m2.hpPct, m2.hpPct > 0.5 ? "#6abe30" : m2.hpPct > 0.25 ? P.gold : P.foe);
    } });
  }
  const ents = (m.entities ?? []).filter((e) => e.type !== "player" && e.x >= x0 && e.x <= x1 && e.y >= y0 && e.y <= y1 && seen(tileAt(e.x, e.y)));
  for (const e of ents) {
    const hostile = e.type === "enemy" || e.type === "boss";
    const fight = (inp.foes ?? []).find((f) => f.name === e.name);
    const pct = fight?.hpPct ?? (e.maxHp ? (e.hp ?? e.maxHp) / e.maxHp : null);
    items.push({ k: e.x + e.y + 0.6, f: () => {
      const sub = new Canvas(...I(e.x + 0.5, e.y + 0.5), TW, TH, TZ);
      const look = hostile ? foeLook(e.name) : e.type === "ally" ? heroLook(e.name) : (/keep|bar|inn/i.test(e.name) ? NPC_LOOKS.barkeep : NPC_LOOKS.villager);
      sub.figure(0, 0, look, { s: e.type === "boss" ? 1.3 : 1, faded: fight?.out,
        tip: { label: e.name, sub: hostile ? ["Foe", hpWord(pct)].filter(Boolean).join(" · ") : e.type === "ally" ? "Ally" : (e.type === "npc" ? "Someone here" : e.type) } });
      c.shapes.push(...sub.shapes); c.tips.push(...sub.tips);
    } });
  }
  // Foes in the fight that the map hasn't placed: stand them just ahead of the party.
  const placed = new Set(ents.map((e) => e.name));
  (inp.foes ?? []).filter((f) => !placed.has(f.name)).slice(0, 4).forEach((f, i) => {
    const sx = Math.min(x1, pos.x + 2 + (i % 2)), sy = Math.max(y0, pos.y - 1 + i);
    items.push({ k: sx + sy + 0.6, f: () => {
      const sub = new Canvas(...I(sx + 0.5, sy + 0.5), TW, TH, TZ);
      sub.figure(0, 0, foeLook(f.name, f.art), { s: 1, faded: f.out, tip: { label: f.name, sub: f.out ? "Out of the fight" : ["Foe", hpWord(f.hpPct)].filter(Boolean).join(" · ") } });
      c.shapes.push(...sub.shapes); c.tips.push(...sub.tips);
    } });
  });
  // People the narration put here: a step or two ahead of the party.
  const RING: Pt[] = [[1, -2], [2, -1], [-1, -2], [2, 1], [-2, -1], [0, -2], [2, 0], [-2, 1], [1, 2], [-2, 0], [0, 2], [-1, 2]];
  for (const e of ents) taken.add(`${e.x},${e.y}`);
  let ri = 0;
  const openAt = (sx: number, sy: number, needSeen: boolean) => { const t = tileAt(sx, sy); return !!t && !solid(t) && (!needSeen || seen(t)) && !taken.has(`${sx},${sy}`) && !(sx === pos.x && sy === pos.y) && sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1; };
  for (const n of inp.npcs ?? []) {
    if (Array.from(placed).some((p) => sameName(p, n.name)) || inp.party.some((m2) => sameName(m2.name, n.name))) continue;
    let spot: Pt | null = null;
    for (; ri < RING.length && !spot; ri++) { const sx = pos.x + RING[ri][0], sy = pos.y + RING[ri][1]; if (openAt(sx, sy, true)) spot = [sx, sy]; }
    // No seen square nearby: the nearest floor in view (the person is there, so it is seen).
    if (!spot) {
      let bd = Infinity;
      for (let sy = y0; sy <= y1; sy++) for (let sx = x0; sx <= x1; sx++) if (openAt(sx, sy, false)) { const d = Math.hypot(sx - pos.x, sy - pos.y); if (d < bd) { bd = d; spot = [sx, sy]; } }
    }
    {
      if (!spot) continue;
      const [sx, sy] = spot;
      taken.add(`${sx},${sy}`);
      const look = n.companion ? heroLook(n.name) : n.look === "priest" ? heroLook("cleric") : n.look === "captain" ? heroLook("fighter") : n.look === "minstrel" ? NPC_LOOKS.bard : n.look === "patron" ? NPC_LOOKS.patronA : NPC_LOOKS[n.look] ?? NPC_LOOKS.villager;
      items.push({ k: sx + sy + 0.6, f: () => {
        const sub = new Canvas(...I(sx + 0.5, sy + 0.5), TW, TH, TZ);
        sub.figure(0, 0, look, { s: 1, faded: n.out, tip: { label: n.name, sub: n.sub } });
        c.shapes.push(...sub.shapes); c.tips.push(...sub.tips);
      } });
    }
  }
  items.sort((a, b) => a.k - b.k).forEach((it) => it.f());

  // Light: the map's own lighting word, else the time of day outdoors, else torchlight underground.
  const lit = String(m.lighting ?? "").toLowerCase();
  let darkness = 0;
  if (!L.outdoor) darkness = /bright/.test(lit) ? 0.25 : /dark/.test(lit) ? 0.88 : 0.7;
  else darkness = inp.light === "night" ? 0.58 : inp.light === "dark" ? 0.8 : inp.light === "dusk" ? 0.3 : inp.light === "dawn" ? 0.22 : 0;
  if (darkness > 0) { const [px, py] = I(pos.x + 0.5, pos.y + 0.5); c.light(px, py - 16, 250, 150, 0.55); }

  const o0 = I(0, 0), n0 = I(0, -1), e0 = I(1, 0);
  c.compass(W - 60, H - 60, [n0[0] - o0[0], n0[1] - o0[1]], [e0[0] - o0[0], e0[1] - o0[1]], 20);
  const where = m.currentRoom?.name || m.name || "the map";
  return c.drawing(W, H, L.bg, `Pixel view of ${where}, drawn from the campaign map around the party's square (${pos.x}, ${pos.y}).`, darkness, "#05040a");
}
