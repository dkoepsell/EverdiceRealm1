// Everdice 3D: the D&D 5e rules engine. Pure functions and data, no rendering.
// SRD 5.1 rules: d20 tests, advantage, proficiency, criticals, saves, spell slots,
// concentration, death saves, opportunity attacks, short and long rests.

export const rnd = (n) => Math.floor(Math.random() * n) + 1;
export const mod = (score) => Math.floor((score - 10) / 2);
export const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);

/** Roll "2d6+3" style dice. crit doubles the dice, not the bonus. */
export function roll(expr, crit = false) {
  const m = String(expr).replace(/\s/g, "").match(/^(\d*)d(\d+)([+-]\d+)?$/);
  if (!m) { const n = parseInt(expr, 10) || 0; return { total: n, rolls: [], bonus: n, text: `${n}` }; }
  const count = (parseInt(m[1] || "1", 10)) * (crit ? 2 : 1), sides = parseInt(m[2], 10), bonus = parseInt(m[3] || "0", 10);
  const rolls = Array.from({ length: count }, () => rnd(sides));
  const total = Math.max(0, rolls.reduce((a, b) => a + b, 0) + bonus);
  return { total, rolls, bonus, text: `${count}d${sides}${bonus ? sign(bonus) : ""} [${rolls.join(",")}]${bonus ? sign(bonus) : ""} = ${total}` };
}

/** A d20 with advantage (+1), disadvantage (-1) or neither (0). lucky: halflings reroll natural 1s. */
export function d20(adv = 0, lucky = false) {
  const one = () => { let r = rnd(20); if (lucky && r === 1) r = rnd(20); return r; };
  const a = one(), b = adv ? one() : null;
  const nat = adv > 0 ? Math.max(a, b) : adv < 0 ? Math.min(a, b) : a;
  return { nat, text: b == null ? `d20 ${a}` : `d20 ${adv > 0 ? "adv" : "dis"} ${a}/${b}` };
}

export const ABIL = ["str", "dex", "con", "int", "wis", "cha"];
export const ABIL_NAME = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
export const SKILLS = {
  acrobatics: "dex", animal_handling: "wis", arcana: "int", athletics: "str", deception: "cha", history: "int",
  insight: "wis", intimidation: "cha", investigation: "int", medicine: "wis", nature: "int", perception: "wis",
  performance: "cha", persuasion: "cha", religion: "int", sleight_of_hand: "dex", stealth: "dex", survival: "wis", thieves_tools: "dex",
};
export const SKILL_NAME = (k) => k.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ").replace("Of", "of").replace("Thieves Tools", "Thieves' Tools");
export const prof = (level) => 2 + Math.floor((level - 1) / 4);

