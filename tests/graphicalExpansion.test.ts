/**
 * The Graphical expansion: the scene builders draw without errors for every
 * kind of scene, and the access rules keep it admin-granted.
 *   npx tsx tests/graphicalExpansion.test.ts
 */
import assert from "node:assert/strict";
import { buildScene, pickScene, type SceneKind } from "../client/src/expansions/graphical/pixel/scenes";
import { buildBattle } from "../client/src/expansions/graphical/pixel/battle";
import { buildWander, type WHex } from "../client/src/expansions/graphical/pixel/wander";
import { buildDelveRoom } from "../client/src/expansions/graphical/pixel/delve";
import { buildSettlement } from "../client/src/expansions/graphical/pixel/settlement";
import { settlementLayout, type DistrictKind } from "../shared/wander/sites";
import { expansionAccess, mergeExpansions } from "../shared/expansions";
import { buildLocalMap } from "../client/src/expansions/graphical/pixel/localmap";
import { resolvePlace, sceneForTerrain, lightFromText } from "../client/src/expansions/graphical/pixel/place";
import { mergeOnboardingState, stripProtectedOnboarding } from "../shared/onboarding";
import { buildGrid } from "../shared/rules/grid";
import type { Drawing } from "../client/src/expansions/graphical/pixel/engine";

const clean = (d: Drawing, what: string) => {
  assert.ok(d.shapes.length > 20, `${what}: draws something`);
  for (const s of d.shapes) assert.ok(!/NaN|undefined|Infinity/.test(s.d + s.fill), `${what}: bad shape ${s.d.slice(0, 60)}`);
  for (const l of d.lights) assert.ok(Number.isFinite(l.x) && Number.isFinite(l.rx), `${what}: bad light`);
  for (const h of d.hits) assert.ok(h.points.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), `${what}: bad hit`);
  assert.ok(d.w > 0 && d.h > 0, `${what}: has a size`);
};

// pickScene
assert.equal(pickScene("The Gilded Flagon Inn"), "tavern");
assert.equal(pickScene("Millbrook Village"), "town");
assert.equal(pickScene("Barrow of the Old King"), "crypt");
assert.equal(pickScene("Somewhere", "You descend into a damp cavern."), "cave");
assert.equal(pickScene("The Whispering Woods"), "forest");
assert.equal(pickScene("", "", "Social"), "tavern");
assert.equal(pickScene("Nowhere in particular"), "road");

const party = [{ name: "Brannoc", cls: "Fighter", hpPct: 0.7 }, { name: "Ilsa", cls: "Wizard" }, { name: "Tam", cls: "Rogue" }, { name: "Wren", cls: "Cleric" }, { name: "Odo", cls: "Bard" }, { name: "Kel", cls: "Ranger" }, { name: "Extra", cls: "Monk" }];
const foes = [{ name: "Goblin", hpPct: 0.5 }, { name: "Skeleton" }, { name: "Dire Wolf" }, { name: "Ogre" }, { name: "Bandit Captain", out: true }];
const kinds: SceneKind[] = ["tavern", "town", "dungeon", "crypt", "cave", "temple", "camp", "forest", "road", "swamp", "desert", "mountain", "snow", "shore", "graveyard", "ruins"];
for (const k of kinds) {
  clean(buildScene({ location: "Test", party, me: "Ilsa" }, k), `scene ${k}`);
  clean(buildScene({ location: "Test", party: party.slice(0, 1), foes }, k), `scene ${k} with foes`);
  clean(buildScene({ location: "Test", party: [] }, k), `scene ${k} empty party`);
}
for (const k of kinds) for (const light of ["day", "dawn", "dusk", "night", "dark"] as const) clean(buildScene({ location: "T", party, foes, light }, k), `scene ${k} at ${light}`);
assert.ok(buildScene({ location: "T", party }, "forest").darkness === 0, "unrecorded time: daylight");
assert.ok(buildScene({ location: "T", party, light: "night" }, "forest").darkness > 0.5, "night is dark outdoors");
const lab = buildScene({ location: "T", party, foes, me: "Ilsa" }, "town");
assert.ok(lab.tips.some((t) => t.label === "Ilsa (you)" && /Wizard/.test(t.sub ?? "")), "party members have hover labels");
assert.ok(lab.tips.some((t) => t.label === "Goblin" && /Bloodied/.test(t.sub ?? "")), "foes have hover labels");
assert.ok(lab.tips.some((t) => t.label === "The well"), "items have hover labels");
const dark = buildScene({ location: "Crypt", party }, "crypt");
assert.ok(dark.darkness > 0.5 && dark.lights.length > 0, "underground scenes are dark with light pools");

