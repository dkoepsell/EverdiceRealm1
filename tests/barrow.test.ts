/**
 * The Barrow Mouth hand-off (shared/barrow.ts).  npx tsx tests/barrow.test.ts
 */
import assert from "node:assert/strict";
import { BARROW_HEROES, BARROW_HERO_IDS, barrowCampaign, cleanHeroName, heroCharacter, heroCompanion, heroMaxHp, parseHandoff } from "../shared/barrow";
// @ts-ignore: the game's own rules, plain JS
import { makeParty } from "../client/public/barrow/rules.js";

let n = 0;
const ok = (c: unknown, m: string) => { assert.ok(c, m); n++; };

// The server's heroes are the game's heroes.
const game: any[] = makeParty();
for (const g of game) {
  const s = BARROW_HEROES[g.id as keyof typeof BARROW_HEROES];
  ok(s, `${g.id} exists on the server`);
  ok(s.race === g.race && s.cls === g.cls, `${g.id}: same race and class`);
  ok(heroMaxHp(s) === g.maxHp, `${g.id}: same max HP (${heroMaxHp(s)} vs ${g.maxHp})`);
  ok(s.armorClass === g.ac, `${g.id}: same AC`);
  const ab = g.ab;
  ok(s.abilities.strength === ab.str && s.abilities.dexterity === ab.dex && s.abilities.constitution === ab.con && s.abilities.intelligence === ab.int && s.abilities.wisdom === ab.wis && s.abilities.charisma === ab.cha, `${g.id}: same ability scores`);
}
ok(BARROW_HERO_IDS.length === 4, "four heroes");

// The hand-off is checked and clamped: a browser can't hand over more than the barrow gives.
const fair = parseHandoff({ hero: { id: "tam", name: "Pip  Underbough!", xp: 1450 }, companions: ["brannoc", "wren", "tam", "nobody", "wren"], gold: 212.7, potions: 4, ring: true, quests: { pell: true, boss: true } })!;
ok(fair.heroId === "tam" && fair.name === "Pip Underbough", "name cleaned");
ok(fair.companions.join(",") === "brannoc,wren", "companions: only the others, once each");
ok(fair.xp === 1450 && fair.gold === 212 && fair.potions === 4 && fair.ring, "fair values kept");
const greedy = parseHandoff({ hero: { id: "brannoc", name: "x", xp: 99999 }, gold: 1e9, potions: 50 })!;
ok(greedy.xp === 2699 && greedy.gold === 400 && greedy.potions === 6, "clamped to what the barrow can give (and below level 4)");
ok(greedy.name === "Brannoc", "a too-short name falls back to the hero's");
ok(parseHandoff({ hero: { id: "drizzt" } }) === null && parseHandoff(null) === null && parseHandoff("x") === null, "not a hand-off");
ok(cleanHeroName("<script>alert(1)</script>", "Wren") === "scriptalert1script", "markup can't get through");
ok(cleanHeroName("Zoë O'Hara-Vale", "Wren") === "Zoë O'Hara-Vale", "accents, apostrophes and hyphens are fine");

// The character, companions and campaign.
const ch = heroCharacter(fair);
ok(ch.class === "Rogue" && ch.subclass === "thief" && ch.level === 3 && ch.experience === 1450, "a level-3 Thief");
ok(ch.armorClass === 15 && ch.equippedAccessory === "Ring of Protection", "the ring adds 1 AC");
ok(ch.skills.includes("stealth") && ch.consumables[0].quantity === 4 && ch.gold === 212, "skills, potions and gold carried");
ok(/brought Mother Agna's son Pell home/.test(ch.backgroundStory), "the backstory remembers what they did");
const comp = heroCompanion("wren");
ok(comp.isCompanion && comp.occupation.startsWith("Cleric") && comp.maxHitPoints === 27, "Wren comes along as a level-3 cleric companion");
const camp = barrowCampaign(fair);
ok(camp.campaignLength === "quick" && camp.isTutorial && /Pip Underbough/.test(camp.title) && /crest no one in Millbrook knows/.test(camp.mainHook), "the starter campaign picks up after the barrow");
ok(/has not come home/.test(barrowCampaign({ ...fair, quests: { pell: false, camp: false, hens: false, boss: false } }).mainHook), "unfinished business if they left early");

console.log(`barrow: all passed (${n} checks)`);
