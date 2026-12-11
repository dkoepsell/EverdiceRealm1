/**
 * The 2-minute guest demo's dice (shared/rules/demoRolls.ts): every roll is
 * d20 + ability modifier (+ proficiency) vs a DC, or an attack vs AC, per SRD 5.1.
 *
 * Run with: npx tsx tests/demoRolls.test.ts
 */
import { planDemoRoll, resolveDemoRoll, type DemoHeroStats } from "../shared/rules/demoRolls";

let failures = 0;
let checks = 0;
function check(name: string, actual: unknown, expected: unknown) {
  checks++;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.error(`  ✗ ${name}\n      expected ${e}\n      actual   ${a}`); }
  else console.log(`  ✓ ${name}`);
}

const fighter: DemoHeroStats = {
  level: 1, class: "Fighter",
  strength: 16, dexterity: 14, constitution: 15, intelligence: 9, wisdom: 13, charisma: 11,
  skills: ["athletics", "intimidation"],
};
const rogue: DemoHeroStats = {
  level: 1, class: "Rogue",
  strength: 8, dexterity: 17, constitution: 12, intelligence: 14, wisdom: 10, charisma: 14,
  skills: ["stealth", "sleight_of_hand", "deception", "insight"],
  features: [{ id: "expertise", choices: ["stealth", "thieves_tools"] }],
};

console.log("Skills use the SRD ability");
const insight = planDemoRoll(rogue, { kind: "check", skill: "insight", dc: 12 });
check("Insight is a Wisdom check", insight.label, "Wisdom (Insight) check");
check("Insight adds Wis + proficiency", insight.parts, [{ label: "Wis", value: 0 }, { label: "proficiency", value: 2 }]);
const deception = planDemoRoll(rogue, { kind: "check", skill: "deception", dc: 13 });
check("Deception is a Charisma check", deception.label, "Charisma (Deception) check");
check("Deception modifier is Cha +2 and proficiency +2", deception.modifier, 4);
const intimidation = planDemoRoll(fighter, { kind: "check", skill: "intimidation", dc: 12 });
check("Intimidation is a Charisma check", intimidation.label, "Charisma (Intimidation) check");
check("Intimidation modifier is Cha +0 and proficiency +2", intimidation.modifier, 2);
check("formula reads like the table", intimidation.formula, "d20 + Cha (+0) + proficiency (+2) vs DC 12");

console.log("No proficiency without the skill");
const arcana = planDemoRoll(fighter, { kind: "check", skill: "arcana", dc: 13 });
check("untrained Arcana adds only Int", arcana.parts, [{ label: "Int", value: -1 }]);

console.log("Expertise doubles proficiency");
const stealth = planDemoRoll(rogue, { kind: "check", skill: "stealth", dc: 15 });
check("Stealth with Expertise", stealth.modifier, 3 + 4);

console.log("Attacks roll against AC");
const attack = planDemoRoll(fighter, { kind: "attack", weapon: "Longsword", ability: "strength", target: "the knight", ac: 14 });
check("attack label", attack.label, "Longsword attack");
check("attack target is AC", [attack.targetLabel, attack.target], ["AC", 14]);
check("attack modifier is Str +3 and proficiency +2", attack.modifier, 5);
check("9 + 5 = 14 hits AC 14", resolveDemoRoll(attack, 9).success, true);
check("8 + 5 = 13 misses AC 14", resolveDemoRoll(attack, 8).success, false);
check("natural 20 is a critical hit", resolveDemoRoll(attack, 20).natural, "critical_hit");
check("natural 1 always misses", resolveDemoRoll({ ...attack, target: 2 }, 1), { d20: 1, total: 6, success: false, natural: "automatic_miss" });

console.log("Checks have no automatic success or failure");
check("a natural 1 check can still succeed on its total", resolveDemoRoll({ ...insight, target: 3 }, 1), { d20: 1, total: 3, success: true, natural: null });
check("a natural 20 check can still fail on its total", resolveDemoRoll({ ...insight, target: 25 }, 20).success, false);
check("failure on total below DC", resolveDemoRoll(insight, 9), { d20: 9, total: 11, success: false, natural: null });

console.log(`\n${checks - failures}/${checks} passed`);
if (failures) process.exit(1);
