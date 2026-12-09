/**
 * The Barrow Mouth (client/public/barrow): a free 3D mini-game that is a way
 * into D&D for new players. They play one of four premade level-3 heroes with
 * the other three alongside, and at the end take their hero on into the full
 * Everdice game: a real character, the others as companions, and a starter
 * campaign that picks up in Millbrook.
 *
 * The game runs in the browser with no account, so what it hands over can't be
 * trusted. Everything that matters is rebuilt here from the server's own copy
 * of the heroes; the hand-off only says which hero, their new name, and what
 * they earned, each clamped to what the barrow can actually give.
 *
 * Pure: no database, used by the claim route, the claim page and the tests.
 */

export type BarrowHeroId = "brannoc" | "ilsa" | "tam" | "wren";

export interface BarrowHero {
  id: BarrowHeroId;
  name: string;
  race: string;
  cls: string;
  /** SRD subclass id in shared/rules/classes. */
  subclass: string;
  subclassName: string;
  abilities: { strength: number; dexterity: number; constitution: number; intelligence: number; wisdom: number; charisma: number };
  hitDie: number;
  armorClass: number;
  /** Skill proficiencies, as Everdice stores them. */
  skills: string[];
  weapon: string;
  armor: string;
  shield: string | null;
  equipment: string[];
  /** As a companion: how they talk and what they want. */
  personality: string;
  motivation: string;
  appearance: string;
}

const mod = (n: number) => Math.floor((n - 10) / 2);

/** The same four as client/public/barrow/rules.js makeParty(). */
export const BARROW_HEROES: Record<BarrowHeroId, BarrowHero> = {
  brannoc: {
    id: "brannoc", name: "Brannoc", race: "Human", cls: "Fighter", subclass: "champion", subclassName: "Champion",
    abilities: { strength: 16, dexterity: 12, constitution: 15, intelligence: 10, wisdom: 13, charisma: 10 },
    hitDie: 10, armorClass: 18, skills: ["athletics", "perception", "intimidation", "survival"],
    weapon: "Longsword", armor: "Chain Mail", shield: "Shield", equipment: ["Longsword", "Chain Mail", "Shield", "Javelins (4)", "Backpack", "Bedroll", "Rations (5 days)", "Waterskin"],
    personality: "Steady, plain-spoken soldier who stands in front of his friends. Dry humour, few words.",
    motivation: "Keep the people behind him alive, and see the job finished properly.",
    appearance: "Broad human in chain mail with a dented shield and a longsword.",
  },
  ilsa: {
    id: "ilsa", name: "Ilsa", race: "High Elf", cls: "Wizard", subclass: "school_of_evocation", subclassName: "School of Evocation",
    abilities: { strength: 8, dexterity: 14, constitution: 13, intelligence: 16, wisdom: 12, charisma: 10 },
    hitDie: 6, armorClass: 12, skills: ["arcana", "history", "investigation", "perception"],
    weapon: "Quarterstaff", armor: "Robes", shield: null, equipment: ["Quarterstaff", "Robes", "Spellbook", "Component pouch", "Backpack", "Ink and quill"],
    personality: "Curious, precise and quietly fierce; reads every inscription twice.",
    motivation: "Learn what the barrow-king's people knew, and who else is digging for it.",
    appearance: "Slight high elf in travel-stained robes, spellbook at her hip.",
  },
  tam: {
    id: "tam", name: "Tam", race: "Lightfoot Halfling", cls: "Rogue", subclass: "thief", subclassName: "Thief",
    abilities: { strength: 10, dexterity: 16, constitution: 12, intelligence: 12, wisdom: 13, charisma: 14 },
    hitDie: 8, armorClass: 14, skills: ["stealth", "thieves_tools", "perception", "acrobatics", "investigation", "deception", "sleight_of_hand"],
    weapon: "Shortsword", armor: "Leather Armor", shield: null, equipment: ["Shortsword", "Shortbow", "Arrows (20)", "Leather Armor", "Thieves' tools", "Backpack", "Burglar's pack"],
    personality: "Cheerful, quick-fingered and nosy; jokes when nervous, never misses a loose stone.",
    motivation: "Fair coin for honest danger, and to see the world past Millbrook's road.",
    appearance: "Grinning halfling in dark leathers, a shortbow over one shoulder.",
  },
  wren: {
    id: "wren", name: "Wren", race: "Hill Dwarf", cls: "Cleric", subclass: "life_domain", subclassName: "Life Domain",
    abilities: { strength: 14, dexterity: 10, constitution: 14, intelligence: 10, wisdom: 16, charisma: 12 },
    hitDie: 8, armorClass: 18, skills: ["medicine", "insight", "religion", "persuasion"],
    weapon: "Mace", armor: "Chain Mail", shield: "Shield", equipment: ["Mace", "Chain Mail", "Shield", "Holy symbol of the Morning Lord", "Torches (5)", "Backpack", "Healer's kit"],
    personality: "Warm, stubborn and kind; prays out loud and means it.",
    motivation: "Bring the Morning Lord's light where the dead don't rest, and bring everyone home.",
    appearance: "Stocky hill dwarf in chain mail, a torch in one hand and a sun-disc on her shield.",
  },
};

