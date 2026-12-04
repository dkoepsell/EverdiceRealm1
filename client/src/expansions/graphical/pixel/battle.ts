/**
 * The tactical battle map drawn as an isometric pixel scene. It reads the same
 * TacticalGrid the classic map reads, and every overlay (where you can walk,
 * the foes' reach, an area spell, the planned path) is computed by the caller
 * with the same shared/rules/grid.ts code, so nothing here decides anything.
 */
import type { Cell, TacticalGrid } from "@shared/rules/grid";
import { Canvas, P, foeLook, heroLook, shade, type Drawing } from "./engine";

export interface BattleOverlay {
  meId: string;
  targetId?: string | null;
  reachable?: Set<string>;
  threat?: Set<string>;
  area?: Set<string> | null;
  path?: Cell[];
  pathOk?: boolean;
  destination?: Cell | null;
  /** Make squares and foes clickable. */
  clickable?: boolean;
}

export const BATTLE_TILE = { TW: 32, TH: 16, TZ: 32 };

export function battleSize(g: Pick<TacticalGrid, "w" | "h">) {
  const { TW, TH } = BATTLE_TILE;
  const pad = 24, top = 110;
  return { w: (g.w + g.h) * TW + pad * 2, h: top + (g.w + g.h) * TH + 48, ox: g.h * TW + pad, oy: top };
}

export function buildBattle(g: TacticalGrid, o: BattleOverlay): Drawing {
  const size = battleSize(g);
  const { TW, TH, TZ } = BATTLE_TILE;
  const c = new Canvas(size.ox, size.oy, TW, TH, TZ);
  const crypt = g.theme === "crypt";
  const bg = crypt ? "#0f0e17" : "#3f7a3a";
  c.rect(0, 0, size.w, size.h, bg, { stroke: "none", sw: 0 });
  if (!crypt) c.rect(0, 0, size.w, 70, P.sky, { stroke: "none", sw: 0 });

  const floorA = crypt ? P.floorD : P.grass, floorB = crypt ? P.floorD2 : P.grass2;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const t = g.terrain[y]?.[x] ?? ".";
    let fill: string = (x + y) % 2 ? floorA : floorB;
    if (t === "~") fill = crypt ? "#55535f" : "#8a7a4a";
    c.tile(x, y, fill, { stroke: crypt ? "#2c2b35" : "rgba(255,255,255,0.22)", sw: 1 });
  }
  const I = c.I;
  c.poly([I(0, g.h), I(g.w, g.h), I(g.w, g.h, -0.5), I(0, g.h, -0.5)], shade(floorB, -0.45));
  c.poly([I(g.w, 0), I(g.w, g.h), I(g.w, g.h, -0.5), I(g.w, 0, -0.5)], shade(floorB, -0.6));

  // Overlays sit on the ground, under everything that stands up.
  const tint = (set: Set<string> | null | undefined, fill: string, op: number) => {
    set?.forEach((k) => { const [x, y] = k.split(",").map(Number); c.tile(x, y, fill, { stroke: "none", sw: 0, op }); });
  };
  tint(o.threat, P.foe, 0.24);
  if (o.clickable) tint(o.reachable, P.party, 0.42);
  tint(o.area ?? null, "#ff9a3c", 0.42);
  (o.path ?? []).forEach((p) => { const [cx, cy] = I(p.x + 0.5, p.y + 0.5); c.rect(cx - 5, cy - 2, 10, 4, o.pathOk === false ? P.foe : P.gold, { stroke: "none", sw: 0 }); });
  if (o.destination) { const [cx, cy] = I(o.destination.x + 0.5, o.destination.y + 0.5); c.circ(cx, cy, 22, 11, "none", { stroke: o.pathOk === false ? P.foe : "#ffffff", sw: 3 }); }

  const items: Array<{ k: number; order: number; f: () => void }> = [];
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const t = g.terrain[y]?.[x];
    if (t === "#") {
      const stone = crypt ? P.dstone : P.stone2;
      items.push({ k: x + y, order: 0, f: () => c.box(x, y, 1, 1, 1.1, shade(stone, crypt ? -0.3 : 0.15), stone, shade(stone, -0.25), { stroke: P.line, sw: 1 }) });
    } else if (t === "o") {
      items.push({ k: x + y + 0.5, order: 0, f: () => c.box(x + 0.25, y + 0.25, 0.5, 0.5, 2, P.stone, P.stone, shade(P.stone, -0.25)) });
    } else if (t === "T") {
      items.push({ k: x + y + 0.5, order: 0, f: () => c.tree(x + 0.5, y + 0.5, 0.75) });
    } else if (t === "~") {
      items.push({ k: x + y + 0.4, order: 0, f: () => c.rock(x + 0.5, y + 0.5, 0.4) });
    }
  }
  if (crypt) {
    // A couple of sconces along the back so the room isn't pitch black.
    [[Math.floor(g.w / 3), 0], [Math.floor((2 * g.w) / 3), 0]].forEach(([x]) => {
      items.push({ k: x - 1, order: 1, f: () => { const [cx, cy] = I(x + 0.5, 0, 1.2); c.light(cx, cy + 30, 180, 100, 0.5); } });
    });
  }
  for (const tk of g.tokens) {
    const look = tk.side === "party" ? heroLook(tk.art || tk.name) : foeLook(tk.name, tk.art);
    items.push({ k: tk.x + tk.y + 1, order: tk.out ? 0 : 1, f: () => {
      const ring = tk.id === o.meId ? "#ffffff" : tk.id === o.targetId ? P.gold : undefined;
      c.figure(tk.x + 0.5, tk.y + 0.5, look, { s: 1, ring, faded: tk.out });
      // In the crypt each of the party carries a little light.
      if (crypt && tk.side === "party" && !tk.out) { const [lx, ly] = I(tk.x + 0.5, tk.y + 0.5); c.light(lx, ly, 150, 80, 0.4); }
    } });
  }
  items.sort((a, b) => a.k - b.k || a.order - b.order).forEach((it) => it.f());

  // Name tags for you and your target, above everything.
  for (const tk of g.tokens) {
    if (tk.out || (tk.id !== o.meId && tk.id !== o.targetId)) continue;
    const [cx, cy] = I(tk.x + 0.5, tk.y + 0.5);
    c.text(cx, cy - 64, tk.name.toUpperCase().slice(0, 18), tk.side === "party" ? "#ffffff" : P.gold, 8);
  }

  if (o.clickable) {
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) c.hits.push({ id: `c:${x},${y}`, points: c.tilePts(x, y) });
    for (const tk of g.tokens) {
      if (tk.side !== "foe" || tk.out) continue;
      const [bx, by] = I(tk.x + 0.5, tk.y + 0.5);
      c.hits.push({ id: `t:${tk.id}`, points: [[bx - 16, by - 50], [bx + 16, by - 50], [bx + 16, by + 6], [bx - 16, by + 6]] });
    }
  }
  const names = g.tokens.filter((t) => !t.out).map((t) => `${t.name}${t.side === "foe" ? " (foe)" : ""}`).join(", ");
  return c.drawing(size.w, size.h, bg, `Pixel battle map, ${g.w} by ${g.h} squares of 5 feet. ${names}.`, crypt ? 0.38 : 0);
}
