/**
 * Tactical mode in campaign combat: the battle map on storyState, monsters
 * walking it in the monster round, opportunity attacks, zones from positions.
 *
 * Run with: npx tsx tests/tacticalCampaign.test.ts
 */
import { processMonsterRound, statBlockFor, type MonsterInput } from "../server/play/combat/monsterRound";
import type { Combatant } from "../server/combatManager";
import {
  foeIsUp, foeTokenId, monsterSpatial, newRound, opportunityStrike, partyIdsByName, partyTokenId, syncCampaignGrid, themeFor, writeZones,
} from "../server/play/tactical/campaign";
import { tokenById, type TacticalGrid, type Token } from "../shared/rules/grid";
import { resolveFlags, allFlagsOn } from "../shared/engagementFlags";

let failures = 0;
let checks = 0;
function check(name: string, actual: unknown, expected: unknown) {
  checks++;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.error(`  ✗ ${name}\n      expected ${e}\n      actual   ${a}`); }
  else console.log(`  ✓ ${name}`);
}
const ok = (name: string, cond: boolean) => check(name, cond, true);
const always = (v: number) => ({ d: (n: number) => Math.min(n, v) });

console.log("the flag");
check("off by default", resolveFlags(null).tacticalGrid, false);
check("on for one campaign", resolveFlags({ engagementFlags: { tacticalGrid: true } }).tacticalGrid, true);
check("learning-path one-shots don't force it on", allFlagsOn().tacticalGrid, false);

console.log("building and syncing the map");
const party = [
  { id: partyTokenId(7), name: "Brannoc", speed: 30, reachFt: 5, down: false },
  { id: "npc:Ilsa", name: "Ilsa", speed: 30, reachFt: 5, down: false },
];
const foes = [
  { name: "Skeleton A", zone: "engaged", currentHp: 13, status: "conscious" },
  { name: "Skeleton B", zone: "near", currentHp: 13, status: "conscious" },
  { name: "Ghoul", zone: "far", currentHp: 22, status: "conscious" },
];
const g0 = syncCampaignGrid(null, { seed: 3, theme: "crypt", party, foes });
check("everyone has a square", g0.tokens.map((t) => t.id), ["pc:7", "npc:Ilsa", "foe:Skeleton A", "foe:Skeleton B", "foe:Ghoul"]);
const combatants: any[] = foes.map((f) => ({ ...f, type: "enemy" }));
writeZones(g0, combatants, "pc:7");
check("zones follow the story's", combatants.map((c) => c.zone), ["engaged", "near", "far"]);
const g1 = syncCampaignGrid(g0, { seed: 99, theme: "crypt", party, foes: [...foes.slice(0, 2), { name: "Ghoul", currentHp: 0, status: "defeated" }, { name: "Ghast", zone: "far" }] });
ok("the same map is kept", JSON.stringify(g1.terrain) === JSON.stringify(g0.terrain));
check("the fallen are out", tokenById(g1, foeTokenId("Ghoul"))?.out, true);
ok("reinforcements arrive on the far side", (tokenById(g1, foeTokenId("Ghast"))?.x ?? 0) >= g1.w - 4);
check("syncing doesn't change the old map", tokenById(g0, foeTokenId("Ghoul"))?.out, undefined);
check("foeIsUp", [foeIsUp({ name: "a", currentHp: 3 }), foeIsUp({ name: "b", currentHp: 0 }), foeIsUp({ name: "c", status: "fled" })], [true, false, false]);
check("crypt indoors, clearing outdoors", [themeFor({ location: "The Sunken Crypt" }), themeFor({ location: "Old Forest Road" })], ["crypt", "wilds"]);