export const BARROW_HERO_IDS = Object.keys(BARROW_HEROES) as BarrowHeroId[];
export const isBarrowHeroId = (v: unknown): v is BarrowHeroId => typeof v === "string" && v in BARROW_HEROES;

/** 5e: level 3 at 900 XP, level 4 at 2,700. The barrow is built for level 3. */
export const BARROW_LEVEL = 3;
const XP_MIN = 900;
const XP_MAX = 2699;
/** The most gold the barrow can give: purse, chests, the reward and the fallen. */
const GOLD_MAX = 400;
/** Potions: three to start, three in the chests. */
const POTIONS_MAX = 6;

export interface BarrowHandoff {
  heroId: BarrowHeroId;
  name: string;
  xp: number;
  gold: number;
  potions: number;
  ring: boolean;
  /** The other heroes still alive, who come along as companions. */
  companions: BarrowHeroId[];
  quests: { pell: boolean; camp: boolean; hens: boolean; boss: boolean };
}

const clampInt = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

/** A name as a player would type it: letters, numbers, spaces, ' and -; 2 to 24 characters. */
export function cleanHeroName(v: unknown, fallback: string): string {
  const s = typeof v === "string" ? v.replace(/[^A-Za-z0-9\u00C0-\u024F '\-]/g, "").replace(/\s+/g, " ").trim().slice(0, 24) : "";
  return s.length >= 2 ? s : fallback;
}

/** The game's hand-off, checked and clamped. Null when it isn't a hand-off at all. */
export function parseHandoff(raw: unknown): BarrowHandoff | null {
  const r = (raw && typeof raw === "object" ? raw : null) as any;
  if (!r || !r.hero || !isBarrowHeroId(r.hero.id)) return null;
  const heroId = r.hero.id as BarrowHeroId;
  const companions = (Array.isArray(r.companions) ? r.companions : [])
    .filter((c: unknown): c is BarrowHeroId => isBarrowHeroId(c) && c !== heroId)
    .filter((c: BarrowHeroId, i: number, a: BarrowHeroId[]) => a.indexOf(c) === i);
  const q = r.quests && typeof r.quests === "object" ? r.quests : {};
  return {
    heroId,
    name: cleanHeroName(r.hero.name, BARROW_HEROES[heroId].name),
    xp: clampInt(r.hero.xp, XP_MIN, XP_MAX, XP_MIN),
    gold: clampInt(r.gold, 0, GOLD_MAX, 0),
    potions: clampInt(r.potions, 0, POTIONS_MAX, 0),
    ring: r.ring === true,
    companions,
    quests: { pell: q.pell === true, camp: q.camp === true, hens: q.hens === true, boss: q.boss === true },
  };
}

/** Level-3 hit points by the PHB: max at level 1, then the fixed average, plus Con each level (+1/level for a hill dwarf). */
export function heroMaxHp(h: BarrowHero, level = BARROW_LEVEL): number {
  const con = mod(h.abilities.constitution);
  const dwarf = /hill dwarf/i.test(h.race) ? level : 0;
  return h.hitDie + (level - 1) * (Math.floor(h.hitDie / 2) + 1) + level * con + dwarf;
}

/** The Everdice character for the player's hero (insert shape for storage.createCharacter, minus userId). */
export function heroCharacter(h: BarrowHandoff) {
  const def = BARROW_HEROES[h.heroId];
  const maxHp = heroMaxHp(def);
  const accessory = h.ring ? "Ring of Protection" : null;
  return {
    name: h.name,
    race: def.race,
    class: def.cls,
    subclass: def.subclass,
    level: BARROW_LEVEL,
    experience: h.xp,
    background: "Folk Hero",
    alignment: "Neutral Good",
    ...def.abilities,
    hitPoints: maxHp,
    maxHitPoints: maxHp,
    armorClass: def.armorClass + (h.ring ? 1 : 0),
    skills: def.skills,
    equipment: [...def.equipment, ...(accessory ? [accessory] : [])],
    equippedWeapon: def.weapon,
    equippedArmor: def.armor,
    equippedShield: def.shield,
    equippedAccessory: accessory,
    gold: h.gold,
    consumables: h.potions ? [{ name: "Healing Potion", quantity: h.potions, type: "healing", effect: "Restores 2d4+2 HP", healDice: "2d4", healBonus: 2 }] : [],
    hitDiceRemaining: BARROW_LEVEL,
    appearance: def.appearance,
    backgroundStory: barrowBackstory(h),
  };
}

/** A companion NPC (insert shape for storage.createNpc, minus createdBy) for one of the others. */
export function heroCompanion(id: BarrowHeroId) {
  const def = BARROW_HEROES[id];
  const maxHp = heroMaxHp(def);
  return {
    name: def.name,
    race: def.race,
    occupation: `${def.cls} (${def.subclassName})`,
    personality: def.personality,
    motivation: def.motivation,
    appearance: def.appearance,
    isCompanion: true,
    companionType: def.cls === "Cleric" ? "support" : def.cls === "Wizard" ? "arcane" : def.cls === "Rogue" ? "skirmisher" : "defender",
    aiPersonality: `${def.personality} Fought beside the party in the Barrow Mouth below Millbrook.`,
    level: BARROW_LEVEL,
    hitPoints: maxHp,
    maxHitPoints: maxHp,
    armorClass: def.armorClass,
    ...def.abilities,
    skills: def.skills,
    equipment: def.equipment,
    equippedWeapon: def.weapon,
    equippedArmor: def.armor,
    equippedShield: def.shield,
    status: "conscious",
    isPublic: false,
  };
}

export function barrowBackstory(h: BarrowHandoff): string {
  const def = BARROW_HEROES[h.heroId];
  const deeds = [
    h.quests.boss ? "broke the goblins of the Barrow Mouth" : "went down into the Barrow Mouth",
    h.quests.pell ? "brought Mother Agna's son Pell home alive" : "",
    h.quests.camp ? "cleared the goblin camp on the east road for Captain Mara" : "",
    h.quests.hens ? "found Hobb's stolen hens" : "",
  ].filter(Boolean);
  return `${h.name}, a ${def.race.toLowerCase()} ${def.cls.toLowerCase()}, ${deeds.join(", ")} in the village of Millbrook.`;
}

/** The starter campaign that picks up where the barrow left off (body for POST /api/campaigns). */
export function barrowCampaign(h: BarrowHandoff) {
  const won = h.quests.boss && h.quests.pell;
  const hook = won
    ? `The goblins of the Barrow Mouth are broken and Pell is home, but the goblin boss had been paid in good silver stamped with a crest no one in Millbrook knows. Someone wanted the barrow opened. ${h.name} and their companions set out from Millbrook to find out who, and what they were digging for.`
    : `Goblins still haunt the Barrow Mouth east of Millbrook${h.quests.pell ? "" : ", and Mother Agna's son Pell has not come home"}. ${h.name} and their companions return to finish it, and to learn why goblins would dig in a dead king's tomb at all.`;
  return {
    title: `After the Barrow: ${h.name}`,
    description: hook,
    mainHook: hook,
    difficulty: "balanced",
    narrativeStyle: "descriptive",
    campaignLength: "quick",
    // New to D&D: the guided rails (they've just learned the basics in the barrow).
    isTutorial: true,
  };
}
