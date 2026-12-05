/**
 * D&D 5e rules for NPC companions: how they level with the party, what they
 * attack with, how they go down (death saving throws, massive damage), how
 * they come back (healing, stabilizing) and how they rest (Hit Dice).
 *
 * Pure functions only — callers own the database writes. Companion state lives
 * per campaign on `campaign_npcs` (a stock companion can travel with several
 * parties at different levels, so nothing here writes the shared `npcs` row).
 */
import { getAbilityModifier, getProficiencyBonus } from "@shared/rules/xp";
import { hitDieFor } from "@shared/rules/leveling";
import { hitDiceAfterLongRest } from "@shared/rules/rests";

export type Roll = (sides: number) => number;
const d: Roll = (s) => 1 + Math.floor(Math.random() * s);

export type CompanionStatus = "conscious" | "unconscious" | "stabilized" | "dead";

export interface CompanionVitals {
  currentHp: number;
  maxHp: number;
  status: CompanionStatus;
  deathSaveSuccesses: number;
  deathSaveFailures: number;
}

export interface NpcLike {
  name?: string | null;
  level?: number | null;
  hitPoints?: number | null;
  maxHitPoints?: number | null;
  armorClass?: number | null;
  strength?: number | null;
  dexterity?: number | null;
  constitution?: number | null;
  intelligence?: number | null;
  wisdom?: number | null;
  charisma?: number | null;
}

export interface CampaignNpcLike {
  level?: number | null;
  currentHp?: number | null;
  maxHp?: number | null;
  armorClass?: number | null;
  attackBonus?: number | null;
  damageRoll?: string | null;
  status?: string | null;
  deathSaveSuccesses?: number | null;
  deathSaveFailures?: number | null;
  hitDiceRemaining?: number | null;
}

const STATUSES: CompanionStatus[] = ["conscious", "unconscious", "stabilized", "dead"];

export function vitalsOf(npc: NpcLike, cn: CampaignNpcLike): CompanionVitals {
  const maxHp = Math.max(1, cn.maxHp ?? npc.maxHitPoints ?? npc.hitPoints ?? 10);
  const currentHp = Math.max(0, Math.min(maxHp, cn.currentHp ?? npc.hitPoints ?? maxHp));
  const raw = (cn.status ?? "conscious") as CompanionStatus;
  let status: CompanionStatus = STATUSES.includes(raw) ? raw : "conscious";
  // Old rows could say "conscious" at 0 HP; at 0 HP a creature is dying.
  if (status === "conscious" && currentHp <= 0) status = "unconscious";
  return {
    currentHp,
    maxHp,
    status,
    deathSaveSuccesses: cn.deathSaveSuccesses ?? 0,
    deathSaveFailures: cn.deathSaveFailures ?? 0,
  };
}

const reset = (v: CompanionVitals): CompanionVitals => ({ ...v, deathSaveSuccesses: 0, deathSaveFailures: 0 });

// ---------------------------------------------------------------------------
// Going down and getting back up (PHB ch. 9, "Dropping to 0 Hit Points")
// ---------------------------------------------------------------------------

export interface DamageOutcome {
  vitals: CompanionVitals;
  /** What happened, for the turn log. Empty when the hit changed nothing notable. */
  note: string;
}

/**
 * Apply damage. Dropping to 0 knocks the companion unconscious and dying;
 * damage that leaves at least their hit point maximum over after reaching 0
 * kills outright. Damage while already at 0 is a failed death save (two on a
 * critical hit), and a stable creature that is hurt starts dying again.
 */
export function takeDamage(v: CompanionVitals, damage: number, opts: { critical?: boolean; name?: string } = {}): DamageOutcome {
  const who = opts.name ?? "The companion";
  if (v.status === "dead" || damage <= 0) return { vitals: v, note: "" };

  if (v.currentHp <= 0) {
    const failures = v.deathSaveFailures + (opts.critical ? 2 : 1);
    if (damage >= v.maxHp) {
      return { vitals: { ...v, status: "dead", deathSaveFailures: 3 }, note: `${who} takes ${damage} damage while down — massive damage. ${who} is dead.` };
    }
    if (failures >= 3) {
      return { vitals: { ...v, status: "dead", deathSaveFailures: 3 }, note: `${who} is struck while down: a third failed death save. ${who} is dead.` };
    }
    return {
      vitals: { ...v, status: "unconscious", deathSaveFailures: failures },
      note: `${who} is struck while down: ${opts.critical ? "two failed death saves" : "a failed death save"} (${failures}/3).`,
    };
  }

  const overflow = damage - v.currentHp;
  if (overflow < 0) return { vitals: { ...v, currentHp: v.currentHp - damage }, note: "" };
  if (overflow >= v.maxHp) {
    return { vitals: { ...reset(v), currentHp: 0, status: "dead" }, note: `${who} takes ${damage} damage — ${overflow} past 0, at least their hit point maximum (${v.maxHp}). Massive damage: ${who} is killed outright.` };
  }
  return { vitals: { ...reset(v), currentHp: 0, status: "unconscious" }, note: `${who} drops to 0 HP and falls unconscious. They are dying and will make death saving throws.` };
}

