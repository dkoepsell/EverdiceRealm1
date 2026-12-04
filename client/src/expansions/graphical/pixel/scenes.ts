/**
 * Campaign scenes for the Graphical expansion. The story is AI-narrated text,
 * so there is no map to read; the scene is chosen from the current location
 * (and the opening of the narration) and dressed with the real party and, in a
 * fight, the real foes. It is a backdrop: it never claims a position the game
 * doesn't know.
 */
import { Canvas, P, foeLook, hash, heroLook, hpWord, NPC_LOOKS, rng, shade, type Drawing, type Look, type Pt } from "./engine";

export type SceneKind = "tavern" | "town" | "dungeon" | "crypt" | "cave" | "temple" | "camp" | "forest" | "road" | "swamp" | "desert" | "mountain" | "snow" | "shore" | "graveyard" | "ruins";
export type SceneLight = "day" | "dawn" | "dusk" | "night" | "dark";

export interface SceneFigure { name: string; cls?: string | null; art?: string | null; hpPct?: number | null; out?: boolean }
export interface SceneInput {
  location: string;
  narrative?: string | null;
  sceneType?: string | null;
  party: SceneFigure[];
  foes?: SceneFigure[];
  /** Name of the viewer's own character, ringed in white. */
  me?: string | null;
  /** Time of day, when the game records it (place.ts). Left out, outdoor scenes are drawn in daylight. */
  light?: SceneLight | null;
}

const RULES: Array<[SceneKind, RegExp]> = [
  ["tavern", /\b(tavern|inn|alehouse|taproom|pub|saloon|common room|flagon|tankard)\b/],
  ["crypt", /\b(crypt|tomb|catacomb|mausoleum|ossuary|barrow|necropolis|grave)/],
  ["cave", /\b(cave|cavern|grotto|mine|tunnel|underdark|burrow|lair)/],
  ["dungeon", /\b(dungeon|cell|prison|vault|sewer|undercroft|cellar|labyrinth|corridor|chamber|ruin)/],
  ["temple", /\b(temple|shrine|chapel|sanctuary|cathedral|monastery|altar|abbey)/],
  ["camp", /\b(camp|campsite|campfire|bivouac)/],
  ["town", /\b(village|town|city|market|square|street|hamlet|keep|castle|fort|harbou?r|docks|manor|palace|guild|smithy|plaza)/],
  ["graveyard", /\b(graveyard|cemetery|churchyard)/],
  ["shore", /\b(beach|shore|coast|harbou?r|dock|pier|lake|riverbank|waterfront)/],
  ["ruins", /\b(ruins|ruined)\b/],
  ["swamp", /\b(swamp|marsh|bog|fen|mire|wetland|bayou)/],
  ["desert", /\b(desert|dune|sand|oasis|waste|badlands)/],
  ["snow", /\b(snow|ice|frozen|glacier|tundra|frost|arctic)/],
  ["mountain", /\b(mountain|peak|pass|cliff|crag|summit|highland|ridge)/],
  ["forest", /\b(forest|wood|woods|grove|glade|thicket|jungle|copse|weald)/],
  ["road", /\b(road|trail|path|bridge|crossroads|plain|meadow|field|hill|river|wilderness|wilds)/],
];

/** Which backdrop fits: the location name decides first, then the start of the narration. */
export function pickScene(location: string, narrative?: string | null, sceneType?: string | null): SceneKind {
  const loc = (location || "").toLowerCase();
  for (const [k, re] of RULES) if (re.test(loc)) return k;
  const nar = String(narrative || "").slice(0, 600).toLowerCase();
  for (const [k, re] of RULES) if (re.test(nar)) return k;
  if (/downtime|social/i.test(String(sceneType || ""))) return "tavern";
  return "road";
}

const W = 960, H = 560;

/** Hover label for a party member: name, class, and how hurt. */
function heroTip(m: SceneFigure, me?: string | null) {
  const bits = [m.cls, m.out ? "Down" : m.hpPct != null ? `${Math.round(m.hpPct * 100)}% HP` : null].filter(Boolean);
  return { label: `${m.name}${me && m.name === me ? " (you)" : ""}`, sub: bits.join(" · ") || undefined };
}
function foeTip(f: SceneFigure) {
  return { label: f.name, sub: f.out ? "Out of the fight" : ["Foe", hpWord(f.hpPct)].filter(Boolean).join(" · ") };
}

