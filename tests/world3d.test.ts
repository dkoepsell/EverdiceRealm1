/**
 * Everdice 3D: the adapters turn real game data into scenes with the same click
 * targets the other views use, and the expansion stays admin-granted.
 *   npx tsx tests/world3d.test.ts
 */
import assert from "node:assert/strict";
import { battleScene, delveScene, localScene, placeScene, settlementScene, wanderScene } from "../client/src/expansions/world3d/adapters";
import { foeLook3D, heroLook3D, type Scene3D } from "../client/src/expansions/world3d/model";
import { buildGrid, reachableCells, key } from "../shared/rules/grid";
import { settlementLayout, gateHex } from "../shared/wander/sites";
import { expansionAccess, VIEW_ORDER, EXPANSIONS } from "../shared/expansions";
import { stripProtectedOnboarding } from "../shared/onboarding";
import { whoIsHere, whatIsHere } from "../client/src/expansions/graphical/pixel/present";
import { rememberHere, sameName } from "../client/src/expansions/graphical/pixel/present";
import type { SceneKind } from "../client/src/expansions/graphical/pixel/scenes";

const ok = (s: Scene3D, what: string) => {
  assert.ok(s.cells.length > 0, `${what}: has ground`);
  for (const c of s.cells) assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z) && /^#[0-9a-f]{6}$/i.test(c.ground), `${what}: bad cell ${JSON.stringify(c)}`);
  for (const f of s.figures) assert.ok(Number.isFinite(f.x) && Number.isFinite(f.z) && f.look, `${what}: bad figure ${f.id}`);
  assert.ok(Number.isFinite(s.focus.x) && Number.isFinite(s.focus.z), `${what}: focus`);
  assert.equal(new Set(s.figures.map((f) => f.id)).size, s.figures.length, `${what}: figure ids are unique (they animate between scenes by id)`);
};
const hits = (s: Scene3D) => [...s.cells.map((c) => c.hit), ...s.figures.map((f) => f.hit)].filter(Boolean) as string[];

// looks
assert.equal(heroLook3D("Paladin"), "paladin"); assert.equal(heroLook3D("Wizard"), "wizard"); assert.equal(heroLook3D(null), "adventurer");
assert.equal(foeLook3D("Goblin Boss"), "goblin_boss"); assert.equal(foeLook3D("Skeleton"), "skeleton"); assert.equal(foeLook3D("Giant Rat"), "rat"); assert.equal(foeLook3D("Dire Wolf"), "wolf"); assert.equal(foeLook3D("Bandit Captain"), "knight");

// battle: same ids as the pixel map
for (const theme of ["crypt", "wilds"] as const) {
  const g = buildGrid({ party: [{ id: "pc", name: "Brannoc", art: "fighter" }, { id: "c1", name: "Wren", art: "cleric" }], foes: [{ id: "foe:Goblin", name: "Goblin", zone: "near" }, { id: "foe:Skeleton", name: "Skeleton", zone: "far" }], theme, seed: 5 } as any);
  const s = battleScene(g, { meId: "pc", targetId: "foe:Goblin", reachable: new Set(reachableCells(g, "pc").map(key)), threat: new Set(["3,3"]), destination: { x: 2, y: 2 }, path: [{ x: 1, y: 1 }], clickable: true });
  ok(s, `battle ${theme}`);
  assert.equal(s.cells.filter((c) => c.hit?.startsWith("c:")).length, g.w * g.h, "every square is a click target");
  assert.deepEqual(hits(s).filter((h) => h.startsWith("t:")).sort(), ["t:foe:Goblin", "t:foe:Skeleton"], "each live foe is a click target, by token id");
  assert.equal(s.figures.find((f) => f.ring === "me")?.name, "Brannoc (you)");
  assert.equal(s.figures.find((f) => f.ring === "target")?.name, "Goblin");
  assert.equal(hits(battleScene(g, { meId: "pc" })).length, 0, "nothing clickable when the map is read-only");
  assert.equal(s.light, theme === "crypt" ? "dark" : "day");
}

