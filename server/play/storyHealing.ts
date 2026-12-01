/**
 * Healing in story play. "I drink my healing potion" used to be narrated
 * without changing hit points; now the game consumes the potion, rolls it and
 * heals, and the narrator is told the result (and, in a fight, that drinking
 * took the character's action). Like spellcasting, the stream and the
 * structured pass share one decision per turn so a potion is drunk once.
 */
import { storage } from "../storage";
import type { Character } from "@shared/schema";
import { parsePotionIntent, potionsOnHand, rollHeal, woundState, healingOptions, SHOP_PRICE, type HeldPotion } from "@shared/rules/healing";

export interface StoryPotion {
  characterId: number;
  characterName: string;
  ok: boolean;
  potion?: string;
  dice?: string;
  rolls?: number[];
  healed?: number;
  hpBefore: number;
  hpAfter: number;
  maxHp: number;
  left?: number;
  revived?: boolean;
  reason?: string;
  rule?: string;
}

/** Remove one of the named item from a consumables list (returns a new list). */
export function consumeOne(consumables: unknown, itemName: string): any[] {
  const list = (Array.isArray(consumables) ? consumables : []).map((c: any) => ({ ...c }));
  const i = list.findIndex((c) => c?.name === itemName);
  if (i < 0) return list;
  if ((Number(list[i].quantity) || 1) <= 1) list.splice(i, 1);
  else list[i].quantity = Number(list[i].quantity) - 1;
  return list;
}

/** Drink one potion now: roll, heal, wake if unconscious, and save. */
export async function drinkPotion(character: Character, potion: HeldPotion, d: (n: number) => number = (n) => 1 + Math.floor(Math.random() * n)) {
  const hpBefore = character.hitPoints ?? 0;
  const max = character.maxHitPoints ?? 1;
  const r = rollHeal(potion.dice, potion.bonus, d);
  const hpAfter = Math.min(max, Math.max(0, hpBefore) + r.total);
  const revived = hpBefore <= 0 && hpAfter > 0;
  const consumables = consumeOne((character as any).consumables, potion.itemName);
  await storage.updateCharacter(character.id, {
    consumables,
    hitPoints: hpAfter,
    ...(revived || ["unconscious", "stabilized"].includes(String(character.status)) ? { status: "conscious", deathSaveSuccesses: 0, deathSaveFailures: 0 } : {}),
  } as any);
  const left = potionsOnHand(consumables).reduce((a, p) => a + p.quantity, 0);
  return { rolls: r.rolls, total: r.total, hpBefore, hpAfter, healed: hpAfter - Math.max(0, hpBefore), revived, left };
}

const decided = new Map<string, { at: number; p: Promise<StoryPotion | null> }>();
const TTL_MS = 90_000;

export function resolveStoryPotion(character: Character | null | undefined, choice: string, turnTag = ""): Promise<StoryPotion | null> {
  if (!character || !choice || !parsePotionIntent(choice)) return Promise.resolve(null);
  const k = `${character.id}:${turnTag}:${choice.trim().toLowerCase()}`;
  const now = Date.now();
  decided.forEach((v, kk) => { if (now - v.at > TTL_MS) decided.delete(kk); });
  const hit = decided.get(k);
  if (hit) return hit.p;
  const p = settle(character, choice).catch((e) => {
    console.error("[storyPotion] failed (non-fatal):", e);
    return null;
  });
  decided.set(k, { at: now, p });
  return p;
}

async function settle(stale: Character, choice: string): Promise<StoryPotion | null> {
  const character = (await storage.getCharacter(stale.id)) ?? stale;
  const intent = parsePotionIntent(choice)!;
  const base = { characterId: character.id, characterName: character.name, hpBefore: character.hitPoints ?? 0, hpAfter: character.hitPoints ?? 0, maxHp: character.maxHitPoints ?? 1 };
  if (character.status === "dead") return null;
  const held = potionsOnHand((character as any).consumables);
  if (!held.length) {
    return { ...base, ok: false, reason: `${character.name} has no healing potions.`, rule: `Potions of Healing are sold in towns (${SHOP_PRICE} gp here) and turn up as loot. Buy a few before the next fight; between fights a short rest spends Hit Dice to heal.` };
  }
  if ((character.hitPoints ?? 0) >= (character.maxHitPoints ?? 1)) {
    return { ...base, ok: false, reason: `${character.name} is already at full health, so the potion stays corked.` };
  }
  const pick = intent.kind === "any" ? held[0] : held.find((p) => p.kind.name === intent.kind) ?? held[0];
  const r = await drinkPotion(character, pick);
  return { ...base, ok: true, potion: pick.kind.name, dice: `${pick.dice}+${pick.bonus}`, rolls: r.rolls, healed: r.healed, hpAfter: r.hpAfter, left: r.left, revived: r.revived };
}

/** What the narrator is told about this turn's potion. */
export function potionPromptLine(p: StoryPotion | null, inCombat: boolean): string {
  if (!p) return "";
  if (!p.ok) {
    return `\nPOTION (decided by the game): ${p.reason} Narrate that plainly${p.rule ? ` and, in one natural sentence, point the way: ${p.rule}` : ""}. Do not heal ${p.characterName}.\n`;
  }
  return `\nPOTION DRUNK (resolved by the game rules): ${p.characterName} drinks a ${p.potion} (${p.dice}: rolled ${p.rolls?.join("+")}) and regains ${p.healed} hit points, now ${p.hpAfter}/${p.maxHp}.${p.revived ? ` ${p.characterName} was down and is back on their feet.` : ""} ${p.left ? `${p.left} potion${p.left === 1 ? "" : "s"} left.` : "That was the last potion."}${inCombat ? ` Drinking took ${p.characterName}'s action this turn: they don't also attack or cast. The enemies still take their turns.` : ""}
Narrate the warmth of the potion and the wounds closing; use these exact numbers.\n`;
}

/**
 * A short line for the narrator's sheet: how hurt the character is and what
 * they have to heal with, so offered choices include healing when it matters.
 */
export function vitalsLine(character: Character | null | undefined, inCombat: boolean): string {
  if (!character) return "";
  const hp = character.hitPoints ?? 0;
  const max = character.maxHitPoints ?? 1;
  const state = woundState(hp, max);
  if (state === "healthy" || state === "hurt" || state === "down") return "";
  const held = potionsOnHand((character as any).consumables);
  const count = held.reduce((a, p) => a + p.quantity, 0);
  const opts = healingOptions({ hp, maxHp: max, inCombat, potions: held, gold: (character as any).gold ?? 0 })
    .filter((o) => o.id === "potion" || o.id === "short_rest" || o.id === "buy_potion")
    .map((o) => o.label);
  return `\n- ${character.name} is ${state.toUpperCase()} (${hp}/${max} HP). ${count ? `Carries ${count} healing potion${count === 1 ? "" : "s"}.` : "Has no healing potions."} ${opts.length || count ? `One of the offered choices MUST be a way to heal${count ? `, e.g. "Drink a healing potion (${count} left)"` : ""}.` : ""}${inCombat ? " Offer a defensive choice too (Dodge, or Disengage and fall back)." : ""}`;
}