// ── The party: four level-3 characters built by the Player's Handbook rules ──
export function makeParty() {
  return [
    pc({ id: "brannoc", name: "Brannoc", race: "Human", cls: "Fighter", sub: "Champion", color: 0x5b6ee1, look: "fighter",
      ab: { str: 16, dex: 12, con: 15, int: 10, wis: 13, cha: 10 }, hd: 10, ac: 18, acText: "chain mail, shield", speed: 6,
      saves: ["str", "con"], skills: ["athletics", "perception", "intimidation", "survival"],
      attacks: [{ name: "Longsword", ab: "str", dmg: "1d8", type: "slashing", reach: 1 }, { name: "Javelin", ab: "str", dmg: "1d6", type: "piercing", range: [6, 24], thrown: true }],
      features: { secondWind: 1, actionSurge: 1, critOn: 19 } }),
    pc({ id: "ilsa", name: "Ilsa", race: "High Elf", cls: "Wizard", sub: "Evocation", color: 0x76428a, look: "wizard",
      ab: { str: 8, dex: 14, con: 13, int: 16, wis: 12, cha: 10 }, hd: 6, ac: 12, acText: "no armor", speed: 6,
      saves: ["int", "wis"], skills: ["arcana", "history", "investigation", "perception"], darkvision: true,
      attacks: [{ name: "Quarterstaff", ab: "str", dmg: "1d6", type: "bludgeoning", reach: 1 }],
      casting: "int", slots: { 1: 4, 2: 2 }, spells: ["fire_bolt", "magic_missile", "sleep", "burning_hands", "scorching_ray", "shield"] }),
    pc({ id: "tam", name: "Tam", race: "Lightfoot Halfling", cls: "Rogue", sub: "Thief", color: 0x37946e, look: "rogue",
      ab: { str: 10, dex: 16, con: 12, int: 12, wis: 13, cha: 14 }, hd: 8, ac: 14, acText: "leather armor", speed: 5, lucky: true,
      saves: ["dex", "int"], skills: ["stealth", "thieves_tools", "perception", "acrobatics", "investigation", "deception", "sleight_of_hand"],
      expertise: ["stealth", "thieves_tools"],
      attacks: [{ name: "Shortsword", ab: "dex", dmg: "1d6", type: "piercing", reach: 1, finesse: true }, { name: "Shortbow", ab: "dex", dmg: "1d6", type: "piercing", range: [16, 64] }],
      features: { sneak: "2d6", cunning: true } }),
    pc({ id: "wren", name: "Wren", race: "Hill Dwarf", cls: "Cleric", sub: "Life", color: 0xe8dcc0, look: "cleric",
      ab: { str: 14, dex: 10, con: 14, int: 10, wis: 16, cha: 12 }, hd: 8, ac: 18, acText: "chain mail, shield", speed: 5, hpBonus: 3, darkvision: true,
      saves: ["wis", "cha"], skills: ["medicine", "insight", "religion", "persuasion"],
      attacks: [{ name: "Mace", ab: "str", dmg: "1d6", type: "bludgeoning", reach: 1 }],
      features: { channel: 1 }, casting: "wis", slots: { 1: 4, 2: 2 }, spells: ["sacred_flame", "guiding_bolt", "bless", "cure_wounds", "healing_word", "spiritual_weapon"] }),
  ];
}

function pc(o) {
  const level = 3, conMod = mod(o.ab.con);
  const maxHp = o.hd + (level - 1) * (Math.floor(o.hd / 2) + 1) + level * conMod + (o.hpBonus ?? 0);
  return {
    kind: "pc", level, xp: 900, gold: 15, ...o, maxHp, hp: maxHp, temp: 0,
    hitDice: level, slotsMax: { ...(o.slots ?? {}) }, slots: { ...(o.slots ?? {}) },
    uses: { ...(o.features ?? {}) }, conditions: {}, deathSaves: { ok: 0, fail: 0 }, dead: false,
    inventory: [{ id: "potion", name: "Potion of Healing", qty: 1 }],
  };
}

export const abilityMod = (c, a) => mod(c.ab[a]);
export function skillBonus(c, skill) {
  const a = SKILLS[skill];
  let b = mod(c.ab[a]);
  if (c.skills?.includes(skill)) b += prof(c.level) * (c.expertise?.includes(skill) ? 2 : 1);
  return b;
}
export const saveBonus = (c, a) => (c.kind === "pc" ? mod(c.ab[a]) + (c.saves.includes(a) ? prof(c.level) : 0) : (c.saveBonus?.[a] ?? mod(c.ab[a])));
export const passive = (c, skill) => 10 + skillBonus(c, skill);
export const spellDC = (c) => 8 + prof(c.level) + mod(c.ab[c.casting]);
export const spellAtk = (c) => prof(c.level) + mod(c.ab[c.casting]);
export const initBonus = (c) => mod(c.ab.dex);

export function attackBonus(c, atk) {
  if (c.kind !== "pc") return atk.hit;
  const a = atk.finesse ? (mod(c.ab.dex) > mod(c.ab.str) ? "dex" : "str") : atk.ab;
  return mod(c.ab[a]) + prof(c.level) + (c.conditions.bless ? 0 : 0);
}
export function damageExpr(c, atk) {
  if (c.kind !== "pc") return atk.dmg;
  const a = atk.finesse ? (mod(c.ab.dex) > mod(c.ab.str) ? "dex" : "str") : atk.ab;
  const m = mod(c.ab[a]);
  return `${atk.dmg}${m ? sign(m) : ""}`;
}