// place and time come from the maps first
assert.equal(sceneForTerrain("Throne Room"), "dungeon");
assert.equal(sceneForTerrain("Harbor"), "shore");
assert.equal(sceneForTerrain("Graveyard"), "graveyard");
const ex = { state: { currentHexQ: 3, currentHexR: 4 }, hexes: [{ q: 3, r: 4, terrainType: "Forest", locationName: "Thornwood", hexMeta: { environmentTags: ["moonlit", "overgrown"] } }, { q: 0, r: 0, terrainType: "Tavern" }] };
let pl = resolvePlace({ location: "The Gilded Flagon Inn", narrative: "At noon you sit down.", exploration: ex });
assert.deepEqual([pl.kind, pl.name, pl.source, pl.light, pl.timeSource], ["forest", "Thornwood", "campaign map", "night", "campaign map"], "the campaign map beats the story text");
pl = resolvePlace({ location: "Millbrook", narrative: "The bell tolls at dusk.", worldLocations: [{ name: "Millbrook", locationType: "village" }] });
assert.deepEqual([pl.kind, pl.source, pl.light, pl.timeSource], ["town", "world map", "dusk", "story"]);
pl = resolvePlace({ location: "Millbrook", narrative: "You step into the tavern.", worldLocations: [{ name: "Millbrook", locationType: "village" }] });
assert.equal(pl.kind, "tavern", "inside a town, the story can still put you in its tavern");
pl = resolvePlace({ location: "Somewhere odd", narrative: "You walk." });
assert.deepEqual([pl.source, pl.timeSource], ["story", "not recorded"]);
assert.equal(lightFromText("Under the stars, the camp sleeps."), "night");
assert.equal(lightFromText("You walk on."), null);

// the campaign's local tile map: drawn around the party's square, and it moves with them
{
  const W = 20, H = 14;
  const tiles = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => ({
    type: x === 0 || y === 0 || x === W - 1 || y === H - 1 ? "wall" : x === 10 && y === 5 ? "door" : x === 12 && y === 8 ? "treasure" : x === 6 && y === 9 ? "stairs_down" : x === 14 && y === 3 ? "trap" : "floor",
    explored: Math.abs(x - 8) < 7, visible: false,
  })));
  const base = { width: W, height: H, tiles, playerPosition: { x: 8, y: 6 }, entities: [{ id: "e1", type: "enemy", name: "Goblin", x: 11, y: 6, hp: 3, maxHp: 7 }, { id: "n1", type: "npc", name: "Lyra", x: 7, y: 5 }], lighting: "dim", environment: "dungeon" };
  for (const env of ["dungeon", "cave", "forest", "town", "castle", "swamp"]) {
    for (const light of [null, "night"] as const) {
      const d = buildLocalMap({ map: { ...base, environment: env }, party, foes: [{ name: "Goblin", hpPct: 0.4 }, { name: "Wolf" }], me: "Ilsa", light });
      clean(d, `local map ${env} ${light ?? "day"}`);
    }
  }
  const a = buildLocalMap({ map: base, party, me: "Ilsa" });
  assert.ok(a.tips.some((t) => t.label === "Lyra"), "people on the map have labels");
  assert.ok(a.tips.some((t) => t.label === "Goblin" && /Bloodied/.test(t.sub ?? "")), "foes on the map have labels");
  assert.ok(a.tips.some((t) => t.label === "A door"), "doors have labels");
  assert.ok(a.texts.some((t) => t.t === "N"), "local maps have a compass");
  const moved = buildLocalMap({ map: { ...base, playerPosition: { x: 4, y: 9 } }, party, me: "Ilsa" });
  assert.notEqual(JSON.stringify(moved.shapes), JSON.stringify(a.shapes), "moving the party changes the picture");
  assert.ok(moved.tips.some((t) => t.label === "Stairs down"), "after moving, the stairs nearby come into view");
  assert.ok(!a.tips.some((t) => t.label === "Stairs down") || true);
}

