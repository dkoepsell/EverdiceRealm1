/**
 * Spellcasting rules (SRD 5.1, CC-BY 4.0): the numbers and limits a caster
 * plays by, and the check every cast goes through, whether it comes from the
 * story box ("I cast Sleep on the guards") or the combat spell panel.
 *
 * - Casting ability, spell attack bonus (prof + mod) and save DC (8 + prof + mod).
 * - How many cantrips and spells a character can know, prepare, or keep in a
 *   spellbook at their level.
 * - Cantrip damage that grows at 5th, 11th and 17th level; upcast damage read
 *   from each spell's "At Higher Levels" text.
 * - Validation: is the spell yours, prepared, and do you have a slot for it?
 *   Ritual casting without a slot for the classes that can.
 * - Concentration: one spell at a time; damage calls for a Constitution save
 *   (DC 10 or half the damage, whichever is higher).
 */
import { getClassDef, atLevel, type CasterKind } from "./classProgression";

export type AbilityKey = "strength" | "dexterity" | "constitution" | "intelligence" | "wisdom" | "charisma";

export interface SpellLike {
  id?: number;
  name: string;
  level: number;
  school?: string | null;
  castingTime?: string | null;
  range?: string | null;
  duration?: string | null;
  higherLevels?: string | null;
  classes?: string[] | null;
  damageDice?: string | null;
  healingDice?: string | null;
  damageType?: string | null;
  savingThrow?: string | null;
  ritual?: boolean | null;
  concentration?: boolean | null;
}

export interface KnownSpell {
  spellId?: number;
  isPrepared?: boolean | null;
  inSpellbook?: boolean | null;
  source?: string | null;
  spell: SpellLike;
}

export interface SlotRow {
  [k: string]: unknown;
}

export interface CasterChar {
  class?: string | null;
  level?: number | null;
  strength?: number | null;
  dexterity?: number | null;
  constitution?: number | null;
  intelligence?: number | null;
  wisdom?: number | null;
  charisma?: number | null;
}

const lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const mod = (score: number | null | undefined) => Math.floor(((Number(score) || 10) - 10) / 2);
export const proficiencyBonus = (level: number) => Math.floor((Math.max(1, level) - 1) / 4) + 2;

/** Classes with the Ritual Casting feature (SRD 5.1). */
const RITUAL_CASTERS = new Set(["wizard", "cleric", "druid", "bard"]);

export function casterInfo(className: string | null | undefined) {
  const def = getClassDef(className ?? "");
  const sc = def?.spellcasting;
  if (!sc) return null;
  return { ability: sc.ability as AbilityKey, kind: sc.kind as CasterKind, style: sc.style, def };
}

export function isCaster(c: CasterChar) {
  const info = casterInfo(c.class);
  if (!info) return false;
  // Paladins and Rangers start casting at 2nd level.
  return !(info.kind === "half" && (c.level ?? 1) < 2);
}

export function castingMod(c: CasterChar) {
  const info = casterInfo(c.class);
  return info ? mod((c as any)[info.ability]) : 0;
}

export function spellAttackBonus(c: CasterChar) {
  return proficiencyBonus(c.level ?? 1) + castingMod(c);
}

export function spellSaveDC(c: CasterChar) {
  return 8 + proficiencyBonus(c.level ?? 1) + castingMod(c);
}

/** Highest spell level the character can cast with a slot. */
export function maxSpellLevel(className: string | null | undefined, level: number): number {
  const info = casterInfo(className);
  if (!info) return 0;
  const L = Math.max(1, level);
  if (info.kind === "full") return Math.min(9, Math.ceil(L / 2));
  if (info.kind === "half") return L < 2 ? 0 : L >= 17 ? 5 : L >= 13 ? 4 : L >= 9 ? 3 : L >= 5 ? 2 : 1;
  if (info.kind === "pact") return L >= 9 ? 5 : L >= 7 ? 4 : L >= 5 ? 3 : L >= 3 ? 2 : 1;
  return 0;
}

