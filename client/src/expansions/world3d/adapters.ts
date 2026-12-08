/**
 * Everdice 3D adapters: each screen's real game data in, a Scene3D out.
 * Pure functions. Click targets use exactly the ids the pixel views use
 * (c:x,y squares and t:id foes on a battle map, n:id Delve doorways, h:q,r
 * Wander hexes, d:q,r town districts), so the same handlers serve every view.
 */
import type { Cell as GridCell, TacticalGrid } from "@shared/rules/grid";
import type { LocalMap } from "../graphical/pixel/localmap";
import { envKey } from "../graphical/pixel/localmap";
import type { SceneFigure, SceneKind, SceneLight } from "../graphical/pixel/scenes";
import type { DelveRoomNode } from "../graphical/pixel/delve";
import type { WHex, WGlyph } from "../graphical/pixel/wander";
import type { SDistrict } from "../graphical/pixel/settlement";
import { axialDir, clockLight, hash, rng, type WorldClock } from "../graphical/pixel/engine";
import { sameName, type PresentNpc, type PresentObject } from "../graphical/pixel/present";
import { foeLook3D, heroLook3D, hexXZ, hpWord, type Cell3D, type Fig3D, type Light3D, type Prop, type Scene3D, type Tint3D } from "./model";

const heroSub = (m: SceneFigure) => [m.cls, m.out ? "Down" : m.hpPct != null ? `${Math.round(m.hpPct * 100)}% HP` : null].filter(Boolean).join(" · ") || undefined;
const foeSub = (f: SceneFigure) => (f.out ? "Out of the fight" : ["Foe", hpWord(f.hpPct)].filter(Boolean).join(" · "));
const lightFor = (l?: SceneLight | null): Light3D => (l ?? "day") as Light3D;

/** Who and what the narration put here (present.ts), for any scene. */
export interface Present3D { npcs?: PresentNpc[]; objects?: PresentObject[] }
const npcFig = (n: PresentNpc, x: number, z: number): Fig3D => ({
  id: `npc:${n.name}`, x, z, side: "npc", name: n.name, sub: n.companion ? "Companion" : n.sub, out: n.out,
  look: n.companion && n.look === "villager" ? heroLook3D(n.name) : n.look,
});
// Where people the story mentions stand: a step or two from the party, ahead of it.
const NPC_RING = [[1, -2], [2, -1], [-1, -2], [2, 1], [-2, -1], [0, -2], [2, 0], [-2, 1], [1, 2], [-2, 0], [0, 2], [-1, 2], [2, -2], [-2, -2], [2, 2], [-2, 2]];
const OBJ_RING = [[1, -1], [-1, -1], [1, 1], [0, -1], [-1, 1], [1, 0], [-1, 0], [0, 1], [2, -2], [-2, -2]];

// ── Battle map ──────────────────────────────────────────────────────────────
export interface BattleOverlay3D {
  meId: string; targetId?: string | null; reachable?: Set<string>; threat?: Set<string>; area?: Set<string> | null;
  path?: GridCell[]; pathOk?: boolean; destination?: GridCell | null; clickable?: boolean;
}

export function battleScene(g: TacticalGrid, o: BattleOverlay3D): Scene3D {
  const crypt = g.theme === "crypt";
  const cells: Cell3D[] = [];
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const t = g.terrain[y]?.[x] ?? ".";
    const ground = crypt ? ((x + y) % 2 ? "#45444f" : "#3b3a45") : ((x + y) % 2 ? "#6abe30" : "#5cad2a");
    const c: Cell3D = { x, z: y, ground, hit: o.clickable ? `c:${x},${y}` : undefined };
    if (t === "#") Object.assign(c, { props: [crypt ? "wall" : "wall"] as Prop[], tint: crypt ? "#5d5a68" : "#847e87", label: "Wall", sub: "Blocks movement and line of sight" });
    else if (t === "o") Object.assign(c, { props: ["pillar"] as Prop[], tint: "#9badb7", label: "Pillar", sub: "Half cover (+2 AC) from shots that pass it" });
    else if (t === "T") Object.assign(c, { props: ["tree"] as Prop[], label: "Tree", sub: "Half cover (+2 AC) from shots that pass it" });
    else if (t === "~") Object.assign(c, { ground: crypt ? "#55535f" : "#8a7a4a", props: ["rubble"] as Prop[], label: "Rough ground", sub: "Difficult terrain: 10 ft of movement per square" });
    cells.push(c);
  }
  const tints: Tint3D[] = [];
  const tint = (set: Set<string> | null | undefined, color: string, op: number) => set?.forEach((k) => { const [x, y] = k.split(",").map(Number); tints.push({ x, z: y, color, op }); });
  tint(o.threat, "#d9534a", 0.24);
  if (o.clickable) tint(o.reachable, "#3f7ff0", 0.55);
  tint(o.area ?? null, "#ff9a3c", 0.45);
  if (o.destination) tints.push({ x: o.destination.x, z: o.destination.y, color: o.pathOk === false ? "#d9534a" : "#ffffff", op: 1, outline: true });
  const figures: Fig3D[] = g.tokens.map((tk) => {
    const you = tk.id === o.meId;
    return {
      id: `tk:${tk.id}`, x: tk.x, z: tk.y, side: tk.side === "party" ? "party" : "foe", name: `${tk.name}${you ? " (you)" : ""}`,
      look: tk.side === "party" ? heroLook3D(tk.art || tk.name) : foeLook3D(tk.name, tk.art),
      sub: tk.out ? "Out of the fight" : `${tk.side === "foe" ? "Foe" : you ? "Your turn" : "Ally"} · speed ${tk.speed} ft · reach ${tk.reachFt} ft${tk.id === o.targetId ? " · your target" : ""}`,
      out: tk.out, ring: you ? "me" : tk.id === o.targetId ? "target" : null,
      hit: o.clickable && tk.side === "foe" && !tk.out ? `t:${tk.id}` : undefined,
    };
  });
  const me = g.tokens.find((t) => t.id === o.meId);
  return {
    key: `battle:${g.w}x${g.h}:${g.theme}`, cells, figures, tints, marks: (o.path ?? []).map((p) => ({ x: p.x, z: p.y, color: o.pathOk === false ? "#d9534a" : "#fbf236" })),
    light: crypt ? "dark" : "day", outdoor: !crypt, focus: { x: me?.x ?? g.w / 2, z: me?.y ?? g.h / 2 }, plates: true, torchReach: 1,
    alt: `3D battle map, ${g.w} by ${g.h} squares. ${g.tokens.filter((t) => !t.out).map((t) => t.name).join(", ")}.`,
  };
}

