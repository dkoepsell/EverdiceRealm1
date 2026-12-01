/**
 * Starting skill proficiencies (PHB chapters 2-4). A new character is
 * proficient in the skills its background grants, any its race grants, and a
 * number chosen from its class's skill list. Before this, no creation path
 * (the full creator, the templates, quick-build) assigned any, so every
 * player character rolled checks with no proficiency bonus.
 *
 * Picks are deterministic: background, then race, then class skills in order
 * of the character's best ability score (ties broken by the class list's own
 * order, which puts the most useful skills first). The same character always
 * gets the same skills, so the backfill script and new characters agree.
 *
 * Skills are stored as the lowercase keys the check code uses
 * ("sleight_of_hand", "thieves_tools"), like the pregens.
 */
import { SKILL_ABILITY_MAP } from "./skills";
import { getAbilityModifier } from "./xp";

export interface ClassSkills {
  /** How many the class chooses. */
  choose: number;
  /** The class's list, most useful first. */
  from: string[];
  /** Tool proficiencies that checks treat like skills (Rogue: thieves' tools). */
  tools?: string[];
}

const ALL_SKILLS = [
  "perception", "persuasion", "insight", "stealth", "athletics", "deception", "investigation", "acrobatics",
  "arcana", "history", "intimidation", "survival", "medicine", "performance", "nature", "religion",
  "sleight_of_hand", "animal_handling",
];

/** PHB class skill lists (ordered by how often they come up at the table). */
export const CLASS_SKILLS: Record<string, ClassSkills> = {
  barbarian: { choose: 2, from: ["athletics", "perception", "intimidation", "survival", "nature", "animal_handling"] },
  bard: { choose: 3, from: ["persuasion", "performance", "deception", "insight", ...ALL_SKILLS] },
  cleric: { choose: 2, from: ["insight", "medicine", "persuasion", "religion", "history"] },
  druid: { choose: 2, from: ["perception", "nature", "survival", "insight", "medicine", "animal_handling", "arcana", "religion"] },
  fighter: { choose: 2, from: ["athletics", "perception", "intimidation", "survival", "insight", "acrobatics", "history", "animal_handling"] },
  monk: { choose: 2, from: ["acrobatics", "stealth", "insight", "athletics", "religion", "history"] },
  paladin: { choose: 2, from: ["athletics", "persuasion", "insight", "intimidation", "medicine", "religion"] },
  ranger: { choose: 3, from: ["perception", "stealth", "survival", "nature", "investigation", "athletics", "insight", "animal_handling"] },
  rogue: { choose: 4, from: ["stealth", "perception", "deception", "sleight_of_hand", "acrobatics", "investigation", "insight", "persuasion", "athletics", "intimidation", "performance"], tools: ["thieves_tools"] },
  sorcerer: { choose: 2, from: ["persuasion", "arcana", "deception", "insight", "intimidation", "religion"] },
  warlock: { choose: 2, from: ["deception", "arcana", "intimidation", "investigation", "history", "nature", "religion"] },
  wizard: { choose: 2, from: ["arcana", "investigation", "history", "insight", "medicine", "religion"] },
};

/** PHB backgrounds: two skills each. */
export const BACKGROUND_SKILLS: Record<string, string[]> = {
  acolyte: ["insight", "religion"],
  charlatan: ["deception", "sleight_of_hand"],
  criminal: ["deception", "stealth"],
  entertainer: ["acrobatics", "performance"],
  "folk hero": ["animal_handling", "survival"],
  "guild artisan": ["insight", "persuasion"],
  hermit: ["medicine", "religion"],
  noble: ["history", "persuasion"],
  outlander: ["athletics", "survival"],
  sage: ["arcana", "history"],
  sailor: ["athletics", "perception"],
  soldier: ["athletics", "intimidation"],
  urchin: ["sleight_of_hand", "stealth"],
};

/** Races that come with a skill (PHB): Elves' Keen Senses, Half-Orcs' Menacing. */
const RACE_SKILLS: Array<[RegExp, string]> = [
  [/\belf\b|\belven\b|drow/i, "perception"],
  [/half-?orc/i, "intimidation"],
];

