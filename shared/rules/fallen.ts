/**
 * Searching the fallen. After a fight, the foes that were cut down or that
 * surrendered can be searched for what they actually carried: the weapons
 * named in their stat blocks, their armor, and whatever was in their pockets.
 * (Foes that fled took their things with them.)
 *
 * The automatic victory reward (server/postCombatRewards.ts) stays as it is;
 * this is the table habit of going through the bodies, done in code so it
 * matches the stat blocks:
 *  - Carried gear is found without a roll (a scimitar on a bandit is obvious).
 *  - An Investigation check (DC 12) turns up the hidden extras: a coin purse
 *    sized to the foe's challenge rating, and now and then a trinket.
 *  - Beasts and monsters with only natural weapons carry nothing.
 *
 * The list lives on the session's storyState as `fallen` and is kept from the
 * end of a fight until the next one starts or someone searches it.
 */
import { MONSTERS, type MonsterAttack } from "./monsters";

export interface FallenFoe {
  name: string;
  srdKey?: string | null;
  type?: string;
  cr?: string | number | null;
  status?: string;
}

export interface FallenState {
  foes: FallenFoe[];
  searched: boolean;
  searchedBy?: string;
}

const WEAPONS = [
  "Scimitar", "Light Crossbow", "Heavy Crossbow", "Hand Crossbow", "Shortbow", "Longbow", "Longsword", "Shortsword",
  "Greatsword", "Greataxe", "Battleaxe", "Handaxe", "Warhammer", "Maul", "Mace", "Morningstar", "Flail", "Spear",
  "Javelin", "Pike", "Glaive", "Halberd", "Trident", "Rapier", "Dagger", "Club", "Greatclub", "Quarterstaff",
  "Sling", "Whip", "Sickle", "Light Hammer", "War Pick", "Lance",
];

/** The weapons a foe was fighting with, from its stat block's attack names. */
export function carriedWeapons(attacks: MonsterAttack[]): string[] {
  const out: string[] = [];
  for (const a of attacks) {
    const w = WEAPONS.find((name) => new RegExp(`\\b${name}\\b`, "i").test(a.name));
    if (w && !out.includes(w)) out.push(w);
  }
  return out;
}

/** Armor a humanoid of that AC is plausibly wearing (SRD armor table). */
export function likelyArmor(ac: number, dexMod: number, creatureType?: string): string | null {
  if (creatureType && creatureType !== "humanoid") return null;
  const base = ac - Math.min(dexMod, 2);
  if (ac >= 18) return "Plate Armor";
  if (ac >= 16 && base >= 16) return "Chain Mail";
  if (base >= 14) return "Scale Mail";
  if (ac - dexMod >= 12) return "Studded Leather Armor";
  if (ac - dexMod >= 11) return "Leather Armor";
  return null;
}

const crNumber = (cr: unknown): number => {
  if (typeof cr === "number") return cr;
  const s = String(cr ?? "");
  if (s.includes("/")) { const [a, b] = s.split("/").map(Number); return b ? a / b : 0; }
  return Number(s) || 0;
};

const TRINKETS = [
  "a tarnished silver locket", "a carved bone die", "a letter sealed with black wax", "a small brass key",
  "a crude map scratched on leather", "a pouch of semi-precious stones (25 gp)", "a holy symbol on a frayed cord",
  "a ring with a family crest",
];

export interface SearchFind {
  foe: string;
  items: string[];
  gold: number;
}

export interface SearchResult {
  finds: SearchFind[];
  items: string[];
  gold: number;
  hidden: boolean;
  summary: string;
}

/**
 * What searching turns up. `foundHidden` is whether the Investigation check
 * succeeded. `rng` returns [0, 1); pass a seeded one for repeatable results.
 */
export function searchTheFallen(foes: FallenFoe[], foundHidden: boolean, rng: () => number = Math.random): SearchResult {
  const finds: SearchFind[] = [];
  for (const f of foes) {
    const block = (f.srdKey && MONSTERS[f.srdKey]) || Object.values(MONSTERS).find((m) => m.name.toLowerCase() === f.name.replace(/\s+[A-Z0-9]$/, "").toLowerCase());
    const items: string[] = [];
    let gold = 0;
    if (block) {
      items.push(...carriedWeapons(block.attacks));
      const armor = likelyArmor(block.ac, block.dexMod ?? 0, block.creatureType);
      if (armor) items.push(armor);
    }
    const humanoid = !block || block.creatureType === "humanoid";
    if (foundHidden && humanoid) {
      const cr = crNumber(f.cr ?? block?.cr ?? 0.25);
      const purse = Math.max(1, Math.round((2 + rng() * 8) * Math.max(0.5, cr * 3)));
      gold += purse;
      if (rng() < 0.25) items.push(TRINKETS[Math.floor(rng() * TRINKETS.length)]);
    }
    if (items.length || gold) finds.push({ foe: f.name, items, gold });
  }
  const items = finds.flatMap((x) => x.items);
  const gold = finds.reduce((a, x) => a + x.gold, 0);
  const summary = finds.length
    ? finds.map((x) => `${x.foe}: ${[...x.items, ...(x.gold ? [`${x.gold} gp`] : [])].join(", ")}`).join("; ")
    : "Nothing of use.";
  return { finds, items, gold, hidden: foundHidden, summary };
}

/** Add this turn's fallen to the list, starting fresh when a new fight begins. */
export function updateFallen(prev: FallenState | null | undefined, opts: { newFight: boolean; fallen: FallenFoe[] }): FallenState | null {
  const base: FallenState = opts.newFight || !prev || prev.searched ? { foes: [], searched: false } : { ...prev, foes: [...prev.foes] };
  for (const f of opts.fallen) {
    if (!base.foes.some((x) => x.name === f.name)) {
      base.foes.push({ name: f.name, srdKey: f.srdKey ?? null, type: f.type, cr: f.cr ?? null, status: f.status });
    }
  }
  if (!base.foes.length) return opts.newFight || prev?.searched ? null : prev ?? null;
  return base;
}
