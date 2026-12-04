/**
 * Starting skill proficiencies and quick-build stats (shared/rules/proficiencies.ts),
 * and the checks they feed (shared/rules/checks.ts).
 *
 * Run with: npx tsx tests/proficiencies.test.ts
 */
import { BACKGROUND_SKILLS, CLASS_SKILLS, assignRolledScores, defaultSkillProficiencies, hasNoSkills } from "../shared/rules/proficiencies";
import { checkModifier, normalizeSkill } from "../shared/rules/checks";
import { getSkillModifier } from "../shared/rules/skills";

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
const avg = { strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 };

console.log("who gets what");
{
  const bard = defaultSkillProficiencies({ ...avg, charisma: 16, dexterity: 14, class: "Bard", background: "Entertainer", race: "Human" });
  check("Bard: background two, then three class picks by best ability", bard, ["acrobatics", "performance", "persuasion", "deception", "intimidation"]);
  const rogue = defaultSkillProficiencies({ ...avg, dexterity: 16, class: "Rogue", background: "Criminal", race: "Halfling" });
  check("Rogue: four picks, no repeats, plus thieves' tools", rogue, ["deception", "stealth", "sleight_of_hand", "acrobatics", "perception", "investigation", "thieves_tools"]);
  const elf = defaultSkillProficiencies({ ...avg, intelligence: 16, class: "Wizard", background: "Sage", race: "High Elf" });
  check("Elf Wizard Sage: Keen Senses + Sage + two Intelligence Wizard skills", elf, ["arcana", "history", "perception", "investigation", "religion"]);
  const orc = defaultSkillProficiencies({ ...avg, strength: 16, class: "Fighter", background: "Soldier", race: "Half-Orc" });
  check("Half-Orc Fighter Soldier", orc, ["athletics", "intimidation", "perception", "survival"]);
  const he = defaultSkillProficiencies({ ...avg, class: "Cleric", background: "Acolyte", race: "Half-Elf" });
  check("Half-Elf: two of any on top", he.length, 6);
  const quick = defaultSkillProficiencies({ ...avg, strength: 15, wisdom: 13, class: "Fighter", background: "Adventurer", race: "Human" });
  check("unknown background: two more from the class list, Wisdom ones before Charisma", quick, ["athletics", "perception", "survival", "insight"]);
  check("no class, no background: still four sensible skills", defaultSkillProficiencies({ ...avg }).length, 4);
  ok("same character, same skills", JSON.stringify(defaultSkillProficiencies({ ...avg, class: "Ranger" })) === JSON.stringify(defaultSkillProficiencies({ ...avg, class: "Ranger" })));
  ok("every class has a list", ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "warlock", "wizard"].every((k) => CLASS_SKILLS[k]?.choose >= 2));
  ok("every background grants two", Object.values(BACKGROUND_SKILLS).every((s) => s.length === 2));
  check("empty lists count as none", [hasNoSkills(null), hasNoSkills([]), hasNoSkills([""]), hasNoSkills(["stealth"])], [true, true, true, false]);
}

console.log("checks now add proficiency");
{
  const justin = { ...avg, level: 1, charisma: 14, class: "Bard", background: "Folk Hero", race: "Human" };
  const before = checkModifier({ ...justin, skills: [] }, "persuasion");
  const after = checkModifier({ ...justin, skills: defaultSkillProficiencies(justin) }, "persuasion");
  check("before: +2 (Charisma only)", before.total, 2);
  check("after: +4 (Charisma + proficiency)", [after.total, after.proficient], [4, true]);
  const rogue = { ...avg, level: 1, dexterity: 16, class: "Rogue", background: "Criminal", race: "Human", features: [{ id: "expertise", choices: ["stealth", "thieves_tools"] }] };
  const exp = checkModifier({ ...rogue, skills: defaultSkillProficiencies(rogue) }, "stealth");
  check("Rogue Expertise doubles it again", [exp.total, exp.expertise], [7, true]);
  check("shared helper agrees", getSkillModifier({ ...justin, skills: defaultSkillProficiencies(justin) }, "persuasion").modifier, 4);
}

console.log("Constitution checks");
check("a Constitution check is a Constitution check", normalizeSkill("Constitution check"), "constitution");
check("uses Constitution, not Strength", checkModifier({ ...avg, strength: 6, constitution: 16 }, "constitution").total, 3);

console.log("quick-build stats");
{
  const rolls = [8, 15, 12, 17, 10, 13];
  const wiz = assignRolledScores("Wizard", rolls);
  check("Wizard: best roll in Intelligence, then Constitution", [wiz.intelligence, wiz.constitution, wiz.strength], [17, 15, 8]);
  const bard = assignRolledScores("Bard", rolls);
  check("Bard: best in Charisma, then Dexterity", [bard.charisma, bard.dexterity], [17, 15]);
  check("all six used", Object.values(assignRolledScores("Fighter", rolls)).sort((a, b) => a - b), [8, 10, 12, 13, 15, 17]);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

// Stored proficiencies count however they're spelled (sheets and the model write them many ways).
{
  const { checkModifier, storedSkillKey } = await import("../shared/rules/checks");
  const c = { level: 3, class: "Rogue", strength: 10, dexterity: 16, constitution: 12, intelligence: 12, wisdom: 12, charisma: 10 };
  for (const [entry, key] of [["Stealth", "stealth"], ["Stealth (Dex)", "stealth"], ["Perception +4", "perception"], ["DEX: Acrobatics", "acrobatics"], ["Insight (Wis)", "insight"], ["sleight_of_hand", "sleight_of_hand"]] as const) {
    if (storedSkillKey(entry) !== key) throw new Error(`storedSkillKey(${entry}) should be ${key}`);
    if (!checkModifier({ ...c, skills: [entry] } as any, key).proficient) throw new Error(`${entry} should count as proficient in ${key}`);
  }
  if (checkModifier({ ...c, skills: ["Stealth (Dex)"] } as any, "perception").proficient) throw new Error("no false proficiency");
  for (const junk of ["Dexterity", "", "Common", "Longswords"]) if (storedSkillKey(junk) !== null) throw new Error(`${junk} is not a skill`);
  console.log("decorated skill spellings: ok");
}