/** An ability check or skill check. Returns {total, nat, text, success}. */
export function check(c, what, dc, adv = 0) {
  const isSkill = !!SKILLS[what];
  const b = isSkill ? skillBonus(c, what) : mod(c.ab[what]);
  const r = d20(adv, c.lucky);
  const total = r.nat + b;
  const label = isSkill ? SKILL_NAME(what) : ABIL_NAME[what];
  return { total, nat: r.nat, success: dc == null ? null : total >= dc, text: `${c.name}: ${label} ${r.text} ${sign(b)} = ${total}${dc != null ? ` vs DC ${dc}` : ""}` };
}

/** A saving throw. Bless adds 1d4. */
export function save(c, a, dc, adv = 0) {
  let b = saveBonus(c, a);
  let bless = 0;
  if (c.conditions?.bless) bless = rnd(4);
  const r = d20(adv, c.lucky);
  const total = r.nat + b + bless;
  return { total, success: total >= dc, text: `${c.name}: ${ABIL_NAME[a]} save ${r.text} ${sign(b)}${bless ? ` +${bless} bless` : ""} = ${total} vs DC ${dc}` };
}

// ── Spells (SRD) ────────────────────────────────────────────────────────────
export const SPELLS = {
  fire_bolt: { name: "Fire Bolt", level: 0, kind: "attack", range: 24, dmg: (c) => (c.level >= 5 ? "2d10" : "1d10"), type: "fire", desc: "Ranged spell attack, 120 ft, 1d10 fire." },
  sacred_flame: { name: "Sacred Flame", level: 0, kind: "save", save: "dex", range: 12, dmg: () => "1d8", type: "radiant", desc: "Dex save or 1d8 radiant, 60 ft. No benefit from cover." },
  magic_missile: { name: "Magic Missile", level: 1, kind: "missiles", range: 24, desc: "Three darts, each 1d4+1 force, never miss. 120 ft." },
  sleep: { name: "Sleep", level: 1, kind: "sleep", range: 18, radius: 4, desc: "5d8 hit points of creatures fall asleep, weakest first, within 20 ft of a creature you choose. Undead are unaffected. It does not spare your friends." },
  burning_hands: { name: "Burning Hands", level: 1, kind: "cone", save: "dex", range: 3, dmg: () => "3d6", type: "fire", desc: "15-ft cone. Dex save for half of 3d6 fire." },
  shield: { name: "Shield", level: 1, kind: "reaction", desc: "Reaction: +5 AC until your next turn (cast when hit)." },
  scorching_ray: { name: "Scorching Ray", level: 2, kind: "rays", range: 24, desc: "Three rays, each a ranged spell attack for 2d6 fire." },
  guiding_bolt: { name: "Guiding Bolt", level: 1, kind: "attack", range: 24, dmg: () => "4d6", type: "radiant", mark: true, desc: "Ranged spell attack, 4d6 radiant. The next attack against the target has advantage." },
  bless: { name: "Bless", level: 1, kind: "bless", conc: true, desc: "Concentration, 1 minute. Up to three allies add 1d4 to attack rolls and saving throws." },
  cure_wounds: { name: "Cure Wounds", level: 1, kind: "heal", range: 1, heal: (c, lvl) => `${lvl}d8+${mod(c.ab[c.casting]) + 2 + lvl}`, desc: "Touch. Heal 1d8 + Wis + Disciple of Life (2 + spell level)." },
  healing_word: { name: "Healing Word", level: 1, kind: "heal", bonus: true, range: 12, heal: (c, lvl) => `${lvl}d4+${mod(c.ab[c.casting]) + 2 + lvl}`, desc: "Bonus action, 60 ft. Heal 1d4 + Wis + Disciple of Life." },
  spiritual_weapon: { name: "Spiritual Weapon", level: 2, kind: "spiritual", bonus: true, range: 12, desc: "Bonus action: a floating weapon attacks (spell attack, 1d8 + Wis force) and can again each turn as a bonus action, for 1 minute." },
};

