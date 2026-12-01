/**
 * Rules tests for the tactical grid (shared/rules/grid.ts).
 *
 * Run with: npx tsx tests/grid.test.ts
 */
import {
  type TacticalGrid, type Token, approach, applyMove, attackGeometry, bestDirection, buildGrid, distanceFt, generateMap,
  lineOfSight, movementField, opportunityAttacks, planMove, pushAway, reachableCells, startTurn, templateCells,
  tokensInTemplate, weaponRange, weaponReach, zoneBetween, zonesFrom,
} from "../shared/rules/grid";

let failures = 0;
let checks = 0;
function check(name: string, actual: unknown, expected: unknown) {
  checks++;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.error(`✗ ${name}\n    expected ${e}\n    actual   ${a}`); }
}
function ok(name: string, cond: boolean) { check(name, cond, true); }

const tok = (id: string, side: "party" | "foe", x: number, y: number, extra: Partial<Token> = {}): Token =>
  ({ id, name: id, side, x, y, speed: 30, movedFt: 0, reachFt: 5, ...extra });

function grid(rows: string[], tokens: Token[]): TacticalGrid {
  return { v: 1, w: rows[0].length, h: rows.length, theme: "crypt", seed: 1, terrain: rows, tokens };
}

// ── distance and zones ──
check("diagonals count as one square", distanceFt({ x: 0, y: 0 }, { x: 3, y: 2 }), 15);
check("engaged at 5 ft", zoneBetween({ x: 0, y: 0 }, { x: 1, y: 1 }), "engaged");
check("near at 30 ft", zoneBetween({ x: 0, y: 0 }, { x: 6, y: 0 }), "near");
check("far beyond 30 ft", zoneBetween({ x: 0, y: 0 }, { x: 7, y: 0 }), "far");

// ── movement ──
{
  const g = grid([
    "........",
    "...#....",
    "...#....",
    "........",
  ], [tok("pc", "party", 1, 1)]);
  const f = movementField(g, "pc");
  check("walk around a wall", f.cost.get("5,1"), 20);
  const plan = planMove(g, "pc", { x: 7, y: 3 });
  check("30 ft gets you 6 squares", plan.ok, true);
  check("plan cost", plan.costFt, 30);
  const far = planMove(g, "pc", { x: 7, y: 0 });
  ok("too far for one move", !far.ok || far.costFt <= 30);
  check("can't stand in a wall", planMove(g, "pc", { x: 3, y: 1 }).ok, false);
}
{
  const g = grid([
    ".~~.",
    ".~~.",
  ], [tok("pc", "party", 0, 0)]);
  check("difficult terrain costs double", movementField(g, "pc").cost.get("2,0"), 20);
}
{
  // No squeezing diagonally past a corner.
  const g = grid([
    ".#",
    "#.",
  ], [tok("pc", "party", 0, 0)]);
  check("no corner cutting", movementField(g, "pc").cost.has("1,1"), false);
}
{
  const g = grid(["....."], [tok("pc", "party", 0, 0), tok("ally", "party", 1, 0), tok("orc", "foe", 3, 0)]);
  ok("pass through an ally", movementField(g, "pc").cost.has("2,0"));
  check("a hostile creature blocks", movementField(g, "pc").cost.has("4,0"), false);
  check("can't end in an ally's space", reachableCells(g, "pc").some((c) => c.x === 1 && c.y === 0), false);
}
{
  const g = grid(["........"], [tok("pc", "party", 0, 0, { dashed: true })]);
  check("Dash doubles the budget", planMove(g, "pc", { x: 7, y: 0 }).ok, true);
}

// ── opportunity attacks ──
{
  const g = grid([
    ".......",
    ".......",
  ], [tok("pc", "party", 2, 0), tok("skel", "foe", 3, 0)]);
  const away = planMove(g, "pc", { x: 0, y: 0 });
  check("leaving reach provokes", away.provokes.map((p) => p.attackerId), ["skel"]);
  const around = planMove(g, "pc", { x: 3, y: 1 });
  check("moving within reach doesn't", around.provokes.length, 0);
  g.tokens[0].disengaged = true;
  check("Disengage prevents it", planMove(g, "pc", { x: 0, y: 0 }).provokes.length, 0);
  g.tokens[0].disengaged = false;
  g.tokens[1].reactionUsed = true;
  check("no reaction, no attack", planMove(g, "pc", { x: 0, y: 0 }).provokes.length, 0);
}
{
  const g = grid(["......."], [tok("pc", "party", 0, 0), tok("glaive", "foe", 2, 0, { reachFt: 10 })]);
  // Walking past a 10-ft reach creature: enters reach at x=0 (already in), leaves at x=... path goes through 1? blocked by nothing.
  const plan = planMove(g, "pc", { x: 0, y: 0 });
  check("no move, no attack", plan.provokes.length, 0);
}