/** Half-elves pick two skills of their choice (Skill Versatility). */
const isHalfElf = (race?: string | null) => /half-?elf/i.test(race ?? "");

type Scores = Partial<Record<"strength" | "dexterity" | "constitution" | "intelligence" | "wisdom" | "charisma", number>>;

const modFor = (skill: string, scores: Scores) => getAbilityModifier(Number((scores as any)[SKILL_ABILITY_MAP[skill] ?? "strength"]) || 10);

/** Best-first: highest ability modifier, then the list's own order. */
function rank(list: string[], scores: Scores): string[] {
  return Array.from(new Set(list))
    .map((s, i) => ({ s, i, m: modFor(s, scores) }))
    .sort((a, b) => b.m - a.m || a.i - b.i)
    .map((x) => x.s);
}

/**
 * The starting skill proficiencies for a character. An unknown background
 * (quick-build's "Adventurer", a homebrew one) grants two skills picked from
 * the class list the same way, standing in for "choose a background".
 */
export function defaultSkillProficiencies(c: { class?: string | null; background?: string | null; race?: string | null } & Scores): string[] {
  const out: string[] = [];
  const add = (s: string) => { if (!out.includes(s)) out.push(s); };
  const cls = CLASS_SKILLS[(c.class ?? "").toLowerCase().trim()];
  const bg = BACKGROUND_SKILLS[(c.background ?? "").toLowerCase().trim()];
  const classList = cls?.from ?? ["perception", "athletics", "insight", "persuasion"];

  if (bg) bg.forEach(add);
  for (const [re, skill] of RACE_SKILLS) if (re.test(c.race ?? "") && !isHalfElf(c.race)) add(skill);

  const pick = (from: string[], n: number) => {
    let got = 0;
    for (const s of rank(from, c)) {
      if (got >= n) break;
      if (out.includes(s)) continue;
      add(s);
      got++;
    }
  };
  // Class picks, then a stand-in background, then half-elf versatility (any skills).
  pick(classList, cls?.choose ?? 2);
  if (!bg) pick([...classList, ...ALL_SKILLS], 2);
  if (isHalfElf(c.race)) pick(ALL_SKILLS, 2);
  for (const t of cls?.tools ?? []) add(t);
  return out;
}

/** Ability priority per class for a quick-built character (PHB "Quick Build"). */
export const CLASS_ABILITY_PRIORITY: Record<string, Array<keyof Scores>> = {
  barbarian: ["strength", "constitution", "dexterity", "wisdom", "charisma", "intelligence"],
  bard: ["charisma", "dexterity", "constitution", "wisdom", "intelligence", "strength"],
  cleric: ["wisdom", "constitution", "strength", "charisma", "dexterity", "intelligence"],
  druid: ["wisdom", "constitution", "dexterity", "intelligence", "charisma", "strength"],
  fighter: ["strength", "constitution", "dexterity", "wisdom", "charisma", "intelligence"],
  monk: ["dexterity", "wisdom", "constitution", "strength", "intelligence", "charisma"],
  paladin: ["strength", "charisma", "constitution", "wisdom", "dexterity", "intelligence"],
  ranger: ["dexterity", "wisdom", "constitution", "strength", "intelligence", "charisma"],
  rogue: ["dexterity", "charisma", "constitution", "wisdom", "intelligence", "strength"],
  sorcerer: ["charisma", "constitution", "dexterity", "wisdom", "intelligence", "strength"],
  warlock: ["charisma", "constitution", "dexterity", "wisdom", "intelligence", "strength"],
  wizard: ["intelligence", "constitution", "dexterity", "wisdom", "charisma", "strength"],
};

/** Put the best rolls where the class needs them. */
export function assignRolledScores(className: string, rolls: number[]): Required<Scores> {
  const order = CLASS_ABILITY_PRIORITY[className.toLowerCase()] ?? ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
  const sorted = [...rolls].sort((a, b) => b - a);
  const out = {} as Required<Scores>;
  order.forEach((a, i) => { out[a] = sorted[i] ?? 10; });
  return out;
}

/** True when a stored skills list grants nothing (null, empty, or blanks). */
export function hasNoSkills(skills: unknown): boolean {
  return !Array.isArray(skills) || skills.filter((s) => typeof s === "string" && s.trim()).length === 0;
}
