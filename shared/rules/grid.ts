/**
 * Tactical grid (tactical-mode spec): the battle map under a fight, with the
 * 5e rules that depend on where creatures stand. Pure and shared, so the
 * server resolves every rule and the client previews the same answers
 * (reachable squares, opportunity attacks, cover) without a round trip.
 *
 * Rules, all SRD 5.1 with the PHB's default grid options:
 *  - Squares are 5 feet. Diagonals cost 5 feet like any other square
 *    (PHB "Variant: Playing on a Grid"), so distance is the larger of the two
 *    axis counts. You can't squeeze diagonally past a wall corner.
 *  - Difficult terrain costs 2 squares of movement per square.
 *  - You can move through a friendly creature's space but not a hostile one's,
 *    and you can't end your move in another creature's space.
 *  - Leaving a hostile creature's reach provokes an opportunity attack unless
 *    you took the Disengage action. Each creature gets one reaction a round.
 *  - Ranged attacks: disadvantage beyond normal range, impossible beyond long
 *    range, disadvantage when a hostile creature that can see you is within
 *    5 feet of you.
 *  - Cover: a creature or an obstacle (a pillar, a tree) between attacker and
 *    target gives half cover, +2 AC. Walls block line of sight.
 *  - Areas of effect: sphere, cube (from the caster, like Thunderwave), cone,
 *    line, on the grid's squares.
 *
 * The three zones the theater-of-the-mind rules use (engaged within 5 ft,
 * near within 30 ft, far beyond) are derived from positions, so rules written
 * against zones keep working on a grid.
 */

export const SQUARE_FT = 5;

/** '.' floor, '#' wall, 'o' pillar, 'T' tree, '~' difficult terrain (rubble, brush, shallow water). */
export type TerrainChar = "." | "#" | "o" | "T" | "~";
export type MapTheme = "crypt" | "wilds";
export type Side = "party" | "foe";

export interface Cell { x: number; y: number }

export interface Token {
  id: string;
  name: string;
  side: Side;
  x: number;
  y: number;
  /** Walking speed in feet. */
  speed: number;
  /** Feet of movement spent this turn. */
  movedFt: number;
  /** Took the Dash action this turn: movement doubles. */
  dashed?: boolean;
  /** Took the Disengage action this turn: no opportunity attacks. */
  disengaged?: boolean;
  /** Melee reach in feet (5, or 10 with a reach weapon). */
  reachFt: number;
  /** Used its reaction this round (an opportunity attack). */
  reactionUsed?: boolean;
  /** Down, fled or otherwise out of the fight: no space, no reach. */
  out?: boolean;
  /**
   * What the figurine looks like in the tabletop view: a class for the party
   * ("fighter", "wizard"...), a stat-block key or name for foes ("skeleton",
   * "bandit_captain"). The client falls back to guessing from the name.
   */
  art?: string;
}

export interface TacticalGrid {
  v: 1;
  w: number;
  h: number;
  theme: MapTheme;
  seed: number;
  /** One string per row, one TerrainChar per square. */
  terrain: string[];
  tokens: Token[];
  /**
   * Where the fight is, so every view draws the same place: the place name,
   * the environment ("dungeon", "cave", "town", "forest"...), the light, and
   * whether the squares were cut from the campaign's own local map.
   */
  setting?: GridSetting;
}

export type GridLight = "day" | "dawn" | "dusk" | "night" | "dark";

export interface GridSetting {
  place?: string;
  env: string;
  light: GridLight;
  /** "campaign map": the squares are the campaign's local map around the party. */
  source: "campaign map" | "story";
  /** Top-left of this window on the local map, when cut from one. */
  origin?: Cell;
}

// ── basics ────────────────────────────────────────────────────────────────────

export const key = (c: Cell) => `${c.x},${c.y}`;
export const sameCell = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;

/** Squares between two cells (PHB grid: diagonals count as one). */
export function squares(a: Cell, b: Cell): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function distanceFt(a: Cell, b: Cell): number {
  return squares(a, b) * SQUARE_FT;
}

export function inBounds(g: TacticalGrid, c: Cell): boolean {
  return c.x >= 0 && c.y >= 0 && c.x < g.w && c.y < g.h;
}

