/**
 * Spellcasting in story play. When a player writes "I cast Sleep on the
 * guards", the game, not the storyteller, decides whether that can happen:
 * is it their spell, is it prepared, do they have a slot? A successful cast
 * spends the slot and starts concentration; a refused one tells the narrator
 * to show the attempt failing and to teach the rule in the fiction.
 *
 * The streamed narration and the structured /advance-story pass run at the
 * same time for one turn, so the decision is made once per (character,
 * action) and shared: the slot is spent exactly once and both passes see the
 * same result.
 */
import { storage } from "../storage";
import type { Character } from "@shared/schema";
import {
  checkCast,
  parseCastIntent,
  spellLimits,
  spellAttackBonus,
  spellSaveDC,
  spellResolution,
  spellDice,
  magicMissileDarts,
  slotSummary,
  slotsRemaining,
  ordinal,
  isCaster,
  casterInfo,
  concentrationDC,
  proficiencyBonus,
  type CastCheck,
} from "@shared/rules/spellcasting";
import { getClassDef } from "@shared/rules/classProgression";
import { grantStarterSpells, ensureSpellSlots } from "./spellbook";

export interface Concentration { spell: string; since: string }
export type ConcentrationMap = Record<string, Concentration>;

export interface StoryCast {
  characterId: number;
  characterName: string;
  check: CastCheck;
  /** Slots left after the cast, e.g. "1st: 1/2". */
  slotsAfter: string;
  /** Spell the character now concentrates on, if this cast needs it. */
  startsConcentration: string | null;
  /** Spell dropped because this one needs concentration too. */
  endsConcentration: string | null;
  saveDC: number;
  attackBonus: number;
}

const decided = new Map<string, { at: number; p: Promise<StoryCast | null> }>();
const TTL_MS = 90_000;

function key(characterId: number, choice: string, turnTag: string) {
  return `${characterId}:${turnTag}:${choice.trim().toLowerCase()}`;
}

/**
 * The combat spell panel resolves its own cast (and spends the slot itself)
 * and sends the result as a spell_* roll; story casting stays out of it.
 */
export function castFromPanel(rollResult: any) {
  return typeof rollResult?.type === "string" && rollResult.type.startsWith("spell_");
}

/** Identifies one turn: the session and how many actions it has recorded. */
export function turnTagFor(session: { id?: number; playerChoicesMade?: unknown } | null | undefined) {
  return `${session?.id ?? 0}:${Array.isArray(session?.playerChoicesMade) ? (session!.playerChoicesMade as unknown[]).length : 0}`;
}

/**
 * Read a cast out of the player's action and settle it. Returns null when the
 * action isn't a spell or the character can't cast at all (non-casters
 * writing "cast" get the ordinary narrator).
 */
export function resolveStoryCast(character: Character | null | undefined, choice: string, concentration: ConcentrationMap | null | undefined, turnTag = ""): Promise<StoryCast | null> {
  if (!character || !choice || !/\b(cast|casts|casting|invoke|channel)\b/i.test(choice)) return Promise.resolve(null);
  if (!casterInfo(character.class)) return Promise.resolve(null);
  const k = key(character.id, choice, turnTag);
  const now = Date.now();
  decided.forEach((v, kk) => { if (now - v.at > TTL_MS) decided.delete(kk); });
  const hit = decided.get(k);
  if (hit) return hit.p;
  const p = settle(character, choice, concentration ?? {}).catch((e) => {
    console.error("[storyCast] failed (non-fatal):", e);
    return null;
  });
  decided.set(k, { at: now, p });
  return p;
}

async function settle(character: Character, choice: string, concentration: ConcentrationMap): Promise<StoryCast | null> {
  await grantStarterSpells(character);
  const [known, all, slots] = await Promise.all([
    storage.getCharacterSpells(character.id),
    storage.getAllSpells(),
    ensureSpellSlots(character),
  ]);
  const intent = parseCastIntent(choice, all.filter((s) => s.srdCompliant !== false).map((s) => s.name));
  if (!intent) return null;
  const spell = all.find((s) => s.name === intent.spellName)!;
  const check = checkCast({ char: character, spell, known, slots, requestedSlot: intent.slotLevel, asRitual: intent.asRitual });
  let after = slots;
  if (check.ok && check.slotLevel) {
    const spent = await storage.useSpellSlot(character.id, check.slotLevel);
    if (!spent) {
      check.ok = false;
      check.reason = `You have no ${ordinal(check.slotLevel)}-level slots left.`;
      check.rule = "Spent slots come back on a long rest.";
    }
    after = await storage.getCharacterSpellSlots(character.id);
  }
  const prev = concentration[String(character.id)]?.spell ?? null;
  const conc = check.ok && !!spell.concentration;
  return {
    characterId: character.id,
    characterName: character.name,
    check,
    slotsAfter: slotSummary(after),
    startsConcentration: conc ? spell.name : null,
    endsConcentration: conc && prev && prev !== spell.name ? prev : null,
    saveDC: spellSaveDC(character),
    attackBonus: spellAttackBonus(character),
  };
}