export interface DeathSaveOutcome {
  vitals: CompanionVitals;
  roll: number;
  note: string;
}

/**
 * One death saving throw: d20, no modifiers. 10+ succeeds, 9- fails; a natural
 * 1 counts as two failures, a natural 20 restores 1 hit point. Three successes
 * stabilize, three failures kill. Only a dying creature (0 HP, not stable) rolls.
 */
export function deathSave(v: CompanionVitals, roll: Roll = d, name = "The companion"): DeathSaveOutcome {
  if (v.status !== "unconscious" || v.currentHp > 0) return { vitals: v, roll: 0, note: "" };
  const r = roll(20);
  if (r === 20) {
    return { vitals: { ...reset(v), currentHp: 1, status: "conscious" }, roll: r, note: `${name} rolls a natural 20 on a death saving throw and regains 1 hit point, back on their feet!` };
  }
  if (r >= 10) {
    const s = v.deathSaveSuccesses + 1;
    if (s >= 3) return { vitals: { ...reset(v), status: "stabilized" }, roll: r, note: `${name}'s death saving throw: ${r} — third success. ${name} is stable (unconscious at 0 HP, no longer dying).` };
    return { vitals: { ...v, deathSaveSuccesses: s }, roll: r, note: `${name}'s death saving throw: ${r} — success (${s}/3 successes, ${v.deathSaveFailures}/3 failures).` };
  }
  const f = v.deathSaveFailures + (r === 1 ? 2 : 1);
  if (f >= 3) return { vitals: { ...v, status: "dead", deathSaveFailures: 3 }, roll: r, note: `${name}'s death saving throw: ${r}${r === 1 ? " (natural 1, two failures)" : ""} — third failure. ${name} has died.` };
  return { vitals: { ...v, deathSaveFailures: f }, roll: r, note: `${name}'s death saving throw: ${r}${r === 1 ? " (natural 1, two failures)" : ""} — failure (${v.deathSaveSuccesses}/3 successes, ${f}/3 failures).` };
}

/** Any healing on a creature at 0 HP brings it back conscious and clears its death saves. Not the dead. */
export function heal(v: CompanionVitals, amount: number): CompanionVitals {
  if (v.status === "dead" || amount <= 0) return v;
  const currentHp = Math.min(v.maxHp, Math.max(0, v.currentHp) + amount);
  if (currentHp > 0 && v.status !== "conscious") return { ...reset(v), currentHp, status: "conscious" };
  return { ...v, currentHp };
}

/**
 * The fight is over but a companion is still dying. Someone goes to them: each
 * round the tending character makes a DC 10 Wisdom (Medicine) check to
 * stabilize them, and if that fails the companion makes their death save —
 * exactly as it would play out at the table, until they are stable, up, or dead.
 */
export function tendAfterCombat(v: CompanionVitals, medicineMod: number, tender: string, roll: Roll = d, name = "The companion"): { vitals: CompanionVitals; notes: string[] } {
  const notes: string[] = [];
  let cur = v;
  for (let round = 0; round < 20 && cur.status === "unconscious" && cur.currentHp <= 0; round++) {
    const check = roll(20);
    if (check + medicineMod >= 10) {
      cur = { ...reset(cur), status: "stabilized" };
      notes.push(`${tender} tends to ${name}: Medicine ${check}${medicineMod >= 0 ? "+" : ""}${medicineMod} = ${check + medicineMod} vs DC 10 — ${name} is stabilized.`);
      break;
    }
    notes.push(`${tender} tends to ${name}: Medicine ${check}${medicineMod >= 0 ? "+" : ""}${medicineMod} = ${check + medicineMod} vs DC 10 — not yet.`);
    const ds = deathSave(cur, roll, name);
    cur = ds.vitals;
    notes.push(ds.note);
  }
  return { vitals: cur, notes };
}

