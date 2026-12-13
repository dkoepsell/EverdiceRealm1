/**
 * What each rule's public page adds to its explainer (shared/rules/ruleExplainers.ts):
 * a search-friendly description, a worked example with real numbers, the rules it
 * leads to, where it sits on the rules index, and which "try it" widget (if any)
 * shows it live. Server-rendered for crawlers (server/seo.ts) and drawn by
 * client/src/pages/rules.tsx.
 *
 * Numbers follow the SRD 5.1. Keep `example` to plain prose: it is written into
 * the page's HTML before JavaScript runs.
 */
import type { TryItKind } from "./tryIt";

export type RuleCategory = "checks" | "combat" | "magic" | "rest" | "character";

export const RULE_CATEGORIES: { id: RuleCategory; title: string; blurb: string }[] = [
  { id: "checks", title: "Rolling the d20", blurb: "Ability checks, saving throws, advantage and the bonuses that go on top." },
  { id: "combat", title: "Combat", blurb: "Your turn, moving, attacking, cover, and what happens at 0 hit points." },
  { id: "magic", title: "Spellcasting", blurb: "Slots, cantrips, spell attacks and save DCs, concentration and rituals." },
  { id: "rest", title: "Rest and recovery", blurb: "Short and long rests, Hit Dice, exhaustion and leveling up." },
  { id: "character", title: "Your character", blurb: "Background features and alignment." },
];

export interface RulePage {
  category: RuleCategory;
  /** Meta description: 120-160 characters, leads with what people search for. */
  description: string;
  /** A worked example at the table, with numbers. */
  example: string;
  /** Explainer ids to read next. */
  related: string[];
  /** Live widget on the page, with the starting numbers it shows. */
  tryIt?: { kind: TryItKind; preset?: Record<string, number | string | boolean> };
}

