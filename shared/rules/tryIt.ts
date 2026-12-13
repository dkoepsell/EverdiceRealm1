/**
 * The math behind the "try it" widgets on the public rules pages
 * (shared/rules/rulePages.ts, client/src/components/rules/RuleTryIt.tsx).
 * Pure functions, SRD 5.1 numbers; dice come in as already-rolled values so
 * tests can pin them.
 */

export type TryItKind =
  | "check"
  | "passive"
  | "attack"
  | "dice"
  | "proficiency"
  | "sneakAttack"
  | "cantrip"
  | "concentration"
  | "spellDc"
  | "upcast"
  | "prepared"
  | "deathSaves"
  | "exhaustion"
  | "movement";

export type RollMode = "normal" | "advantage" | "disadvantage";

/** Two d20s for advantage/disadvantage; one for normal (the second is ignored). */
export function keptD20(rolls: [number, number] | number[], mode: RollMode): number {
  if (mode === "advantage") return Math.max(rolls[0], rolls[1]);
  if (mode === "disadvantage") return Math.min(rolls[0], rolls[1]);
  return rolls[0];
}

export interface CheckResult {
  kept: number;
  total: number;
  success: boolean;
}

/** An ability check or saving throw: d20 + modifier (+ proficiency), meet or beat the DC. */
export function resolveCheck(rolls: number[], mode: RollMode, mod: number, prof: number, dc: number): CheckResult {
  const kept = keptD20(rolls, mode);
  const total = kept + mod + prof;
  return { kept, total, success: total >= dc };
}

/** Passive score: 10 + modifiers, +5 with advantage, -5 with disadvantage. */
export function passiveScore(mod: number, prof: number, mode: RollMode = "normal"): number {
  return 10 + mod + prof + (mode === "advantage" ? 5 : mode === "disadvantage" ? -5 : 0);
}

export interface AttackResult {
  kept: number;
  total: number;
  effectiveAc: number;
  hit: boolean;
  critical: boolean;
}

/**
 * An attack roll against AC. Cover adds to AC (+2 half, +5 three-quarters).
 * A natural 20 always hits and is a critical; a natural 1 always misses.
 */
export function resolveAttack(rolls: number[], mode: RollMode, bonus: number, ac: number, cover: number): AttackResult {
  const kept = keptD20(rolls, mode);
  const total = kept + bonus;
  const effectiveAc = ac + cover;
  const critical = kept === 20;
  const hit = critical || (kept !== 1 && total >= effectiveAc);
  return { kept, total, effectiveAc, hit, critical };
}

/** Proficiency bonus by character level: +2 at 1-4, rising by 1 every four levels to +6. */
export function proficiencyBonus(level: number): number {
  const l = Math.min(20, Math.max(1, Math.floor(level)));
  return 2 + Math.floor((l - 1) / 4);
}

/** Sneak Attack dice by Rogue level: 1d6 at 1st, +1d6 at every odd level. */
export function sneakAttackDice(level: number): number {
  const l = Math.min(20, Math.max(1, Math.floor(level)));
  return Math.ceil(l / 2);
}

/** Damage dice of a scaling cantrip (Fire Bolt and friends) by character level. */
export function cantripDice(level: number): number {
  const l = Math.min(20, Math.max(1, Math.floor(level)));
  return l >= 17 ? 4 : l >= 11 ? 3 : l >= 5 ? 2 : 1;
}

/** Concentration save DC: 10 or half the damage taken (rounded down), whichever is higher. */
export function concentrationDc(damage: number): number {
  return Math.max(10, Math.floor(Math.max(0, damage) / 2));
}

export function spellSaveDc(prof: number, mod: number): number {
  return 8 + prof + mod;
}

export function spellAttackBonus(prof: number, mod: number): number {
  return prof + mod;
}

/** Magic Missile darts: three with a 1st-level slot, one more for each slot level above 1st. */
export function magicMissileDarts(slot: number): number {
  const s = Math.min(9, Math.max(1, Math.floor(slot)));
  return 3 + (s - 1);
}

export type PreparingClass = "cleric" | "druid" | "wizard" | "paladin";

/** Spells prepared after a long rest: modifier + level (half level for Paladins), minimum 1. */
export function preparedSpellCount(cls: PreparingClass, level: number, mod: number): number {
  const l = Math.min(20, Math.max(1, Math.floor(level)));
  const levelPart = cls === "paladin" ? Math.floor(l / 2) : l;
  return Math.max(1, mod + levelPart);
}

export interface DeathSaveState {
  successes: number;
  failures: number;
  outcome: "dying" | "stable" | "dead" | "conscious";
}

export const DYING: DeathSaveState = { successes: 0, failures: 0, outcome: "dying" };

/**
 * One death saving throw (DC 10, no modifiers). Natural 20: regain 1 hit point.
 * Natural 1: two failures. Three successes: stable. Three failures: dead.
 */
export function deathSave(state: DeathSaveState, roll: number): DeathSaveState {
  if (state.outcome !== "dying") return state;
  if (roll === 20) return { successes: 0, failures: 0, outcome: "conscious" };
  if (roll === 1) {
    const failures = Math.min(3, state.failures + 2);
    return { ...state, failures, outcome: failures >= 3 ? "dead" : "dying" };
  }
  if (roll >= 10) {
    const successes = state.successes + 1;
    return { ...state, successes, outcome: successes >= 3 ? "stable" : "dying" };
  }
  const failures = state.failures + 1;
  return { ...state, failures, outcome: failures >= 3 ? "dead" : "dying" };
}

/** SRD 5.1 exhaustion levels; each level includes the ones before it. */
export const EXHAUSTION_LEVELS: string[] = [
  "Disadvantage on ability checks",
  "Speed halved",
  "Disadvantage on attack rolls and saving throws",
  "Hit point maximum halved",
  "Speed reduced to 0",
  "Death",
];

export function exhaustionEffects(level: number): string[] {
  const l = Math.min(6, Math.max(0, Math.floor(level)));
  return EXHAUSTION_LEVELS.slice(0, l);
}

/** Squares you can move: clear squares cost 5 feet, difficult ones 10. */
export function squaresReachable(speed: number, difficultSquares: number): { difficult: number; clear: number; total: number } {
  const feet = Math.max(0, Math.floor(speed / 5) * 5);
  const difficult = Math.min(Math.max(0, Math.floor(difficultSquares)), Math.floor(feet / 10));
  const clear = Math.floor((feet - difficult * 10) / 5);
  return { difficult, clear, total: difficult + clear };
}

export function rollDie(sides: number, random: () => number = Math.random): number {
  return 1 + Math.floor(random() * sides);
}

export function rollDice(count: number, sides: number, random: () => number = Math.random): number[] {
  return Array.from({ length: Math.max(0, Math.floor(count)) }, () => rollDie(sides, random));
}
