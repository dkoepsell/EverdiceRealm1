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
import { expansionAccess, mergeExpansions } from "../shared/expansions";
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
const kinds: SceneKind[] = ["tavern", "town", "dungeon", "crypt", "cave", "temple", "camp", "forest", "road", "swamp", "desert", "mountain", "snow"];
for (const k of kinds) {
  clean(buildScene({ location: "Test", party, me: "Ilsa" }, k), `scene ${k}`);
  clean(buildScene({ location: "Test", party: party.slice(0, 1), foes }, k), `scene ${k} with foes`);
  clean(buildScene({ location: "Test", party: [] }, k), `scene ${k} empty party`);
}
const dark = buildScene({ location: "Crypt", party }, "crypt");
assert.ok(dark.darkness > 0.5 && dark.lights.length > 0, "underground scenes are dark with light pools");

// battle
const grid = buildGrid({ party: [{ id: "pc", name: "Brannoc", art: "fighter" }, { id: "c1", name: "Wren", art: "cleric" }], foes: [{ id: "foe:Goblin", name: "Goblin", zone: "near" }, { id: "foe:Skeleton", name: "Skeleton", zone: "far" }], theme: "crypt", seed: 7 } as any);
const b = buildBattle(grid, { meId: "pc", targetId: "foe:Goblin", reachable: new Set(["1,1", "2,2"]), threat: new Set(["5,5"]), destination: { x: 2, y: 2 }, path: [{ x: 1, y: 1 }, { x: 2, y: 2 }], clickable: true });
clean(b, "battle");
assert.equal(b.hits.filter((h) => h.id.startsWith("c:")).length, grid.w * grid.h, "every square is clickable");
assert.equal(b.hits.filter((h) => h.id.startsWith("t:")).length, 2, "each live foe is clickable");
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
  }
}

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