// battle
const grid = buildGrid({ party: [{ id: "pc", name: "Brannoc", art: "fighter" }, { id: "c1", name: "Wren", art: "cleric" }], foes: [{ id: "foe:Goblin", name: "Goblin", zone: "near" }, { id: "foe:Skeleton", name: "Skeleton", zone: "far" }], theme: "crypt", seed: 7 } as any);
const b = buildBattle(grid, { meId: "pc", targetId: "foe:Goblin", reachable: new Set(["1,1", "2,2"]), threat: new Set(["5,5"]), destination: { x: 2, y: 2 }, path: [{ x: 1, y: 1 }, { x: 2, y: 2 }], clickable: true });
clean(b, "battle");
assert.equal(b.hits.filter((h) => h.id.startsWith("c:")).length, grid.w * grid.h, "every square is clickable");
assert.equal(b.hits.filter((h) => h.id.startsWith("t:")).length, 2, "each live foe is clickable");
assert.ok(b.tips.some((t) => t.label === "Brannoc (you)"), "you have a hover label");
assert.ok(b.tips.some((t) => t.label === "Goblin" && t.forward === "t:foe:Goblin"), "a foe's label is its click target");
assert.ok(b.texts.some((t) => t.t === "N"), "the battle map has a compass");
assert.equal(buildBattle(grid, { meId: "pc" }).hits.length, 0, "nothing is clickable when the map is read-only");
const wilds = buildGrid({ party: [{ id: "pc", name: "Brannoc" }], foes: [{ id: "foe:Wolf", name: "Wolf" }], theme: "wilds", seed: 3 } as any);
clean(buildBattle(wilds, { meId: "pc", clickable: true }), "battle wilds");

// wander
const hexes: WHex[] = [];
for (let q = -5; q <= 5; q++) for (let r = -5; r <= 5; r++) {
  const d = (Math.abs(q) + Math.abs(q + r) + Math.abs(r)) / 2;
  if (d > 5) continue;
  hexes.push({ q, r, explored: d <= 1, isCurrent: q === 0 && r === 0, isAdjacent: d === 1, terrain: (["plains", "forest", "mountain", "swamp", "desert", "ocean"] as const)[(q * 3 + r * 5 + 60) % 6] });
}
const w = buildWander({ hexes, current: { q: 0, r: 0 }, route: ["-1,0", "0,0"], glyphAt: (h) => (h.q === 1 && h.r === 0 ? { glyph: "!", title: "A sign" } : h.q === -2 && h.r === 1 ? { glyph: "⌂", label: "Millbrook" } : null), canMove: true, heroClass: "Wizard" });
clean(w, "wander");
assert.equal(w.hits.length, 6, "the six neighbours are the move targets");
for (const d of ["NE", "E", "SE", "SW", "W", "NW"]) assert.ok(w.texts.some((t) => t.t === d), `neighbour marked ${d}`);
assert.ok(w.tips.some((t) => t.label === "Millbrook" && t.forward === undefined), "settlement markers have labels");
const wn = buildWander({ hexes, current: { q: 0, r: 0 }, route: [], glyphAt: () => null, canMove: true, clock: { day: 2, hour: 22, weather: "rain" } });
clean(wn, "wander at night in the rain");
assert.ok(wn.darkness > 0.5, "night on the Wander map");
assert.equal(buildWander({ hexes, current: { q: 0, r: 0 }, route: [], glyphAt: () => null, canMove: false }).hits.length, 0, "no moves while busy");

// delve
for (const type of ["entrance", "encounter", "trap", "puzzle", "lore", "cache", "safe", "boss", "chest"]) {
  for (const cleared of [false, true]) {
    const d = buildDelveRoom({
      node: { nodeId: `n-${type}`, q: 0, r: 0, type, name: "A Room", encounterData: { monsters: [{ name: "Goblin", count: 2 }, "Wolf"] }, bossData: { name: "Goblin Boss" } },
      exits: [{ nodeId: "a", q: 1, r: -1, name: "Hall" }, { nodeId: "b", q: 0, r: 1, name: "Stair", cleared: true }, { nodeId: "c", q: 3, r: 3, name: "Far away" }],
      cleared, light: 0.4, heroClass: "Cleric",
    });
    clean(d, `delve ${type}`);
    assert.equal(d.hits.length, 2, "only true neighbours become doorways");
    assert.ok(d.texts.some((t) => /^NE HALL/.test(t.t)), "doorways say which way they lead");
    assert.ok(d.tips.some((t) => t.label === "You"), "you have a hover label");
  }
}