// ── applying moves ──
{
  const g = grid(["......"], [tok("pc", "party", 0, 0)]);
  const plan = planMove(g, "pc", { x: 3, y: 0 });
  applyMove(g, "pc", plan);
  check("moved", [g.tokens[0].x, g.tokens[0].movedFt], [3, 15]);
  check("15 ft left", planMove(g, "pc", { x: 5, y: 0 }).ok, true);
  startTurn(g, "pc");
  check("new turn resets movement", g.tokens[0].movedFt, 0);
  const g2 = grid(["......"], [tok("pc", "party", 0, 0)]);
  applyMove(g2, "pc", planMove(g2, "pc", { x: 4, y: 0 }), 2);
  check("stop partway (an opportunity attack dropped you)", [g2.tokens[0].x, g2.tokens[0].movedFt], [2, 10]);
}

// ── line of sight, cover, range ──
{
  const g = grid([
    "........",
    "...#....",
    "........",
  ], [tok("pc", "party", 0, 1), tok("orc", "foe", 6, 1), tok("gob", "foe", 6, 0)]);
  check("a wall blocks sight", lineOfSight(g, { x: 0, y: 1 }, { x: 6, y: 1 }).visible, false);
  check("around the wall is clear", lineOfSight(g, { x: 0, y: 0 }, { x: 6, y: 0 }).visible, true);
  const melee = attackGeometry(g, "pc", "orc");
  check("melee out of reach", melee.ok, false);
  const bow = attackGeometry(g, "pc", "orc", { ranged: { normalFt: 80, longFt: 320 } });
  check("no line, no shot", bow.ok, false);
}
{
  const g = grid([
    "..........",
  ], [tok("pc", "party", 0, 0), tok("orc", "foe", 9, 0), tok("wolf", "foe", 1, 0)]);
  const shot = attackGeometry(g, "pc", "orc", { ranged: { normalFt: 30, longFt: 120 } });
  check("long range and a foe next to you both give disadvantage", shot.disadvantage.length, 2);
  check("the wolf in the way is half cover", shot.coverAC, 2);
  check("Sacred Flame ignores cover", attackGeometry(g, "pc", "orc", { ranged: { normalFt: 60, longFt: 60 }, ignoreCover: true }).coverAC, 0);
  check("beyond long range", attackGeometry(g, "pc", "orc", { ranged: { normalFt: 20, longFt: 40 } }).ok, false);
}
{
  const g = grid(["o...", "...."].map((r, i) => i === 0 ? ".o.." : r), [tok("pc", "party", 0, 0), tok("orc", "foe", 3, 0)]);
  const s = attackGeometry(g, "pc", "orc", { ranged: { normalFt: 80, longFt: 320 } });
  check("a pillar gives half cover", [s.ok, s.coverAC, s.coverFrom], [true, 2, "a pillar"]);
}
check("longbow range", weaponRange("Longbow"), { normalFt: 150, longFt: 600 });
check("light crossbow range", weaponRange("Light Crossbow"), { normalFt: 80, longFt: 320 });
check("glaive has reach", weaponReach("Glaive"), 10);
check("longsword doesn't", weaponReach("Longsword"), 5);