export function terrainAt(g: TacticalGrid, c: Cell): TerrainChar {
  if (!inBounds(g, c)) return "#";
  return (g.terrain[c.y]?.[c.x] ?? "#") as TerrainChar;
}

/** Walls, pillars and trees fill their square: nothing stands or walks there. */
export function isSolid(g: TacticalGrid, c: Cell): boolean {
  const t = terrainAt(g, c);
  return t === "#" || t === "o" || t === "T";
}

export function isDifficult(g: TacticalGrid, c: Cell): boolean {
  return terrainAt(g, c) === "~";
}

export function tokenById(g: TacticalGrid, id: string): Token | undefined {
  return g.tokens.find((t) => t.id === id);
}

export function activeTokens(g: TacticalGrid): Token[] {
  return g.tokens.filter((t) => !t.out);
}

export function tokenAt(g: TacticalGrid, c: Cell): Token | undefined {
  return g.tokens.find((t) => !t.out && t.x === c.x && t.y === c.y);
}

export const hostile = (a: Token, b: Token) => a.side !== b.side;

export function movementBudget(t: Token): number {
  return Math.max(0, t.speed * (t.dashed ? 2 : 1) - t.movedFt);
}

/** Zones the theater-of-the-mind rules use, from positions. */
export type Zone = "engaged" | "near" | "far";
export function zoneBetween(a: Cell, b: Cell): Zone {
  const d = distanceFt(a, b);
  return d <= SQUARE_FT ? "engaged" : d <= 30 ? "near" : "far";
}

export function withinReach(attacker: Token, target: Cell): boolean {
  return distanceFt(attacker, target) <= attacker.reachFt;
}

/** Hostile, active creatures whose reach covers this cell. */
export function threatenedBy(g: TacticalGrid, moverId: string, c: Cell): Token[] {
  const mover = tokenById(g, moverId);
  if (!mover) return [];
  return activeTokens(g).filter((t) => t.id !== moverId && hostile(t, mover) && withinReach(t, c));
}

// ── movement ─────────────────────────────────────────────────────────────────