/** Up to six party spots and six foe spots on a 12 x 8 ground. */
const PARTY_SPOTS: Pt[] = [[4.6, 4.4], [3.4, 5.6], [5.6, 5.9], [3.2, 3.3], [2.2, 4.6], [4.6, 6.9]];
const FOE_SPOTS: Pt[] = [[8.4, 4.6], [9.2, 5.6], [8.6, 3.4], [9.8, 4.2], [9.6, 6.6], [10.4, 5.2]];

function people(c: Canvas, inp: SceneInput, items: Array<{ k: number; f: () => void }>, spots = PARTY_SPOTS, foeSpots = FOE_SPOTS, o: { torch?: boolean } = {}) {
  const party = inp.party.slice(0, spots.length);
  let torchGiven = false;
  party.forEach((m, i) => {
    const [x, y] = spots[i];
    let look: Look = heroLook(m.cls);
    if (o.torch && !torchGiven && (/cleric|paladin|fighter/i.test(String(m.cls)) || i === party.length - 1)) {
      look = { ...look, gear: "torch" };
      torchGiven = true;
      items.push({ k: x + y + 0.01, f: () => { const [tx, ty] = c.I(x, y, 1.3); c.light(tx + 14, ty + 30, 300, 190, 0.66); } });
    }
    items.push({ k: x + y, f: () => {
      const top = c.figure(x, y, look, { ring: inp.me && m.name === inp.me ? "#ffffff" : undefined, faded: m.out, tip: heroTip(m, inp.me) });
      if (m.hpPct != null && !m.out) c.hpBar(top[0], top[1] - 12, m.hpPct, m.hpPct > 0.5 ? "#6abe30" : m.hpPct > 0.25 ? P.gold : P.foe);
    } });
  });
  (inp.foes ?? []).slice(0, foeSpots.length).forEach((f, i) => {
    const [x, y] = foeSpots[i];
    items.push({ k: x + y, f: () => {
      const top = c.figure(x, y, foeLook(f.name, f.art), { faded: f.out, tip: foeTip(f) });
      if (f.hpPct != null && !f.out) c.hpBar(top[0], top[1] - 12, f.hpPct, P.foe);
    } });
  });
}

function flush(items: Array<{ k: number; f: () => void }>) {
  items.sort((a, b) => a.k - b.k).forEach((it) => it.f());
}

function skyAndHills(c: Canvas, sky: string, hill: string, seed: number) {
  const r = rng(seed);
  c.rect(0, 0, W, H, sky, { stroke: "none", sw: 0 });
  const pts: Pt[] = [[0, 150]];
  for (let x = 120; x <= W; x += 120) pts.push([x, 100 + r() * 70]);
  c.poly([...pts, [W, H], [0, H]], hill, { stroke: "none", sw: 0 });
  c.rect(0, 250, W, H - 250, shade(hill, -0.2), { stroke: "none", sw: 0 });
}

function ground(c: Canvas, w: number, h: number, a: string, b: string, isPath: (x: number, y: number) => boolean = () => false, pa: string = P.path, pb: string = P.path2) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const on = isPath(x, y);
    c.tile(x, y, on ? ((x + y) % 2 ? pa : pb) : (x + y) % 2 ? a : b, { stroke: "rgba(255,255,255,0.12)", sw: 1 });
  }
  const I = c.I;
  c.poly([I(0, h), I(w, h), I(w, h, -0.5), I(0, h, -0.5)], shade(b, -0.45));
  c.poly([I(w, 0), I(w, h), I(w, h, -0.5), I(w, 0, -0.5)], shade(b, -0.6));
}

// ── outdoor scenes ──────────────────────────────────────────────────────────