// ── The campaign's local tile map ───────────────────────────────────────────
const ENV3D: Record<string, { floor: [string, string]; wall: Prop; tint: string; outdoor: boolean }> = {
  dungeon: { floor: ["#45444f", "#3b3a45"], wall: "wall", tint: "#5d5a68", outdoor: false },
  crypt: { floor: ["#3a3a4a", "#34343f"], wall: "wall", tint: "#4a4a5a", outdoor: false },
  castle: { floor: ["#5a5a6a", "#52525f"], wall: "wall", tint: "#7c7888", outdoor: false },
  temple: { floor: ["#8a8696", "#7c7888"], wall: "wall", tint: "#9badb7", outdoor: false },
  cave: { floor: ["#4a3f36", "#42382f"], wall: "wall", tint: "#6b5a4a", outdoor: false },
  underground: { floor: ["#4a3f36", "#42382f"], wall: "wall", tint: "#6b5a4a", outdoor: false },
  sewer: { floor: ["#3a4a3a", "#334233"], wall: "wall", tint: "#4a5a4a", outdoor: false },
  ruins: { floor: ["#6a9a3a", "#5f8d33"], wall: "pillar", tint: "#9badb7", outdoor: true },
  forest: { floor: ["#4b8a3a", "#437d33"], wall: "tree", tint: "#37946e", outdoor: true },
  swamp: { floor: ["#5e7a3a", "#4f6a30"], wall: "tree", tint: "#2a7a58", outdoor: true },
  desert: { floor: ["#e3c27a", "#d4b06a"], wall: "rock", tint: "#c9a060", outdoor: true },
  mountain: { floor: ["#8a8a7a", "#7c7c6c"], wall: "rock", tint: "#847e87", outdoor: true },
  town: { floor: ["#d9a066", "#c8925a"], wall: "house", tint: "#ac3232", outdoor: true },
  ice: { floor: ["#e8eef2", "#dbe3ea"], wall: "rock", tint: "#c0c8d0", outdoor: true },
  volcano: { floor: ["#5a2a1a", "#4f2416"], wall: "rock", tint: "#2a1a0a", outdoor: true },
};
const TILE_LABEL: Record<string, string> = {
  door: "A door", door_locked: "A locked door", secret_door: "A hidden passage", trap: "Something odd about this spot", treasure: "A chest",
  stairs_up: "Stairs up", stairs_down: "Stairs down", water: "Water", lava: "Lava", pit: "A pit", well: "A well", tavern: "A tavern",
  building: "A building", market: "A market", bridge: "A bridge", oasis: "An oasis", underground_lake: "An underground lake", rubble: "Rubble", reeds: "Reeds",
};