// the campaign's local map: walls, doors, people, and it moves with the party
{
  const W = 20, H = 14;
  const tiles = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => ({ type: x === 0 || y === 0 || x === W - 1 || y === H - 1 ? "wall" : x === 10 && y === 5 ? "door_locked" : x === 12 && y === 8 ? "treasure" : x === 6 && y === 9 ? "stairs_down" : "floor", explored: Math.abs(x - 8) < 7, visible: false })));
  const base = { width: W, height: H, tiles, playerPosition: { x: 8, y: 6 }, entities: [{ id: "e1", type: "enemy", name: "Goblin", x: 11, y: 6, hp: 3, maxHp: 7 }, { id: "n1", type: "npc", name: "Lyra", x: 7, y: 5 }], lighting: "dim", environment: "dungeon" };
  const party = [{ name: "Ilsa", cls: "Wizard", hpPct: 1 }, { name: "Brannoc", cls: "Fighter", hpPct: 0.6 }];
  for (const env of ["dungeon", "cave", "forest", "town", "castle", "swamp"]) ok(localScene({ ...base, environment: env } as any, { party, me: "Ilsa" }), `local ${env}`);
  const a = localScene(base as any, { party, me: "Ilsa", foes: [{ name: "Goblin", hpPct: 0.4 }] });
  assert.ok(a.figures.some((f) => f.name === "Lyra" && f.side === "npc"), "people on the map stand where the map says");
  assert.ok(a.figures.some((f) => f.name === "Goblin" && f.side === "foe" && /Bloodied/.test(f.sub ?? "")), "foes on the map show how hurt they are");
  assert.ok(a.cells.some((c) => c.props?.includes("door_locked") && c.label === "A locked door"), "locked doors");
  assert.ok(a.cells.some((c) => c.fog), "unexplored squares are fog");
  const moved = localScene({ ...base, playerPosition: { x: 5, y: 9 } } as any, { party, me: "Ilsa" });
  assert.deepEqual([moved.focus.x, moved.focus.z], [5, 9], "the camera follows the party's square");
  assert.equal(moved.key, a.key, "same place: figures walk rather than jump");
  assert.deepEqual([moved.figures.find((f) => f.name === "Ilsa (you)")!.x, moved.figures.find((f) => f.name === "Ilsa (you)")!.z], [5, 9]);
  assert.equal(a.light, "dark", "a dim dungeon is dark beyond the torch");
}

// campaign places without a map
const kinds: SceneKind[] = ["tavern", "town", "dungeon", "crypt", "cave", "temple", "camp", "forest", "road", "swamp", "desert", "mountain", "snow", "shore", "graveyard", "ruins"];
for (const k of kinds) for (const light of [null, "night"] as const) ok(placeScene(k, { location: "Test", party: [{ name: "A", cls: "Rogue" }], foes: [{ name: "Wolf" }], light }), `place ${k} ${light}`);
assert.equal(placeScene("tavern", { location: "x", party: [] }).light, "indoor");
assert.equal(placeScene("forest", { location: "x", party: [], light: "night" }).light, "night", "outdoor scenes keep the recorded time");

// Delve: doorways are the room's real neighbours, by node id
for (const type of ["entrance", "encounter", "trap", "puzzle", "lore", "cache", "safe", "boss", "chest"]) for (const cleared of [false, true]) {
  const s = delveScene({ node: { nodeId: "n", q: 0, r: 0, type, name: "Room", encounterData: { monsters: [{ name: "Goblin", count: 2 }] } }, exits: [{ nodeId: "a", q: 1, r: -1, name: "Hall" }, { nodeId: "b", q: 0, r: 1, name: "Stair", cleared: true }, { nodeId: "c", q: 3, r: 3, name: "Far" }], cleared, light: 0.4, heroClass: "Cleric", clickable: true });
  ok(s, `delve ${type}`);
  assert.deepEqual(hits(s).sort(), ["n:a", "n:b"], "only true neighbours are doorways");
  assert.ok(s.cells.some((c) => c.label === "NE · Hall"), "doorways say which way they lead");
}

// Wander and towns
{
  const hexes: any[] = [];
  for (let q = -5; q <= 5; q++) for (let r = -5; r <= 5; r++) { const d = (Math.abs(q) + Math.abs(q + r) + Math.abs(r)) / 2; if (d > 5) continue; hexes.push({ q, r, explored: d <= 1, isCurrent: !q && !r, isAdjacent: d === 1, terrain: ["plains", "forest", "mountain", "swamp", "desert", "ocean"][Math.abs(q * 3 + r * 5) % 6] }); }
  const s = wanderScene({ hexes, current: { q: 0, r: 0 }, route: ["-1,0"], glyphAt: (h) => (h.q === 1 && h.r === 0 ? { glyph: "!", title: "A sign" } : null), canMove: true, clock: { day: 2, hour: 22, weather: "rain" } });
  ok(s, "wander");
  assert.equal(hits(s).length, 6, "the six neighbours are the move targets");
  assert.ok(hits(s).every((h) => /^h:-?\d+,-?\d+$/.test(h)));
  assert.deepEqual([s.light, s.weather], ["night", "rain"], "Wander's clock and weather");
  assert.equal(hits(wanderScene({ hexes, current: { q: 0, r: 0 }, route: [], glyphAt: () => null, canMove: false })).length, 0);
  for (const kind of ["village", "town", "city"] as const) {
    const districts = settlementLayout({ q: 4, r: -2, kind, name: "Testford", flavor: "plains" } as any);
    const at = gateHex(kind);
    const t = settlementScene({ name: "Testford", kind, flavor: "plains", at, districts, canMove: true, clock: { day: 1, hour: 12, weather: "clear" } });
    ok(t, `town ${kind}`);
    const near = districts.filter((d) => (Math.abs(d.q - at.q) + Math.abs(d.q + d.r - at.q - at.r) + Math.abs(d.r - at.r)) / 2 === 1).length;
    assert.equal(hits(t).length, near, `${kind}: neighbouring districts are the walk targets`);
    assert.equal(t.cells.filter((c) => c.label).length, districts.length, "every district has a label");
  }
}