const DIRS: Cell[] = [
  { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
  { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 },
];

export interface MoveField {
  /** Cost in feet to reach each cell key. */
  cost: Map<string, number>;
  prev: Map<string, string>;
}

/**
 * Cheapest movement cost from the mover's square to every square it could
 * pass through (Dijkstra; maps are small). Hostile creatures block; friendly
 * ones can be passed through.
 */
export function movementField(g: TacticalGrid, moverId: string): MoveField {
  const mover = tokenById(g, moverId);
  const cost = new Map<string, number>();
  const prev = new Map<string, string>();
  if (!mover) return { cost, prev };
  const start = { x: mover.x, y: mover.y };
  cost.set(key(start), 0);
  const open: Cell[] = [start];
  const done = new Set<string>();
  while (open.length) {
    open.sort((a, b) => (cost.get(key(a)) ?? 0) - (cost.get(key(b)) ?? 0));
    const cur = open.shift()!;
    const ck = key(cur);
    if (done.has(ck)) continue;
    done.add(ck);
    for (const d of DIRS) {
      const n = { x: cur.x + d.x, y: cur.y + d.y };
      if (!inBounds(g, n) || isSolid(g, n)) continue;
      // No squeezing diagonally past a solid corner.
      if (d.x !== 0 && d.y !== 0 && (isSolid(g, { x: cur.x + d.x, y: cur.y }) || isSolid(g, { x: cur.x, y: cur.y + d.y }))) continue;
      const occ = tokenAt(g, n);
      if (occ && occ.id !== mover.id && hostile(occ, mover)) continue;
      const step = isDifficult(g, n) ? SQUARE_FT * 2 : SQUARE_FT;
      const nc = (cost.get(ck) ?? 0) + step;
      const nk = key(n);
      if (nc < (cost.get(nk) ?? Infinity)) {
        cost.set(nk, nc);
        prev.set(nk, ck);
        open.push(n);
      }
    }
  }
  return { cost, prev };
}

const parseKey = (k: string): Cell => { const [x, y] = k.split(",").map(Number); return { x, y }; };

/** The path (excluding the start square) to a destination, or null. */
export function pathFrom(field: MoveField, dest: Cell): Cell[] | null {
  let k = key(dest);
  if (!field.cost.has(k)) return null;
  const out: Cell[] = [];
  while (field.prev.has(k)) {
    out.unshift(parseKey(k));
    k = field.prev.get(k)!;
  }
  return out;
}

/** Squares the mover can end its move on with the movement it has left. */
export function reachableCells(g: TacticalGrid, moverId: string, budgetFt?: number): Array<Cell & { costFt: number }> {
  const mover = tokenById(g, moverId);
  if (!mover) return [];
  const budget = budgetFt ?? movementBudget(mover);
  const field = movementField(g, moverId);
  const out: Array<Cell & { costFt: number }> = [];
  field.cost.forEach((c, k) => {
    if (c === 0 || c > budget) return;
    const cell = parseKey(k);
    if (tokenAt(g, cell)) return;
    out.push({ ...cell, costFt: c });
  });
  return out;
}

export interface OpportunityAttack {
  attackerId: string;
  attackerName: string;
  /** Index into the path of the square the mover was leaving. -1 = the start square. */
  atStep: number;
}

/** Who gets an opportunity attack if the mover walks this path. */
export function opportunityAttacks(g: TacticalGrid, moverId: string, path: Cell[]): OpportunityAttack[] {
  const mover = tokenById(g, moverId);
  if (!mover || mover.disengaged) return [];
  const squaresWalked = [{ x: mover.x, y: mover.y }, ...path];
  const out: OpportunityAttack[] = [];
  for (const h of activeTokens(g)) {
    if (h.id === moverId || !hostile(h, mover) || h.reactionUsed) continue;
    for (let i = 0; i < squaresWalked.length - 1; i++) {
      if (withinReach(h, squaresWalked[i]) && !withinReach(h, squaresWalked[i + 1])) {
        out.push({ attackerId: h.id, attackerName: h.name, atStep: i - 1 });
        break;
      }
    }
  }
  return out;
}

export interface MovePlan {
  ok: boolean;
  error?: string;
  path: Cell[];
  costFt: number;
  provokes: OpportunityAttack[];
}

/** Check a move without making it. */
export function planMove(g: TacticalGrid, moverId: string, dest: Cell): MovePlan {
  const mover = tokenById(g, moverId);
  if (!mover) return { ok: false, error: "That creature isn't on the map.", path: [], costFt: 0, provokes: [] };
  if (mover.out) return { ok: false, error: `${mover.name} can't move.`, path: [], costFt: 0, provokes: [] };
  if (sameCell(mover, dest)) return { ok: true, path: [], costFt: 0, provokes: [] };
  if (!inBounds(g, dest) || isSolid(g, dest)) return { ok: false, error: "You can't stand there.", path: [], costFt: 0, provokes: [] };
  const occ = tokenAt(g, dest);
  if (occ) return { ok: false, error: `${occ.name} is standing there.`, path: [], costFt: 0, provokes: [] };
  const field = movementField(g, moverId);
  const path = pathFrom(field, dest);
  if (!path) return { ok: false, error: "There's no way through to that square.", path: [], costFt: 0, provokes: [] };
  const costFt = field.cost.get(key(dest)) ?? 0;
  const budget = movementBudget(mover);
  if (costFt > budget) {
    return { ok: false, error: `That's ${costFt} ft of movement and you have ${budget} ft left${mover.dashed ? "" : " (Dash doubles it)"}.`, path, costFt, provokes: [] };
  }
  return { ok: true, path, costFt, provokes: opportunityAttacks(g, moverId, path) };
}

/** Make a move the caller has already planned (and resolved any opportunity attacks for). */
export function applyMove(g: TacticalGrid, moverId: string, plan: MovePlan, upTo?: number): void {
  const mover = tokenById(g, moverId);
  if (!mover || !plan.ok || !plan.path.length) return;
  const steps = upTo == null ? plan.path.length : Math.max(0, Math.min(plan.path.length, upTo));
  if (!steps) return;
  const field = movementField(g, moverId);
  const end = plan.path[steps - 1];
  mover.movedFt += field.cost.get(key(end)) ?? plan.costFt;
  mover.x = end.x;
  mover.y = end.y;
}

/** A new turn for this creature: movement and its once-a-turn flags reset. */
export function startTurn(g: TacticalGrid, id: string): void {
  const t = tokenById(g, id);
  if (!t) return;
  t.movedFt = 0;
  t.dashed = false;
  t.disengaged = false;
  t.reactionUsed = false;
}

// ── line of sight, cover, range ──────────────────────────────────────────────

/** Squares a straight line between two square centres passes through (endpoints excluded). */
export function cellsBetween(a: Cell, b: Cell): Cell[] {
  const n = Math.max(1, squares(a, b) * 4);
  const seen = new Set<string>([key(a), key(b)]);
  const out: Cell[] = [];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    // Nudge off exact square corners so a line along a diagonal doesn't clip both neighbours.
    const c = { x: Math.round(a.x + (b.x - a.x) * t + 1e-6), y: Math.round(a.y + (b.y - a.y) * t + 2e-6) };
    const k = key(c);
    if (!seen.has(k)) { seen.add(k); out.push(c); }
  }
  return out;
}