export function localScene(m: LocalMap, o: { environment?: string | null; party: SceneFigure[]; foes?: SceneFigure[]; me?: string | null; light?: SceneLight | null; key?: string } & Present3D): Scene3D {
  const env = ENV3D[envKey(m.environment, o.environment)] ?? ENV3D.dungeon;
  const pos = m.playerPosition ?? { x: Math.floor(m.width / 2), y: Math.floor(m.height / 2) };
  const R = 8;
  const x0 = Math.max(0, pos.x - R), x1 = Math.min(m.width - 1, pos.x + R), y0 = Math.max(0, pos.y - R), y1 = Math.min(m.height - 1, pos.y + R);
  const at = (x: number, y: number) => m.tiles?.[y]?.[x];
  const seen = (x: number, y: number) => { const t = at(x, y); return !!t && (t.explored || t.visible); };
  const solid = (ty?: string) => !!ty && ["wall", "rock", "tree", "dense_forest", "building", "fence", "dune"].includes(ty);
  const cells: Cell3D[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = at(x, y); if (!t) continue;
    const c: Cell3D = { x, z: y, ground: (x + y) % 2 ? env.floor[0] : env.floor[1], fog: !seen(x, y), tint: env.tint };
    const ty = t.type, label = t.narrative?.shortDescription || t.content || TILE_LABEL[ty];
    if (label) c.label = label;
    const P = (p: Prop) => (c.props = [p]);
    if (ty === "wall") P(env.wall);
    else if (ty === "rock") P("rock"); else if (ty === "tree") P("tree"); else if (ty === "dense_forest") P("pine"); else if (ty === "building") P("house");
    else if (ty === "fence") P("fence"); else if (ty === "dune") P("dune");
    else if (ty === "door") P("door"); else if (ty === "door_locked") P("door_locked"); else if (ty === "secret_door" && t.explored) P("door_secret");
    else if (ty === "treasure") P("chest"); else if (ty === "stairs_up") P("stairs_up"); else if (ty === "stairs_down") P("stairs_down");
    else if (ty === "trap" && t.explored) P("trap"); else if (ty === "well") P("well"); else if (ty === "market") P("stall"); else if (ty === "tavern") P("house");
    else if (ty === "rubble" || ty === "stalactite") P("rubble"); else if (ty === "reeds") P("reeds");
    if (ty === "water" || ty === "underground_lake" || ty === "oasis") { c.water = true; c.ground = "#3f7fe0"; c.h = -0.15; }
    if (ty === "lava") c.ground = "#e05a20"; if (ty === "pit") { c.ground = "#05040a"; c.h = -0.3; }
    if (ty === "path" || ty === "road" || ty === "corridor") c.ground = env.outdoor ? ((x + y) % 2 ? "#d9a066" : "#c8925a") : c.ground;
    if (ty === "grass" || ty === "clearing") c.ground = (x + y) % 2 ? "#6abe30" : "#5cad2a";
    if (ty === "mud" || ty === "bog") c.ground = "#5a4a2a";
    if (ty === "sand") c.ground = "#e3c27a";
    cells.push(c);
  }
  // Who's here: the party on and around its square, and the map's own people.
  const figures: Fig3D[] = [];
  const spots = [[0, 0], [-1, 0], [0, 1], [-1, 1], [1, 1], [0, -1], [1, 0], [-1, -1]];
  const taken = new Set<string>();
  let si = 0;
  o.party.slice(0, 6).forEach((p, i) => {
    let sx = pos.x, sy = pos.y;
    for (; si < spots.length; si++) { const x = pos.x + spots[si][0], y = pos.y + spots[si][1]; const t = at(x, y); if (t && !solid(t.type) && !taken.has(`${x},${y}`)) { sx = x; sy = y; taken.add(`${x},${y}`); si++; break; } }
    const isMe = !!o.me && p.name === o.me;
    figures.push({ id: `pc:${p.name}`, x: sx, z: sy, look: heroLook3D(p.cls), side: "party", name: `${p.name}${isMe ? " (you)" : ""}`, sub: heroSub(p), hpPct: p.hpPct, out: p.out, ring: isMe ? "me" : null, torch: i === 0 });
  });
  const ents = (m.entities ?? []).filter((e) => e.type !== "player" && e.x >= x0 && e.x <= x1 && e.y >= y0 && e.y <= y1 && seen(e.x, e.y));
  for (const e of ents) {
    const hostile = e.type === "enemy" || e.type === "boss";
    const fight = (o.foes ?? []).find((f) => f.name === e.name);
    const pct = fight?.hpPct ?? (e.maxHp ? (e.hp ?? e.maxHp) / e.maxHp : null);
    figures.push({ id: `ent:${e.id}`, x: e.x, z: e.y, side: hostile ? "foe" : "npc", name: e.name, hpPct: hostile ? pct : undefined, out: fight?.out,
      look: hostile ? foeLook3D(e.name) : e.type === "ally" ? heroLook3D(e.name) : /keep|bar|inn/i.test(e.name) ? "barkeep" : "villager",
      sub: hostile ? ["Foe", hpWord(pct)].filter(Boolean).join(" · ") : e.type === "ally" ? "Ally" : "Someone here", scale: e.type === "boss" ? 1.3 : 1 });
  }
  const placed = new Set(ents.map((e) => e.name));
  (o.foes ?? []).filter((f) => !placed.has(f.name)).slice(0, 4).forEach((f, i) => {
    figures.push({ id: `foe:${f.name}:${i}`, x: Math.min(x1, pos.x + 2 + (i % 2)), z: Math.max(y0, pos.y - 1 + i), look: foeLook3D(f.name, f.art), side: "foe", name: f.name, sub: foeSub(f), hpPct: f.hpPct, out: f.out });
  });
  // People and things the narration put here that the map doesn't hold.
  for (const f of figures) taken.add(`${f.x},${f.z}`);
  const open = (x: number, y: number) => { const t = at(x, y); return !!t && !solid(t.type) && seen(x, y) && !taken.has(`${x},${y}`) && x >= x0 && x <= x1 && y >= y0 && y <= y1; };
  const byCell = new Map(cells.map((c) => [`${c.x},${c.z}`, c]));
  // Nearest open square to the party: seen floor first, else any floor in view
  // (the person is there, so that square is seen now).
  const nearest = (): [number, number] | null => {
    let best: [number, number, number] | null = null;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = at(x, y); if (!t || solid(t.type) || taken.has(`${x},${y}`) || (x === pos.x && y === pos.y)) continue;
      const d = Math.hypot(x - pos.x, y - pos.y) + (seen(x, y) ? 0 : 3) + (d1(x, y) ? 0.5 : 0);
      if (!best || d < best[2]) best = [x, y, d];
    }
    return best ? [best[0], best[1]] : null;
  };
  const d1 = (x: number, y: number) => Math.abs(x - pos.x) <= 1 && Math.abs(y - pos.y) <= 1;
  let ri = 0;
  for (const n of o.npcs ?? []) {
    if (Array.from(placed).some((p) => sameName(p, n.name)) || figures.some((f) => f.side !== "foe" && sameName(f.name.replace(/ \(you\)$/, ""), n.name))) continue;
    let spot: [number, number] | null = null;
    for (; ri < NPC_RING.length && !spot; ri++) { const x = pos.x + NPC_RING[ri][0], y = pos.y + NPC_RING[ri][1]; if (open(x, y)) spot = [x, y]; }
    spot ??= nearest();
    if (!spot) continue;
    const [x, y] = spot;
    taken.add(`${x},${y}`); figures.push(npcFig(n, x, y));
    const c = byCell.get(`${x},${y}`); if (c) c.fog = false;
  }
  let oi = 0;
  for (const ob of o.objects ?? []) {
    for (; oi < OBJ_RING.length; oi++) {
      const x = pos.x + OBJ_RING[oi][0], y = pos.y + OBJ_RING[oi][1];
      const c = byCell.get(`${x},${y}`);
      if (c && open(x, y) && !c.props?.length) { c.props = [ob.prop]; c.label = ob.label; c.sub = "In the scene"; taken.add(`${x},${y}`); oi++; break; }
    }
  }
  const lit = String(m.lighting ?? "").toLowerCase();
  const light: Light3D = env.outdoor ? lightFor(o.light) : /bright/.test(lit) ? "indoor" : "dark";
  return {
    key: o.key ?? `local:${m.name ?? ""}:${m.width}x${m.height}`, cells, figures, light, outdoor: env.outdoor, focus: { x: pos.x, z: pos.y }, plates: (o.foes ?? []).some((f) => !f.out),
    torchReach: /dark/.test(lit) ? 0.6 : 1, alt: `3D view of ${m.currentRoom?.name || m.name || "the local map"} around the party.`,
  };
}