// ---------------------------------------------------------------------------
// Levels and attacks (sidekicks gain a level whenever the party does)
// ---------------------------------------------------------------------------

const ATTACK_PROFILE: Record<string, { ability: "strength" | "dexterity" | "intelligence" | "wisdom" | "charisma" | "finesse"; die: number; cantrip?: boolean }> = {
  Fighter: { ability: "finesse", die: 8 },      // longsword or rapier, best of Str/Dex
  Paladin: { ability: "strength", die: 8 },     // longsword
  Barbarian: { ability: "strength", die: 12 },  // greataxe
  Ranger: { ability: "dexterity", die: 8 },     // longbow
  Rogue: { ability: "dexterity", die: 6 },      // shortsword / shortbow
  Monk: { ability: "dexterity", die: 6 },       // shortsword (martial arts die grows separately; not modelled)
  Cleric: { ability: "strength", die: 6 },      // mace
  Druid: { ability: "wisdom", die: 8 },         // shillelagh
  Bard: { ability: "dexterity", die: 6 },       // rapier would be d8; most bards carry a shortsword or dagger
  Wizard: { ability: "intelligence", die: 10, cantrip: true },  // Fire Bolt
  Sorcerer: { ability: "charisma", die: 10, cantrip: true },    // Fire Bolt
  Warlock: { ability: "charisma", die: 10, cantrip: true },     // Eldritch Blast
};

const EXTRA_ATTACK = new Set(["Fighter", "Paladin", "Barbarian", "Ranger", "Monk"]);

export function companionLevel(cn: CampaignNpcLike, npc: NpcLike, partyLevel?: number | null): number {
  return Math.max(1, Math.min(20, Math.max(cn.level ?? npc.level ?? 1, partyLevel ?? 1)));
}

/** Fixed hit point gain per level (PHB: half the die + 1, plus Con), at least 1. */
export function hpPerLevel(className: string, constitution?: number | null): number {
  return Math.max(1, hitDieFor(className) / 2 + 1 + getAbilityModifier(constitution ?? 10));
}

export function levelOneHp(className: string, constitution?: number | null): number {
  return Math.max(1, hitDieFor(className) + getAbilityModifier(constitution ?? 10));
}

/**
 * Bring a companion up to the party's level. Returns the campaign_npcs fields
 * to write, or null when nothing changes. Each level adds the class's fixed HP
 * and one more Hit Die; current HP rises by the same amount (unless dead).
 */
export function levelUpdates(npc: NpcLike, cn: CampaignNpcLike, className: string, partyLevel?: number | null): { level: number; maxHp: number; currentHp?: number; hitDiceRemaining?: number } | null {
  const from = cn.level ?? npc.level ?? 1;
  const to = companionLevel(cn, npc, partyLevel);
  if (to <= from && cn.level != null) return null;
  const v = vitalsOf(npc, cn);
  const gained = Math.max(0, to - from) * hpPerLevel(className, npc.constitution);
  const out: { level: number; maxHp: number; currentHp?: number; hitDiceRemaining?: number } = { level: to, maxHp: v.maxHp + gained };
  if (gained && v.status !== "dead") out.currentHp = v.currentHp + gained;
  if (cn.hitDiceRemaining != null) out.hitDiceRemaining = Math.min(to, cn.hitDiceRemaining + (to - from));
  return out;
}

const isSchemaDefault = (cn: CampaignNpcLike) =>
  (cn.attackBonus == null || cn.attackBonus === 3) && (cn.damageRoll == null || cn.damageRoll === "1d6+1");

/**
 * Attack bonus, damage and attacks per round for the companion's class and
 * level: proficiency + the attacking ability, a class weapon (or a cantrip that
 * scales at 5/11/17), Extra Attack at 5th for martial classes (Fighters get a
 * third at 11th and a fourth at 20th). A DM who set custom numbers on the
 * campaign NPC keeps them.
 */