export interface Sight {
  visible: boolean;
  /** 0 or 2 (half cover). Walls block sight outright. */
  coverAC: 0 | 2;
  coverFrom?: string;
}

export function lineOfSight(g: TacticalGrid, from: Cell, to: Cell, ignoreIds: string[] = []): Sight {
  let coverFrom: string | undefined;
  for (const c of cellsBetween(from, to)) {
    const t = terrainAt(g, c);
    if (t === "#") return { visible: false, coverAC: 0 };
    if (!coverFrom && (t === "o" || t === "T")) coverFrom = t === "o" ? "a pillar" : "a tree";
    const occ = tokenAt(g, c);
    if (!coverFrom && occ && !ignoreIds.includes(occ.id)) coverFrom = occ.name;
  }
  return coverFrom ? { visible: true, coverAC: 2, coverFrom } : { visible: true, coverAC: 0 };
}

export interface RangeBand { normalFt: number; longFt: number }

const WEAPON_RANGES: Array<[RegExp, RangeBand]> = [
  [/longbow/i, { normalFt: 150, longFt: 600 }],
  [/heavy crossbow/i, { normalFt: 100, longFt: 400 }],
  [/hand crossbow/i, { normalFt: 30, longFt: 120 }],
  [/shortbow|light crossbow|crossbow|\bbow\b/i, { normalFt: 80, longFt: 320 }],
  [/sling|javelin|handaxe|spear|trident/i, { normalFt: 30, longFt: 120 }],
  [/dart|dagger/i, { normalFt: 20, longFt: 60 }],
  [/spikes?/i, { normalFt: 100, longFt: 200 }],
  [/spit/i, { normalFt: 30, longFt: 60 }],
];

/** Monster attacks made at range (stat-block names: Longbow, Sling, Tail Spike, Spit...). */
export function isRangedAttackName(name: string): boolean {
  return /\b(bow|longbow|shortbow|crossbow|sling|javelin|dart|spikes?|spit)\b/i.test(name);
}

/** Normal and long range for a ranged or thrown weapon (PHB weapon table). */
export function weaponRange(name: string | null | undefined): RangeBand {
  const n = name ?? "";
  return WEAPON_RANGES.find(([re]) => re.test(n))?.[1] ?? { normalFt: 80, longFt: 320 };
}

/** 10 ft for the PHB's reach weapons, else 5 ft. */
export function weaponReach(name: string | null | undefined): number {
  return /\b(whip|glaive|halberd|pike|lance)\b/i.test(name ?? "") ? 10 : SQUARE_FT;
}

export interface AttackGeometry {
  ok: boolean;
  error?: string;
  /** Reasons the attack roll has disadvantage, for the breakdown. */
  disadvantage: string[];
  /** AC bonus the target gets from cover. */
  coverAC: 0 | 2;
  coverFrom?: string;
  distanceFt: number;
}

/**
 * Can this attacker hit this target from where it stands, and with what?
 * `ranged` with a range band for bows and ranged spells; melee uses the
 * attacker's reach. `ignoreCover` for spells like Sacred Flame.
 */