// ── Campaign places without a tile map ──────────────────────────────────────
const OUT_GROUND: Partial<Record<SceneKind, [string, string]>> = {
  town: ["#6abe30", "#5cad2a"], road: ["#6abe30", "#5cad2a"], forest: ["#4b8a3a", "#437d33"], camp: ["#3d6a3a", "#365f33"], swamp: ["#5e7a3a", "#4f6a30"],
  desert: ["#e3c27a", "#d4b06a"], mountain: ["#8a8a7a", "#7c7c6c"], snow: ["#e8eef2", "#dbe3ea"], shore: ["#e3c27a", "#d4b06a"], graveyard: ["#4f7a3f", "#476f38"], ruins: ["#6a9a3a", "#5f8d33"],
};
const PARTY_SPOTS = [[4, 4], [3, 5], [5, 5], [3, 3], [2, 4], [4, 6]];
const FOE_SPOTS = [[8, 4], [9, 5], [8, 3], [9, 3], [9, 6], [10, 4]];

export function placeScene(kind: SceneKind, o: { location: string; party: SceneFigure[]; foes?: SceneFigure[]; me?: string | null; light?: SceneLight | null } & Present3D): Scene3D {
  const r = rng(hash(o.location || kind));
  const W = 12, H = 8;
  const cells = new Map<string, Cell3D>();
  const set = (x: number, z: number, c: Partial<Cell3D>) => { const k = `${x},${z}`; cells.set(k, { ...(cells.get(k) ?? { x, z, ground: "#6abe30" }), ...c }); };
  const busy = new Set([...PARTY_SPOTS, ...FOE_SPOTS].map(([x, z]) => `${x},${z}`));
  const free = (x: number, z: number) => !busy.has(`${x},${z}`);
  const npcs: Fig3D[] = [];
  let outdoor = true;
  let light: Light3D = lightFor(o.light);
  const indoor = kind === "tavern" || kind === "dungeon" || kind === "crypt" || kind === "cave" || kind === "temple";
  if (!indoor) {
    const [a, b] = OUT_GROUND[kind] ?? OUT_GROUND.road!;
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) set(x, z, { ground: (x + z) % 2 ? a : b });
    if (["town", "road", "forest", "mountain", "snow", "graveyard"].includes(kind)) for (let x = 0; x < W; x++) set(x, 4, { ground: (x % 2 ? "#d9a066" : "#c8925a"), label: undefined });
    const scatter = (n: number, prop: Prop, label?: string) => { for (let i = 0; i < n; i++) { const x = Math.floor(r() * W), z = Math.floor(r() * H); if (free(x, z) && z !== 4) set(x, z, { props: [prop], label }); } };
    if (kind === "town") {
      [[1, 1, "#ac3232"], [3, 1, "#5b6ee1"], [9, 1, "#8f563b"], [11, 6, "#ac3232"], [1, 7, "#5b6ee1"]].forEach(([x, z, t]) => set(x as number, z as number, { props: ["house"], tint: t as string, label: "A house", sub: "Townsfolk live here" }));
      set(11, 2, { props: ["tower"], label: "Watchtower" }); set(6, 2, { props: ["well"], label: "The well", sub: "Fresh water" });
      set(6, 6, { props: ["stall"], tint: "#d95763", label: "A market stall" });
      npcs.push({ id: "npc:villager", x: 1, z: 5, look: "villager", side: "npc", name: "A villager", sub: "Townsfolk" }, { id: "npc:elder", x: 7, z: 2, look: "elder", side: "npc", name: "An elder", sub: "Townsfolk" });
    } else if (kind === "forest") scatter(18, "tree", "Tree"), scatter(8, "pine", "Pine");
    else if (kind === "camp") { set(6, 5, { props: ["fire"], label: "Campfire", sub: "Warmth and light" }); set(2, 1, { props: ["tent"], label: "A tent" }); set(9, 1, { props: ["tent"], tint: "#5b6ee1", label: "A tent" }); scatter(5, "pine", "Pine"); }
    else if (kind === "swamp") { for (let i = 0; i < 10; i++) { const x = Math.floor(r() * W), z = Math.floor(r() * H); if (free(x, z)) set(x, z, { water: true, ground: "#3f7fe0", h: -0.15, label: "Bog water" }); } scatter(6, "reeds"); scatter(5, "tree", "Tree"); }
    else if (kind === "desert") { scatter(6, "dune"); scatter(4, "rock", "Rock"); }
    else if (kind === "mountain" || kind === "snow") { for (let x = 0; x < W; x++) set(x, 0, { props: [kind === "snow" ? "pine" : "peak"], h: 0.4 }); scatter(5, kind === "snow" ? "pine" : "rock"); }
    else if (kind === "shore") { for (let z = 0; z < 2; z++) for (let x = 0; x < W; x++) set(x, z, { water: true, ground: "#3f7fe0", h: -0.2, label: "Water" }); set(6, 1, { props: ["pier"], label: "A wooden pier", h: 0 }); set(9, 0, { props: ["boat"], label: "A boat", water: true, ground: "#3f7fe0", h: -0.2 }); }
    else if (kind === "graveyard") { for (let i = 0; i < 9; i++) set(7 + (i % 3) * 2, Math.floor(i / 3), { props: ["tomb"], tint: "#9badb7", label: "A gravestone", sub: "Old names, worn smooth" }); set(2, 1, { props: ["tree"], label: "A dead tree" }); }
    else if (kind === "ruins") { scatter(7, "pillar", "A broken pillar"); scatter(4, "rubble", "Rubble"); }
    else { scatter(6, "tree", "Tree"); scatter(3, "rock", "Rock"); }
  } else if (kind === "tavern") {
    outdoor = false; light = "indoor";
    for (let z = 0; z < 9; z++) for (let x = 0; x < 12; x++) set(x, z, { ground: (x + z) % 2 ? "#b07a4f" : "#9c6b44" });
    for (let x = 0; x < 12; x++) set(x, 0, { props: ["wall"], tint: "#c9a27a" });
    for (let z = 1; z < 9; z++) set(0, z, { props: ["wall"], tint: "#b8926a" });
    set(0, 4, { props: ["hearth"], label: "The hearth", sub: "A warm fire" });
    for (let x = 6; x < 10; x++) set(x, 2, { props: ["bar"], label: "The bar" });
    [[3, 5], [6, 6], [9, 6]].forEach(([x, z]) => set(x, z, { props: ["table"], label: "A table" }));
    set(11, 1, { props: ["barrel"], label: "Ale barrels" });
    npcs.push({ id: "npc:barkeep", x: 7, z: 1, look: "barkeep", side: "npc", name: "The barkeep", sub: "Ale, food, rooms and rumors" },
      { id: "npc:minstrel", x: 3, z: 1, look: "minstrel", side: "npc", name: "A traveling bard", sub: "Playing for coin" },
      { id: "npc:patron", x: 7, z: 6, look: "patron", side: "npc", name: "A patron", sub: "Drinking" });
  } else {
    outdoor = false; light = kind === "temple" ? "indoor" : "dark";
    const tint = kind === "cave" ? "#6b5a4a" : kind === "temple" ? "#9badb7" : "#5d5a68";
    const floor = kind === "cave" ? ["#4a3f36", "#42382f"] : kind === "temple" ? ["#8a8696", "#7c7888"] : ["#45444f", "#3b3a45"];
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const room = x >= 7 && z >= 1 && z <= 6, hall = x < 7 && z >= 3 && z <= 5;
      set(x, z, room || hall ? { ground: (x + z) % 2 ? floor[0] : floor[1] } : { ground: floor[1], props: ["wall"], tint });
    }
    set(8, 1, { props: ["sconce"], ground: floor[0], label: "Wall sconce" });
    if (kind === "crypt") { set(10, 2, { props: ["tomb"], tint, label: "A stone coffin", sub: "Its lid is carved" }); set(10, 6, { props: ["bones"], label: "Old bones" }); }
    else if (kind === "temple") set(10, 2, { props: ["altar"], label: "The altar", sub: "Candles and an offering bowl" });
    else if (kind === "cave") { set(9, 2, { props: ["rubble"], label: "Fallen rock" }); set(10, 6, { props: ["rock"], label: "A boulder" }); }
    else { set(11, 2, { props: ["chest_open"], label: "An old chest", sub: "Already opened" }); set(10, 6, { props: ["bones"], label: "Old bones" }); }
  }
  const figures: Fig3D[] = [...npcs];
  o.party.slice(0, 6).forEach((p, i) => { const [x, z] = PARTY_SPOTS[i]; const isMe = !!o.me && p.name === o.me; figures.push({ id: `pc:${p.name}`, x, z, look: heroLook3D(p.cls), side: "party", name: `${p.name}${isMe ? " (you)" : ""}`, sub: heroSub(p), hpPct: p.hpPct, out: p.out, ring: isMe ? "me" : null, torch: i === 0 }); });
  (o.foes ?? []).slice(0, 6).forEach((f, i) => { const [x, z] = FOE_SPOTS[i]; figures.push({ id: `foe:${f.name}:${i}`, x, z, look: foeLook3D(f.name, f.art), side: "foe", name: f.name, sub: foeSub(f), hpPct: f.hpPct, out: f.out }); });
  // People the narration names take the place of the stock townsfolk, then stand near the party.
  if ((o.npcs ?? []).length) { for (let i = figures.length - 1; i >= 0; i--) if (figures[i].side === "npc") figures.splice(i, 1); }
  const used = new Set(figures.map((f) => `${f.x},${f.z}`));
  const walkable = (x: number, z: number) => { const c = cells.get(`${x},${z}`); return !!c && !c.water && !c.props?.length && !used.has(`${x},${z}`); };
  const [px, pz] = PARTY_SPOTS[0];
  let ri = 0;
  for (const n of o.npcs ?? []) {
    for (; ri < NPC_RING.length; ri++) { const x = px + 2 + NPC_RING[ri][0], z = pz + NPC_RING[ri][1]; if (walkable(x, z)) { used.add(`${x},${z}`); figures.push(npcFig(n, x, z)); ri++; break; } }
  }
  let oi = 0;
  for (const ob of o.objects ?? []) {
    for (; oi < OBJ_RING.length; oi++) { const x = px + 1 + OBJ_RING[oi][0], z = pz + OBJ_RING[oi][1]; if (walkable(x, z)) { used.add(`${x},${z}`); set(x, z, { props: [ob.prop], label: ob.label, sub: "In the scene" }); oi++; break; } }
  }
  return { key: `place:${kind}:${o.location}`, cells: Array.from(cells.values()), figures, light, outdoor, focus: { x: 5, z: 4 }, plates: (o.foes ?? []).some((f) => !f.out), torchReach: 1, alt: `3D scene: ${o.location || kind}.` };
}

