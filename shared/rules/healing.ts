/**
 * Healing, made easy to reach (SRD 5.1). New players die when they don't know
 * they can drink a potion, or that doing so costs their action, or that a
 * short rest spends Hit Dice. This module reads what a character has on hand
 * and lays out their options in the order a seasoned player would think of
 * them, each with its cost in plain words.
 */

export interface PotionKind {
  name: string;
  dice: string;
  bonus: number;
  /** PHB price in gp (the game sells the basic potion cheaper; see SHOP_PRICE). */
  phbPrice: number;
}

/** Potions of healing, SRD 5.1. */
export const HEALING_POTIONS: PotionKind[] = [
  { name: "Potion of Healing", dice: "2d4", bonus: 2, phbPrice: 50 },
  { name: "Potion of Greater Healing", dice: "4d4", bonus: 4, phbPrice: 150 },
  { name: "Potion of Superior Healing", dice: "8d4", bonus: 8, phbPrice: 450 },
  { name: "Potion of Supreme Healing", dice: "10d4", bonus: 20, phbPrice: 1350 },
];

/** What the game's shops charge for the basic potion (kept low on purpose). */
export const SHOP_PRICE = 10;

/** Which healing potion an item name means, if any ("Healing Potion", "potion of greater healing", ...). */
export function potionKind(name: string | null | undefined): PotionKind | null {
  const n = (name ?? "").toLowerCase();
  if (!/potion|elixir|draught|tonic/.test(n) || !/heal|health|cure|restor/.test(n)) return null;
  if (/supreme/.test(n)) return HEALING_POTIONS[3];
  if (/superior/.test(n)) return HEALING_POTIONS[2];
  if (/greater/.test(n)) return HEALING_POTIONS[1];
  return HEALING_POTIONS[0];
}

export interface HeldPotion {
  /** The item's name as stored, for consuming it. */
  itemName: string;
  kind: PotionKind;
  quantity: number;
  dice: string;
  bonus: number;
}

/** Healing potions in a character's consumables, smallest first. */
export function potionsOnHand(consumables: unknown): HeldPotion[] {
  const list = Array.isArray(consumables) ? consumables : [];
  const out: HeldPotion[] = [];
  for (const c of list as any[]) {
    if (!c || typeof c.name !== "string" || !(Number(c.quantity) > 0)) continue;
    const kind = potionKind(c.name) ?? (c.healDice ? HEALING_POTIONS[0] : null);
    if (!kind) continue;
    out.push({
      itemName: c.name,
      kind,
      quantity: Number(c.quantity),
      dice: typeof c.healDice === "string" && c.healDice ? c.healDice : kind.dice,
      bonus: Number.isFinite(Number(c.healBonus)) && c.healDice ? Number(c.healBonus) : kind.bonus,
    });
  }
  return out.sort((a, b) => HEALING_POTIONS.indexOf(a.kind) - HEALING_POTIONS.indexOf(b.kind));
}

export type WoundState = "healthy" | "hurt" | "bloodied" | "critical" | "down";

/** How hurt, in table words. Bloodied is half or less; critical a quarter or less. */
export function woundState(hp: number, max: number): WoundState {
  if (hp <= 0) return "down";
  if (max <= 0 || hp >= max) return "healthy";
  if (hp * 4 <= max) return "critical";
  if (hp * 2 <= max) return "bloodied";
  return "hurt";
}

/** Average of a dice expression like "2d4+2" (for "about 7 HP" hints). */
export function averageOf(dice: string, bonus = 0): number {
  let total = bonus;
  for (const term of dice.replace(/\s+/g, "").split("+")) {
    const m = /^(\d+)d(\d+)$/i.exec(term);
    if (m) total += Number(m[1]) * (Number(m[2]) + 1) / 2;
    else if (/^-?\d+$/.test(term)) total += Number(term);
  }
  return Math.floor(total);
}

/** Roll "2d4" + bonus with a supplied die roller. */
export function rollHeal(dice: string, bonus: number, d: (sides: number) => number): { rolls: number[]; total: number } {
  const rolls: number[] = [];
  let flat = bonus;
  for (const term of dice.replace(/\s+/g, "").split("+")) {
    const m = /^(\d+)d(\d+)$/i.exec(term);
    if (m) for (let i = 0; i < Number(m[1]); i++) rolls.push(d(Number(m[2])));
    else if (/^-?\d+$/.test(term)) flat += Number(term);
  }
  return { rolls, total: Math.max(1, rolls.reduce((a, b) => a + b, 0) + flat) };
}

