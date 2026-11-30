/**
 * Spellbook rules on the server: starter spells for new casters, and the
 * limits on learning and preparing (SRD 5.1). Each refusal carries a short
 * rule so the client can teach it rather than just saying "no".
 */
import { storage } from "../storage";
import type { Character, Spell } from "@shared/schema";
import {
  spellLimits,
  casterInfo,
  isCaster,
  STARTER_SPELLS,
  STARTER_PREPARED,
  ordinal,
} from "@shared/rules/spellcasting";

type Known = Awaited<ReturnType<typeof storage.getCharacterSpells>>;

export interface SpellRuling {
  ok: boolean;
  message?: string;
  rule?: string;
}

const lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
/** Spells from a race, feat or magic item don't count against class limits. */
const EXTRA_SOURCES = new Set(["race", "feat", "item"]);
const counts = (k: Known[number]) => !EXTRA_SOURCES.has(lc(k.source));

function tally(known: Known) {
  const mine = known.filter(counts);
  return {
    cantrips: mine.filter((k) => (k.spell.level ?? 0) === 0).length,
    levelled: mine.filter((k) => (k.spell.level ?? 0) > 0).length,
    /** Wizard: spells gained by levelling; scroll copies don't use that budget. */
    fromLevels: mine.filter((k) => (k.spell.level ?? 0) > 0 && lc(k.source) !== "scroll").length,
    prepared: mine.filter((k) => (k.spell.level ?? 0) > 0 && k.isPrepared).length,
  };
}

/** Can this character add this spell to their list? */
export function ruleLearn(character: Character, spell: Spell, known: Known, source = "class"): SpellRuling {
  const cls = character.class;
  const info = casterInfo(cls);
  if (!info) return { ok: false, message: `${cls} isn't a spellcasting class.`, rule: "Only spellcasting classes learn spells." };
  if (known.some((k) => k.spellId === spell.id)) return { ok: false, message: `${character.name} already knows ${spell.name}.` };
  if (spell.srdCompliant === false) return { ok: false, message: `${spell.name} isn't available.` };
  const extra = EXTRA_SOURCES.has(lc(source));
  if (extra) return { ok: true };

  if (!(spell.classes ?? []).map(lc).includes(lc(cls))) {
    return { ok: false, message: `${spell.name} isn't on the ${cls} spell list.`, rule: `Each class has its own spell list; a ${cls} can only learn spells from it.` };
  }
  const L = spellLimits(character);
  const t = tally(known);
  const level = spell.level ?? 0;
  if (level === 0) {
    if (t.cantrips >= L.cantrips) {
      return { ok: false, message: `You know ${t.cantrips} of ${L.cantrips} cantrips.`, rule: `A level ${character.level} ${cls} knows ${L.cantrips} cantrips. You gain more at certain levels.` };
    }
    return { ok: true };
  }
  if (!isCaster(character)) return { ok: false, message: `${cls}s begin casting at 2nd level.`, rule: "Paladins and Rangers gain Spellcasting at 2nd level." };
  if (level > L.maxSpellLevel) {
    return { ok: false, message: `${spell.name} is ${ordinal(level)} level; your highest is ${ordinal(L.maxSpellLevel)}.`, rule: "You can only learn spells of a level you have slots for." };
  }
  if (L.style === "known" && L.spellsKnown != null && t.levelled >= L.spellsKnown) {
    return { ok: false, message: `You know ${t.levelled} of ${L.spellsKnown} spells.`, rule: `A level ${character.level} ${cls} knows ${L.spellsKnown} spells. When you level up you can also swap one you know for another.` };
  }
  if (L.spellbookSize != null && lc(source) === "class" && t.fromLevels >= L.spellbookSize) {
    return { ok: false, message: `Your spellbook holds the ${L.spellbookSize} spells your levels give you.`, rule: "A wizard adds two spells to their spellbook each level. Copying more from scrolls or other spellbooks costs 2 hours and 50 gp per spell level." };
  }
  if (L.wholeClassList && L.preparedMax != null && t.prepared >= L.preparedMax) {
    return { ok: false, message: `You have ${t.prepared} of ${L.preparedMax} spells prepared.`, rule: `A ${cls} prepares spellcasting modifier + level spells (${L.preparedMax} for you) from the whole ${cls} list after a long rest. Unprepare one first.` };
  }
  return { ok: true };
}