// ── Delve room ──────────────────────────────────────────────────────────────
const DOOR_SLOT: Record<string, [number, number]> = { "1,-1": [4, -1], "0,-1": [1, -1], "-1,0": [-1, 2], "-1,1": [1, 6], "0,1": [4, 6], "1,0": [7, 3] };
const DIR_WORD: Record<string, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };

function monsterNames(data: any): string[] {
  const list = data?.monsters ?? data?.enemies ?? data?.creatures ?? (data?.name ? [data] : []);
  if (!Array.isArray(list)) return [];
  return list.flatMap((m: any) => { const n = typeof m === "string" ? m : m?.name ?? m?.type ?? ""; const c = Math.min(Number(m?.count ?? m?.quantity ?? 1) || 1, 4); return n ? Array.from({ length: c }, () => String(n)) : []; });
}

export function delveScene(o: { node: DelveRoomNode; exits: Array<{ nodeId: string; q: number; r: number; name: string; cleared?: boolean }>; cleared: boolean; light: number; heroClass?: string | null; clickable: boolean }): Scene3D {
  const t = String(o.node.type), RW = 7, RD = 6;
  const cells: Cell3D[] = [];
  const doors = new Map<string, (typeof o.exits)[number]>();
  for (const e of o.exits) { const s = DOOR_SLOT[`${e.q - o.node.q},${e.r - o.node.r}`]; if (s) doors.set(`${s[0]},${s[1]}`, e); }
  const stone = t === "boss" ? "#6a4a5a" : "#5d5a68";
  for (let z = -1; z <= RD; z++) for (let x = -1; x <= RW; x++) {
    const edge = x < 0 || z < 0 || x >= RW || z >= RD;
    const d = doors.get(`${x},${z}`);
    if (d) {
      const dir = axialDir(d.q - o.node.q, d.r - o.node.r);
      cells.push({ x, z, ground: "#3b3a45", props: [d.cleared ? "door" : "door"], label: `${dir ? `${dir} · ` : ""}${d.name}`, sub: `Go ${dir ? `${DIR_WORD[dir]} ` : ""}to ${d.name}${d.cleared ? " (cleared)" : ""}`, hit: o.clickable ? `n:${d.nodeId}` : undefined });
      continue;
    }
    cells.push(edge ? { x, z, ground: "#3b3a45", props: ["wall"], tint: stone } : { x, z, ground: (x * 7 + z * 3) % 5 === 0 ? "#3b3a45" : "#45444f" });
  }
  const cell = (x: number, z: number) => cells.find((c) => c.x === x && c.z === z)!;
  const put = (x: number, z: number, p: Prop, label: string, sub?: string) => Object.assign(cell(x, z), { props: [p], label, sub });
  put(5, -1, "sconce", "Wall sconce"); cell(5, -1).props = ["wall", "sconce"];
  if (t === "chest" || t === "cache") put(5, 1, o.cleared ? "chest_open" : "chest", t === "cache" ? "A hidden cache" : "A chest", o.cleared ? "Already opened" : "Unopened");
  if (t === "trap") put(3, 3, o.cleared ? "plate" : "trap", o.cleared ? "A disarmed trap" : "An odd flagstone", o.cleared ? "Safe to cross now" : "Something about it isn't right");
  if (t === "puzzle") for (let i = 0; i < 9; i++) put(2 + (i % 3), 1 + Math.floor(i / 3), "runes", "Rune tiles", o.cleared ? "Solved: they all glow" : "Some glow, some don't");
  if (t === "lore") put(3, 1, "lectern", "A lectern", "An old book lies open on it");
  if (t === "safe") put(3, 3, "fire", "A safe place to rest", "Old embers, a dry floor");
  if (t === "entrance") put(0, 0, "stairs_up", "Stairs up", "The way you came in");
  const figures: Fig3D[] = [{ id: "hero", x: 2, z: 4, look: heroLook3D(o.heroClass), side: "party", name: "You", sub: [o.heroClass, `light ${Math.round(Math.max(0, Math.min(1, o.light)) * 100)}%`].filter(Boolean).join(" · "), ring: "me", torch: true }];
  if (!o.cleared && (t === "encounter" || t === "boss")) {
    const names = t === "boss" ? monsterNames(o.node.bossData).slice(0, 1).concat(monsterNames((o.node as any).bossData?.minions ?? o.node.encounterData).slice(0, 2)) : monsterNames(o.node.encounterData).slice(0, 4);
    (names.length ? names : t === "boss" ? ["Ogre"] : ["Goblin", "Goblin"]).forEach((n, i) => {
      const [x, z] = [[5, 2], [4, 1], [6, 3], [3, 2]][i];
      figures.push({ id: `m${i}`, x, z, look: foeLook3D(n), side: "foe", name: n, sub: t === "boss" && i === 0 ? "The master of this place" : "Foe · not yet dealt with", scale: t === "boss" && i === 0 ? 1.25 : 1 });
    });
  } else if (o.cleared && (t === "encounter" || t === "boss")) put(4, 2, "bones", "The fallen", "This room is cleared");
  return { key: `delve:${o.node.nodeId}`, cells, figures, light: "dark", outdoor: false, focus: { x: 3, z: 3 }, torchReach: Math.max(0.15, Math.min(1, o.light)), alt: `3D view of ${o.node.name}, a ${t} room.` };
}

