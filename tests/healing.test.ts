/**
 * Healing made easy to reach: potions on hand, wound states, options, the
 * story intent for drinking, and drinking as an action in Wander/Delve fights.
 * Run: npx tsx tests/healing.test.ts
 */
import { potionKind, potionsOnHand, woundState, averageOf, rollHeal, parsePotionIntent, healingOptions, HEALING_POTIONS } from "../shared/rules/healing";
import { startSkirmish, playerTurn, type SkirmishCharacter } from "../server/play/skirmish/engine";
import { MONSTERS } from "../shared/rules/monsters";
import { buildFeatureState } from "../shared/rules/leveling";
import { getClassDef } from "../shared/rules/classProgression";
import { RULE_EXPLAINERS } from "../shared/rules/ruleExplainers";

let pass = 0, fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
}
const seq = (values: number[]) => { let i = 0; return { d: (_n: number) => values[i++ % values.length] }; };

console.log("potions");
check("game's name means the SRD potion", potionKind("Healing Potion")?.name, "Potion of Healing");
check("greater", potionKind("Greater Healing Potion")?.dice, "4d4");
check("supreme", potionKind("Potion of Supreme Healing")?.bonus, 20);
check("antitoxin isn't healing", potionKind("Antitoxin"), null);
check("a potion of fire breath isn't healing", potionKind("Potion of Fire Breath"), null);
const bag = [
  { name: "Greater Healing Potion", quantity: 1, healDice: "4d4", healBonus: 4 },
  { name: "Scroll of Revivify", quantity: 2 },
  { name: "Healing Potion", quantity: 3, healDice: "2d4", healBonus: 2 },
  { name: "Potion of Healing", quantity: 0 },
];
const held = potionsOnHand(bag);
check("finds two kinds, smallest first, skips empty", held.map((p) => [p.itemName, p.quantity]), [["Healing Potion", 3], ["Greater Healing Potion", 1]]);
check("loot without dice still counts", potionsOnHand([{ name: "Potion of Healing", quantity: 1 }])[0]?.dice, "2d4");

console.log("wounds");
check("full", woundState(12, 12), "healthy");
check("scratched", woundState(9, 12), "hurt");
check("half is bloodied", woundState(6, 12), "bloodied");
check("a quarter is critical", woundState(3, 12), "critical");
check("0 is down", woundState(0, 12), "down");
check("2d4+2 averages 7", averageOf("2d4", 2), 7);
check("roll 2d4+2", rollHeal("2d4", 2, () => 3), { rolls: [3, 3], total: 8 });

console.log("story intent");
check("drink my healing potion", parsePotionIntent("I drink my healing potion"), { kind: "any" });
check("quaff a potion", parsePotionIntent("Quaff a potion and keep fighting"), { kind: "any" });
check("asks for greater", parsePotionIntent("I gulp down the potion of greater healing"), { kind: "Potion of Greater Healing" });
check("giving it away isn't drinking", parsePotionIntent("I pour my healing potion into Bram's mouth"), null);
check("buying isn't drinking", parsePotionIntent("I buy three healing potions"), null);
check("a potion of fire breath isn't healing", parsePotionIntent("I drink the potion of fire breath"), null);
check("drinking ale isn't a potion", parsePotionIntent("I drink an ale at the bar"), null);

console.log("options");
const opts = healingOptions({ hp: 4, maxHp: 12, inCombat: true, potions: held, secondWindUses: 1, fighterLevel: 1, healingSpells: [{ name: "Cure Wounds", ready: true, dice: "1d8" }] });
check("combat: potion, second wind, spell, dodge, disengage", opts.map((o) => o.id), ["potion", "second_wind", "spell", "dodge", "disengage"]);
check("potion costs the action in combat", opts[0].cost, "your action");
const calm = healingOptions({ hp: 4, maxHp: 12, inCombat: false, potions: [], hitDiceRemaining: 1, hitDie: 10, conMod: 2, gold: 15 });
check("no potions out of combat: short rest, buy one", calm.map((o) => o.id), ["short_rest", "buy_potion"]);
check("nothing to do at full health", healingOptions({ hp: 12, maxHp: 12, inCombat: true, potions: held }).length, 0);
check("explainers exist", !!RULE_EXPLAINERS.healing_potion && !!RULE_EXPLAINERS.bloodied, true);

console.log("drinking in a Wander fight");
const fighter: SkirmishCharacter = { name: "Bram", class: "Fighter", level: 3, race: "Human", hitPoints: 6, maxHitPoints: 28, armorClass: 16, strength: 16, dexterity: 12, constitution: 14, intelligence: 10, wisdom: 12, charisma: 8, skills: [], equippedWeapon: "Longsword" } as any;
const features = buildFeatureState(getClassDef("fighter")!, 3, null, { strength: 16, dexterity: 12, constitution: 14, intelligence: 10, wisdom: 12, charisma: 8 } as any);
let s = startSkirmish({ mode: "wander", ref: { source: "t" }, character: fighter, monsters: [MONSTERS.goblin], encounterNote: "t", rating: "easy", dice: seq([1, 20]) });
s = { ...s, pc: { ...s.pc, hp: 6 } };
const potion = { itemName: "Healing Potion", name: "Potion of Healing", dice: "2d4", bonus: 2 };
let r = playerTurn(s, fighter, { action: "potion" as any }, { features, slotFree: () => false, potion, dice: seq([3, 4, 1, 1]) });
check("no error", r.error ?? null, null);
check("the potion is used up", r.effects.potionUsed, "Healing Potion");
check("healed 3+4+2 = 9 before the goblin acts", r.state.log.find((l) => l.who === "pc")?.detail?.some((d) => /= 9 HP \(6 → 15\)/.test(d)), true);
r = playerTurn(s, fighter, { action: "potion" as any, bonus: "second_wind" as any }, { features, slotFree: () => false, potion, dice: seq([5, 2, 2, 1, 1]) });
check("Second Wind as the bonus action too", r.effects.featureUses.second_wind, 1);
r = playerTurn(s, fighter, { action: "potion" as any }, { features, slotFree: () => false, potion: null, dice: seq([5]) });
check("no potions: a clear refusal", /no healing potions/i.test(r.error ?? ""), true);

console.log(`\n${pass}/${pass + fail} checks passed`);
process.exit(fail ? 1 : 0);