export const RULE_PAGES: Record<string, RulePage> = {
  ability_check: {
    category: "checks",
    description: "How ability checks work in D&D 5e: roll a d20, add your modifier and proficiency, and meet the DC. Typical DCs and a worked example.",
    example: "Mira the rogue tries to pick a lock. The DM sets DC 15. She rolls a d20 and gets 11, adds her Dexterity modifier (+3) and her proficiency bonus (+2) because she's proficient with thieves' tools: 11 + 3 + 2 = 16. That meets the DC, so the lock clicks open.",
    related: ["advantage", "proficiency", "passive_check", "failure_cost"],
    tryIt: { kind: "check", preset: { mod: 3, prof: 2, useProf: true, dc: 15, mode: "normal", label: "Pick the lock (Dexterity)" } },
  },
  passive_check: {
    category: "checks",
    description: "Passive checks in D&D 5e explained: 10 + your modifier + proficiency, compared to the DC without rolling. How passive Perception spots traps.",
    example: "A tripwire crosses the corridor with a DC 13 to notice it. Tobin has Wisdom +2 and is proficient in Perception (+2), so his passive Perception is 10 + 2 + 2 = 14. Nobody rolls: 14 beats 13, and the DM tells him he spots the wire.",
    related: ["ability_check", "hazard", "advantage"],
    tryIt: { kind: "passive", preset: { mod: 2, prof: 2, useProf: true, dc: 13, mode: "normal" } },
  },
  advantage: {
    category: "checks",
    description: "Advantage and disadvantage in D&D 5e: roll two d20s and keep the higher or lower. Why they don't stack, how they cancel, and a live roller.",
    example: "Hidden in the shadows, Kael attacks an orc who can't see him, so he has advantage. He rolls two d20s, getting 6 and 17, and keeps the 17. If the orc had also been behind thick fog that gave Kael disadvantage, the two would cancel and he would roll a single d20.",
    related: ["help", "inspiration", "sneak_attack", "ranged_attack"],
    tryIt: { kind: "check", preset: { mod: 4, prof: 2, useProf: true, dc: 13, mode: "advantage", label: "Attack the orc (AC 13)" } },
  },
  inspiration: {
    category: "checks",
    description: "Inspiration in D&D 5e: how the DM awards it for playing your character, and how spending it gives advantage on one roll.",
    example: "Brother Aldous refuses a bribe because his ideal is honesty, and the DM awards him Inspiration. Later he has to resist a ghoul's paralyzing touch. He spends Inspiration before rolling the Constitution save, rolls two d20s, and keeps the higher.",
    related: ["advantage", "background_feature", "alignment"],
    tryIt: { kind: "check", preset: { mod: 1, prof: 2, useProf: true, dc: 10, mode: "advantage", label: "Constitution save with Inspiration" } },
  },
  help: {
    category: "checks",
    description: "The Help action in D&D 5e: an ally spends their action so your next check for that task has advantage. When it works and a worked example.",
    example: "The party needs to lift a fallen portcullis (DC 15 Strength). Grunda makes the check while Pip uses his action to Help, so Grunda rolls two d20s and keeps the higher: a 4 and a 13. With her +3 Strength the 13 becomes 16, and the gate rises.",
    related: ["advantage", "ability_check", "action_economy"],
    tryIt: { kind: "check", preset: { mod: 3, prof: 0, useProf: false, dc: 15, mode: "advantage", label: "Lift the portcullis with help" } },
  },
  proficiency: {
    category: "checks",
    description: "Proficiency bonus in D&D 5e by level (+2 to +6), and exactly which rolls it adds to: skills, weapon attacks, saving throws and spells.",
    example: "A 5th-level fighter has a +3 proficiency bonus. Swinging a longsword she's proficient with, she adds Strength +4 and proficiency +3, so her attack is d20 + 7. On an Arcana check, a skill she isn't proficient in, she only adds her Intelligence modifier.",
    related: ["expertise", "ability_check", "saving_throw", "level_up"],
    tryIt: { kind: "proficiency", preset: { level: 5 } },
  },
  expertise: {
    category: "checks",
    description: "Expertise in D&D 5e: Rogues and Bards double their proficiency bonus on chosen skills. What it adds at each level, with an example.",
    example: "A 1st-level rogue with Expertise in Stealth and Dexterity +3 adds 3 + (2 × 2) = +7 to Stealth checks. Another character with the same Dexterity and plain proficiency adds +5. At 5th level, when proficiency rises to +3, the rogue's Stealth goes to +9.",
    related: ["proficiency", "ability_check", "sneak_attack"],
    tryIt: { kind: "check", preset: { mod: 3, prof: 4, profLabel: "Expertise (2 × proficiency)", useProf: true, dc: 15, mode: "normal", label: "Sneak past the guard (Stealth with Expertise)" } },
  },
  failure_cost: {
    category: "checks",
    description: "Failing forward in D&D: how a failed check can still move the story, with progress at a cost or a new complication. Table advice for DMs.",
    example: "Lira fails a DC 15 check to climb the tower wall with a 12. Instead of \"you can't\", the DM says she makes it to the window but drops her lantern, which smashes in the courtyard below. The guards are coming, and the story is moving.",
    related: ["ability_check", "hazard"],
  },
  level_up: {
    category: "rest",
    description: "Leveling up in D&D 5e: hit points from your Hit Die plus Constitution, new class features, Ability Score Improvements, and milestone leveling.",
    example: "Rook, a fighter with Constitution +2, reaches 2nd level. He rolls his d10 Hit Die and gets 7, then adds +2, so his maximum hit points go up by 9. He could take the fixed average instead: 6 + 2 = 8. He also gains Action Surge.",
    related: ["proficiency", "short_rest", "long_rest"],
    tryIt: { kind: "dice", preset: { dice: 1, sides: 10, bonus: 2, label: "New hit points (d10 + Con)" } },
  },
  short_rest: {
    category: "rest",
    description: "Short rests in D&D 5e: one hour of downtime where you spend Hit Dice to heal. How Hit Dice work and how many come back.",
    example: "After a fight, the party takes an hour. Sela the wizard is down 9 hit points and has a d6 Hit Die and Constitution +1. She spends one Hit Die, rolls 4, and adds 1 to regain 5. She spends a second, rolls 5, regains 6, and is back to full.",
    related: ["long_rest", "level_up", "healing_potion"],
    tryIt: { kind: "dice", preset: { dice: 1, sides: 6, bonus: 1, label: "Spend a Hit Die (d6 + Con)" } },
  },
  long_rest: {
    category: "rest",
    description: "Long rests in D&D 5e: 8 hours that restore all hit points and spell slots and half your Hit Dice. What comes back and what doesn't.",
    example: "A 6th-level cleric ends a long rest. She is back to full hit points, gets every spell slot back, and regains 3 of her 6 Hit Dice (half her total). If she had spent only 2 Hit Dice, she gets both back.",
    related: ["short_rest", "spell_slots", "exhaustion", "prepared_spells"],
  },
  sneak_attack: {
    category: "combat",
    description: "Sneak Attack in D&D 5e: extra damage once per turn with advantage or an ally next to the target. Damage dice by Rogue level and a roller.",
    example: "A 5th-level rogue hits a bandit with a shortsword while her friend stands right beside it. She deals 1d6 + 3 for the sword plus 3d6 Sneak Attack, because her Sneak Attack is 1d6 at 1st level and grows by 1d6 every odd level.",
    related: ["advantage", "action_economy", "expertise"],
    tryIt: { kind: "sneakAttack", preset: { level: 5 } },
  },
  action_economy: {
    category: "combat",
    description: "Your turn in D&D 5e combat: movement, one action, a bonus action if a feature gives one, and one reaction per round. Actions you can take.",
    example: "On his turn a rogue moves 15 feet to an enemy, takes the Attack action, then uses Cunning Action as his bonus action to Disengage and moves the rest of his speed away. Later, on an enemy's turn, he uses his reaction for an opportunity attack.",
    related: ["movement", "opportunity_attack", "help", "use_object"],
  },
  opportunity_attack: {
    category: "combat",
    description: "Opportunity attacks in D&D 5e: when an enemy leaves your reach you can use your reaction to attack. How Disengage avoids them.",
    example: "A goblin standing next to Torvald runs off to stab the wizard. As it leaves his reach, Torvald uses his reaction to swing his axe at it once. If the goblin had taken the Disengage action first, it could have walked away safely.",
    related: ["action_economy", "movement", "bloodied"],
  },
  movement: {
    category: "combat",
    description: "Movement on a D&D 5e battle map: 5-foot squares, speed 30 feet (6 squares), diagonals, difficult terrain, and moving through allies.",
    example: "With 30 feet of speed, a halfling can move 6 squares. If 2 of those squares are rubble (difficult terrain), they cost 10 feet each, so she can cover 2 rubble squares and 2 clear ones. She can move 10 feet, attack, and then use the rest.",
    related: ["action_economy", "opportunity_attack", "cover"],
    tryIt: { kind: "movement", preset: { speed: 30, difficult: 2 } },
  },
  ranged_attack: {
    category: "combat",
    description: "Ranged attacks in D&D 5e: normal and long range, disadvantage past normal range or with an enemy next to you, and cover for targets.",
    example: "A shortbow has a range of 80/320. An archer shooting at a wolf 100 feet away is past normal range, so she rolls with disadvantage: 15 and 8, and she keeps the 8. With her +5 attack bonus that's 13, which just meets the wolf's AC of 13, so the arrow hits.",
    related: ["advantage", "cover", "spell_attack"],
    tryIt: { kind: "attack", preset: { bonus: 5, ac: 13, cover: 0, mode: "disadvantage", label: "Shoot at long range" } },
  },
  area_of_effect: {
    category: "magic",
    description: "Areas of effect in D&D 5e: spheres, cones, cubes and lines. Everyone inside makes the save, allies too. How to place them well.",
    example: "A wizard casts Burning Hands, a 15-foot cone. Three goblins and the party's fighter are inside it. All four make a Dexterity saving throw against the wizard's spell save DC, so the fighter is at risk too. Stepping to one side first would have kept her out.",
    related: ["spell_save_dc", "saving_throw", "cover"],
  },
  concentration: {
    category: "magic",
    description: "Concentration in D&D 5e: one spell at a time, and a Constitution save (DC 10 or half the damage) when you're hit. Calculator included.",
    example: "A cleric is concentrating on Bless when an ogre hits her for 13 damage. Half of 13 is 6, which is lower than 10, so the DC is 10. She rolls a Constitution save: 8 + 2 = 10, and Bless holds. If the hit had been 24, the DC would have been 12.",
    related: ["saving_throw", "spell_slots", "cantrips"],
    tryIt: { kind: "concentration", preset: { damage: 13, mod: 2 } },
  },
  saving_throw: {
    category: "checks",
    description: "Saving throws in D&D 5e: resisting traps, poison and spells with a d20 + ability + proficiency. Which ability each save uses, with a roller.",
    example: "A fireball explodes around Vex. The wizard's spell save DC is 14. Vex rolls a Dexterity save: 10 + Dexterity +3 + proficiency +2 = 15. He succeeds and takes half the fire damage instead of all of it.",
    related: ["spell_save_dc", "ability_check", "hazard", "concentration"],
    tryIt: { kind: "check", preset: { mod: 3, prof: 2, useProf: true, dc: 14, mode: "normal", label: "Dexterity save against a fireball" } },
  },
  hazard: {
    category: "combat",
    description: "Traps and hazards in D&D 5e: noticing them with passive Perception or Investigation, saving throws when they trigger, and setting DCs.",
    example: "A pressure plate fires poison darts (DC 15 to spot, DC 13 Dexterity save). Nobody's passive Perception reaches 15, so the rogue steps on it. She rolls a Dexterity save of 14 and dodges the darts. A 12 would have meant taking the damage.",
    related: ["passive_check", "saving_throw", "failure_cost"],
    tryIt: { kind: "check", preset: { mod: 3, prof: 2, useProf: true, dc: 13, mode: "normal", label: "Dexterity save against poison darts" } },
  },
  background_feature: {
    category: "character",
    description: "Background features in D&D 5e: the out-of-combat perks from Acolyte, Criminal, Sage, Soldier and more, and how they work with no roll.",
    example: "The party needs a place to hide in a strange city. Brother Aldous has the Acolyte background, whose feature is Shelter of the Faithful. He goes to the local temple of his faith, and the priests take the party in for free. Nobody rolls anything.",
    related: ["alignment", "inspiration"],
  },
  alignment: {
    category: "character",
    description: "Alignment in D&D 5e explained: the lawful to chaotic and good to evil axes, the nine alignments, and why it describes your character without limiting them.",
    example: "A chaotic good ranger breaks a prisoner out of a corrupt lord's jail because the law there is unjust and the prisoner is innocent. Alignment didn't decide that for her. It's a shorthand for who she is: free-spirited, and on the side of others.",
    related: ["background_feature", "inspiration"],
  },
  cover: {
    category: "combat",
    description: "Cover in D&D 5e: half cover gives +2 AC and Dex saves, three-quarters +5, total cover blocks targeting. Try it against an attack roll.",
    example: "A bandit with AC 12 crouches behind a low wall, which is half cover, so he counts as AC 14. An archer with +5 to hit rolls 8, for a total of 13. Without the wall that would hit; with it, the arrow strikes stone.",
    related: ["ranged_attack", "movement", "area_of_effect"],
    tryIt: { kind: "attack", preset: { bonus: 5, ac: 12, cover: 2, mode: "normal", label: "Shoot at the bandit behind the wall" } },
  },
  shove: {
    category: "combat",
    description: "Shoving in D&D 5e: replace an attack with a Strength (Athletics) check against the target's Athletics or Acrobatics to knock it prone or push it.",
    example: "A cultist stands at the edge of a pit. Grunda uses one of her attacks to shove: she rolls Athletics and gets 16. The cultist rolls Acrobatics and gets 11. Grunda wins and pushes him 5 feet, straight into the pit.",
    related: ["action_economy", "use_object", "movement"],
  },
  use_object: {
    category: "combat",
    description: "The Use an Object action in D&D 5e: cutting ropes, tipping braziers and interacting with the scene in combat instead of attacking.",
    example: "Three skeletons stand under a chandelier. Instead of attacking, Pip takes the Use an Object action to cut its rope with a DC 12 Dexterity check, and makes it. The DM has the skeletons make Dexterity saves as it crashes down on them.",
    related: ["action_economy", "shove", "saving_throw"],
  },
  death_saves: {
    category: "combat",
    description: "Death saving throws in D&D 5e: at 0 HP roll a d20 each turn, 10+ succeeds, 3 successes stabilize, 3 failures kill. Natural 1 and 20 rules, with a simulator.",
    example: "Kael drops to 0 hit points. On his first turn he rolls 12 (one success), then 4 (one failure), then a natural 1, which counts as two failures: three in all, and he dies. Had his last roll been a natural 20, he would have woken with 1 hit point.",
    related: ["healing_potion", "bloodied", "short_rest"],
    tryIt: { kind: "deathSaves" },
  },
  healing_potion: {
    category: "combat",
    description: "Potions of Healing in D&D 5e: they restore 2d4 + 2 hit points and drinking one takes your action. Roll one and see when to use it.",
    example: "Sela is down to 3 hit points. She uses her action to drink a Potion of Healing and rolls 2d4 + 2: a 3 and a 1, plus 2, for 6 hit points. She's at 9 but can't attack this turn. Pouring a potion into an unconscious ally also takes your action.",
    related: ["death_saves", "bloodied", "action_economy", "short_rest"],
    tryIt: { kind: "dice", preset: { dice: 2, sides: 4, bonus: 2, label: "Potion of Healing (2d4 + 2)" } },
  },
  bloodied: {
    category: "combat",
    description: "Bloodied in D&D: at half your hit points it's time to heal, Dodge or Disengage. A table-advice signal, not an SRD condition.",
    example: "Torvald has 28 maximum hit points and is down to 13, below half, so he's bloodied. Rather than attack again, he drinks a potion. Next turn he takes the Disengage action and steps back so he doesn't draw opportunity attacks.",
    related: ["healing_potion", "death_saves", "opportunity_attack"],
  },
  spell_slots: {
    category: "magic",
    description: "Spell slots in D&D 5e: casting a 1st-level or higher spell spends a slot of that level or higher. How many you get and when they come back.",
    example: "A 3rd-level wizard has four 1st-level slots and two 2nd-level slots. She casts Magic Missile with a 1st-level slot (three left) and Misty Step with a 2nd-level slot (one left). After a long rest all six slots come back.",
    related: ["cantrips", "upcasting", "long_rest", "prepared_spells"],
  },
  cantrips: {
    category: "magic",
    description: "Cantrips in D&D 5e: at-will spells with no slot that grow stronger at levels 5, 11 and 17. See how Fire Bolt's damage scales.",
    example: "A 1st-level sorcerer casts Fire Bolt for 1d10 fire damage, as often as she likes. At 5th level the same cantrip deals 2d10, at 11th 3d10, and at 17th 4d10. Her spell slots stay saved for the big moments.",
    related: ["spell_slots", "spell_attack", "concentration"],
    tryIt: { kind: "cantrip", preset: { level: 5 } },
  },
  spell_attack: {
    category: "magic",
    description: "Spell attack rolls in D&D 5e: d20 + proficiency + spellcasting modifier against AC. Critical hits and when attack spells work best.",
    example: "A 1st-level wizard with Intelligence +3 casts Fire Bolt at a skeleton (AC 13). Her spell attack bonus is 2 + 3 = +5. She rolls 9, for 14: a hit. On a natural 20 she would roll 2d10 instead of 1d10 for damage.",
    related: ["spell_save_dc", "cantrips", "cover", "ranged_attack"],
    tryIt: { kind: "attack", preset: { bonus: 5, ac: 13, cover: 0, mode: "normal", label: "Fire Bolt at the skeleton" } },
  },
  spell_save_dc: {
    category: "magic",
    description: "Spell save DC in D&D 5e: 8 + proficiency + spellcasting modifier. How to work it out for any caster, with a calculator.",
    example: "A 5th-level cleric with Wisdom +4 has a spell save DC of 8 + 3 + 4 = 15. She casts Hold Person on a knight in plate armor. The knight's AC doesn't matter: he needs 15 or more on a Wisdom saving throw.",
    related: ["spell_attack", "saving_throw", "area_of_effect"],
    tryIt: { kind: "spellDc", preset: { level: 5, mod: 4 } },
  },
  upcasting: {
    category: "magic",
    description: "Casting at a higher level in D&D 5e: using a bigger slot for a bigger effect. See how Magic Missile gains darts with each slot level.",
    example: "Magic Missile fires three darts of 1d4 + 1 force damage with a 1st-level slot. Cast with a 3rd-level slot, it fires five darts. The wizard trades a slot she might want for Fireball to make sure the fleeing assassin goes down.",
    related: ["spell_slots", "cantrips", "spell_attack"],
    tryIt: { kind: "upcast", preset: { slot: 3 } },
  },
  prepared_spells: {
    category: "magic",
    description: "Preparing spells in D&D 5e: Clerics, Druids, Wizards and Paladins pick a daily list. How many you prepare, with a calculator.",
    example: "A 4th-level wizard with Intelligence +3 can prepare 3 + 4 = 7 spells from her spellbook after a long rest. A 4th-level paladin with Charisma +3 prepares 3 + 2 = 5, because paladins count half their level.",
    related: ["known_spells", "spell_slots", "long_rest", "ritual_casting"],
    tryIt: { kind: "prepared", preset: { cls: "wizard", level: 4, mod: 3 } },
  },
  known_spells: {
    category: "magic",
    description: "Spells known in D&D 5e: how Bards, Rangers, Sorcerers and Warlocks learn a fixed list, cast without preparing, and swap a spell on level up.",
    example: "A 1st-level sorcerer knows two 1st-level spells, say Shield and Magic Missile, and can cast either at any time. When she reaches 2nd level she learns a third spell and may swap Magic Missile for Sleep.",
    related: ["prepared_spells", "spell_slots", "level_up"],
  },
  ritual_casting: {
    category: "magic",
    description: "Ritual casting in D&D 5e: cast a ritual spell in 10 extra minutes with no spell slot. Which classes can and how it saves slots.",
    example: "Before opening a vault, the wizard casts Detect Magic as a ritual. Instead of 1 action it takes 10 minutes and 1 action, and it uses no spell slot. With time to spare, the party saves its slots for the fight inside.",
    related: ["spell_slots", "prepared_spells", "known_spells"],
  },
  exhaustion: {
    category: "rest",
    description: "Exhaustion in D&D 5e: the six levels and their effects, from disadvantage on checks to death, and how a long rest removes one level.",
    example: "After a forced march without sleep, a ranger gains two levels of exhaustion. She has disadvantage on ability checks and her speed is halved. A long rest with food and water takes her down to one level; another takes her to none.",
    related: ["long_rest", "advantage", "hazard"],
    tryIt: { kind: "exhaustion", preset: { level: 2 } },
  },
};

export function rulePage(id: string): RulePage | undefined {
  return RULE_PAGES[id];
}