// ── Wander hexes and towns ──────────────────────────────────────────────────
const W_GROUND: Record<string, string> = { plains: "#6abe30", forest: "#4b8a3a", mountain: "#9a958a", swamp: "#5e7a3a", desert: "#e3c27a", ocean: "#3f7fe0" };
const W_H: Record<string, number> = { ocean: -0.1, swamp: 0.12, plains: 0.25, desert: 0.25, forest: 0.3, mountain: 0.6 };
const W_WORD: Record<string, string> = { plains: "Plains", forest: "Forest", mountain: "Mountains", swamp: "Swamp", desert: "Desert", ocean: "Coast & sea" };
const hd = (aq: number, ar: number, bq: number, br: number) => (Math.abs(aq - bq) + Math.abs(aq + ar - bq - br) + Math.abs(ar - br)) / 2;
const clockScene = (clock?: WorldClock | null): Pick<Scene3D, "light" | "weather"> => ({ light: clock ? (clockLight(clock.hour) as Light3D) : "day", weather: clock?.weather ?? "clear" });

export function wanderScene(o: { hexes: WHex[]; current: { q: number; r: number }; route: string[]; glyphAt: (h: WHex) => WGlyph | null; canMove: boolean; sight?: number; view?: number; heroClass?: string | null; clock?: WorldClock | null }): Scene3D {
  const sight = o.sight ?? 3, view = Math.ceil(o.view ?? 4.5), { q: cq, r: cr } = o.current;
  const cells: Cell3D[] = [], tints: Tint3D[] = [];
  let cur: WHex | undefined;
  for (const h of o.hexes) {
    if (hd(h.q, h.r, cq, cr) > view) continue;
    const { x, z } = hexXZ(h.q - cq, h.r - cr);
    const known = h.explored || hd(h.q, h.r, cq, cr) <= sight;
    const hh = W_H[h.terrain] ?? 0.25;
    const c: Cell3D = { x, z, shape: "hex", ground: W_GROUND[h.terrain] ?? "#6abe30", h: hh, fog: !known, water: h.terrain === "ocean" };
    if (known) {
      c.props = h.terrain === "forest" ? ["trees"] : h.terrain === "mountain" ? ["peak"] : h.terrain === "swamp" ? ["reeds"] : h.terrain === "desert" ? ["dune"] : undefined;
      c.label = W_WORD[h.terrain];
      const g = h.isCurrent ? null : o.glyphAt(h);
      if (g) { c.props = [g.label ? "town" : "sign"]; c.label = g.label ?? g.title ?? "Something here"; c.sub = g.label ? (g.title ?? W_WORD[h.terrain]) : W_WORD[h.terrain]; }
    }
    if (o.canMove && h.isAdjacent && !h.isCurrent) {
      const dir = axialDir(h.q - cq, h.r - cr);
      c.hit = `h:${h.q},${h.r}`;
      c.sub = [c.label && c.sub ? c.sub : null, `Travel ${dir ? DIR_WORD[dir] + " " : ""}here`].filter(Boolean).join(" · ");
      tints.push({ x, z, color: "#fbf236", op: 1, shape: "hex", h: hh, outline: true });
    }
    if (h.isCurrent) cur = h;
    cells.push(c);
  }
  const marks = o.route.map((k) => k.split(",").map(Number)).filter(([q, r]) => hd(q, r, cq, cr) <= view && !(q === cq && r === cr)).map(([q, r]) => { const p = hexXZ(q - cq, r - cr); return { x: p.x, z: p.z, h: 0.3, color: "#d95763" }; });
  const figures: Fig3D[] = cur ? [{ id: "hero", x: 0, z: 0, y: W_H[cur.terrain] ?? 0.25, look: heroLook3D(o.heroClass), side: "party", name: "You", sub: [o.heroClass, W_WORD[cur.terrain]].filter(Boolean).join(" · "), ring: "me" }] : [];
  return { key: "wander", cells, figures, tints, marks, ...clockScene(o.clock), outdoor: true, focus: { x: 0, z: 0 }, alt: `3D map of the wilds around the party, standing on ${cur ? W_WORD[cur.terrain] : "unknown"} country.` };
}