const OUTDOOR: Record<string, { sky: string; hill: string; a: string; b: string; path?: boolean; pa?: string; pb?: string }> = {
  town: { sky: P.sky, hill: P.hill, a: P.grass, b: P.grass2, path: true },
  road: { sky: P.sky, hill: P.hill, a: P.grass, b: P.grass2, path: true },
  forest: { sky: "#7fc9d9", hill: "#2f6b3a", a: "#4b8a3a", b: "#437d33", path: true, pa: "#8f6a48", pb: "#80603f" },
  camp: { sky: "#3f3f74", hill: "#24304a", a: "#3d6a3a", b: "#365f33" },
  swamp: { sky: "#9db8a0", hill: "#4a5f3a", a: P.swamp, b: P.swamp2 },
  desert: { sky: "#f0d890", hill: "#d0a860", a: P.sand, b: P.sand2 },
  mountain: { sky: "#a8c8e8", hill: "#6f6a78", a: "#8a8a7a", b: "#7c7c6c", path: true },
  snow: { sky: "#cbdbfc", hill: "#a0b0c8", a: P.snow, b: "#dbe3ea", path: true, pa: "#c0c8d0", pb: "#b4bcc4" },
  shore: { sky: P.sky, hill: P.hill, a: P.sand, b: P.sand2 },
  graveyard: { sky: "#9fb8c8", hill: "#3f5f45", a: "#4f7a3f", b: "#476f38", path: true, pa: "#8a8478", pb: "#7c776c" },
  ruins: { sky: P.sky, hill: P.hill, a: "#6a9a3a", b: "#5f8d33" },
};

const SKY_AT: Record<SceneLight, string | null> = { day: null, dawn: "#f2a65a", dusk: "#b8587a", night: "#1b2040", dark: "#0b0c18" };
const DARK_AT: Record<SceneLight, number> = { day: 0, dawn: 0.22, dusk: 0.32, night: 0.58, dark: 0.8 };

function starsAndMoon(c: Canvas, seed: number, moon: boolean) {
  const r = rng(seed ^ 0x5eed);
  for (let i = 0; i < 40; i++) c.rect(r() * W, r() * 120, 4, 4, "#ffffff", { stroke: "none", sw: 0, op: 0.5 + r() * 0.5 });
  if (moon) { c.circ(W - 120, 60, 26, 26, "#f4ebd6", { stroke: "none", sw: 0 }); c.circ(W - 108, 54, 22, 22, "#1b2040", { stroke: "none", sw: 0 }); }
}