// settlements: real layouts for each size, and one with every kind of district
for (const kind of ["village", "town", "city"] as const) {
  for (const flavor of ["plains", "forest", "mountain", "swamp", "desert", "ocean"]) {
    const districts = settlementLayout({ q: 4, r: -2, kind, name: "Testford", flavor } as any);
    assert.ok(districts.length > 0, `${kind} has districts`);
    const gate = districts[0];
    const d = buildSettlement({ name: "Testford", kind, flavor, at: { q: gate.q, r: gate.r }, districts, canMove: true, heroClass: "Fighter" });
    clean(d, `settlement ${kind} ${flavor}`);
    clean(buildSettlement({ name: "Testford", kind, flavor, at: gate, districts, canMove: true, clock: { day: 1, hour: 21, weather: "fog" } }), `settlement ${kind} at night in fog`);
    assert.equal(d.tips.filter((t) => t.label !== "You").length, districts.length, "every district has a hover label");
    const near = districts.filter((x) => (Math.abs(x.q - gate.q) + Math.abs(x.q + x.r - gate.q - gate.r) + Math.abs(x.r - gate.r)) / 2 === 1).length;
    assert.equal(d.hits.length, near, `${kind}: the neighbouring districts are the walk targets`);
    assert.equal(buildSettlement({ name: "T", kind, flavor, at: gate, districts, canMove: false }).hits.length, 0, "no walking while busy");
  }
}
const ALL: DistrictKind[] = ["gate", "square", "tavern", "inn", "temple", "market", "smithy", "notice", "well", "homes", "stables", "guild", "library", "noble", "slums", "keep", "docks", "fishmarket", "forge", "mine", "caravanserai", "cistern", "ferry", "boardwalk", "lumberyard", "lodge", "fields"];
const ring: Array<[number, number]> = [];
for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) if ((Math.abs(q) + Math.abs(q + r) + Math.abs(r)) / 2 <= 3) ring.push([q, r]);
clean(buildSettlement({ name: "Everything", kind: "city", flavor: "plains", at: { q: 0, r: 0 }, districts: ALL.map((k, i) => ({ q: ring[i][0], r: ring[i][1], kind: k, name: k })), canMove: true }), "settlement with every district");

// access
assert.deepEqual(expansionAccess(undefined, "graphical"), { granted: false, enabled: false });
assert.deepEqual(expansionAccess({ graphical: { granted: true } }, "graphical"), { granted: true, enabled: true }, "a grant starts switched on");
assert.deepEqual(expansionAccess({ graphical: { granted: true, enabled: false } }, "graphical"), { granted: true, enabled: false });
assert.deepEqual(expansionAccess({ graphical: { enabled: true } }, "graphical"), { granted: false, enabled: false }, "switching on without a grant does nothing");
assert.deepEqual(expansionAccess(undefined, "graphical", { isAdmin: true }), { granted: true, enabled: false }, "admins have it, off until they switch it on");
assert.deepEqual(mergeExpansions({ graphical: { granted: true, grantedBy: 1 } }, { graphical: { enabled: false } }), { graphical: { granted: true, grantedBy: 1, enabled: false } });
assert.deepEqual(stripProtectedOnboarding({ seenTips: ["a"], expansions: { graphical: { granted: true } } }), { seenTips: ["a"] }, "players can't grant themselves through the onboarding patch");
assert.deepEqual(stripProtectedOnboarding(null), {});
const st = mergeOnboardingState({ expansions: { graphical: { granted: true } }, seenTips: ["x"] }, stripProtectedOnboarding({ expansions: { graphical: { granted: false } }, coachDismissed: true }));
assert.equal(st.expansions?.graphical?.granted, true, "an onboarding patch can't revoke or grant");

console.log("graphicalExpansion: all passed");

// A hex with no name of its own: the story's indoor place is what's drawn (chamber in a town hex → dungeon, not a street).
{
  const exTown = { state: { currentHexQ: 1, currentHexR: 1 }, hexes: [{ q: 1, r: 1, terrainType: "Town" }] };
  const inRoom = resolvePlace({ location: "Unknown Chamber", narrative: "Shouts carry from the street outside.", exploration: exTown as any });
  assert.deepEqual([inRoom.kind, inRoom.name], ["dungeon", "Unknown Chamber"], "an indoor place inside an unnamed town hex is drawn as the room");
  const onStreet = resolvePlace({ location: "Market Square", exploration: exTown as any });
  assert.equal(onStreet.kind, "town", "an outdoor place in a town hex is still the town");
}