const D_PROP: Record<string, { p: Prop; tint?: string; ground?: string }> = {
  tavern: { p: "house", tint: "#ac3232" }, inn: { p: "house", tint: "#5b6ee1" }, temple: { p: "temple" }, keep: { p: "keep" }, guild: { p: "keep" }, gate: { p: "gate", ground: "#d9a066" },
  market: { p: "stall", ground: "#c8925a" }, fishmarket: { p: "stall", tint: "#5b8ef0", ground: "#c8925a" }, caravanserai: { p: "tent", ground: "#e3c27a" },
  smithy: { p: "fire", ground: "#8a7a6a" }, forge: { p: "fire", ground: "#8a7a6a" }, square: { p: "well", ground: "#d9a066" }, well: { p: "well" }, cistern: { p: "well", ground: "#e3c27a" },
  notice: { p: "sign" }, stables: { p: "house", tint: "#8f563b" }, library: { p: "house", tint: "#5b6ee1" }, noble: { p: "house", tint: "#fbf236", ground: "#c8d8a0" },
  slums: { p: "town", ground: "#9c8a6a" }, docks: { p: "boat", ground: "#3f7fe0" }, ferry: { p: "boat", ground: "#3f7fe0" }, boardwalk: { p: "pier", ground: "#5e7a3a" },
  mine: { p: "mine", ground: "#9a958a" }, lumberyard: { p: "trees", ground: "#4b8a3a" }, lodge: { p: "house", tint: "#8f563b", ground: "#4b8a3a" }, fields: { p: "crops", ground: "#a8c050" },
};