// access: 3D is its own grant, and wins over pixel art when both are on
assert.ok(EXPANSIONS.world3d && VIEW_ORDER[0] === "world3d");
assert.deepEqual(expansionAccess({ graphical: { granted: true } }, "world3d"), { granted: false, enabled: false }, "having pixel art doesn't grant 3D");
assert.deepEqual(expansionAccess({ world3d: { granted: true } }, "world3d"), { granted: true, enabled: true });
assert.deepEqual(stripProtectedOnboarding({ expansions: { world3d: { granted: true } } }), {}, "players can't grant themselves 3D");

console.log("world3d: all passed");

// ── People and things the narration puts in the scene ───────────────────────
{
  const n = `The passage opens into a low antechamber, rough stone sweating with damp. A single lantern sits on the floor — not theirs.

Crouched beside it, back turned, is Thessaly Wren. Her record-keeper's satchel is open across her knees. "Marcus Vale said you'd come," she says. Lyra steps closer.`;
  const who = whoIsHere(n, { exclude: ["Grok"], places: ["Everdawn City, The Heartlands"], cast: [{ name: "Lyra Ashwind", role: "companion" }, { name: "Old Bren", role: "neutral" }] });
  const names = who.map((w) => w.name);
  assert(names.includes("Thessaly Wren"), "a person the narration introduces is in the scene");
  assert(names.includes("Lyra Ashwind") && !names.includes("Lyra"), "a companion stands with the party, once");
  assert(!names.includes("Marcus Vale"), "a name only in speech is not drawn");
  assert(!names.includes("Old Bren"), "a campaign NPC the narration doesn't mention is not drawn");
  assert(whatIsHere(n).some((o) => o.prop === "lantern"), "the lantern on the floor is drawn");
  assert(whoIsHere("Everdawn City is quiet. Nothing is moving. The Gate is shut. You remember Aldric Thorne, who died years ago.").length === 0, "places, fillers and the dead are not people here");
  assert(whoIsHere("Captain Mira Holt watches the door.")[0]?.look === "captain", "titles stay and pick a look");

  const map: any = { width: 9, height: 9, playerPosition: { x: 4, y: 4 }, lighting: "dark",
    tiles: Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ({ type: "floor", explored: true }))), entities: [] };
  const s = localScene(map, { party: [{ name: "Grok", cls: "Barbarian" }], npcs: who, objects: whatIsHere(n) });
  assert(s.figures.some((f) => f.name === "Thessaly Wren" && f.side === "npc"), "3D local map stands her in the room");
  assert(s.cells.some((c) => c.props?.includes("lantern")), "3D local map puts the lantern down");
  const p = placeScene("dungeon", { location: "x", party: [{ name: "Grok" }], npcs: who });
  assert(p.figures.some((f) => f.name === "Thessaly Wren"), "a place without a map shows her too");
}
console.log("narrated presence ok");

// ── Follow-up: one Lyra, Thessaly never dropped, and remembered next turn ───
{
  assert(sameName("Lyra", "Lyra Ashwind") && sameName("Lyra (companion)", "Lyra Ashwind") && sameName("Captain Mira Holt", "Mira"), "spellings of one person match");
  assert(!sameName("Thessaly Wren", "Lyra Ashwind"), "different people don't");
  // A tiny explored patch: the ring squares are unexplored, she must still appear.
  const tiles = Array.from({ length: 9 }, (_, y) => Array.from({ length: 9 }, (_, x) => ({ type: "floor", explored: Math.abs(x - 4) + Math.abs(y - 4) <= 1 })));
  const map: any = { width: 9, height: 9, playerPosition: { x: 4, y: 4 }, lighting: "dark", tiles,
    entities: [{ id: "ally-0", type: "ally", name: "Lyra", x: 3, y: 4 }] };
  const npcs = whoIsHere("Crouched beside it is Thessaly Wren. Lyra steps closer.", { cast: [{ name: "Lyra Ashwind", role: "companion" }] });
  const s = localScene(map, { party: [{ name: "Doug", cls: "Barbarian" }], npcs });
  assert.equal(s.figures.filter((f) => /lyra/i.test(f.name)).length, 1, "Lyra is drawn once");
  const th = s.figures.find((f) => f.name === "Thessaly Wren");
  assert(th, "Thessaly is drawn even when no seen square is free near the party");
  assert(!s.cells.find((c) => c.x === th!.x && c.z === th!.z)?.fog, "her square is no longer fog");
  // Next turn the narration only says "she".
  const t1 = rememberHere(null, "room", npcs, "");
  const t2 = rememberHere(t1, "room", whoIsHere("She looks up from the papers."), "She looks up from the papers.");
  assert(t2.npcs.some((n) => n.name === "Thessaly Wren"), "she stays in the room next turn");
  assert(!rememberHere(t1, "other room", [], "").npcs.length, "a new place starts empty");
  assert(!rememberHere(t1, "room", [], "Thessaly leaves without a word.").npcs.some((n) => n.name === "Thessaly Wren"), "she goes when the narration says she left");
}
console.log("presence follow-up ok");
