/**
 * The battle map for a campaign fight, cut from the campaign's own local map.
 *
 * The campaign keeps a tile map of where the party is (walls, floors, doors,
 * water, the party's square, a lighting word). The fight happens *there*, so
 * the tactical grid is a window of that map around the party rather than a
 * random field, and the grid carries the place, environment and light so the
 * battle map and the graphical scene draw the same room, street or clearing.
 * With no usable local map it falls back to a generated map, but still with
 * the setting read from the story (a chamber is indoors, a street is a town).
 *
 * Pure: callers load the map and save the grid.
 */
import {
  type Cell, type GridLight, type GridSetting, type MapTheme, type TacticalGrid, type TerrainChar, type Token, type TokenSeed, type Zone,
  SQUARE_FT, buildGrid,
} from "./grid";

export interface LocalTileLite { type?: string | null }
export interface LocalMapLite {
  tiles?: (LocalTileLite | null)[][] | null;
  playerPosition?: Cell | null;
  environment?: string | null;
  lighting?: string | null;
  name?: string | null;
}

export type FoeTokenSeed = TokenSeed & { zone?: Zone };

// ── setting ─────────────────────────────────────────────────────────────────

const ENV_WORDS: Array<[RegExp, string]> = [
  [/\b(crypt|tomb|catacomb|ossuary|mausoleum|barrow)s?\b/, "crypt"],
  [/\b(sewer|drain|cistern)s?\b/, "sewer"],
  [/\b(cave|cavern|grotto|tunnel|mine|burrow|underdark)s?\b/, "cave"],
  [/\b(tavern|inn|alehouse)s?\b/, "tavern"],
  [/\b(temple|shrine|chapel|sanctum|cathedral|monastery)s?\b/, "temple"],
  [/\b(castle|keep|fortress|citadel|tower|palace|manor|hall|throne room|barracks)s?\b/, "castle"],
  [/\b(dungeon|chamber|room|vault|cellar|corridor|passage|crypt|library|prison|cell|lair|halls)\b/, "dungeon"],
  [/\b(street|alley|alleyway|town|village|city|market|marketplace|square|plaza|docks?|harbou?r|wharf|slums?|district)\b/, "town"],
  [/\b(swamp|marsh|bog|fen|mire)s?\b/, "swamp"],
  [/\b(forest|woods?|grove|glade|thicket|jungle)\b/, "forest"],
  [/\b(desert|dunes?|wastes?)\b/, "desert"],
  [/\b(mountain|peak|cliff|pass|ridge|crag)s?\b/, "mountain"],
  [/\b(ruins?)\b/, "ruins"],
];

const INDOOR = new Set(["dungeon", "crypt", "cave", "sewer", "tavern", "temple", "castle"]);

/** The environment: the local map's own word if it has one, else the place name, else the narration. */
export function envFor(opts: { mapEnv?: string | null; place?: string | null; text?: string | null }): string {
  const fromMap = String(opts.mapEnv ?? "").toLowerCase().trim();
  if (fromMap) {
    for (const [re, env] of ENV_WORDS) if (re.test(fromMap)) return env;
    return fromMap;
  }
  // The place name decides before the narration: "Unknown Chamber" is a room
  // even if the narrator mentions the street outside.
  for (const src of [opts.place, opts.text]) {
    const s = String(src ?? "").toLowerCase();
    if (!s) continue;
    for (const [re, env] of ENV_WORDS) if (re.test(s)) return env;
  }
  return "wilds";
}

export const isIndoor = (env: string) => INDOOR.has(env);
export const themeForEnv = (env: string): MapTheme => (isIndoor(env) ? "crypt" : "wilds");

/**
 * The light: the local map's lighting word, else the narration, else the
 * environment's default (indoors and underground: dark, lit only by what the
 * party carries; outdoors: daylight).
 */