export interface SpellLimits {
  /** Cantrips the character can know. */
  cantrips: number;
  /** Levelled spells known (Bard, Sorcerer, Warlock, Ranger); null for prepared casters. */
  spellsKnown: number | null;
  /** Levelled spells prepared each day (Cleric, Druid, Paladin, Wizard); null for known casters. */
  preparedMax: number | null;
  /** Wizard: spells written in the spellbook by levelling (scrolls can add more). */
  spellbookSize: number | null;
  maxSpellLevel: number;
  style: "known" | "prepared" | null;
  /** Prepared divine/nature casters can prepare anything on their class list. */
  wholeClassList: boolean;
}

export function spellLimits(c: CasterChar): SpellLimits {
  const info = casterInfo(c.class);
  const level = Math.max(1, c.level ?? 1);
  const empty: SpellLimits = { cantrips: 0, spellsKnown: null, preparedMax: null, spellbookSize: null, maxSpellLevel: 0, style: null, wholeClassList: false };
  if (!info) return empty;
  const sc = info.def.spellcasting!;
  const cantrips = atLevel(sc.cantripsKnown, level) ?? 0;
  const msl = maxSpellLevel(c.class, level);
  if (info.style === "known") {
    return { ...empty, cantrips, spellsKnown: atLevel(sc.spellsKnown, level) ?? 0, maxSpellLevel: msl, style: "known" };
  }
  const m = castingMod(c);
  const casterLevel = info.kind === "half" ? Math.floor(level / 2) : level;
  const preparedMax = msl === 0 ? 0 : Math.max(1, m + casterLevel);
  const isWizard = lc(c.class) === "wizard";
  return {
    ...empty,
    cantrips,
    preparedMax,
    spellbookSize: isWizard ? 6 + (sc.spellbookPerLevel ?? 2) * (level - 1) : null,
    maxSpellLevel: msl,
    style: "prepared",
    wholeClassList: !isWizard,
  };
}

// ── dice ─────────────────────────────────────────────────────────────────────

/** Cantrip damage dice at a character level: one die more at 5th, 11th and 17th. */
export function cantripDice(dice: string, characterLevel: number): string {
  const m = dice.match(/^(\d+)d(\d+)(.*)$/);
  if (!m) return dice;
  const tiers = 1 + (characterLevel >= 5 ? 1 : 0) + (characterLevel >= 11 ? 1 : 0) + (characterLevel >= 17 ? 1 : 0);
  return `${Number(m[1]) * tiers}d${m[2]}${m[3]}`;
}

/** Extra dice per slot level above the spell's level, read from its "At Higher Levels" text. */
export function upcastBonus(spell: SpellLike): { count: number; die: number } | null {
  const t = spell.higherLevels ?? "";
  const m = t.match(/(?:increases?|additional|extra)[^.]*?\bby (\d+)d(\d+)\b[^.]*?\bfor each (?:slot )?level above/i)
    ?? t.match(/(\d+)d(\d+)\s+for each (?:slot )?level above/i);
  return m ? { count: Number(m[1]), die: Number(m[2]) } : null;
}

/** The dice a spell rolls when cast with a given slot at a given character level. */
export function spellDice(spell: SpellLike, slotLevel: number, characterLevel: number, kind: "damage" | "healing" = "damage"): string | null {
  const base = kind === "damage" ? spell.damageDice : spell.healingDice;
  if (!base) return null;
  if (spell.level === 0) return cantripDice(base, characterLevel);
  const up = upcastBonus(spell);
  const extra = Math.max(0, slotLevel - spell.level);
  if (!up || !extra) return base;
  const m = base.match(/^(\d+)d(\d+)(.*)$/);
  if (m && Number(m[2]) === up.die) return `${Number(m[1]) + up.count * extra}d${m[2]}${m[3]}`;
  return `${base}+${up.count * extra}d${up.die}`;
}

/** Magic Missile: three darts, one more per slot level above 1st. */
export function magicMissileDarts(slotLevel: number) {
  return 3 + Math.max(0, slotLevel - 1);
}