// ── Monsters (SRD 5.1 stat blocks) ──────────────────────────────────────────
const M = {
  goblin: { name: "Goblin", ac: 15, hp: "2d6", ab: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }, speed: 6, xp: 50, look: "goblin", stealth: 6,
    attacks: [{ name: "Scimitar", hit: 4, dmg: "1d6+2", type: "slashing", reach: 1 }, { name: "Shortbow", hit: 4, dmg: "1d6+2", type: "piercing", range: [16, 64] }], nimble: true, darkvision: true },
  goblin_archer: { base: "goblin", name: "Goblin Archer", prefersRange: true },
  goblin_boss: { name: "Goblin Boss", ac: 17, hp: "6d6", ab: { str: 10, dex: 14, con: 10, int: 10, wis: 8, cha: 10 }, speed: 6, xp: 200, look: "goblin_boss",
    attacks: [{ name: "Scimitar", hit: 4, dmg: "1d6+2", type: "slashing", reach: 1 }, { name: "Javelin", hit: 2, dmg: "1d6", type: "piercing", range: [6, 24] }], multiattack: 2, nimble: true, darkvision: true },
  wolf: { name: "Wolf", ac: 13, hp: "2d8+2", ab: { str: 12, dex: 15, con: 12, int: 3, wis: 12, cha: 6 }, speed: 8, xp: 50, look: "wolf",
    attacks: [{ name: "Bite", hit: 4, dmg: "2d4+2", type: "piercing", reach: 1, knockdown: 11 }], pack: true },
  skeleton: { name: "Skeleton", ac: 13, hp: "2d8+4", ab: { str: 10, dex: 14, con: 15, int: 6, wis: 8, cha: 5 }, speed: 6, xp: 50, look: "skeleton", undead: true,
    attacks: [{ name: "Shortsword", hit: 4, dmg: "1d6+2", type: "piercing", reach: 1 }, { name: "Shortbow", hit: 4, dmg: "1d6+2", type: "piercing", range: [16, 64] }], vulnerable: ["bludgeoning"], immune: ["poison"] },
  zombie: { name: "Zombie", ac: 8, hp: "3d8+9", ab: { str: 13, dex: 6, con: 16, int: 3, wis: 6, cha: 5 }, speed: 4, xp: 50, look: "zombie", undead: true, saveBonus: { wis: 0 },
    attacks: [{ name: "Slam", hit: 3, dmg: "1d6+1", type: "bludgeoning", reach: 1 }], fortitude: true, immune: ["poison"] },
  giant_rat: { name: "Giant Rat", ac: 12, hp: "2d6", ab: { str: 7, dex: 15, con: 11, int: 2, wis: 10, cha: 4 }, speed: 6, xp: 25, look: "rat",
    attacks: [{ name: "Bite", hit: 4, dmg: "1d4+2", type: "piercing", reach: 1 }], pack: true },
  bandit: { name: "Bandit", ac: 12, hp: "2d8+2", ab: { str: 11, dex: 12, con: 12, int: 10, wis: 10, cha: 10 }, speed: 6, xp: 25, look: "bandit",
    attacks: [{ name: "Scimitar", hit: 3, dmg: "1d6+1", type: "slashing", reach: 1 }, { name: "Light Crossbow", hit: 3, dmg: "1d8+1", type: "piercing", range: [16, 64] }] },
};
export const MONSTERS = M;

let mid = 0;
export function makeMonster(key, extra = {}) {
  const def0 = M[key];
  const def = def0.base ? { ...M[def0.base], ...def0 } : def0;
  const hp = roll(def.hp).total;
  return { kind: "monster", key, id: `${key}-${++mid}`, ...JSON.parse(JSON.stringify(def)), maxHp: hp, hp, conditions: {}, ...extra };
}

/** Damage after resistances and vulnerabilities. */
export function applyDamageType(target, amount, type) {
  if (target.immune?.includes(type)) return { amount: 0, note: "immune" };
  if (target.vulnerable?.includes(type)) return { amount: amount * 2, note: "vulnerable" };
  if (target.resist?.includes(type)) return { amount: Math.floor(amount / 2), note: "resists" };
  return { amount, note: "" };
}

export const XP_LEVELS = [0, 300, 900, 2700, 6500];
export const CR_XP = (m) => m.xp ?? 0;