export function lightFor(opts: { lighting?: string | null; text?: string | null; env: string }): GridLight {
  const word = String(opts.lighting ?? "").toLowerCase();
  if (word) {
    if (/\b(dark|darkness|pitch|unlit|black|lightless|none)\b/.test(word)) return "dark";
    if (/\b(night|moon|star)/.test(word)) return "night";
    if (/\b(dusk|twilight|sunset)/.test(word)) return "dusk";
    if (/\b(dawn|sunrise)/.test(word)) return "dawn";
    if (/\b(dim|torch|candle|lantern|lamp|fire|brazier|sconce|glow)/.test(word)) return isIndoor(opts.env) ? "dark" : "night";
    if (/\b(bright|sun|day|lit|daylight)/.test(word)) return "day";
  }
  const s = String(opts.text ?? "").toLowerCase();
  if (/\b(pitch[- ]black|pitch[- ]dark|in darkness|in the dark|darkness|unlit|lightless|no light)\b/.test(s)) return "dark";
  if (/\b(dawn|daybreak|sunrise|first light)\b/.test(s)) return "dawn";
  if (/\b(dusk|sunset|twilight|nightfall|gloaming)\b/.test(s)) return "dusk";
  if (/\b(midnight|moonlight|moonlit|under the stars|starlight|night sky|the night|tonight|at night)\b/.test(s)) return "night";
  if (/\b(noon|midday|morning sun|afternoon|broad daylight|in the sun|sunlit)\b/.test(s)) return "day";
  return isIndoor(opts.env) ? "dark" : "day";
}

// ── terrain ─────────────────────────────────────────────────────────────────

/** A local map tile as a battle-map square. Unknown kinds are open ground. */
export function terrainForTile(type: string | null | undefined, env: string): TerrainChar {
  const t = String(type ?? "").toLowerCase();
  if (!t || /^(void|empty|none|rock|solid|wall|wall_.*|.*_wall|cliff|boulder|lava|pit|chasm|abyss|door_locked|portcullis|building|house)$/.test(t)) {
    // Out in the woods the map's "walls" are the trees.
    if ((t === "wall" || t === "") && (env === "forest" || env === "swamp")) return "T";
    return "#";
  }
  if (/^(tree|trees|forest)$/.test(t)) return "T";
  if (/^(pillar|column|statue|altar|pedestal|stalagmite|crate|barrel|well)$/.test(t)) return "o";
  if (/^(water|shallow_water|underground_lake|oasis|stream|river|mud|rubble|debris|swamp|marsh|bog|ice|sand|web|webs|difficult)$/.test(t)) return "~";
  return ".";
}

const open = (ch: string | undefined) => ch === "." || ch === "~";
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** BFS distance in squares from `start` over open squares (diagonals count 1, as in 5e). */
function distances(rows: string[], start: Cell): Map<string, number> {
  const d = new Map<string, number>([[`${start.x},${start.y}`, 0]]);
  const q: Cell[] = [start];
  while (q.length) {
    const c = q.shift()!;
    const k = d.get(`${c.x},${c.y}`)!;
    for (const [dx, dy] of N8) {
      const x = c.x + dx, y = c.y + dy, key = `${x},${y}`;
      if (d.has(key) || !open(rows[y]?.[x])) continue;
      // No squeezing diagonally between two solid squares.
      if (dx && dy && !open(rows[c.y]?.[x]) && !open(rows[y]?.[c.x])) continue;
      d.set(key, k + 1);
      q.push({ x, y });
    }
  }
  return d;
}

export interface Carved { terrain: string[]; w: number; h: number; origin: Cell; start: Cell }

/**
 * A window of the local map around the party's square (16 by 11 squares, or
 * the whole map if it's smaller; beyond its edge is solid). Null when there's
 * no map, no party square, or too little open ground around it to fight on.
 */
export function carveFromLocalMap(map: LocalMapLite | null | undefined, env: string, size: { w?: number; h?: number } = {}): Carved | null {
  const tiles = map?.tiles;
  const pos = map?.playerPosition;
  if (!Array.isArray(tiles) || !tiles.length || !pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return null;
  const H = tiles.length;
  const W = Math.max(...tiles.map((r) => (Array.isArray(r) ? r.length : 0)));
  if (!W || pos.y < 0 || pos.y >= H || pos.x < 0 || pos.x >= W) return null;
  const w = Math.max(8, Math.min(size.w ?? 16, W));
  const h = Math.max(6, Math.min(size.h ?? 11, H));
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const origin = { x: clamp(pos.x - Math.floor(w / 2), 0, Math.max(0, W - w)), y: clamp(pos.y - Math.floor(h / 2), 0, Math.max(0, H - h)) };
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    let row = "";
    for (let x = 0; x < w; x++) {
      const tile = tiles[origin.y + y]?.[origin.x + x];
      row += tile === undefined ? "#" : terrainForTile(tile?.type, env);
    }
    rows.push(row);
  }
  const start = { x: pos.x - origin.x, y: pos.y - origin.y };
  // The party is standing there, so it's ground.
  rows[start.y] = rows[start.y].slice(0, start.x) + "." + rows[start.y].slice(start.x + 1);
  if (distances(rows, start).size < 12) return null;
  return { terrain: rows, w, h, origin, start };
}