console.log("monsters on the map");
const tok = (id: string, name: string, side: "party" | "foe", x: number, y: number): Token => ({ id, name, side, x, y, speed: 30, movedFt: 0, reachFt: 5 });
const room = (tokens: Token[]): TacticalGrid => ({ v: 1, w: 16, h: 5, theme: "crypt", seed: 1, terrain: Array.from({ length: 5 }, () => "................"), tokens });
const enemy = (name: string): MonsterInput => {
  const m = statBlockFor({ name });
  return { id: 1, name, type: "enemy", currentHp: m?.hp ?? 20, maxHp: m?.hp ?? 20, armorClass: m?.ac ?? 12, attackBonus: 3, damageRoll: "1d6+1", status: "conscious" };
};
const pc = (name: string): Combatant => ({ id: 1, name, type: "player", currentHp: 30, maxHp: 30, armorClass: 14, attackBonus: 5, damageRoll: "1d8+3", status: "conscious", conditions: [] });
{
  const g = room([tok("pc:7", "Brannoc", "party", 1, 2), tok(foeTokenId("Skeleton"), "Skeleton", "foe", 14, 2)]);
  const r = processMonsterRound([enemy("Skeleton")], [pc("Brannoc")], { dice: always(15), spatial: monsterSpatial(g, partyIdsByName(g)) });
  check("too far: it only closes in", r.logs.length, 0);
  ok("the notes say so", r.notes.some((n) => /moves 30 ft west/.test(n)) && r.notes.some((n) => /closes in on Brannoc/.test(n)));
  check("30 ft nearer", tokenById(g, foeTokenId("Skeleton"))?.x, 8);
}
{
  const g = room([tok("pc:7", "Brannoc", "party", 1, 2), tok(foeTokenId("Skeleton"), "Skeleton", "foe", 6, 2)]);
  const r = processMonsterRound([enemy("Skeleton")], [pc("Brannoc")], { dice: always(15), spatial: monsterSpatial(g, partyIdsByName(g)) });
  ok("in range: it moves in and attacks", r.logs.length > 0 && /Shortsword/.test(r.logs[0].mechanicsBreakdown ?? ""));
  check("standing next to Brannoc", tokenById(g, foeTokenId("Skeleton"))?.x, 2);
}
{
  const g = room([tok("pc:7", "Brannoc", "party", 1, 2), tok(foeTokenId("Scout"), "Scout", "foe", 2, 2)]);
  const r = processMonsterRound([enemy("Scout")], [pc("Brannoc")], { dice: always(15), spatial: monsterSpatial(g, partyIdsByName(g)) });
  ok("an archer backs off before shooting", (tokenById(g, foeTokenId("Scout"))?.x ?? 0) > 2);
  ok("and shoots", /Longbow/.test(r.logs[0]?.mechanicsBreakdown ?? ""));
}
{
  // Mindless undead go for whoever is closest.
  const g = room([tok("pc:7", "Brannoc", "party", 1, 2), tok("npc:Ilsa", "Ilsa", "party", 9, 2), tok(foeTokenId("Zombie"), "Zombie", "foe", 11, 2)]);
  const r = processMonsterRound([enemy("Zombie")], [pc("Brannoc"), { ...pc("Ilsa"), type: "companion" }], { dice: always(15), leadName: "Brannoc", spatial: monsterSpatial(g, partyIdsByName(g)) });
  check("the zombie lurches at the nearer one", r.logs[0]?.target, "Ilsa");
}
{
  const r = processMonsterRound([enemy("Skeleton")], [pc("Brannoc")], { dice: always(15) });
  ok("without a map nothing changes", r.logs.length > 0);
}

console.log("opportunity attacks and rounds");
{
  const block = statBlockFor({ name: "Skeleton" })!;
  const hit = opportunityStrike({ name: "Skeleton", attack: block.attacks[0] }, { name: "Brannoc", armorClass: 14 }, always(10).d);
  ok("a hit with the math shown", hit.hit && /d20 \(10\) \+ 4 = 14 vs AC 14: hit/.test(hit.line) && hit.damage > 0);
  const miss = opportunityStrike({ name: "Skeleton", attack: block.attacks[0] }, { name: "Brannoc", armorClass: 18 }, always(10).d);
  check("a miss", [miss.hit, miss.damage], [false, 0]);
  const plain = opportunityStrike({ name: "Thing", attackBonus: 2, damageRoll: "1d4+1" }, { name: "B", armorClass: 5 }, always(3).d);
  check("no stat block: its listed attack", plain.damage, 4);
  const g = room([{ ...tok("pc:7", "Brannoc", "party", 1, 2), movedFt: 25, dashed: true, reactionUsed: true }]);
  newRound(g);
  check("a new round resets movement and reactions", [g.tokens[0].movedFt, g.tokens[0].dashed, g.tokens[0].reactionUsed], [0, false, false]);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
