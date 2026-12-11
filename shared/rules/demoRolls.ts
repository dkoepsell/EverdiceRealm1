/**
 * Dice rules for the 2-minute guest demo (client/src/components/GuestQuickPlay.tsx).
 *
 * The demo is most visitors' first look at how a 5e roll works, so it must
 * teach the real thing (SRD 5.1): an ability check is d20 + ability modifier
 * (+ proficiency bonus if proficient in the skill) against a DC; an attack
 * roll is d20 + the weapon's ability modifier + proficiency bonus against the
 * target's Armor Class. A natural 20 on an attack is a critical hit and always
 * hits; a natural 1 always misses. Ability checks have no automatic success or
 * failure: only the total counts.
 *
 * Checks go through the same checkModifier() the real game uses, so the demo
 * and the campaign can never disagree about which ability a skill uses.
 */
import { ABILITY_NAMES, type AbilityName } from "./abilities";
import { checkModifier, type CheckCharacter } from "./checks";
import { getAbilityModifier, getProficiencyBonus } from "./xp";

export const ABILITY_SHORT: Record<AbilityName, string> = {
  strength: "Str",
  dexterity: "Dex",
  constitution: "Con",
  intelligence: "Int",
  wisdom: "Wis",
  charisma: "Cha",
};

/** A level 1 demo hero, in the shape checkModifier() reads. */
export interface DemoHeroStats extends CheckCharacter {
  level: number;
  class: string;
  skills: string[];
}

export type DemoRoll =
  | {
      kind: "check";
      /** A 5e skill key ("deception", "insight") or a raw ability ("strength"). */
      skill: string;
      dc: number;
    }
  | {
      kind: "attack";
      weapon: string;
      /** Strength for most melee weapons, Dexterity for finesse or ranged. */
      ability: "strength" | "dexterity";
      target: string;
      ac: number;
    };

export interface DemoRollPart {
  label: string;
  value: number;
}

export interface DemoRollPlan {
  kind: DemoRoll["kind"];
  /** "Charisma (Deception) check" or "Longsword attack". */
  label: string;
  /** "DC" for a check, "AC" for an attack. */
  targetLabel: "DC" | "AC";
  target: number;
  /** What is added to the d20, in order. */
  parts: DemoRollPart[];
  modifier: number;
  /** "d20 + Cha (+2) + proficiency (+2) vs DC 13" */
  formula: string;
}

export interface DemoRollResult {
  d20: number;
  total: number;
  success: boolean;
  /** Only attacks have these: a natural 20 is a critical hit, a natural 1 always misses. */
  natural: "critical_hit" | "automatic_miss" | null;
}

export function signed(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

export function planDemoRoll(hero: DemoHeroStats, roll: DemoRoll): DemoRollPlan {
  const parts: DemoRollPart[] = [];
  let label: string;
  let target: number;
  let targetLabel: "DC" | "AC";

  if (roll.kind === "check") {
    const m = checkModifier(hero, roll.skill);
    parts.push({ label: ABILITY_SHORT[m.ability], value: m.abilityMod });
    if (m.proficiency) parts.push({ label: m.expertise ? "proficiency x2 (Expertise)" : "proficiency", value: m.proficiency });
    label = m.label.endsWith(" check") ? m.label : `${m.label} check`;
    target = roll.dc;
    targetLabel = "DC";
  } else {
    // SRD: you add your proficiency bonus to attacks with weapons you are proficient with.
    // Every demo hero is proficient with the weapon its scene hands it.
    parts.push({ label: ABILITY_SHORT[roll.ability], value: getAbilityModifier(hero[roll.ability]) });
    parts.push({ label: "proficiency", value: getProficiencyBonus(hero.level) });
    label = `${roll.weapon} attack`;
    target = roll.ac;
    targetLabel = "AC";
  }

  const modifier = parts.reduce((s, p) => s + p.value, 0);
  const formula = `d20 ${parts.map((p) => `+ ${p.label} (${signed(p.value)})`).join(" ")} vs ${targetLabel} ${target}`;
  return { kind: roll.kind, label, targetLabel, target, parts, modifier, formula };
}

export function resolveDemoRoll(plan: DemoRollPlan, d20: number): DemoRollResult {
  const total = d20 + plan.modifier;
  if (plan.kind === "attack") {
    if (d20 === 20) return { d20, total, success: true, natural: "critical_hit" };
    if (d20 === 1) return { d20, total, success: false, natural: "automatic_miss" };
  }
  return { d20, total, success: total >= plan.target, natural: null };
}

/** The six scores with their modifiers, for the hero sheet. */
export function abilityRows(hero: DemoHeroStats): { ability: AbilityName; short: string; score: number; mod: number }[] {
  return ABILITY_NAMES.map((a) => ({ ability: a, short: ABILITY_SHORT[a], score: hero[a], mod: getAbilityModifier(hero[a]) }));
}