/**
 * Party around their square on the map; foes at walking distance by zone
 * (engaged: next to the party, near: 4-7 squares, far: 8 or more, or as far
 * as the room allows), all on ground the party can actually reach.
 */
export function placeOnCarved(c: Carved, party: TokenSeed[], foes: FoeTokenSeed[]): Token[] {
  const dist = distances(c.terrain, c.start);
  const cells = Array.from(dist.entries()).map(([k, d]) => { const [x, y] = k.split(",").map(Number); return { x, y, d }; });
  const taken = new Set<string>();
  const tokens: Token[] = [];
  const mk = (s: TokenSeed, side: Token["side"], at: Cell): Token => ({
    id: s.id, name: s.name, side, x: at.x, y: at.y, speed: s.speed ?? 30, movedFt: 0, reachFt: s.reachFt ?? SQUARE_FT,
    ...(s.out ? { out: true } : {}), ...(s.art ? { art: s.art } : {}),
  });
  const take = (at: { x: number; y: number }) => { taken.add(`${at.x},${at.y}`); return { x: at.x, y: at.y }; };
  const free = () => cells.filter((p) => !taken.has(`${p.x},${p.y}`));

  // Party: closest squares to their spot, nearest first.
  for (const p of party) {
    const spot = free().sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x)[0];
    if (!spot) break;
    tokens.push(mk(p, "party", take(spot)));
  }
  const partyCells = tokens.map((t) => ({ x: t.x, y: t.y }));
  const nextToParty = (p: Cell) => partyCells.some((q) => Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y)) === 1);
  const maxD = Math.max(0, ...cells.map((p) => p.d));
  foes.forEach((f, i) => {
    const zone = f.zone ?? "near";
    const pool = free();
    let pick: { x: number; y: number } | undefined;
    if (zone === "engaged") pick = pool.filter(nextToParty).sort((a, b) => a.d - b.d)[i % 3];
    if (!pick) {
      const want = zone === "engaged" ? 1 : zone === "near" ? Math.min(5, maxD) : Math.max(8, maxD);
      const ranked = pool.filter((p) => zone === "engaged" || !nextToParty(p))
        .sort((a, b) => Math.abs(a.d - want) - Math.abs(b.d - want) || a.y - b.y || a.x - b.x);
      // Spread a group out rather than stacking them in one corner.
      pick = ranked[Math.min(ranked.length - 1, (i * 3) % Math.max(1, Math.min(ranked.length, 9)))] ?? pool[pool.length - 1];
    }
    if (pick) tokens.push(mk(f, "foe", take(pick)));
  });
  return tokens;
}

/**
 * The battle map for a campaign fight: cut from the local map when there is
 * one, otherwise generated, and always labelled with where it is and how lit.
 */
export function buildCampaignBattle(opts: {
  seed: number;
  party: TokenSeed[];
  foes: FoeTokenSeed[];
  map?: LocalMapLite | null;
  place?: string | null;
  text?: string | null;
  /** Force walls-and-floor or open ground (tests, callers that already know). */
  theme?: MapTheme;
}): TacticalGrid {
  let env = envFor({ mapEnv: opts.map?.environment, place: opts.place ?? opts.map?.name, text: opts.text });
  if (opts.theme && themeForEnv(env) !== opts.theme) env = opts.theme === "crypt" ? "dungeon" : "wilds";
  const light = lightFor({ lighting: opts.map?.lighting, text: opts.text, env });
  const theme = themeForEnv(env);
  const carved = carveFromLocalMap(opts.map, env);
  const base: GridSetting = { place: opts.place ?? opts.map?.name ?? undefined, env, light, source: carved ? "campaign map" : "story" };
  if (carved) {
    return {
      v: 1, w: carved.w, h: carved.h, theme, seed: opts.seed, terrain: carved.terrain,
      tokens: placeOnCarved(carved, opts.party, opts.foes),
      setting: { ...base, origin: carved.origin },
    };
  }
  return { ...buildGrid({ seed: opts.seed, theme, party: opts.party, foes: opts.foes }), setting: base };
}