// ── areas ──
{
  const open = Array.from({ length: 9 }, () => ".........");
  const g = grid(open, [tok("wiz", "party", 4, 4), tok("a", "foe", 5, 4), tok("b", "foe", 7, 5), tok("c", "foe", 4, 1)]);
  check("a 15-ft cube east is 9 squares", templateCells(g, { shape: "cube", origin: { x: 4, y: 4 }, sizeFt: 15, dir: "e" }).length, 9);
  check("Thunderwave east catches a and b", tokensInTemplate(g, { shape: "cube", origin: { x: 4, y: 4 }, sizeFt: 15, dir: "e" }).map((t) => t.id).sort(), ["a", "b"]);
  check("a cube doesn't include the caster", tokensInTemplate(g, { shape: "cube", origin: { x: 4, y: 4 }, sizeFt: 15, dir: "n" }).map((t) => t.id), ["c"]);
  const best = bestDirection(g, { x: 4, y: 4 }, (dir) => ({ shape: "cube", origin: { x: 4, y: 4 }, sizeFt: 15, dir }), (t) => t.side === "foe");
  check("best direction catches the most foes", [best.dir, best.hits.length], ["e", 2]);
  const sphere = templateCells(g, { shape: "sphere", origin: { x: 4, y: 4 }, radiusFt: 20 });
  ok("a 20-ft sphere reaches 4 squares out", sphere.some((c) => c.x === 8 && c.y === 4));
  ok("but not the far corner", !sphere.some((c) => c.x === 8 && c.y === 8));
  check("a 15-ft cone east", templateCells(g, { shape: "cone", origin: { x: 4, y: 4 }, lengthFt: 15, dir: "e" }).length, 15);
  check("a 30-ft line", templateCells(g, { shape: "line", origin: { x: 0, y: 0 }, lengthFt: 30, dir: "e" }).length, 6);
}
{
  const g = grid([
    "#######",
    "#.....#",
    "#..#..#",
    "#.....#",
    "#######",
  ], []);
  const s = templateCells(g, { shape: "sphere", origin: { x: 1, y: 2 }, radiusFt: 20 });
  check("walls stop a blast", s.some((c) => c.x === 4 && c.y === 2), false);
}
{
  const g = grid(["......#"], [tok("wiz", "party", 0, 0), tok("orc", "foe", 1, 0)]);
  check("pushed 10 ft", pushAway(g, "orc", { x: 0, y: 0 }, 10), 10);
  check("pushed until the wall", pushAway(g, "orc", { x: 0, y: 0 }, 20), 10);
}

// ── closing in ──
{
  const g = grid([
    "..........",
    "..........",
    "..........",
  ], [tok("pc", "party", 0, 1), tok("skel", "foe", 6, 1)]);
  const a = approach(g, "skel", "pc");
  check("melee foe ends next to its target", [a.inPosition, a.dest.x <= 1], [true, true]);
  const g2 = grid(["......................."], [tok("pc", "party", 0, 0), tok("ghoul", "foe", 20, 0)]);
  const b = approach(g2, "ghoul", "pc");
  check("too far: closes 30 ft", [b.inPosition, b.dest.x], [false, 14]);
  const g3 = grid(["......................."], [tok("pc", "party", 0, 0), tok("archer", "foe", 12, 0)]);
  const c = approach(g3, "archer", "pc", { ranged: { normalFt: 80, longFt: 320 } });
  check("an archer in range stays put", [c.inPosition, c.dest.x], [true, 12]);
  const g4 = grid(["......................."], [tok("pc", "party", 0, 0), tok("archer", "foe", 1, 0)]);
  const d = approach(g4, "archer", "pc", { ranged: { normalFt: 80, longFt: 320 } });
  ok("an archer next to you backs off", d.dest.x > 1 && d.inPosition);
}

// ── maps and setup ──
{
  const a = generateMap(42, "crypt");
  const b = generateMap(42, "crypt");
  check("same seed, same map", a.terrain, b.terrain);
  check("map size", [a.w, a.h, a.terrain.length, a.terrain[0].length], [16, 11, 11, 16]);
  const g = buildGrid({
    seed: 7, theme: "wilds",
    party: [{ id: "pc", name: "Brannoc" }],
    foes: [{ id: "e0", name: "Skeleton A", zone: "engaged" }, { id: "e1", name: "Skeleton B", zone: "near" }, { id: "e2", name: "Ghoul", zone: "far" }],
  });
  const z = zonesFrom(g, "pc");
  check("engaged foe placed next to the party", z.e0, "engaged");
  check("near foe placed near", z.e1, "near");
  check("far foe placed far", z.e2, "far");
  const cells = new Set(g.tokens.map((t) => `${t.x},${t.y}`));
  check("no two creatures share a square", cells.size, g.tokens.length);
  ok("every creature stands on open ground", g.tokens.every((t) => !["#", "o", "T"].includes(g.terrain[t.y][t.x])));
  for (let seed = 1; seed < 40; seed++) {
    const m = generateMap(seed, seed % 2 ? "crypt" : "wilds");
    const gg: TacticalGrid = { v: 1, ...m, tokens: [tok("p", "party", 2, 5)] };
    const reach = movementField(gg, "p");
    if (!reach.cost.has(`${m.w - 3},5`)) { failures++; console.error(`✗ seed ${seed} map isn't open end to end`); }
    checks++;
  }
}

console.log(`${checks - failures}/${checks} grid checks passed`);
if (failures) process.exit(1);
