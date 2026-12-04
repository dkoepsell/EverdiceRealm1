/**
 * The Delve room you're standing in, as a lit isometric pixel room. The room's
 * type (encounter, trap, chest...) decides what's in it, its neighbours on the
 * dungeon map become doorways, and your remaining light decides how far you
 * see. Clicking a doorway does exactly what clicking that room on the classic
 * hex map does.
 */
import { Canvas, DIR_WORD, P, axialDir, foeLook, hash, heroLook, rng, shade, type Drawing, type Pt } from "./engine";

export type DelveType = "entrance" | "encounter" | "trap" | "puzzle" | "lore" | "cache" | "safe" | "boss" | "chest";
export interface DelveRoomNode { nodeId: string; q: number; r: number; type: DelveType | string; name: string; encounterData?: any; bossData?: any }
export interface DelveExit { nodeId: string; q: number; r: number; name: string; cleared?: boolean }

export interface DelveInput {
  node: DelveRoomNode;
  exits: DelveExit[];
  cleared: boolean;
  /** 0..1 of the light you have left. */
  light: number;
  heroClass?: string | null;
}

const RW = 7, RD = 6;
type Slot = { wall: "n" | "w" | "e" | "s"; at: number };
/** Axial neighbour direction to a doorway on the room's walls. */
const DOOR: Record<string, Slot> = {
  "1,-1": { wall: "n", at: 4.5 }, "0,-1": { wall: "n", at: 1.5 }, "-1,0": { wall: "w", at: 2 },
  "-1,1": { wall: "s", at: 1.5 }, "0,1": { wall: "s", at: 4.5 }, "1,0": { wall: "e", at: 3 },
};

function names(data: any): string[] {
  const list = data?.monsters ?? data?.enemies ?? data?.creatures ?? (data?.name ? [data] : []);
  if (!Array.isArray(list)) return [];
  return list.flatMap((m: any) => {
    const n = typeof m === "string" ? m : m?.name ?? m?.type ?? "";
    const count = Math.min(Number(m?.count ?? m?.quantity ?? 1) || 1, 4);
    return n ? Array.from({ length: count }, () => String(n)) : [];
  });
}