/** The concentration map after this turn's cast. */
export function nextConcentration(current: ConcentrationMap | null | undefined, cast: StoryCast | null): ConcentrationMap {
  const out: ConcentrationMap = { ...(current ?? {}) };
  if (cast?.startsConcentration) out[String(cast.characterId)] = { spell: cast.startsConcentration, since: new Date().toISOString() };
  return out;
}

const SAVE_LABEL: Record<string, string> = {
  strength: "Strength", dexterity: "Dexterity", constitution: "Constitution",
  intelligence: "Intelligence", wisdom: "Wisdom", charisma: "Charisma",
};

/** What the narrator is told about this turn's cast. */
export function castPromptLine(cast: StoryCast | null, character: Character | null | undefined): string {
  if (!cast) return "";
  const { check } = cast;
  const s = check.spell;
  const who = cast.characterName;
  if (!check.ok) {
    return `\nSPELL NOT CAST (decided by the game rules, not you): ${who} tries to cast ${s.name}, but can't. ${check.reason ?? ""}
Narrate the attempt failing in the fiction (the words won't come, the magic isn't there) and make the reason clear in one natural sentence: ${check.rule ?? check.reason ?? ""}
Do NOT let the spell take effect, and don't substitute a different spell. Offer choices that fit what ${who} can actually do.\n`;
  }
  const res = spellResolution(s);
  const lvl = character?.level ?? 1;
  const slotLevel = check.slotLevel ?? s.level;
  const parts: string[] = [];
  parts.push(check.ritual
    ? `${who} casts ${s.name} as a ritual (10 extra minutes, no spell slot).`
    : s.level === 0
      ? `${who} casts the cantrip ${s.name} (no slot needed).`
      : `${who} casts ${s.name} with a ${ordinal(slotLevel)}-level slot. Slots left: ${cast.slotsAfter}.`);
  if (res.kind === "save") parts.push(`Each target makes a ${SAVE_LABEL[res.save!] ?? "Dexterity"} saving throw against DC ${cast.saveDC}.`);
  if (res.kind === "attack") parts.push(`It's a spell attack (+${cast.attackBonus} to hit); a roll decides whether it lands.`);
  if (s.name.toLowerCase() === "magic missile") parts.push(`${magicMissileDarts(slotLevel)} darts, each hitting automatically for 1d4+1 force damage.`);
  else {
    const dmg = spellDice(s, slotLevel, lvl, "damage");
    const heal = spellDice(s, slotLevel, lvl, "healing");
    if (dmg) parts.push(`Damage: ${dmg}${s.damageType ? ` ${s.damageType}` : ""}${res.kind === "save" ? " (half on a successful save, if the spell says so)" : ""}.`);
    if (heal) parts.push(`Healing: ${heal}.`);
  }
  if (cast.startsConcentration) {
    parts.push(`${who} is now concentrating on ${s.name}${cast.endsConcentration ? `, which ends ${cast.endsConcentration}` : ""}. Concentration breaks if ${who} casts another concentration spell, is incapacitated, or fails a Constitution save after taking damage (DC 10 or half the damage).`);
  }
  if (s.duration) parts.push(`Duration: ${s.duration}. Range: ${s.range ?? "as written"}.`);
  return `\nSPELL CAST (resolved by the game rules): ${parts.join(" ")}
Narrate ${s.name} doing exactly what the spell does, no more. Don't invent other spells or extra slots.\n`;
}

/**
 * The caster's sheet for the narrator: spells they actually have, slots, DC,
 * and what they're concentrating on. Empty for non-casters.
 */