function outdoor(kind: SceneKind, inp: SceneInput): Drawing {
  const c = new Canvas(470, 120);
  const seed = hash(inp.location || kind);
  const r = rng(seed);
  const pal = OUTDOOR[kind] ?? OUTDOOR.road;
  const light: SceneLight = inp.light ?? (kind === "camp" ? "night" : "day");
  const lateSky = SKY_AT[light];
  skyAndHills(c, lateSky ?? pal.sky, light === "day" ? pal.hill : shade(pal.hill, light === "night" || light === "dark" ? -0.5 : -0.2), seed);
  if (light === "night" || light === "dark") starsAndMoon(c, seed, light === "night");
  // The water lies along the far side, away from where people stand.
  if (kind === "shore") for (let y = 0; y < 2; y++) for (let x = 0; x < 12; x++) c.tile(x, y, (x + y) % 2 ? P.water : P.water2, { stroke: "none", sw: 0 });
  ground(c, 12, 8, pal.a, pal.b, pal.path ? (x, y) => y === 4 || (kind === "town" && x === 6 && y > 4) : undefined, pal.pa, pal.pb);
  const items: Array<{ k: number; f: () => void }> = [];
  const busy = new Set<string>();
  [...PARTY_SPOTS, ...FOE_SPOTS].forEach(([x, y]) => busy.add(`${Math.floor(x)},${Math.floor(y)}`));
  const free = (x: number, y: number) => !busy.has(`${Math.floor(x)},${Math.floor(y)}`);

  const night = light === "night" || light === "dark";
  if (kind === "town" && night) {
    // Lit windows.
    [[1.7, 2.2], [8.5, 2.4]].forEach(([x, y]) => { const [lx, ly] = c.I(x, y, 0.9); c.light(lx, ly, 90, 60, 0.6); });
  }
  if (kind === "shore") {
    items.push({ k: 6 + 1, f: () => { c.box(5.6, 0, 0.7, 2.2, 0.15, P.wood2, P.wood, shade(P.wood, -0.25)); c.tipAt(5.95, 1.1, 16, 40, "A wooden pier"); } });
    items.push({ k: 9 + 0.8, f: () => { const [bx, by] = c.I(9, 0.8); c.poly([[bx - 30, by - 10], [bx + 30, by - 10], [bx + 20, by + 4], [bx - 20, by + 4]], P.wood); c.line([[bx, by - 10], [bx, by - 60]], P.trunk, 3); c.poly([[bx + 2, by - 58], [bx + 26, by - 18], [bx + 2, by - 18]], "#f4ebd6", { sw: 1 }); c.tipAt(9, 0.8, 70, 32, "A boat"); } });
    [[1, 3], [2.5, 7]].forEach(([x, y]) => items.push({ k: x + y, f: () => c.tree(x, y) }));
  } else if (kind === "graveyard") {
    for (let i = 0; i < 9; i++) {
      const x = 7 + (i % 3) * 1.4, y = 0.8 + Math.floor(i / 3) * 1.1;
      items.push({ k: x + y, f: () => { c.box(x, y, 0.4, 0.15, 0.55, P.stone, P.stone2, shade(P.stone2, -0.25)); } });
    }
    c.tipAt(8.4, 2.4, 50, 80, "Gravestones", "Old names, worn smooth");
    items.push({ k: 2 + 1.5, f: () => { const [bx, by] = c.I(2, 1.5); c.line([[bx, by], [bx, by - 50]], P.trunk, 5); c.line([[bx, by - 30], [bx - 18, by - 52]], P.trunk, 3); c.line([[bx, by - 40], [bx + 16, by - 58]], P.trunk, 3); c.tipAt(2, 1.5, 60, 20, "A dead tree"); } });
  } else if (kind === "ruins") {
    for (let i = 0; i < 7; i++) {
      const x = 0.6 + r() * 10.6, y = 0.4 + r() * 7;
      if (!free(x, y)) continue;
      const h = 0.4 + r() * 1.6;
      items.push({ k: x + y, f: () => { c.box(x, y, 0.5, 0.5, h, shade(P.stone, 0.1), P.stone, shade(P.stone, -0.25)); c.tipAt(x + 0.25, y + 0.5, 20 + h * 40, 14, "A broken pillar"); } });
    }
    items.push({ k: 3, f: () => { c.box(8.6, 0.4, 2.4, 0.6, 1.2, shade(P.stone, 0.1), P.stone, shade(P.stone, -0.25)); c.tipAt(9.8, 1, 60, 50, "A fallen wall"); } });
  } else if (kind === "town") {
    const roofs = [P.roofA, P.roofB, P.roofC];
    items.push({ k: 2 + 2, f: () => { c.house(0.4, 0.4, 2.6, 1.8, 1.6, roofs[seed % 3]); c.tipAt(1.7, 2.2, 90, 56, "A house", "Townsfolk live here"); } });
    items.push({ k: 8 + 2, f: () => { c.house(7.6, 0.6, 1.8, 1.8, 1.4, roofs[(seed >>> 3) % 3]); c.tipAt(8.5, 2.4, 80, 44, "A cottage"); } });
    items.push({ k: 11 + 2, f: () => { c.tower(10.4, 1.6, 3.2); c.tipAt(10.9, 2.6, 170, 26, "Watchtower"); } });
    items.push({ k: 6.5 + 2.6, f: () => { c.well(6.2, 2.4); c.tipAt(6.5, 2.7, 56, 22, "The well", "Fresh water"); } });
    items.push({ k: 1 + 7, f: () => c.figure(1.2, 6.8, NPC_LOOKS.villager, { tip: { label: "A villager", sub: "Townsfolk" } }) });
    items.push({ k: 7.4 + 2.6, f: () => c.figure(7.4, 2.8, NPC_LOOKS.elder, { tip: { label: "An elder", sub: "Townsfolk" } }) });
    [[11.4, 7.2], [0.6, 3.2]].forEach(([x, y]) => items.push({ k: x + y, f: () => c.tree(x, y) }));
  } else if (kind === "forest") {
    for (let i = 0; i < 18; i++) {
      const x = 0.3 + r() * 11.4, y = 0.3 + r() * 7.4;
      if (!free(x, y) || Math.abs(y - 4.5) < 0.7) continue;
      items.push({ k: x + y, f: () => c.tree(x, y, 0.8 + r() * 0.4, r() > 0.6) });
    }
  } else if (kind === "camp") {
    items.push({ k: 6 + 5, f: () => { c.campfire(6.2, 5.2); c.tipAt(6.2, 5.2, 28, 18, "Campfire", "Warmth and light"); } });
    [[2, 1.5], [9.5, 1.8]].forEach(([x, y]) => items.push({ k: x + y, f: () => {
      const I = c.I;
      c.poly([I(x, y + 1.2), I(x + 1.4, y + 1.2), I(x + 0.7, y + 0.6, 1.1)], "#c8925a");
      c.poly([I(x + 1.4, y + 1.2), I(x + 1.4, y), I(x + 0.7, y + 0.6, 1.1)], shade("#c8925a", -0.25));
    } }));
    [[0.6, 6.8], [11.3, 6.6], [6, 0.6]].forEach(([x, y]) => items.push({ k: x + y, f: () => c.tree(x, y, 1, true) }));
  } else if (kind === "swamp") {
    for (let i = 0; i < 7; i++) {
      const x = Math.floor(r() * 11), y = Math.floor(r() * 7);
      if (!free(x, y) || !free(x + 1, y)) continue;
      c.tile(x, y, P.water, { stroke: "none", sw: 0, op: 0.85 });
      c.tile(x + 1, y, P.water2, { stroke: "none", sw: 0, op: 0.85 });
    }
    for (let i = 0; i < 6; i++) { const x = r() * 12, y = r() * 8; if (free(x, y)) items.push({ k: x + y, f: () => c.tree(x, y, 0.8) }); }
  } else if (kind === "desert") {
    for (let i = 0; i < 6; i++) { const x = r() * 12, y = r() * 8; if (free(x, y)) items.push({ k: x + y, f: () => c.rock(x, y, 0.7 + r() * 0.7) }); }
    items.push({ k: 1.5 + 1.5, f: () => c.box(1, 1, 1, 1, 1.2, shade(P.sand, -0.1), shade(P.sand, -0.2), shade(P.sand, -0.35)) });
  } else if (kind === "mountain" || kind === "snow") {
    const cliff = kind === "snow" ? "#c0c8d0" : P.stone2;
    for (let x = 0; x < 12; x++) items.push({ k: x + 0, f: () => c.box(x, 0, 1, 1, 0.8 + ((x * 7) % 5) * 0.25, kind === "snow" ? P.snow : shade(cliff, 0.15), cliff, shade(cliff, -0.25)) });
    for (let i = 0; i < 5; i++) { const x = r() * 12, y = 1.5 + r() * 6.5; if (free(x, y)) items.push({ k: x + y, f: () => (kind === "snow" ? c.tree(x, y, 0.9, true) : c.rock(x, y, 0.8 + r() * 0.5)) }); }
  } else {
    for (let i = 0; i < 6; i++) { const x = r() * 12, y = r() * 8; if (free(x, y) && Math.abs(y - 4.5) > 0.8) items.push({ k: x + y, f: () => (r() > 0.35 ? c.tree(x, y) : c.rock(x, y)) }); }
  }
  people(c, inp, items);
  flush(items);
  // After dark the party carries a light.
  if (night) { const [px, py] = c.I(4.2, 5); c.light(px, py - 20, 260, 160, 0.5); }
  return c.drawing(W, H, lateSky ?? pal.sky, alt(kind, inp), DARK_AT[light], light === "dawn" || light === "dusk" ? "#3a1a30" : "#0b0a1a");
}