export function attackGeometry(
  g: TacticalGrid,
  attackerId: string,
  targetId: string,
  opts: { ranged?: RangeBand | null; ignoreCover?: boolean } = {},
): AttackGeometry {
  const a = tokenById(g, attackerId);
  const t = tokenById(g, targetId);
  if (!a || !t) return { ok: false, error: "That target isn't on the map.", disadvantage: [], coverAC: 0, distanceFt: 0 };
  const d = distanceFt(a, t);
  if (!opts.ranged) {
    if (d > a.reachFt) return { ok: false, error: `${t.name} is ${d} ft away; your reach is ${a.reachFt} ft. Move next to it first.`, disadvantage: [], coverAC: 0, distanceFt: d };
    return { ok: true, disadvantage: [], coverAC: 0, distanceFt: d };
  }
  const sight = lineOfSight(g, a, t, [a.id, t.id]);
  if (!sight.visible) return { ok: false, error: `You don't have a clear line to ${t.name}.`, disadvantage: [], coverAC: 0, distanceFt: d };
  if (d > opts.ranged.longFt) return { ok: false, error: `${t.name} is ${d} ft away, beyond your ${opts.ranged.longFt} ft long range.`, disadvantage: [], coverAC: 0, distanceFt: d };
  const disadvantage: string[] = [];
  if (d > opts.ranged.normalFt) disadvantage.push(`long range (${d} ft, normal range ${opts.ranged.normalFt} ft)`);
  const close = activeTokens(g).find((h) => h.id !== a.id && hostile(h, a) && distanceFt(h, a) <= SQUARE_FT);
  if (close) disadvantage.push(`a ranged attack with ${close.name} next to you`);
  const coverAC = opts.ignoreCover ? 0 : sight.coverAC;
  return { ok: true, disadvantage, coverAC, coverFrom: coverAC ? sight.coverFrom : undefined, distanceFt: d };
}

// ── areas of effect ──────────────────────────────────────────────────────────

export type Direction = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
export const DIRECTIONS: Direction[] = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
const DIR_VEC: Record<Direction, Cell> = {
  n: { x: 0, y: -1 }, ne: { x: 1, y: -1 }, e: { x: 1, y: 0 }, se: { x: 1, y: 1 },
  s: { x: 0, y: 1 }, sw: { x: -1, y: 1 }, w: { x: -1, y: 0 }, nw: { x: -1, y: -1 },
};

export type Template =
  | { shape: "sphere"; origin: Cell; radiusFt: number }
  /** A cube that starts next to the caster, like Thunderwave's 15-foot cube. */
  | { shape: "cube"; origin: Cell; sizeFt: number; dir: Direction }
  | { shape: "cone"; origin: Cell; lengthFt: number; dir: Direction }
  | { shape: "line"; origin: Cell; lengthFt: number; dir: Direction };

/** Squares an area covers. Walls stop it (no line from the origin, no effect). */
export function templateCells(g: TacticalGrid, tpl: Template): Cell[] {
  const out: Cell[] = [];
  const o = tpl.origin;
  const add = (c: Cell) => {
    if (!inBounds(g, c) || terrainAt(g, c) === "#") return;
    if (!sameCell(c, o) && !lineOfSight(g, o, c).visible) return;
    out.push(c);
  };
  if (tpl.shape === "sphere") {
    const r = tpl.radiusFt / SQUARE_FT;
    for (let y = o.y - r; y <= o.y + r; y++) for (let x = o.x - r; x <= o.x + r; x++) {
      if (Math.hypot(x - o.x, y - o.y) <= r + 0.25) add({ x, y });
    }
    return out;
  }
  const v = DIR_VEC[tpl.dir];
  if (tpl.shape === "cube") {
    const n = Math.max(1, tpl.sizeFt / SQUARE_FT);
    const span = (d: number, c: number) => d > 0 ? [c + 1, c + n] : d < 0 ? [c - n, c - 1] : [c - Math.floor((n - 1) / 2), c + Math.ceil((n - 1) / 2)];
    const [x0, x1] = span(v.x, o.x);
    const [y0, y1] = span(v.y, o.y);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) add({ x, y });
    return out;
  }
  const len = tpl.lengthFt / SQUARE_FT;
  if (tpl.shape === "line") {
    for (let i = 1; i <= len; i++) add({ x: o.x + v.x * i, y: o.y + v.y * i });
    return out;
  }
  // Cone: a 90-degree wedge out to its length.
  for (let y = o.y - len; y <= o.y + len; y++) for (let x = o.x - len; x <= o.x + len; x++) {
    const dx = x - o.x, dy = y - o.y;
    if (!dx && !dy) continue;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > len) continue;
    const inWedge = v.x !== 0 && v.y !== 0
      ? Math.sign(dx) === v.x && Math.sign(dy) === v.y
      : v.x !== 0 ? dx * v.x > 0 && Math.abs(dy) <= Math.abs(dx) : dy * v.y > 0 && Math.abs(dx) <= Math.abs(dy);
    if (inWedge) add({ x, y });
  }
  return out;
}