export async function casterSheetLine(character: Character | null | undefined, concentration: ConcentrationMap | null | undefined): Promise<string> {
  if (!character || !casterInfo(character.class)) return "";
  try {
    await grantStarterSpells(character);
    const [known, slots] = await Promise.all([storage.getCharacterSpells(character.id), ensureSpellSlots(character)]);
    const L = spellLimits(character);
    const cantrips = known.filter((k) => (k.spell.level ?? 0) === 0).map((k) => k.spell.name);
    const ready = known.filter((k) => (k.spell.level ?? 0) > 0 && (L.style === "known" || k.isPrepared)).map((k) => `${k.spell.name} (${ordinal(k.spell.level)})`);
    const conc = concentration?.[String(character.id)]?.spell;
    const lines = [
      `- Spellcasting: save DC ${spellSaveDC(character)}, spell attack +${spellAttackBonus(character)}${isCaster(character) ? "" : " (spells begin at 2nd level)"}`,
      `- Spell slots left: ${slotSummary(slots)}${slotsRemaining(slots).some((n) => n > 0) ? "" : " (all spent; cantrips still work)"}`,
      cantrips.length ? `- Cantrips: ${cantrips.join(", ")}` : "",
      ready.length ? `- ${L.style === "known" ? "Spells known" : "Prepared spells"}: ${ready.join(", ")}` : "",
      conc ? `- Concentrating on: ${conc}` : "",
      `  (These are the ONLY spells ${character.name} can cast. Offer spell choices only from this list, and only levelled spells while slots remain. The game spends slots; never say a slot was used unless told.)`,
    ];
    return lines.filter(Boolean).join("\n");
  } catch (e) {
    console.error("[casterSheet] failed (non-fatal):", e);
    return "";
  }
}

/** Short form for the client: what happened, and the rule if it was refused. */
export function castSummary(cast: StoryCast | null) {
  if (!cast) return null;
  const c = cast.check;
  return {
    ok: c.ok,
    spell: c.spell.name,
    slotLevel: c.slotLevel,
    ritual: c.ritual,
    slotsAfter: cast.slotsAfter,
    concentration: cast.startsConcentration,
    endedConcentration: cast.endsConcentration,
    reason: c.reason ?? null,
    rule: c.rule ?? null,
  };
}

export interface ConcentrationCheck {
  spell: string;
  damage: number;
  dc: number;
  roll: number;
  bonus: number;
  total: number;
  kept: boolean;
  /** Why it ended without a roll (dropped to 0 HP). */
  autoLost?: string;
}

/**
 * A concentrating caster who takes damage makes a Constitution saving throw,
 * DC 10 or half the damage (whichever is higher); at 0 hit points the spell
 * simply ends. Returns null when the character isn't concentrating.
 */
export function concentrationCheck(character: Character, damage: number, newHp: number, map: ConcentrationMap | null | undefined, d20: () => number = () => Math.floor(Math.random() * 20) + 1): ConcentrationCheck | null {
  const entry = map?.[String(character.id)];
  if (!entry || damage <= 0) return null;
  const dc = concentrationDC(damage);
  const prof = ((getClassDef(character.class ?? "")?.savingThrows ?? []) as string[]).some((a) => a.toLowerCase().startsWith("con")) ? proficiencyBonus(character.level ?? 1) : 0;
  const bonus = Math.floor(((character.constitution ?? 10) - 10) / 2) + prof;
  if (newHp <= 0) return { spell: entry.spell, damage, dc, roll: 0, bonus, total: 0, kept: false, autoLost: "Dropping to 0 hit points ends concentration." };
  const roll = d20();
  const total = roll + bonus;
  return { spell: entry.spell, damage, dc, roll, bonus, total, kept: total >= dc };
}

export function withoutConcentration(map: ConcentrationMap | null | undefined, characterId: number): ConcentrationMap {
  const out = { ...(map ?? {}) };
  delete out[String(characterId)];
  return out;
}

export function concentrationDetail(c: ConcentrationCheck) {
  if (c.autoLost) return `${c.spell} ends: ${c.autoLost}`;
  return `Took ${c.damage} damage: Constitution save d20(${c.roll}) ${c.bonus >= 0 ? "+" : "-"} ${Math.abs(c.bonus)} = ${c.total} vs DC ${c.dc}. ${c.kept ? `${c.spell} holds.` : `${c.spell} ends.`}`;
}