// ── indoor scenes ───────────────────────────────────────────────────────────

function tavern(inp: SceneInput): Drawing {
  const c = new Canvas(440, 140);
  const I = c.I;
  c.rect(0, 0, W, H, "#1b1a2a", { stroke: "none", sw: 0 });
  for (let y = 0; y < 8; y++) for (let x = 0; x < 11; x++) c.tile(x, y, (x + y) % 2 ? P.plank : P.plank2, { stroke: shade(P.plank2, -0.35), sw: 1 });
  c.poly([I(0, 8), I(11, 8), I(11, 8, -0.4), I(0, 8, -0.4)], shade(P.wood, -0.4));
  c.poly([I(11, 0), I(11, 8), I(11, 8, -0.4), I(11, 0, -0.4)], shade(P.wood, -0.55));
  const Hh = 2.6;
  for (let x = 0; x < 11; x++) c.poly([I(x, 0), I(x + 1, 0), I(x + 1, 0, Hh), I(x, 0, Hh)], x % 2 ? P.wall : shade(P.wall, -0.06), { stroke: shade(P.wall, -0.35), sw: 1 });
  for (let y = 0; y < 8; y++) c.poly([I(0, y), I(0, y + 1), I(0, y + 1, Hh), I(0, y, Hh)], shade(P.wall, y % 2 ? -0.22 : -0.27), { stroke: shade(P.wall, -0.45), sw: 1 });
  c.poly([I(0, 0, Hh), I(11, 0, Hh), I(11, 0, Hh + 0.2), I(0, 0, Hh + 0.2)], P.wood);
  c.poly([I(0, 0, Hh), I(0, 8, Hh), I(0, 8, Hh + 0.2), I(0, 0, Hh + 0.2)], shade(P.wood, -0.2));
  for (let x = 0; x <= 11; x += 2.75) c.line([I(x, 0), I(x, 0, Hh)], P.wood, 6);
  const glass = inp.light === "night" || inp.light === "dark" ? "#2a3270" : inp.light === "dusk" ? "#b8587a" : inp.light === "dawn" ? "#f2a65a" : P.glass;
  [2, 7.4].forEach((wx) => { c.poly([I(wx, 0, 1.1), I(wx + 1, 0, 1.1), I(wx + 1, 0, 2), I(wx, 0, 2)], glass); c.line([I(wx + 0.5, 0, 1.1), I(wx + 0.5, 0, 2)], P.wood, 3); });
  for (let x = 6; x < 10; x += 0.5) c.poly([I(x + 0.1, 0, 1.3), I(x + 0.25, 0, 1.3), I(x + 0.25, 0, 1.6), I(x + 0.1, 0, 1.6)], ["#76428a", "#37946e", "#ac3232", "#fbf236"][Math.round(x * 2) % 4], { sw: 1 });
  c.box(0, 3, 0.5, 1.6, 2.2, P.stone2, P.stone, shade(P.stone, -0.2));
  c.poly([I(0.5, 3.35), I(0.5, 4.25), I(0.5, 4.25, 0.9), I(0.5, 3.35, 0.9)], P.dark);
  c.poly([I(0.5, 3.5), I(0.5, 4.1), I(0.5, 3.95, 0.7), I(0.5, 3.8, 0.45), I(0.5, 3.65, 0.75)], P.fire, { sw: 1 });
  const items: Array<{ k: number; f: () => void }> = [];
  c.tipAt(0.3, 3.8, 110, 30, "The hearth", "A warm fire");
  items.push({ k: 10.2, f: () => { c.tipAt(7.9, 2.4, 34, 70, "The bar"); c.box(6, 2, 3.8, 0.8, 0.9, P.wood2, P.wood, shade(P.wood, -0.25)); [6.6, 7.8, 9].forEach((mx) => { const [a, b] = I(mx, 2.4, 0.9); c.rect(a - 5, b - 10, 10, 10, "#eeeeee", { sw: 1 }); }); } });
  items.push({ k: 9, f: () => c.figure(7.6, 1.4, NPC_LOOKS.barkeep, { tip: { label: "The barkeep", sub: "Ale, food, rooms and rumors" } }) });
  items.push({ k: 6.6, f: () => { c.box(3.8, 1.2, 1.6, 1.2, 0.25, P.wood2, P.wood, shade(P.wood, -0.25)); c.figure(4.6, 1.8, NPC_LOOKS.bard, { z: 0.25, tip: { label: "A traveling bard", sub: "Playing for coin" } }); } });
  const table = (x: number, y: number) => items.push({ k: x + y, f: () => { const [cx, cy] = I(x, y, 0.75); c.line([I(x, y), I(x, y, 0.75)], P.wood, 5); c.circ(cx, cy, 34, 17, P.wood2); [I(x - 0.15, y + 0.1, 0.75), I(x + 0.2, y - 0.15, 0.75)].forEach(([a, b]) => c.rect(a - 4, b - 9, 8, 9, "#e6c06a", { sw: 1 })); } });
  table(2.6, 5.4); table(5.6, 5.8); table(8.4, 6.2);
  items.push({ k: 5.4 + 0.3, f: () => c.figure(5, 5.4, NPC_LOOKS.patronA, { seated: true, tip: { label: "A patron", sub: "Drinking" } }) });
  items.push({ k: 12.4 + 0.3, f: () => c.figure(6.3, 6.4, NPC_LOOKS.patronB, { seated: true, tip: { label: "A patron", sub: "Drinking" } }) });
  const fighting = (inp.foes ?? []).some((f) => !f.out);
  const seats: Pt[] = fighting ? [[2.6, 4.4], [3.4, 5], [2, 6], [3.6, 6.2], [1.6, 5], [2.8, 6.8]] : [[1.7, 4.6], [3.1, 4.5], [2.1, 6.3], [3.5, 6.1], [1.3, 5.6], [4.1, 5.4]];
  inp.party.slice(0, 6).forEach((m, i) => {
    const [x, y] = seats[i];
    items.push({ k: x + y + (y < 5.5 ? -0.3 : 0.3), f: () => c.figure(x, y, heroLook(m.cls), { seated: !fighting, ring: inp.me && m.name === inp.me ? "#ffffff" : undefined, faded: m.out, tip: heroTip(m, inp.me) }) });
  });
  const foeSpots: Pt[] = [[8.4, 4.4], [9.2, 5.2], [7.6, 5.0], [9.8, 6.6], [10.2, 4.4], [8.8, 7.2]];
  (inp.foes ?? []).slice(0, 6).forEach((f, i) => { const [x, y] = foeSpots[i]; items.push({ k: x + y, f: () => { const top = c.figure(x, y, foeLook(f.name, f.art), { faded: f.out, tip: foeTip(f) }); if (f.hpPct != null && !f.out) c.hpBar(top[0], top[1] - 12, f.hpPct, P.foe); } }); });
  flush(items);
  c.poly([I(0, 8), I(11, 8), I(11, 8, 0.35), I(0, 8, 0.35)], shade(P.wall, -0.1));
  c.poly([I(11, 0), I(11, 8), I(11, 8, 0.35), I(11, 0, 0.35)], shade(P.wall, -0.3));
  [[3.2, 1], [8, 3.6], [5.5, 4.2]].forEach(([lx, ly]) => { const [cx, cy] = I(lx, ly, 2.3); c.line([[cx, cy - 30], [cx, cy]], P.dark, 2); c.rect(cx - 5, cy, 10, 10, P.gold); c.light(cx, cy + 30, 150, 90, 0.8); });
  const [fx, fy] = I(0.6, 3.8, 0.4); c.light(fx + 30, fy + 20, 230, 140, 0.78);
  return c.drawing(W, H, "#1b1a2a", alt("tavern", inp), 0.42, "#140c08");
}