export function attackProfile(npc: NpcLike, cn: CampaignNpcLike, className: string, level: number): { attackBonus: number; damageRoll: string; attacksPerRound: number } {
  const prof = getProficiencyBonus(level);
  const p = ATTACK_PROFILE[className] ?? ATTACK_PROFILE.Fighter;
  const mod = (k: keyof NpcLike) => getAbilityModifier((npc[k] as number | null | undefined) ?? 10);
  const abilityMod = p.ability === "finesse" ? Math.max(mod("strength"), mod("dexterity")) : mod(p.ability);
  let attacksPerRound = 1;
  if (EXTRA_ATTACK.has(className) && level >= 5) attacksPerRound = 2;
  if (className === "Fighter") attacksPerRound = level >= 20 ? 4 : level >= 11 ? 3 : attacksPerRound;

  if (!isSchemaDefault(cn)) {
    return { attackBonus: cn.attackBonus ?? prof + abilityMod, damageRoll: cn.damageRoll ?? `1d${p.die}`, attacksPerRound };
  }
  if (p.cantrip) {
    const dice = level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
    return { attackBonus: prof + abilityMod, damageRoll: `${dice}d${p.die}`, attacksPerRound: 1 };
  }
  return { attackBonus: prof + abilityMod, damageRoll: `1d${p.die}${abilityMod >= 0 ? "+" : ""}${abilityMod}`, attacksPerRound };
}

// ---------------------------------------------------------------------------
// Resting
// ---------------------------------------------------------------------------

export interface RestOutcome {
  vitals: CompanionVitals;
  hitDiceRemaining: number;
  healed: number;
  rolls: number[];
  note: string;
}

/**
 * Short rest: a stable companion comes to with 1 HP (a stable creature wakes
 * within 1d4 hours), then the companion spends Hit Dice one at a time — roll
 * the die, add Con — until healed or out of dice. A dying or dead companion
 * gets nothing from a rest.
 */
export function shortRest(v: CompanionVitals, hitDiceRemaining: number, className: string, constitution: number | null | undefined, roll: Roll = d): RestOutcome {
  if (v.status === "dead" || v.status === "unconscious") return { vitals: v, hitDiceRemaining, healed: 0, rolls: [], note: "" };
  let cur = v;
  const start = v.currentHp;
  if (cur.status === "stabilized") cur = { ...reset(cur), currentHp: Math.max(1, cur.currentHp), status: "conscious" };
  const die = hitDieFor(className);
  const conMod = getAbilityModifier(constitution ?? 10);
  const rolls: number[] = [];
  let left = hitDiceRemaining;
  while (left > 0 && cur.currentHp < cur.maxHp) {
    const r = roll(die);
    rolls.push(r);
    left--;
    cur = { ...cur, currentHp: Math.min(cur.maxHp, cur.currentHp + Math.max(0, r + conMod)) };
  }
  const healed = cur.currentHp - start;
  const woke = v.status === "stabilized" ? "comes to with 1 HP, then " : "";
  const note = rolls.length
    ? `${woke}spends ${rolls.length} Hit ${rolls.length === 1 ? "Die" : "Dice"} (d${die}: ${rolls.join(", ")}, ${conMod >= 0 ? "+" : ""}${conMod} Con each): +${healed} HP, ${left} left`
    : v.status === "stabilized" ? "comes to with 1 HP (no Hit Dice left)" : cur.currentHp >= cur.maxHp ? "already at full HP" : "has no Hit Dice left";
  return { vitals: cur, hitDiceRemaining: left, healed, rolls, note };
}

/** Long rest: full HP, death saves cleared, half their Hit Dice (min 1) back. Not for the dead or the dying. */
export function longRest(v: CompanionVitals, hitDiceRemaining: number, level: number): RestOutcome {
  if (v.status === "dead" || v.status === "unconscious") return { vitals: v, hitDiceRemaining, healed: 0, rolls: [], note: "" };
  const healed = v.maxHp - v.currentHp;
  return {
    vitals: { ...reset(v), currentHp: v.maxHp, status: "conscious" },
    hitDiceRemaining: hitDiceAfterLongRest(level, hitDiceRemaining),
    healed,
    rolls: [],
    note: "fully restored",
  };
}

/** The campaign_npcs columns a vitals change touches. */
export function vitalsColumns(v: CompanionVitals) {
  return {
    currentHp: v.currentHp,
    status: v.status,
    deathSaveSuccesses: v.deathSaveSuccesses,
    deathSaveFailures: v.deathSaveFailures,
  };
}