export function tokensInTemplate(g: TacticalGrid, tpl: Template): Token[] {
  const cells = new Set(templateCells(g, tpl).map(key));
  return activeTokens(g).filter((t) => cells.has(key(t)));
}

/** The direction for a cube or cone that catches the most of `wanted` and the fewest of `spare`. */
export function bestDirection(g: TacticalGrid, origin: Cell, make: (dir: Direction) => Template, wanted: (t: Token) => boolean): { dir: Direction; hits: Token[] } {
  let best: { dir: Direction; hits: Token[]; score: number } = { dir: "e", hits: [], score: -Infinity };
  for (const dir of DIRECTIONS) {
    const hits = tokensInTemplate(g, make(dir));
    const score = hits.filter(wanted).length * 10 - hits.filter((t) => !wanted(t)).length * 15;
    if (score > best.score) best = { dir, hits, score };
  }
  return { dir: best.dir, hits: best.hits };
}

/** Push a creature straight away from a point, square by square, until something solid stops it. */
export function pushAway(g: TacticalGrid, targetId: string, from: Cell, feet: number): number {
  const t = tokenById(g, targetId);
  if (!t) return 0;
  const v = { x: Math.sign(t.x - from.x), y: Math.sign(t.y - from.y) };
  if (!v.x && !v.y) return 0;
  let moved = 0;
  for (let i = 0; i < feet / SQUARE_FT; i++) {
    const n = { x: t.x + v.x, y: t.y + v.y };
    if (!inBounds(g, n) || isSolid(g, n) || tokenAt(g, n)) break;
    t.x = n.x; t.y = n.y; moved += SQUARE_FT;
  }
  return moved;
}

// ── closing in (monsters, and the text view's auto-move) ─────────────────────

export interface Approach {
  /** Where to stop (may equal the start square). */
  dest: Cell;
  plan: MovePlan;
  /** In position to attack after this move. */
  inPosition: boolean;
}

/**
 * The cheapest square the mover can reach this turn from which it can attack
 * the target: within reach for melee, or within normal range with a clear line
 * (preferring squares no enemy is next to) for ranged. If nothing is in reach
 * this turn, the reachable square that leaves it closest.
 */
export function approach(g: TacticalGrid, moverId: string, targetId: string, opts: { ranged?: RangeBand | null; budgetFt?: number } = {}): Approach {
  const mover = tokenById(g, moverId);
  const target = tokenById(g, targetId);
  const stayAt = (c: Cell, inPosition = false): Approach => ({ dest: c, plan: { ok: true, path: [], costFt: 0, provokes: [] }, inPosition });
  if (!mover || !target) return stayAt({ x: 0, y: 0 });
  const here = { x: mover.x, y: mover.y };
  const stay = stayAt(here);
  const budget = opts.budgetFt ?? movementBudget(mover);
  const goodSpot = (c: Cell) => {
    if (opts.ranged) {
      const d = distanceFt(c, target);
      if (d > opts.ranged.normalFt) return 0;
      if (!lineOfSight(g, c, target, [mover.id, target.id]).visible) return 0;
      const crowded = activeTokens(g).some((h) => h.id !== mover.id && hostile(h, mover) && distanceFt(h, c) <= SQUARE_FT);
      return crowded ? 1 : 2;
    }
    return distanceFt(c, target) <= mover.reachFt ? 2 : 0;
  };
  const hereScore = goodSpot(here);
  if (hereScore === 2) return { ...stay, inPosition: true };
  const field = movementField(g, moverId);
  let best: { c: Cell; cost: number; score: number; dist: number } | null = null;
  field.cost.forEach((cost, k) => {
    const c = parseKey(k);
    if (cost > budget) return;
    if (cost > 0 && tokenAt(g, c)) return;
    const score = goodSpot(c);
    const dist = distanceFt(c, target);
    if (!best
      || score > best.score
      || (score === best.score && score > 0 && cost < best.cost)
      || (score === best.score && score === 0 && (dist < best.dist || (dist === best.dist && cost < best.cost)))) {
      best = { c, cost, score, dist };
    }
  });
  const b = best as { c: Cell; cost: number; score: number; dist: number } | null;
  if (!b || (b.score <= hereScore && b.score > 0) || sameCell(b.c, here)) return { ...stay, inPosition: hereScore > 0 };
  const plan = planMove(g, moverId, b.c);
  return { dest: b.c, plan, inPosition: b.score > 0 };
}