/** Spells that restore hit points, and their dice at their base level. */
export const HEALING_SPELLS: Record<string, { dice: string; addMod: boolean; cost: "action" | "bonus" }> = {
  "cure wounds": { dice: "1d8", addMod: true, cost: "action" },
  "healing word": { dice: "1d4", addMod: true, cost: "bonus" },
  "goodberry": { dice: "1", addMod: false, cost: "action" },
  "prayer of healing": { dice: "2d8", addMod: true, cost: "action" },
  "mass healing word": { dice: "1d4", addMod: true, cost: "bonus" },
};

/**
 * Read a story action that drinks a healing potion: "I drink my healing
 * potion", "quaff a potion of greater healing", "use a health potion".
 * Returns which potion (by kind name) or "any" when unspecified; null when the
 * action isn't drinking one (or is giving it to someone else).
 */
export function parsePotionIntent(text: string): { kind: string | "any" } | null {
  const t = (text ?? "").toLowerCase();
  if (!/\b(drink|drinks|drinking|quaff|quaffs|swig|swigs|gulp|gulps|use|uses|using|chug|chugs|sip|sips|uncork|uncorks)\b/.test(t)) return null;
  if (!/\b(potion|elixir|draught|tonic)s?\b/.test(t)) return null;
  // Pouring it down someone else's throat is a different action (Party aid).
  if (/\b(give|gives|hand|hands|feed|feeds|pour|pours|toss|tosses|throw|throws)\b/.test(t) && !/\bmyself\b/.test(t)) return null;
  // "a potion of fire breath" or "an elixir of health"-less named potion isn't healing.
  if (/\b(potion|elixir|draught|tonic) of (?!(greater |superior |supreme )?(healing|health|vitality))/.test(t)) return null;
  const k = potionKind(t.includes("potion") ? t : `${t} healing potion`);
  return { kind: /greater|superior|supreme/.test(t) && k ? k.name : "any" };
}

export interface HealOption {
  id: "potion" | "second_wind" | "spell" | "short_rest" | "buy_potion" | "dodge" | "disengage";
  label: string;
  /** What it costs: "your action", "a bonus action", "a 1st-level slot", "1 hour", "10 gp". */
  cost: string;
  /** Roughly how much it heals, when it heals. */
  heals?: string;
  /** Name of the potion item or spell to use. */
  ref?: string;
}

export interface HealContext {
  hp: number;
  maxHp: number;
  inCombat: boolean;
  potions: HeldPotion[];
  secondWindUses?: number | null;
  fighterLevel?: number;
  healingSpells?: { name: string; ready: boolean; dice: string }[];
  hitDiceRemaining?: number;
  hitDie?: number;
  conMod?: number;
  gold?: number;
}

/**
 * What a hurt character can do about it, most immediate first. In a fight:
 * potion (an action), Second Wind (a bonus action), healing spells, and the
 * defensive moves that buy time. Out of one: potion, short rest with Hit
 * Dice, and buying potions.
 */
export function healingOptions(c: HealContext): HealOption[] {
  const out: HealOption[] = [];
  if (c.hp >= c.maxHp) return out;
  const p = c.potions[0];
  if (p) {
    out.push({ id: "potion", label: `Drink a ${p.kind.name}`, cost: c.inCombat ? "your action" : "a moment", heals: `${p.dice}+${p.bonus} (about ${averageOf(p.dice, p.bonus)})`, ref: p.itemName });
  }
  if (c.inCombat && (c.secondWindUses ?? 0) > 0) {
    out.push({ id: "second_wind", label: "Second Wind", cost: "a bonus action", heals: `1d10+${c.fighterLevel ?? 1} (about ${averageOf("1d10", c.fighterLevel ?? 1)})` });
  }
  for (const s of c.healingSpells ?? []) {
    if (!s.ready) continue;
    const info = HEALING_SPELLS[s.name.toLowerCase()];
    out.push({ id: "spell", label: `Cast ${s.name}`, cost: info?.cost === "bonus" ? "a bonus action and a spell slot" : "your action and a spell slot", heals: s.dice, ref: s.name });
  }
  if (c.inCombat) {
    out.push({ id: "dodge", label: "Dodge", cost: "your action", heals: undefined });
    out.push({ id: "disengage", label: "Disengage and fall back", cost: "your action" });
  } else {
    if ((c.hitDiceRemaining ?? 0) > 0 && c.hitDie) {
      out.push({ id: "short_rest", label: "Short rest", cost: "1 hour", heals: `1d${c.hitDie}${(c.conMod ?? 0) >= 0 ? "+" : ""}${c.conMod ?? 0} per Hit Die (${c.hitDiceRemaining} left)` });
    }
    if (!p && (c.gold ?? 0) >= SHOP_PRICE) {
      out.push({ id: "buy_potion", label: "Buy a Potion of Healing", cost: `${SHOP_PRICE} gp`, heals: "2d4+2 (about 7)" });
    }
  }
  return out;
}