/** Scorching Ray: three rays, one more per slot level above 2nd. */
export function scorchingRays(slotLevel: number) {
  return 3 + Math.max(0, slotLevel - 2);
}

/** Attack roll, saving throw, automatic hit, or no roll at all (buffs, healing, utility). */
export function spellResolution(spell: SpellLike): { kind: "attack" | "save" | "auto" | "none"; save?: AbilityKey } {
  const n = lc(spell.name);
  if (n === "magic missile") return { kind: "auto" };
  if (spell.savingThrow) return { kind: "save", save: SAVE_KEY[lc(spell.savingThrow)] ?? "dexterity" };
  // Hunter's Mark, Divine Favor and the like add damage to weapon hits; they don't attack.
  return { kind: ATTACK_SPELLS.has(n) ? "attack" : "none" };
}

const SAVE_KEY: Record<string, AbilityKey> = {
  str: "strength", strength: "strength", dex: "dexterity", dexterity: "dexterity",
  con: "constitution", constitution: "constitution", int: "intelligence", intelligence: "intelligence",
  wis: "wisdom", wisdom: "wisdom", cha: "charisma", charisma: "charisma",
};

/** SRD spells that make a spell attack roll (everything else with damage uses a save or auto-hits). */
const ATTACK_SPELLS = new Set([
  "fire bolt", "ray of frost", "shocking grasp", "eldritch blast", "chill touch", "produce flame",
  "guiding bolt", "inflict wounds", "scorching ray", "acid arrow", "spiritual weapon", "vampiric touch",
  "chromatic orb", "ray of enfeeblement", "disintegrate", "finger of death",
]);

// ── slots ────────────────────────────────────────────────────────────────────

/** Remaining slots by level (index 0 = 1st level). */
export function slotsRemaining(row: SlotRow | null | undefined): number[] {
  const out: number[] = [];
  for (let i = 1; i <= 9; i++) {
    const max = Number(row?.[`slotsLevel${i}Max`] ?? 0);
    const used = Number(row?.[`slotsLevel${i}Used`] ?? 0);
    out.push(Math.max(0, max - used));
  }
  return out;
}

export function slotSummary(row: SlotRow | null | undefined): string {
  const r = slotsRemaining(row);
  const parts = r.map((n, i) => {
    const max = Number(row?.[`slotsLevel${i + 1}Max`] ?? 0);
    return max ? `${ordinal(i + 1)}: ${n}/${max}` : "";
  }).filter(Boolean);
  return parts.length ? parts.join(", ") : "none";
}

export function ordinal(n: number) {
  return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}

// ── validating a cast ────────────────────────────────────────────────────────

export interface CastCheck {
  ok: boolean;
  spell: SpellLike;
  /** Slot spent (null for cantrips and rituals). */
  slotLevel: number | null;
  ritual: boolean;
  /** Plain-language reason a cast isn't possible, for the player and the storyteller. */
  reason?: string;
  /** One sentence teaching the rule behind it. */
  rule?: string;
}

/**
 * Can this character cast this spell now? `requestedSlot` upcasts; otherwise the
 * lowest free slot at or above the spell's level is used. Warlocks always cast
 * with their pact slot level.
 */