// ── maps and setup ───────────────────────────────────────────────────────────

/** Small deterministic PRNG (mulberry32), so a fight's map can be rebuilt from its seed. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function connected(rows: string[][], w: number, h: number, a: Cell, b: Cell): boolean {
  const solid = (c: Cell) => c.x < 0 || c.y < 0 || c.x >= w || c.y >= h || ["#", "o", "T"].includes(rows[c.y][c.x]);
  if (solid(a) || solid(b)) return false;
  const seen = new Set([key(a)]);
  const q = [a];
  while (q.length) {
    const c = q.shift()!;
    if (sameCell(c, b)) return true;
    for (const d of DIRS.slice(0, 4)) {
      const n = { x: c.x + d.x, y: c.y + d.y };
      if (!solid(n) && !seen.has(key(n))) { seen.add(key(n)); q.push(n); }
    }
  }
  return false;
}

/**
 * A battle map: a crypt chamber (walls, pillars, rubble) for Delve and
 * campaign dungeons, or a clearing (trees, brush) for Wander. Always open
 * from the west edge to the east edge.
 */
export function generateMap(seed: number, theme: MapTheme = "crypt", w = 16, h = 11): Pick<TacticalGrid, "w" | "h" | "terrain" | "theme" | "seed"> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const r = rng(seed + attempt * 7919);
    const pick = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
    const rows: string[][] = Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => theme === "crypt" && (x === 0 || y === 0 || x === w - 1 || y === h - 1) ? "#" : "."));
    const obstacle = theme === "crypt" ? "o" : "T";
    const mid = Math.floor(h / 2);
    // Pillars or trees, kept off the two starting areas' centre lines.
    for (let i = 0, n = pick(3, 5); i < n; i++) {
      const x = pick(4, w - 5), y = pick(1, h - 2);
      if (Math.abs(y - mid) <= 0 && x < 6) continue;
      rows[y][x] = obstacle;
    }
    // Difficult terrain patches.
    for (let i = 0, n = pick(1, 3); i < n; i++) {
      const x0 = pick(3, w - 5), y0 = pick(1, h - 3);
      for (let y = y0; y < y0 + 2; y++) for (let x = x0; x < x0 + pick(2, 3); x++) if (rows[y]?.[x] === ".") rows[y][x] = "~";
    }
    // A crypt sometimes has a broken inner wall with a gap.
    if (theme === "crypt" && r() < 0.5) {
      const x = pick(6, w - 7);
      const gap = pick(2, h - 3);
      for (let y = 1; y < h - 1; y++) if (Math.abs(y - gap) > 1 && r() < 0.8) rows[y][x] = "#";
    }
    if (connected(rows, w, h, { x: 2, y: mid }, { x: w - 3, y: mid })) {
      return { w, h, theme, seed, terrain: rows.map((row) => row.join("")) };
    }
  }
  const rows = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => theme === "crypt" && (x === 0 || y === 0 || x === w - 1 || y === h - 1) ? "#" : ".").join(""));
  return { w, h, theme, seed, terrain: rows };
}

