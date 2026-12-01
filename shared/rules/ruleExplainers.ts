/**
 * "The rule underneath" (engagement spec, guiding priority 3): a short,
 * plain-language explanation shown the first times a 5e rule fires for a
 * player. Uses the real terms so players can sit at a real table afterward.
 * Ids are what server code reports in `rulesFired` and what user_rules_seen
 * counts. `detail` may use {placeholders} filled from the firing context.
 */
export interface RuleExplainer {
  id: string;
  name: string;
  /** One-paragraph explanation. */
  body: string;
}

export const RULE_EXPLAINERS: Record<string, RuleExplainer> = {
  ability_check: {
    id: "ability_check",
    name: "Ability checks and DCs",
    body: "When the outcome is uncertain and failure would matter, the DM calls for an ability check: roll a d20, add the ability modifier, and add your proficiency bonus if you're proficient in the skill. Meet or beat the Difficulty Class (DC) to succeed. Typical DCs: 5 very easy, 10 easy, 15 medium, 20 hard, 25 very hard.",
  },
  passive_check: {
    id: "passive_check",
    name: "Passive checks",
    body: "When you aren't actively trying, the DM compares a passive score to the DC instead of asking for a roll: 10 + your ability modifier + your proficiency bonus if proficient. If the passive score meets the DC, you simply notice. Real tables use this to keep play moving.",
  },
  advantage: {
    id: "advantage",
    name: "Advantage and disadvantage",
    body: "With advantage you roll two d20s and keep the higher; with disadvantage you keep the lower. Several sources of advantage still only give you two dice, and if you have both advantage and disadvantage they cancel out and you roll one d20.",
  },
  inspiration: {
    id: "inspiration",
    name: "Inspiration",
    body: "The DM awards Inspiration when you play your character's personality: acting on an ideal, a bond, or even a flaw. You either have it or you don't. Spend it to gain advantage on one attack roll, saving throw, or ability check.",
  },
  help: {
    id: "help",
    name: "The Help action",
    body: "A creature can use its action to Help you with a task it could reasonably assist with. The next ability check you make for that task has advantage.",
  },
  proficiency: {
    id: "proficiency",
    name: "Proficiency bonus",
    body: "Your proficiency bonus (+2 at levels 1–4, +3 at 5–8, rising every four levels) is added to checks with skills you're proficient in, to attacks with weapons you're proficient with, and to saving throws your class is proficient in.",
  },
  expertise: {
    id: "expertise",
    name: "Expertise",
    body: "Rogues and Bards can choose skills to gain Expertise in. For those skills you add double your proficiency bonus.",
  },
  failure_cost: {
    id: "failure_cost",
    name: "Failing forward",
    body: "A failed check doesn't mean nothing happens. Good DMs let you make progress at a cost (you're hurt, you lose time, someone notices) or introduce a new complication. The story always moves.",
  },
  level_up: {
    id: "level_up",
    name: "Leveling up",
    body: "Each level you gain one Hit Die of hit points (roll it or take the fixed average) plus your Constitution modifier, and often a class feature. At certain levels you gain an Ability Score Improvement: +2 to one score or +1 to two. Many tables level by milestones, when the story reaches a turning point.",
  },
  short_rest: {
    id: "short_rest",
    name: "Short rests and Hit Dice",
    body: "A short rest is at least an hour of downtime. You can spend Hit Dice: roll each one and add your Constitution modifier to regain that many hit points. You regain half your total Hit Dice on a long rest, so spending them now leaves fewer for tomorrow.",
  },
  long_rest: {
    id: "long_rest",
    name: "Long rests",
    body: "A long rest is at least 8 hours. You regain all lost hit points, all spent spell slots, half your total Hit Dice (minimum one), and every class feature that recharges on a long rest.",
  },
  sneak_attack: {
    id: "sneak_attack",
    name: "Sneak Attack",
    body: "Once per turn, a Rogue deals extra damage when hitting with a finesse or ranged weapon if they have advantage on the attack, or if an ally is within 5 feet of the target and they don't have disadvantage.",
  },
  action_economy: {
    id: "action_economy",
    name: "Your turn in combat",
    body: "On your turn you can move up to your speed and take one action (Attack, Dash, Disengage, Dodge, Help, Hide, cast a spell...). Some features give you a bonus action. Once per round you can take a reaction, such as an opportunity attack, even on someone else's turn.",
  },
  opportunity_attack: {
    id: "opportunity_attack",
    name: "Opportunity attacks",
    body: "When a hostile creature you can see leaves your reach, you can use your reaction to make one melee attack against it. Taking the Disengage action prevents this.",
  },
  movement: {
    id: "movement",
    name: "Moving on the battle map",
    body: "Each square is 5 feet. You can move up to your speed (usually 30 feet, 6 squares) on your turn, before or after your action, and even split it around your action. Moving diagonally costs 5 feet like any other square. Difficult terrain (rubble, thick brush, shallow water) costs twice as much. You can pass through a friend's square, but not an enemy's, and you can't end your move in someone else's square.",
  },
  ranged_attack: {
    id: "ranged_attack",
    name: "Ranged attacks",
    body: "Bows, crossbows and ranged spells list two ranges, like 80/320. Shooting past the first is at disadvantage; past the second is impossible. Shooting while an enemy is right next to you is also at disadvantage, which is why archers keep their distance.",
  },
  area_of_effect: {
    id: "area_of_effect",
    name: "Areas of effect",
    body: "Some spells fill a shape instead of hitting one target: a sphere around a point, a cube or a cone spreading from you, a line. Everyone inside makes the saving throw, friends included, so where you place it matters. Walls stop the effect.",
  },
  concentration: {
    id: "concentration",
    name: "Concentration",
    body: "Some spells last only while you concentrate. You can concentrate on one spell at a time. When you take damage, make a Constitution saving throw (DC 10 or half the damage, whichever is higher) or the spell ends.",
  },
  saving_throw: {
    id: "saving_throw",
    name: "Saving throws",
    body: "A saving throw is your attempt to resist something happening TO you: a trap's dart, a falling ceiling, poison, a spell. Roll a d20, add the ability modifier the save uses (Dexterity to dodge, Constitution to endure, Strength to hold on, Wisdom to resist the mind), and add your proficiency bonus if your class is proficient in that save. Every class is proficient in two. Meet the DC and you avoid the worst of it; many hazards still do half damage on a success.",
  },
  hazard: {
    id: "hazard",
    name: "Traps and hazards",
    body: "Not every danger is a monster. Traps and hazards usually give you a chance to notice them (your passive Perception or an Investigation check), then a saving throw if they go off. The DM sets the DC and damage by how dangerous the trap is: a setback, dangerous, or deadly for your level.",
  },
  background_feature: {
    id: "background_feature",
    name: "Background features",
    body: "Your background (Acolyte, Criminal, Sage, Soldier...) gives you a perk outside combat: a temple that shelters you, an underworld contact, knowing where to find the answer, soldiers who still salute you. When it applies it simply works, no roll needed. It's what makes your character's past useful.",
  },
  alignment: {
    id: "alignment",
    name: "Alignment",
    body: "Alignment is a shorthand for your character's moral outlook on two axes: lawful to chaotic (rules and tradition versus freedom) and good to evil (others first versus yourself first). It describes who you are; it never stops you doing anything. Characters change, and so can alignment.",
  },
  cover: {
    id: "cover",
    name: "Cover",
    body: "Walls, trees, wagons and other creatures can block attacks. Half cover (a low wall, a table) gives +2 to your AC and Dexterity saves; three-quarters cover (an arrow slit, a thick tree) gives +5. Getting into cover is part of your movement, so it doesn't cost your action.",
  },
  shove: {
    id: "shove",
    name: "Shoving",
    body: "Instead of one of your attacks, you can shove a creature no more than one size larger than you: make a Strength (Athletics) check contested by its Athletics or Acrobatics. Win, and you knock it prone or push it 5 feet, which is how you send an enemy into a fire, off a ledge, or into the water.",
  },
  use_object: {
    id: "use_object",
    name: "Use an Object",
    body: "Your action in combat doesn't have to be an attack. Cutting a chandelier's rope, tipping a brazier or kicking loose a pile of rocks is the Use an Object action. The DM sets a check to pull it off and how much damage it does, and the targets usually get a saving throw.",
  },
  death_saves: {
    id: "death_saves",
    name: "Death saving throws",
    body: "At 0 hit points you fall unconscious and make a death saving throw at the start of each of your turns: 10 or higher is a success, below 10 a failure. Three successes and you stabilize; three failures and you die. A natural 20 means you regain 1 hit point; a natural 1 counts as two failures.",
  },
  healing_potion: {
    id: "healing_potion",
    name: "Drinking a potion",
    body: "A Potion of Healing restores 2d4 + 2 hit points (about 7). Drinking one, or feeding one to an unconscious ally, takes your action, so you don't also attack that turn. Use one before you drop to 0, not after: a character at 0 hit points is unconscious and making death saves. Carry a few; shops sell them and they turn up as loot.",
  },
  bloodied: {
    id: "bloodied",
    name: "Bloodied",
    body: "At half your hit points or less you're bloodied: one or two more hits could drop you. It's the signal to heal (a potion, Second Wind, a healing spell), to Dodge so attacks against you have disadvantage, or to Disengage and fall back without provoking opportunity attacks.",
  },
  spell_slots: {
    id: "spell_slots",
    name: "Spell slots",
    body: "Casting a spell of 1st level or higher spends a spell slot of that level or higher. Your class and level decide how many slots you have of each level, and they all come back when you finish a long rest (a Warlock's Pact Magic slots come back on a short rest too). Slots are the caster's real resource: spending one now means not having it for the next fight.",
  },
  cantrips: {
    id: "cantrips",
    name: "Cantrips",
    body: "Cantrips are 0-level spells you can cast as often as you like, with no slot. They grow with you: damage cantrips like Fire Bolt roll an extra die at character levels 5, 11 and 17. A good cantrip is what a caster does on the turns they choose to save their slots.",
  },
  spell_attack: {
    id: "spell_attack",
    name: "Spell attack rolls",
    body: "Some spells ask you to hit, like a weapon: roll a d20 and add your spell attack bonus (your proficiency bonus + your spellcasting ability modifier). Meet or beat the target's Armor Class to hit. A natural 20 is a critical hit and doubles the spell's damage dice. Attack spells are best against lightly armored foes.",
  },
  spell_save_dc: {
    id: "spell_save_dc",
    name: "Spell save DC",
    body: "Other spells make the target resist instead: it rolls a saving throw against your spell save DC, which is 8 + your proficiency bonus + your spellcasting ability modifier. The spell names the save (Dexterity to dodge a blast, Wisdom to shake off a charm). Save spells ignore Armor Class, so they shine against heavily armored foes with a weak save.",
  },
  upcasting: {
    id: "upcasting",
    name: "Casting at a higher level",
    body: "You can cast a spell using a slot higher than its level. Many spells say what that adds under \"At Higher Levels\": more damage dice, more darts, more targets. Upcasting is a choice: a bigger effect now, or the higher slot saved for a spell that needs it.",
  },
  prepared_spells: {
    id: "prepared_spells",
    name: "Preparing spells",
    body: "Clerics, Druids, Paladins and Wizards prepare spells. After a long rest you choose a list of spells you can cast that day: your spellcasting modifier + your level (half your level for a Paladin), at least one. Clerics, Druids and Paladins choose from their whole class list; Wizards choose from the spells in their spellbook. Preparing a spell doesn't spend slots, it decides which spells your slots can power.",
  },
  known_spells: {
    id: "known_spells",
    name: "Spells known",
    body: "Bards, Rangers, Sorcerers and Warlocks know a fixed number of spells and can cast any of them without preparing. They learn new spells as they level up, and can swap one known spell for another each time they gain a level. Fewer options than a preparer, but always ready.",
  },
  ritual_casting: {
    id: "ritual_casting",
    name: "Ritual casting",
    body: "A spell with the ritual tag can be cast as a ritual: it takes 10 minutes longer and uses no spell slot. Wizards, Clerics, Druids and Bards have this feature (Clerics and Druids need the spell prepared). Rituals are how casters use utility magic like Detect Magic or Identify without spending their combat slots.",
  },
  exhaustion: {
    id: "exhaustion",
    name: "Exhaustion",
    body: "Exhaustion comes in levels. At level 1 you have disadvantage on ability checks; worse levels add more penalties. A long rest with food and water removes one level.",
  },
};

export function getRuleExplainer(id: string): RuleExplainer | undefined {
  return RULE_EXPLAINERS[id];
}

/** Auto-expand "The rule underneath" for the first few times a rule fires. */
export const AUTO_EXPAND_UNTIL = 3;