function underground(kind: "dungeon" | "crypt" | "cave" | "temple", inp: SceneInput): Drawing {
  const c = new Canvas(420, 150);
  const I = c.I;
  const stone = kind === "cave" ? "#6b5a4a" : kind === "temple" ? "#9badb7" : P.dstone;
  const floorA = kind === "cave" ? "#4a3f36" : kind === "temple" ? "#8a8696" : P.floorD;
  const floorB = kind === "cave" ? "#42382f" : kind === "temple" ? "#7c7888" : P.floorD2;
  c.rect(0, 0, W, H, "#0b0a12", { stroke: "none", sw: 0 });
  const floor = new Set<string>();
  for (let x = 0; x < 8; x++) for (let y = 3; y <= 4; y++) floor.add(`${x},${y}`);
  for (let x = 8; x < 12; x++) for (let y = 1; y <= 6; y++) floor.add(`${x},${y}`);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) if (floor.has(`${x},${y}`)) c.tile(x, y, (x * 7 + y * 3) % 5 === 0 ? floorB : floorA, { stroke: shade(floorB, -0.3), sw: 1 });
  const walls: Array<[number, number, number]> = [];
  for (let x = 0; x < 8; x++) walls.push([x, 2, 1.7]);
  for (let y = 0; y < 3; y++) walls.push([7, y, 1.7]);
  for (let x = 8; x < 12; x++) walls.push([x, 0, 1.7]);
  for (let x = 0; x < 8; x++) walls.push([x, 5, 0.35]);
  for (let x = 8; x < 12; x++) walls.push([x, 7, 0.35]);
  for (let y = 5; y < 7; y++) walls.push([7, y, 0.35]);
  const items: Array<{ k: number; f: () => void }> = walls.map(([x, y, h]) => ({ k: x + y + (h < 1 ? 1.2 : 0), f: () => c.box(x, y, 1, 1, kind === "cave" ? h * (0.8 + ((x * 13 + y * 7) % 5) * 0.1) : h, shade(stone, -0.35), stone, shade(stone, -0.25), { stroke: "#25232e", sw: 1 }) }));
  items.push({ k: 10.1, f: () => { c.torch(9, 1, 1.15); c.tipAt(9, 1, 80, 14, "Wall sconce", "A torch burns here"); } });
  if (kind === "crypt") {
    items.push({ k: 11 + 3, f: () => { c.box(10.2, 2.4, 1.4, 0.7, 0.6, shade(stone, 0.2), stone, shade(stone, -0.25)); c.tipAt(10.9, 2.75, 44, 40, "A stone coffin", "Its lid is carved"); } });
    items.push({ k: 15, f: () => { c.bones(9.6, 5.4); c.tipAt(9.6, 5.4, 20, 24, "Old bones"); } });
  } else if (kind === "temple") {
    items.push({ k: 12.6, f: () => { c.box(10.2, 2.2, 1.2, 0.8, 0.7, "#e8dcc0", "#c9b89a", "#a89878"); const [ax, ay] = I(10.8, 2.6, 0.7); c.rect(ax - 3, ay - 20, 6, 20, P.gold); c.light(ax, ay, 120, 70); c.tipAt(10.8, 2.6, 60, 34, "The altar", "Candles and an offering bowl"); } });
    [[9, 2], [9, 5], [11, 5]].forEach(([x, y]) => items.push({ k: x + y + 0.5, f: () => c.box(x, y, 0.5, 0.5, 2, P.stone, P.stone, shade(P.stone, -0.25)) }));
  } else if (kind === "cave") {
    [[9.4, 2.4], [10.8, 5.6], [8.6, 6]].forEach(([x, y]) => items.push({ k: x + y, f: () => { const [cx, cy] = I(x, y); c.poly([[cx - 10, cy], [cx, cy - 34], [cx + 10, cy]], stone); } }));
  } else {
    items.push({ k: 13.6, f: () => { c.chest(11, 2.6, true); c.tipAt(11, 2.6, 40, 26, "An old chest", "Already opened"); } });
    items.push({ k: 15, f: () => { c.bones(9.5, 5.6); c.tipAt(9.5, 5.6, 20, 24, "Old bones"); } });
  }
  const partySpots: Pt[] = [[5.5, 3.6], [4.4, 4.2], [3.4, 3.5], [2.3, 4.2], [1.4, 3.6], [6.4, 4.3]];
  const foeSpots: Pt[] = [[9.6, 3.8], [10.4, 4.8], [9.2, 5.4], [10.8, 2.8], [11, 5.8], [8.6, 2.4]];
  people(c, inp, items, partySpots, foeSpots, { torch: true });
  flush(items);
  return c.drawing(W, H, "#0b0a12", alt(kind, inp), kind === "temple" ? 0.6 : 0.9);
}