export function buildDelveRoom(inp: DelveInput): Drawing {
  const W = 960, H = 520;
  const c = new Canvas(470, 150, 44, 22, 44);
  const I = c.I;
  const r = rng(hash(inp.node.nodeId));
  const t = String(inp.node.type);
  const stone = t === "boss" ? "#6a4a5a" : P.dstone;
  c.rect(0, 0, W, H, "#0b0a12", { stroke: "none", sw: 0 });
  for (let y = 0; y < RD; y++) for (let x = 0; x < RW; x++) c.tile(x, y, (x * 7 + y * 3 + (r() > 0.8 ? 1 : 0)) % 5 === 0 ? P.floorD2 : P.floorD, { stroke: "#2c2b35", sw: 1 });

  const doors = inp.exits.map((e) => ({ e, slot: DOOR[`${e.q - inp.node.q},${e.r - inp.node.r}`] })).filter((d) => d.slot);
  const doorAt = (wall: Slot["wall"], i: number) => doors.find((d) => d.slot.wall === wall && Math.floor(d.slot.at) === i);

  const items: Array<{ k: number; f: () => void }> = [];
  // Back walls (north and west) stand tall, front walls (south and east) are low so you can see in.
  for (let x = 0; x < RW; x++) { const d = doorAt("n", x); items.push({ k: x - 1, f: () => (d ? doorway(c, x, -1, "n", d.e.cleared) : c.box(x, -1, 1, 1, 1.8, shade(stone, -0.35), stone, shade(stone, -0.25), { stroke: "#25232e", sw: 1 })) }); }
  for (let y = 0; y < RD; y++) { const d = doorAt("w", y); items.push({ k: y - 1, f: () => (d ? doorway(c, -1, y, "w", d.e.cleared) : c.box(-1, y, 1, 1, 1.8, shade(stone, -0.35), stone, shade(stone, -0.25), { stroke: "#25232e", sw: 1 })) }); }
  items.push({ k: -2, f: () => c.box(-1, -1, 1, 1, 1.8, shade(stone, -0.35), stone, shade(stone, -0.25), { stroke: "#25232e", sw: 1 }) });
  for (let x = 0; x < RW; x++) { const d = doorAt("s", x); if (!d) items.push({ k: x + RD + 1.5, f: () => c.box(x, RD, 1, 1, 0.3, shade(stone, -0.3), stone, shade(stone, -0.25), { stroke: "#25232e", sw: 1 }) }); }
  for (let y = 0; y < RD; y++) { const d = doorAt("e", y); if (!d) items.push({ k: RW + y + 1.5, f: () => c.box(RW, y, 1, 1, 0.3, shade(stone, -0.3), stone, shade(stone, -0.25), { stroke: "#25232e", sw: 1 }) }); }
  items.push({ k: 4.5, f: () => { c.torch(5.5, 0, 1.2); c.tipAt(5.5, 0, 90, 14, "Wall sconce"); } });

  // What the room holds.
  const foes = t === "boss" ? names(inp.node.bossData).slice(0, 1).concat(names(inp.node.bossData?.minions ?? inp.node.encounterData).slice(0, 2)) : t === "encounter" ? names(inp.node.encounterData).slice(0, 4) : [];
  const foeSpots: Pt[] = [[5.2, 2.2], [4.4, 1.4], [5.8, 3.4], [3.6, 2.4]];
  if (!inp.cleared) {
    (foes.length ? foes : t === "encounter" ? ["Goblin", "Goblin"] : t === "boss" ? ["Ogre"] : []).forEach((n, i) => {
      const [x, y] = foeSpots[i];
      items.push({ k: x + y, f: () => c.figure(x, y, foeLook(n), { s: 1.3, tip: { label: n, sub: t === "boss" && i === 0 ? "The master of this place" : "Foe · not yet dealt with" } }) });
    });
  } else if (t === "encounter" || t === "boss") {
    items.push({ k: 7.4, f: () => { c.bones(4.6, 2.6); c.tipAt(4.6, 2.6, 20, 26, "The fallen", "This room is cleared"); } });
  }
  if (t === "chest" || t === "cache") items.push({ k: 6.4, f: () => { c.chest(5, 1.6, inp.cleared); c.tipAt(5, 1.6, 46, 28, t === "cache" ? "A hidden cache" : "A chest", inp.cleared ? "Already opened" : "Unopened"); } });
  if (t === "trap") {
    const [px, py] = I(3.5, 3); c.poly([[px, py - 12], [px + 24, py], [px, py + 12], [px - 24, py]], "#55535f", { stroke: inp.cleared ? "#2c2b35" : P.foe, sw: 2 });
    for (let i = 0; i < 3; i++) { const [hx, hy] = I(i + 2, -0.05, 0.9); c.rect(hx - 3, hy - 3, 6, 6, P.dark, { sw: 1 }); }
    if (!inp.cleared) c.text(px, py - 34, "?", P.gold, 16);
    c.tipAt(3.5, 3, 20, 30, inp.cleared ? "A disarmed trap" : "An odd flagstone", inp.cleared ? "Safe to cross now" : "Something about it isn't right");
  }
  if (t === "puzzle") {
    for (let i = 0; i < 9; i++) { const x = 2 + (i % 3), y = 1.5 + Math.floor(i / 3); c.tile(x, y, inp.cleared || i % 4 === 0 ? "#3f7fe0" : "#55535f", { stroke: "#2c2b35", sw: 1, op: 0.9 }); }
    c.tipAt(3.5, 3, 30, 60, "Rune tiles", inp.cleared ? "Solved: they all glow" : "Some glow, some don't");
    items.push({ k: 3.2, f: () => { c.box(5.6, 0.2, 0.7, 0.7, 1.3, "#7c7888", "#6c6878", "#5c5868"); const [gx, gy] = I(5.95, 0.9, 1); c.rect(gx - 4, gy - 4, 8, 8, "#cbdbfc"); c.light(gx, gy, 80, 50, 0.6); } });
  }
  if (t === "lore") items.push({ k: 3, f: () => { c.box(2.6, 1.6, 0.8, 0.5, 0.9, "#c9b89a", P.wood, shade(P.wood, -0.25)); const [bx, by] = I(3, 1.85, 0.9); c.rect(bx - 10, by - 6, 20, 6, "#f4ebd6"); c.tipAt(3, 1.85, 50, 28, "A lectern", "An old book lies open on it"); } });
  if (t === "safe") items.push({ k: 6, f: () => { c.campfire(3.5, 2.8); c.tipAt(3.5, 2.8, 28, 18, "A safe place to rest", "Old embers, a dry floor"); } });
  if (t === "entrance") items.push({ k: 1.5, f: () => { for (let i = 0; i < 4; i++) c.box(0.2 + i * 0.4, 0.1, 0.4, 1, 1.6 - i * 0.4, "#7c7888", "#6c6878", "#5c5868"); const [sx, sy] = I(0.6, 0.6, 1.6); c.light(sx, sy, 200, 120, 0.5); c.tipAt(0.9, 0.6, 80, 40, "Stairs up", "The way you came in"); } });
  if (r() > 0.5 && t !== "trap") items.push({ k: 9, f: () => { c.bones(1.4, 4.6); c.tipAt(1.4, 4.6, 20, 24, "Old bones", "Someone who came before"); } });

  // You, holding the light.
  const [hx, hy] = [2.2, 4.2];
  items.push({ k: hx + hy, f: () => {
    c.figure(hx, hy, { ...heroLook(inp.heroClass), gear: "torch" }, { s: 1.3, ring: "#ffffff", tip: { label: "You", sub: [inp.heroClass, `light ${Math.round(Math.max(0, Math.min(1, inp.light)) * 100)}%`].filter(Boolean).join(" · ") } });
    const [tx, ty] = I(hx, hy, 1.3);
    const reach = 0.35 + 0.65 * Math.max(0, Math.min(1, inp.light));
    c.light(tx + 16, ty + 30, 340 * reach, 210 * reach, 0.6);
  } });
  items.sort((a, b) => a.k - b.k).forEach((it) => it.f());

  // Doorway labels and click targets.
  for (const d of doors) {
    const p = doorPoint(c, d.slot);
    const dir = axialDir(d.e.q - inp.node.q, d.e.r - inp.node.r) ?? "";
    c.text(p[0], p[1] - (d.slot.wall === "n" || d.slot.wall === "w" ? 92 : 30), `${dir} ${d.e.name.toUpperCase().slice(0, 12)}`.trim(), d.e.cleared ? "#c0cbdc" : P.gold, 8);
    c.hits.push({ id: `n:${d.e.nodeId}`, points: [[p[0] - 34, p[1] - 90], [p[0] + 34, p[1] - 90], [p[0] + 34, p[1] + 16], [p[0] - 34, p[1] + 16]] });
    if (d.slot.wall === "s" || d.slot.wall === "e") c.poly([[p[0] - 10, p[1] - 6], [p[0] + 10, p[1] - 6], [p[0], p[1] + 8]], P.gold, { sw: 1 });
  }
  // North on the dungeon map is the back right wall here.
  { const o0 = I(0, 0), n0 = I(0, -1), e0 = I(1, 0); c.compass(W - 70, H - 70, [n0[0] - o0[0], n0[1] - o0[1]], [e0[0] - o0[0], e0[1] - o0[1]], 22); }
  return c.drawing(W, H, "#0b0a12", `${inp.node.name}, a ${t} room, in pixel art. Ways on: ${doors.map((d) => d.e.name).join(", ") || "none"}.`, 0.9);
}