export function settlementScene(o: { name: string; kind: string; flavor: string; at: { q: number; r: number }; districts: SDistrict[]; canMove: boolean; heroClass?: string | null; clock?: WorldClock | null; hint?: (kind: string) => string | undefined }): Scene3D {
  const S = 1.4, cells: Cell3D[] = [], tints: Tint3D[] = [];
  const base = W_GROUND[o.flavor === "ocean" ? "plains" : o.flavor] ?? "#6abe30";
  for (const d of o.districts) {
    const { x, z } = hexXZ(d.q - o.at.q, d.r - o.at.r, S);
    const pp = D_PROP[d.kind] ?? { p: "town" as Prop };
    const water = pp.ground === "#3f7fe0";
    const c: Cell3D = { x, z, shape: "hex", size: S, ground: pp.ground ?? base, h: water ? -0.05 : 0.2, props: [pp.p], tint: pp.tint, label: d.name, sub: o.hint?.(d.kind), water };
    if (o.canMove && hd(d.q, d.r, o.at.q, o.at.r) === 1) {
      const dir = axialDir(d.q - o.at.q, d.r - o.at.r);
      c.hit = `d:${d.q},${d.r}`; c.sub = [c.sub, `Walk ${dir ? DIR_WORD[dir] + " " : ""}here`].filter(Boolean).join(" · ");
      tints.push({ x, z, color: "#fbf236", op: 1, shape: "hex", size: S, h: c.h, outline: true });
    }
    cells.push(c);
  }
  const here = o.districts.find((d) => d.q === o.at.q && d.r === o.at.r);
  return {
    key: `town:${o.name}`, cells, tints, figures: [{ id: "hero", x: 0.55, z: 0.45, y: 0.2, look: heroLook3D(o.heroClass), side: "party", name: "You", sub: here ? `In ${here.name}` : undefined, ring: "me" }],
    ...clockScene(o.clock), outdoor: true, focus: { x: 0, z: 0 }, alt: `3D map of ${o.name}, a ${o.kind}. You're in ${here?.name ?? "town"}.`,
  };
}