/** Whether a newly added spell starts prepared. */
export function startsPrepared(character: Character, spell: Spell, known: Known): boolean {
  const L = spellLimits(character);
  if ((spell.level ?? 0) === 0 || L.style === "known" || L.wholeClassList) return true;
  // Wizard: prepare it if there's room.
  return L.preparedMax != null && tally(known).prepared < L.preparedMax;
}

/** Can this character prepare (or unprepare) this spell? */
export function rulePrepare(character: Character, entry: Known[number], known: Known, prepared: boolean): SpellRuling {
  const L = spellLimits(character);
  if (!prepared) {
    if ((entry.spell.level ?? 0) === 0) return { ok: false, message: "Cantrips are always ready.", rule: "Cantrips don't need preparing." };
    return { ok: true };
  }
  if ((entry.spell.level ?? 0) === 0 || L.style !== "prepared" || !counts(entry)) return { ok: true };
  const t = tally(known.filter((k) => k.spellId !== entry.spellId));
  if (L.preparedMax != null && t.prepared >= L.preparedMax) {
    return { ok: false, message: `You can prepare ${L.preparedMax} spells; unprepare one first.`, rule: `${character.class}s prepare spellcasting modifier + ${casterInfo(character.class)?.kind === "half" ? "half their level" : "level"} spells (minimum one) after each long rest.` };
  }
  return { ok: true };
}

const granting = new Map<number, Promise<number>>();

/**
 * Give a caster with no spells their starter kit. Safe to call repeatedly:
 * it does nothing once the character has any spell, and concurrent calls for
 * the same character share one grant.
 */
export function grantStarterSpells(character: Character): Promise<number> {
  const running = granting.get(character.id);
  if (running) return running;
  const p = (async () => {
    const kit = STARTER_SPELLS[lc(character.class)];
    if (!kit) return 0;
    const known = await storage.getCharacterSpells(character.id);
    if (known.length) return 0;
    const L = spellLimits(character);
    const prepList = STARTER_PREPARED[lc(character.class)] ?? [];
    const names: { name: string; prepared: boolean }[] = [];
    kit.cantrips.slice(0, L.cantrips).forEach((name) => names.push({ name, prepared: true }));
    if (isCaster(character)) {
      const levelled = L.style === "known" ? kit.spells.slice(0, L.spellsKnown ?? 0) : L.wholeClassList ? [] : kit.spells.slice(0, L.spellbookSize ?? kit.spells.length);
      const room = L.preparedMax ?? 0;
      let prepared = 0;
      for (const name of levelled) {
        const prep = L.style === "known" || (prepList.includes(name) && prepared < room);
        if (prep && L.style !== "known") prepared++;
        names.push({ name, prepared: prep });
      }
      if (L.wholeClassList) {
        for (const name of prepList.slice(0, room)) names.push({ name, prepared: true });
      }
    }
    let added = 0;
    for (const { name, prepared } of names) {
      const spell = await storage.getSpellByName(name);
      if (!spell || (spell.level ?? 0) > L.maxSpellLevel) continue;
      await storage.learnSpell({
        characterId: character.id,
        spellId: spell.id,
        source: "class",
        acquiredAt: new Date().toISOString(),
        acquiredLevel: character.level,
        acquisitionStory: "Starting spell",
        isPrepared: prepared,
        inSpellbook: true,
      });
      added++;
    }
    return added;
  })().finally(() => granting.delete(character.id));
  granting.set(character.id, p);
  return p;
}

/** The character's spell slot row, created from the class table on first use. */
export async function ensureSpellSlots(character: Character) {
  const existing = await storage.getCharacterSpellSlots(character.id);
  if (existing) return existing;
  const { getSpellSlotsByLevel, isSpellcastingClass } = await import("../spellData");
  if (!isSpellcastingClass(character.class)) return undefined;
  const s = getSpellSlotsByLevel(character.class, character.level);
  return storage.initializeSpellSlots(character.id, {
    characterId: character.id,
    slotsLevel1Max: s[0], slotsLevel2Max: s[1], slotsLevel3Max: s[2],
    slotsLevel4Max: s[3], slotsLevel5Max: s[4], slotsLevel6Max: s[5],
    slotsLevel7Max: s[6], slotsLevel8Max: s[7], slotsLevel9Max: s[8],
    lastLongRest: new Date().toISOString(),
  });
}