export function checkCast(opts: {
  char: CasterChar;
  spell: SpellLike;
  known: KnownSpell[];
  slots: SlotRow | null | undefined;
  requestedSlot?: number | null;
  asRitual?: boolean;
}): CastCheck {
  const { char, spell } = opts;
  const name = spell.name;
  const cls = lc(char.class);
  const info = casterInfo(char.class);
  const base: CastCheck = { ok: false, spell, slotLevel: null, ritual: false };
  if (!info || !isCaster(char)) {
    return { ...base, reason: `${char.class || "Your class"} can't cast spells${info ? " until 2nd level" : ""}.`, rule: "Only spellcasting classes cast spells; Paladins and Rangers begin at 2nd level." };
  }
  const entry = opts.known.find((k) => lc(k.spell.name) === lc(name));
  const limits = spellLimits(char);
  const onList = (spell.classes ?? []).map(lc).includes(cls);

  if (!entry && !(limits.wholeClassList && onList && spell.level > 0)) {
    return {
      ...base,
      reason: `${name} isn't one of your spells.`,
      rule: info.style === "known"
        ? "A known-spell caster can cast only the spells they've learned; you pick new ones as you level up."
        : cls === "wizard"
          ? "A wizard can only prepare spells written in their spellbook. Find a scroll to copy new ones in."
          : `A ${char.class} can prepare any spell on the ${char.class} list, but ${name} isn't on it.`,
    };
  }

  // Ritual casting: no slot, ten extra minutes, never in combat.
  const ritualOk = !!spell.ritual && RITUAL_CASTERS.has(cls)
    && (cls === "wizard" ? entry?.inSpellbook !== false : cls === "bard" ? !!entry : (!!entry?.isPrepared));
  if (opts.asRitual) {
    if (ritualOk) return { ...base, ok: true, ritual: true, rule: "A ritual takes 10 minutes longer to cast but uses no spell slot." };
    return {
      ...base,
      reason: spell.ritual ? `You can't cast ${name} as a ritual.` : `${name} isn't a ritual spell.`,
      rule: spell.ritual ? "Wizards, Clerics, Druids and Bards have Ritual Casting; Clerics and Druids must have the spell prepared." : "Only spells with the ritual tag can be cast as rituals.",
    };
  }

  if (spell.level === 0) return { ...base, ok: true };

  if (spell.level > limits.maxSpellLevel) {
    return {
      ...base,
      reason: `${name} is a ${ordinal(spell.level)}-level spell; your highest is ${limits.maxSpellLevel ? ordinal(limits.maxSpellLevel) : "none yet"}.`,
      rule: "You can only cast spells of a level you have spell slots for.",
    };
  }

  const preparedNeeded = info.style === "prepared";
  if (preparedNeeded && !entry?.isPrepared) {
    return {
      ...base,
      reason: `${name} isn't prepared today.`,
      rule: `${char.class}s choose their prepared spells after a long rest (up to ${limits.preparedMax}). Change them in your spellbook after your next long rest.`,
    };
  }

  const free = slotsRemaining(opts.slots);
  if (info.kind === "pact") {
    const pact = free.findIndex((n, i) => n > 0 || Number(opts.slots?.[`slotsLevel${i + 1}Max`] ?? 0) > 0);
    const pactLevel = pact + 1;
    if (pact < 0 || free[pact] === 0) {
      return { ...base, reason: `Your pact slots are spent.`, rule: "Warlock Pact Magic slots all come back on a short or long rest." };
    }
    return { ...base, ok: true, slotLevel: pactLevel, rule: pactLevel > spell.level ? `Warlocks always cast at their pact slot level (${ordinal(pactLevel)}).` : undefined };
  }

  const req = opts.requestedSlot ?? null;
  if (req != null) {
    if (req < spell.level) return { ...base, reason: `${name} needs at least a ${ordinal(spell.level)}-level slot.`, rule: "You can cast a spell with a higher slot, never a lower one." };
    if (!free[req - 1]) return { ...base, reason: `You have no ${ordinal(req)}-level slots left.`, rule: "Spent slots come back on a long rest." };
    return { ...base, ok: true, slotLevel: req };
  }
  for (let l = spell.level; l <= 9; l++) {
    if (free[l - 1] > 0) return { ...base, ok: true, slotLevel: l, rule: l > spell.level ? `No ${ordinal(spell.level)}-level slots left, so this uses a ${ordinal(l)}-level slot.` : undefined };
  }
  return {
    ...base,
    reason: `You're out of spell slots for ${name}.`,
    rule: `Spent slots come back on a long rest${ritualOk ? `, though you could cast ${name} as a ritual` : ""}. Cantrips are always free.`,
  };
}

/** Constitution save DC to keep concentration after taking damage. */
export function concentrationDC(damage: number) {
  return Math.max(10, Math.floor(damage / 2));
}

