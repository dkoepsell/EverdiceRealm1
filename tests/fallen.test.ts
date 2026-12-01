/**
 * Searching the fallen (shared/rules/fallen.ts).
 *
 * Run with: npx tsx tests/fallen.test.ts
 */
import { carriedWeapons, likelyArmor, searchTheFallen, updateFallen } from "../shared/rules/fallen";
import { MONSTERS } from "../shared/rules/monsters";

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
const fixed = (v: number) => () => v;

console.log("what they carried");
check("a bandit's scimitar", carriedWeapons(MONSTERS.bandit.attacks), ["Scimitar"]);
check("the captain's scimitar and dagger, once each", carriedWeapons(MONSTERS.bandit_captain.attacks), ["Scimitar", "Dagger"]);
check("bandit armor (AC 12, Dex +1): leather", likelyArmor(12, 1, "humanoid"), "Leather Armor");
check("captain armor (AC 15, Dex +3): studded leather", likelyArmor(15, 3, "humanoid"), "Studded Leather Armor");
check("beasts wear nothing", likelyArmor(13, 2, "beast"), null);
check("wolves carry nothing", carriedWeapons(MONSTERS.wolf?.attacks ?? [{ name: "Bite", bonus: 4, damage: "2d4+2", damageType: "piercing" }]), []);

console.log("searching");
{
  const foes = [{ name: "Bandit A", srdKey: "bandit", cr: 0.125 }, { name: "Bandit Captain", srdKey: "bandit_captain", cr: 2 }];
  const quick = searchTheFallen(foes, false, fixed(0.5));
  check("a quick look: the gear, no coin", [quick.items, quick.gold], [["Scimitar", "Leather Armor", "Scimitar", "Dagger", "Studded Leather Armor"], 0]);
  const thorough = searchTheFallen(foes, true, fixed(0.1));
  ok("a good search: coin purses too", thorough.gold > 0);
  ok("the captain carries more than the bandit", thorough.finds[1].gold > thorough.finds[0].gold);
  ok("and maybe a trinket", thorough.items.length > quick.items.length);
  check("the summary names who had what", quick.summary.startsWith("Bandit A: Scimitar, Leather Armor; Bandit Captain:"), true);
  check("found by name when the key is missing", searchTheFallen([{ name: "Bandit B" }], false).items, ["Scimitar", "Leather Armor"]);
  check("nothing on a wolf", searchTheFallen([{ name: "Wolf", srdKey: "wolf" }], true, fixed(0.1)).summary, "Nothing of use.");
}

console.log("keeping the list");
{
  const a = updateFallen(null, { newFight: false, fallen: [{ name: "Bandit A", srdKey: "bandit" }] });
  check("the first one down", a?.foes.map((f) => f.name), ["Bandit A"]);
  const b = updateFallen(a, { newFight: false, fallen: [{ name: "Bandit A" }, { name: "Bandit B", status: "surrendered" }] });
  check("more fall, no repeats", b?.foes.map((f) => f.name), ["Bandit A", "Bandit B"]);
  check("kept while nothing new happens", updateFallen(b, { newFight: false, fallen: [] })?.foes.length, 2);
  check("a new fight starts a new list", updateFallen(b, { newFight: true, fallen: [] }), null);
  check("once searched, it's gone", updateFallen({ ...b!, searched: true }, { newFight: false, fallen: [] }), null);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