// ── "The rule underneath" for spellcasting ───────────────────────────────────

const ABILITY_SHORT: Record<string, string> = {
  strength: "Str", dexterity: "Dex", constitution: "Con", intelligence: "Int", wisdom: "Wis", charisma: "Cha",
};

function mathLine(character: Character) {
  const info = casterInfo(character.class);
  if (!info) return "";
  const prof = proficiencyBonus(character.level ?? 1);
  const m = Math.floor((((character as any)[info.ability] ?? 10) - 10) / 2);
  return { prof, mod: m, ability: ABILITY_SHORT[info.ability] ?? info.ability };
}

/** Which rules a cast shows, with the numbers that applied. */
export function castRules(
  spell: { name: string; level: number; damageDice?: string | null; concentration?: boolean | null; savingThrow?: string | null },
  outcome: { ok: boolean; slotLevel: number | null; ritual?: boolean; reason?: string | null; slotsAfter?: string },
  character: Character,
): { id: string; detail?: string }[] {
  const out: { id: string; detail?: string }[] = [];
  const L = spellLimits(character);
  if (!outcome.ok) {
    const r = outcome.reason ?? "";
    if (/prepared/i.test(r)) out.push({ id: "prepared_spells", detail: `${spell.name} isn't on today's list. You can prepare ${L.preparedMax ?? 0} spells.` });
    else if (/isn't one of your spells/i.test(r)) out.push({ id: L.style === "known" ? "known_spells" : "prepared_spells", detail: r });
    else if (/slot/i.test(r)) out.push({ id: "spell_slots", detail: r });
    return out;
  }
  const m = mathLine(character);
  if (outcome.ritual) out.push({ id: "ritual_casting", detail: `${spell.name} cast as a ritual: 10 extra minutes, no slot spent.` });
  else if (spell.level === 0) {
    const dice = spell.damageDice ? spellDice(spell as any, 0, character.level ?? 1) : null;
    out.push({ id: "cantrips", detail: dice ? `${spell.name} at level ${character.level ?? 1}: ${dice}. No slot spent.` : `${spell.name}: no slot spent.` });
  } else if (outcome.slotLevel) {
    out.push({ id: "spell_slots", detail: `${spell.name} used a ${ordinal(outcome.slotLevel)}-level slot.${outcome.slotsAfter ? ` Left: ${outcome.slotsAfter}.` : ""}` });
    if (outcome.slotLevel > spell.level) out.push({ id: "upcasting", detail: `${ordinal(spell.level)}-level spell cast with a ${ordinal(outcome.slotLevel)}-level slot.` });
  }
  const res = spellResolution(spell as any);
  if (m && res.kind === "attack") out.push({ id: "spell_attack", detail: `Spell attack +${m.prof + m.mod} = proficiency ${m.prof} + ${m.ability} ${m.mod >= 0 ? "+" : ""}${m.mod}.` });
  if (m && res.kind === "save") out.push({ id: "spell_save_dc", detail: `DC ${8 + m.prof + m.mod} = 8 + proficiency ${m.prof} + ${m.ability} ${m.mod >= 0 ? "+" : ""}${m.mod}; targets make a ${SAVE_LABEL[res.save!] ?? "Dexterity"} save.` });
  if (spell.concentration) out.push({ id: "concentration", detail: `${spell.name} needs concentration: one such spell at a time.` });
  return out;
}

/** Rules for this turn's story cast, or for a cast made from the combat panel. */
export async function turnSpellRules(cast: StoryCast | null, panelRoll: any, character: Character | null | undefined) {
  if (!character) return [];
  try {
    if (cast) {
      return castRules(cast.check.spell as any, { ok: cast.check.ok, slotLevel: cast.check.slotLevel, ritual: cast.check.ritual, reason: cast.check.reason, slotsAfter: cast.slotsAfter }, character);
    }
    if (castFromPanel(panelRoll) && panelRoll.spellName) {
      const spell = await storage.getSpellByName(String(panelRoll.spellName));
      if (!spell) return [];
      const slots = await storage.getCharacterSpellSlots(character.id);
      return castRules(spell, { ok: true, slotLevel: Number(panelRoll.slotLevel) || null, slotsAfter: slotSummary(slots) }, character);
    }
  } catch (e) {
    console.error("[spellRules] failed (non-fatal):", e);
  }
  return [];
}