const LABEL: Record<SceneKind, string> = {
  tavern: "Inside a tavern", shore: "By the water", graveyard: "A graveyard", ruins: "Ruins", town: "A town square", dungeon: "A dungeon corridor", crypt: "A crypt", cave: "A cave",
  temple: "A temple hall", camp: "A camp at night", forest: "A forest", road: "Open country", swamp: "A swamp",
  desert: "The desert", mountain: "A mountain pass", snow: "A frozen waste",
};

function alt(kind: SceneKind, inp: SceneInput) {
  const foes = (inp.foes ?? []).filter((f) => !f.out).map((f) => f.name);
  return `${LABEL[kind]}${inp.location ? ` (${inp.location})` : ""}, pixel art. Party: ${inp.party.map((p) => p.name).join(", ") || "none"}.${foes.length ? ` Foes: ${foes.join(", ")}.` : ""}`;
}

export function buildScene(inp: SceneInput, kind: SceneKind = pickScene(inp.location, inp.narrative, inp.sceneType)): Drawing {
  if (kind === "tavern") return tavern(inp);
  if (kind === "dungeon" || kind === "crypt" || kind === "cave" || kind === "temple") return underground(kind, inp);
  return outdoor(kind, inp);
}

export { LABEL as SCENE_LABEL };