/** The nearest open square to a wanted spot (a widening ring search). */
export function nearestOpen(g: TacticalGrid, want: Cell, avoid: (c: Cell) => boolean = () => false): Cell {
  for (let r = 0; r < Math.max(g.w, g.h); r++) {
    const ring: Cell[] = [];
    for (let y = want.y - r; y <= want.y + r; y++) for (let x = want.x - r; x <= want.x + r; x++) {
      if (Math.max(Math.abs(x - want.x), Math.abs(y - want.y)) !== r) continue;
      ring.push({ x, y });
    }
    ring.sort((a, b) => Math.hypot(a.x - want.x, a.y - want.y) - Math.hypot(b.x - want.x, b.y - want.y));
    const ok = ring.find((c) => inBounds(g, c) && !isSolid(g, c) && !tokenAt(g, c) && !avoid(c));
    if (ok) return ok;
  }
  return want;
}

export interface TokenSeed {
  id: string;
  name: string;
  speed?: number;
  reachFt?: number;
  /** Starting distance from the party (theater-of-the-mind zones). */
  zone?: Zone;
  out?: boolean;
  art?: string;
}

/**
 * A new grid with the party on the west side and the foes placed by the zone
 * the story put them in: engaged next to the party, near about 20-30 ft off,
 * far across the room.
 */
export function buildGrid(opts: { seed: number; theme: MapTheme; party: TokenSeed[]; foes: TokenSeed[]; w?: number; h?: number }): TacticalGrid {
  const map = generateMap(opts.seed, opts.theme, opts.w, opts.h);
  const g: TacticalGrid = { v: 1, ...map, tokens: [] };
  const mid = Math.floor(g.h / 2);
  const mk = (s: TokenSeed, side: Side, c: Cell): Token => ({
    id: s.id, name: s.name, side, x: c.x, y: c.y, speed: s.speed ?? 30, movedFt: 0, reachFt: s.reachFt ?? SQUARE_FT, ...(s.out ? { out: true } : {}), ...(s.art ? { art: s.art } : {}),
  });
  const partyX = 3;
  opts.party.forEach((p, i) => {
    const want = { x: partyX - (i % 2), y: mid + (i % 2 === 0 ? Math.floor(i / 2) : -Math.ceil(i / 2)) };
    g.tokens.push(mk(p, "party", nearestOpen(g, want)));
  });
  const lead = g.tokens.find((t) => t.side === "party") ?? { x: partyX, y: mid };
  opts.foes.forEach((f, i) => {
    const spread = i % 2 === 0 ? Math.floor(i / 2) : -Math.ceil(i / 2);
    const zone = f.zone ?? "near";
    const want = zone === "engaged"
      ? { x: lead.x + 1, y: lead.y + spread }
      : zone === "near" ? { x: lead.x + 5, y: mid + spread * 2 } : { x: g.w - 3, y: mid + spread * 2 };
    // Engaged foes stand next to the party; the others keep clear of it.
    const avoid = zone === "engaged" ? () => false : (c: Cell) => g.tokens.some((t) => t.side === "party" && distanceFt(t, c) <= SQUARE_FT);
    g.tokens.push(mk(f, "foe", nearestOpen(g, { x: Math.min(g.w - 2, want.x), y: Math.max(1, Math.min(g.h - 2, want.y)) }, avoid)));
  });
  return g;
}

/** Copy a grid (state objects are stored as JSON). */
export function cloneGrid(g: TacticalGrid): TacticalGrid {
  return JSON.parse(JSON.stringify(g));
}

/** The zone of each foe relative to a party member, for the zone-based rules and the narrator. */
export function zonesFrom(g: TacticalGrid, partyId: string): Record<string, Zone> {
  const me = tokenById(g, partyId);
  const out: Record<string, Zone> = {};
  if (!me) return out;
  for (const t of g.tokens) if (t.side !== me.side) out[t.id] = zoneBetween(me, t);
  return out;
}

/** "3 squares (15 ft) north-east" for the log. */
export function describeMove(from: Cell, to: Cell, costFt: number): string {
  const dx = Math.sign(to.x - from.x), dy = Math.sign(to.y - from.y);
  const dir = DIRECTIONS.find((d) => DIR_VEC[d].x === dx && DIR_VEC[d].y === dy) ?? "";
  const names: Record<string, string> = { n: "north", ne: "north-east", e: "east", se: "south-east", s: "south", sw: "south-west", w: "west", nw: "north-west" };
  return `${costFt} ft${dir ? ` ${names[dir]}` : ""}`;
}