function doorPoint(c: Canvas, s: Slot): Pt {
  if (s.wall === "n") return c.I(Math.floor(s.at) + 0.5, 0);
  if (s.wall === "w") return c.I(0, Math.floor(s.at) + 0.5);
  if (s.wall === "s") return c.I(Math.floor(s.at) + 0.5, RD + 0.5);
  return c.I(RW + 0.5, Math.floor(s.at) + 0.5);
}

function doorway(c: Canvas, x: number, y: number, wall: "n" | "w", cleared?: boolean) {
  const I = c.I;
  const stone = P.dstone;
  c.box(x, y, 1, 1, 1.8, shade(stone, -0.35), stone, shade(stone, -0.25), { stroke: "#25232e", sw: 1 });
  const face = wall === "n"
    ? [I(x + 0.2, y + 1), I(x + 0.8, y + 1), I(x + 0.8, y + 1, 1.1), I(x + 0.5, y + 1, 1.3), I(x + 0.2, y + 1, 1.1)]
    : [I(x + 1, y + 0.2), I(x + 1, y + 0.8), I(x + 1, y + 0.8, 1.1), I(x + 1, y + 0.5, 1.3), I(x + 1, y + 0.2, 1.1)];
  c.poly(face, cleared ? "#0b0a12" : P.wood, { stroke: "#25232e", sw: 2 });
}
