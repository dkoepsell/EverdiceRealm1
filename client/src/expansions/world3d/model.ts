/**
 * Everdice 3D: the scene description every 3D view is built from.
 *
 * An adapter turns one screen's real game data (a tactical grid, the
 * campaign's local map, a Delve room, the Wander hexes, a town) into a Scene3D;
 * one renderer draws any Scene3D. Adapters are pure functions, so they're
 * tested without a browser, and none of them decides anything about the game:
 * click targets carry the same ids the pixel and classic views use.
 */

export type Light3D = "day" | "dawn" | "dusk" | "night" | "dark" | "indoor";
export type Weather3D = "clear" | "overcast" | "rain" | "fog" | "storm";

export type Prop =
  | "wall" | "pillar" | "tree" | "pine" | "trees" | "rock" | "rubble" | "peak" | "reeds" | "crops" | "dune"
  | "door" | "door_locked" | "door_secret" | "stairs_up" | "stairs_down" | "chest" | "chest_open" | "trap" | "plate"
  | "well" | "house" | "tower" | "fence" | "fire" | "sconce" | "altar" | "tomb" | "table" | "bar" | "hearth" | "barrel"
  | "tent" | "stall" | "temple" | "keep" | "boat" | "pier" | "bones" | "sign" | "lectern" | "runes" | "lantern" | "town" | "gate" | "mine";

export interface Cell3D {
  x: number; z: number;
  shape?: "square" | "hex";
  /** Square side, or hex circumradius. */
  size?: number;
  /** Ground colour, #rrggbb. */
  ground: string;
  /** Ground height in units (a square is 1 unit = 5 ft). */
  h?: number;
  props?: Prop[];
  /** Colour for houses' roofs, walls' stone and so on. */
  tint?: string;
  /** Hover label. */
  label?: string;
  sub?: string;
  /** Click target id, passed back to the screen's own handler. */
  hit?: string;
  /** Not yet seen: drawn as dark fog, no props. */
  fog?: boolean;
  water?: boolean;
}

export type Look3D =
  | "fighter" | "wizard" | "rogue" | "cleric" | "ranger" | "paladin" | "barbarian" | "bard" | "monk" | "druid" | "warlock" | "sorcerer" | "adventurer"
  | "goblin" | "goblin_archer" | "goblin_boss" | "orc" | "bandit" | "cultist" | "knight" | "skeleton" | "zombie" | "ghost"
  | "wolf" | "rat" | "spider" | "bear" | "brute" | "villager" | "barkeep" | "elder" | "patron" | "minstrel" | "captain" | "priest";

export interface Fig3D {
  id: string;
  x: number; z: number; y?: number;
  look: Look3D;
  side: "party" | "foe" | "npc";
  name: string;
  sub?: string;
  hpPct?: number | null;
  out?: boolean;
  ring?: "me" | "target" | null;
  hit?: string;
  scale?: number;
  /** Carries a light (a torch-bearer). */
  torch?: boolean;
}

export interface Tint3D { x: number; z: number; color: string; op: number; shape?: "square" | "hex"; size?: number; h?: number; outline?: boolean }

export interface Scene3D {
  /** Identity of the place: the camera re-frames when it changes. */
  key: string;
  cells: Cell3D[];
  figures: Fig3D[];
  tints?: Tint3D[];
  /** Small dots on the ground (a planned path, a route). */
  marks?: Array<{ x: number; z: number; h?: number; color: string }>;
  light: Light3D;
  weather?: Weather3D;
  outdoor: boolean;
  /** Where the camera looks. */
  focus: { x: number; z: number };
  /** Name plates and HP bars over figures (fights). */
  plates?: boolean;
  /** How far the party's own light reaches underground, 0..1. */
  torchReach?: number;
  alt: string;
}

// ── who looks like what ─────────────────────────────────────────────────────

const HERO: Array<[RegExp, Look3D]> = [
  [/paladin/, "paladin"], [/barbarian/, "barbarian"], [/fighter|warrior|soldier|knight/, "fighter"], [/wizard|mage/, "wizard"], [/sorcer/, "sorcerer"],
  [/warlock|witch/, "warlock"], [/rogue|thief|assassin/, "rogue"], [/ranger|hunter|scout/, "ranger"], [/monk/, "monk"], [/druid/, "druid"],
  [/cleric|priest|healer/, "cleric"], [/bard|minstrel/, "bard"],
];
export function heroLook3D(cls?: string | null): Look3D {
  const a = String(cls ?? "").toLowerCase();
  for (const [re, l] of HERO) if (re.test(a)) return l;
  return "adventurer";
}
export function foeLook3D(name: string, art?: string | null): Look3D {
  const a = `${art ?? ""} ${name}`.toLowerCase();
  if (/skelet/.test(a)) return "skeleton";
  if (/zombie|ghoul|ghast|wight|mummy/.test(a)) return "zombie";
  if (/ghost|specter|spectre|wraith|banshee|shadow/.test(a)) return "ghost";
  if (/spider|beetle|scorpion/.test(a)) return "spider";
  if (/bear|owlbear/.test(a)) return "bear";
  if (/\brat\b|rat_|giant rat|rats/.test(a)) return "rat";
  if (/wolf|worg|dog|hyena|boar|panther|lion|cat\b|mastiff/.test(a)) return "wolf";
  if (/ogre|troll|giant|minotaur|ettin|golem/.test(a)) return "brute";
  if (/goblin boss|boss|chief|warlord/.test(a) && /goblin|hob|bug/.test(a)) return "goblin_boss";
  if (/goblin|kobold|imp/.test(a)) return /archer|bow|scout/.test(a) ? "goblin_archer" : "goblin";
  if (/orc|hobgoblin|bugbear|gnoll/.test(a)) return "orc";
  if (/cult|acolyte|necromancer|mage|priest|shaman|warlock/.test(a)) return "cultist";
  if (/knight|captain|guard|veteran|soldier/.test(a)) return "knight";
  return "bandit";
}

/** Pointy-top axial hex to world x/z (circumradius 1). */
export const hexXZ = (q: number, r: number, size = 1) => ({ x: size * Math.sqrt(3) * (q + r / 2), z: size * 1.5 * r });
export const hpWord = (pct: number | null | undefined) =>
  pct == null ? undefined : pct <= 0 ? "Down" : pct <= 0.25 ? "Badly hurt" : pct <= 0.5 ? "Bloodied" : pct < 1 ? "Wounded" : "Unhurt";