// ── reading the player's words ────────────────────────────────────────────────

export interface CastIntent {
  spellName: string;
  slotLevel: number | null;
  asRitual: boolean;
}

const WORD_LEVEL: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9 };

/**
 * Find "I cast X" (or "casting X", "cast X as a ritual", "at 2nd level") in what
 * the player wrote, matching against spell names. Longest name wins, so
 * "Mass Cure Wounds" isn't read as "Cure Wounds".
 */
export function parseCastIntent(text: string, spellNames: string[]): CastIntent | null {
  const t = ` ${text.toLowerCase().replace(/[’']/g, "'")} `;
  if (!/\b(cast|casts|casting|invoke|channel)\b/.test(t)) return null;
  const names = [...spellNames].sort((a, b) => b.length - a.length);
  let found: string | null = null;
  for (const n of names) {
    const k = n.toLowerCase().replace(/[’']/g, "'");
    // The name has to follow the verb closely ("cast Sleep", "casting a quick
    // Shield"), so "cast a line and go to sleep" isn't read as the Sleep spell.
    const re = new RegExp(`\\b(?:cast|casts|casting|invoke|channel)\\b(?:\\s+\\S+){0,3}?\\s+${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
    if (re.test(t)) { found = n; break; }
  }
  if (!found) return null;
  let slotLevel: number | null = null;
  const num = t.match(/\b(?:at|using|with|from)\s+(?:a\s+|my\s+|the\s+)?(\d)(?:st|nd|rd|th)?[- ]level\b/) ?? t.match(/\b(\d)(?:st|nd|rd|th)[- ]level (?:slot|spell slot)\b/);
  if (num) slotLevel = Number(num[1]);
  else {
    const w = t.match(/\b(?:at|using|with|from)\s+(?:a\s+|my\s+|the\s+)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)[- ]level\b/);
    if (w) slotLevel = WORD_LEVEL[w[1]];
  }
  return { spellName: found, slotLevel, asRitual: /\bas a ritual\b|\britual(?:ly)?\b/.test(t) };
}

// ── starter spells ────────────────────────────────────────────────────────────

/**
 * A sensible first-level kit per class, from the SRD lists, used when a caster
 * has no spells yet (new characters, and older characters created before
 * spells were handed out). Players can swap them in the spellbook.
 */
export const STARTER_SPELLS: Record<string, { cantrips: string[]; spells: string[] }> = {
  wizard: { cantrips: ["Fire Bolt", "Mage Hand", "Light"], spells: ["Magic Missile", "Shield", "Sleep", "Mage Armor", "Detect Magic", "Burning Hands"] },
  sorcerer: { cantrips: ["Fire Bolt", "Ray of Frost", "Light", "Prestidigitation"], spells: ["Magic Missile", "Shield"] },
  warlock: { cantrips: ["Eldritch Blast", "Minor Illusion"], spells: ["Charm Person", "Hellish Rebuke"] },
  bard: { cantrips: ["Vicious Mockery", "Minor Illusion"], spells: ["Healing Word", "Sleep", "Charm Person", "Faerie Fire"] },
  cleric: { cantrips: ["Sacred Flame", "Guidance", "Spare the Dying"], spells: [] },
  druid: { cantrips: ["Produce Flame", "Guidance"], spells: [] },
  ranger: { cantrips: [], spells: ["Hunter's Mark", "Cure Wounds"] },
  paladin: { cantrips: [], spells: [] },
};

/** First spells a prepared caster readies (fills up to their prepared limit). */
export const STARTER_PREPARED: Record<string, string[]> = {
  wizard: ["Magic Missile", "Shield", "Sleep", "Mage Armor"],
  cleric: ["Cure Wounds", "Bless", "Guiding Bolt", "Healing Word", "Shield of Faith"],
  druid: ["Cure Wounds", "Entangle", "Goodberry", "Faerie Fire", "Healing Word"],
  paladin: ["Bless", "Cure Wounds", "Divine Favor"],
};
