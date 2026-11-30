/**
 * "Learn the game by playing" (engagement spec, guiding priority 5; design PDF
 * Home): short one-shots, each built around one 5e mechanic, unlocked in
 * order and skippable. A lesson is learned once the player has seen its rules
 * fire in play (user_rules_seen), wherever that happened.
 */
export interface Lesson {
  id: string;
  title: string;
  /** One line under the title on the Home card. */
  pitch: string;
  minutes: number;
  /** Rule ids (shared/rules/ruleExplainers.ts) that mean this lesson is learned. */
  ruleIds: string[];
  /** The one-shot's premise, built so the mechanic comes up naturally. */
  hook: string;
  /** What the DM is asked to make happen. */
  dmFocus: string;
  /** Lessons only some characters can play (the magic track). */
  classes?: string[];
  minLevel?: number;
}

export type Track = "core" | "magic";

export const LESSONS: Lesson[] = [
  {
    id: "ability_checks", title: "Ability checks and DCs", pitch: "When the DM calls for a roll, and what the number means.", minutes: 10,
    ruleIds: ["ability_check"],
    hook: "A locked archive, a suspicious clerk and a ledger someone wants hidden.",
    dmFocus: "Create 2–3 moments where the outcome is uncertain and failure would be interesting (a lock, a lie, a climb), and several where the character simply succeeds without a roll.",
  },
  {
    id: "advantage", title: "Advantage and disadvantage", pitch: "Two d20s, keep the better (or worse).", minutes: 10,
    ruleIds: ["advantage", "help"],
    hook: "A storm-battered bridge crossing with a companion who knows the way.",
    dmFocus: "Offer clear sources of advantage (preparation, a companion's Help, high ground) and one source of disadvantage (darkness, a slick surface).",
  },
  {
    id: "combat_turn", title: "Your turn in combat", pitch: "Action, bonus action, movement, reaction.", minutes: 10,
    ruleIds: ["action_economy", "opportunity_attack"],
    hook: "Hold a river landing against a few bandits until the ferry casts off.",
    dmFocus: "One short fight with a non-kill objective, where moving away provokes an opportunity attack and a bonus action matters.",
  },
  {
    id: "spell_slots", title: "Spell slots and concentration", pitch: "Why casters choose when to cast.", minutes: 10,
    ruleIds: ["concentration", "long_rest"],
    hook: "A haunted chapel where a ward must be held up while the party searches.",
    dmFocus: "Make spending resources a real choice, and have damage threaten something the character is concentrating on.",
  },
  {
    id: "resting", title: "Resting and Hit Dice", pitch: "Short rests, long rests, and what comes back.", minutes: 8,
    ruleIds: ["short_rest", "long_rest"],
    hook: "A two-day trek through the hills with a pursuer behind you.",
    dmFocus: "Put the party hurt between encounters and make resting a decision: it costs time, and the pursuit gains ground.",
  },
  {
    id: "death_saves", title: "Death saving throws", pitch: "What happens at 0 hit points.", minutes: 8,
    ruleIds: ["death_saves"],
    hook: "A collapsing mine and a companion who might not get you out in time.",
    dmFocus: "A dangerous scene where dropping to 0 HP is possible but survivable; companions can stabilize.",
  },
  {
    id: "social", title: "Social encounters and attitudes", pitch: "Persuasion, Insight, and NPCs who want things.", minutes: 10,
    ruleIds: ["passive_check", "inspiration"],
    hook: "A tense negotiation between a ferrywoman, a bandit captain and you.",
    dmFocus: "NPCs with clear wants and attitudes; talking is free, rolls only when someone resists; reward playing to the character's ideal or bond.",
  },
  {
    id: "leveling", title: "Leveling up", pitch: "Hit Dice, class features and your first big choice.", minutes: 8,
    ruleIds: ["level_up"],
    hook: "A short job that ends at a milestone.",
    dmFocus: "Reach a clear turning point quickly so the character levels up by milestone.",
  },
];

const ALL_CASTERS = ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "warlock", "wizard"];

/**
 * The magic track: how spellcasting works at a real table, one rule per
 * one-shot, played with the player's own caster so the spells on their sheet
 * are the ones the lesson exercises. Counts as learned when the rule fires
 * (a cast in story or combat, preparing spells, a concentration save).
 */
export const MAGIC_LESSONS: Lesson[] = [
  {
    id: "magic_slots", title: "Cantrips and spell slots", pitch: "What's free to cast, and what costs you.", minutes: 10,
    ruleIds: ["spell_slots", "cantrips"], classes: ALL_CASTERS, minLevel: 1,
    hook: "Night watch over a stalled caravan, where small troubles keep coming and one real one is on its way.",
    dmFocus: "Fill the first scenes with small problems a cantrip solves for free (light, a nudge, a trick of illusion, a warning shot), then bring one real threat where spending a spell slot clearly matters. Afterwards, let the character notice how many slots remain and that a long rest brings them back.",
  },
  {
    id: "magic_attack_save", title: "Spell attacks and saving throws", pitch: "Hit their armor, or test their reflexes and will.", minutes: 10,
    ruleIds: ["spell_attack", "spell_save_dc"], classes: ALL_CASTERS, minLevel: 1,
    hook: "A toll bridge held by an armored knight-errant and his quick, lightly armored squire.",
    dmFocus: "Pit the caster against two foes who reward different spells: one in heavy armor with poor Dexterity (save spells shine) and one nimble but unarmored (attack spells shine). If the player hesitates, have someone remark on the knight's plate. Name 'spell attack', 'Armor Class', 'saving throw' and 'save DC' when they come up.",
  },
  {
    id: "magic_preparing", title: "Choosing your spells", pitch: "Prepared spells, known spells, and planning ahead.", minutes: 10,
    ruleIds: ["prepared_spells", "known_spells"], classes: ALL_CASTERS, minLevel: 1,
    hook: "A scout returns before dawn: the crypt ahead is full of restless dead, and there's one long rest to get ready.",
    dmFocus: "Before the long rest, tell the player plainly what lies ahead and invite them to open their spellbook and choose (or review) their spells. Then make the choices pay off: the right spell should make a scene easier. Say 'prepare' for Clerics, Druids, Paladins and Wizards, and 'spells known' for the others.",
  },
  {
    id: "magic_concentration", title: "Concentration under fire", pitch: "Keeping a spell going while you're being hit.", minutes: 10,
    ruleIds: ["concentration"], classes: ALL_CASTERS, minLevel: 1,
    hook: "Keep a protective spell up over a wounded companion while raiders harry the camp.",
    dmFocus: "Invite a concentration spell early (Bless, Faerie Fire, Hunter's Mark, Shield of Faith, Detect Magic), then have enemies go for the caster so damage forces Constitution saves. Make it visible that casting a second concentration spell ends the first.",
  },
  {
    id: "magic_upcasting", title: "Casting at a higher level", pitch: "When a bigger slot is worth it.", minutes: 10,
    ruleIds: ["upcasting"], classes: ALL_CASTERS.filter((c) => c !== "paladin" && c !== "ranger"), minLevel: 3,
    hook: "A rope bridge, a goblin war band, and a friend who needs more healing than one spell can give.",
    dmFocus: "Give the caster a moment where a stronger version of a 1st-level spell is worth a 2nd-level slot (more healing, more darts, more targets), and a later moment where they'd want that slot for something else.",
  },
  {
    id: "magic_rituals", title: "Rituals and utility magic", pitch: "Magic that costs time instead of slots.", minutes: 8,
    ruleIds: ["ritual_casting"], classes: ["bard", "cleric", "druid", "wizard"], minLevel: 1,
    hook: "A sealed vault, a strange idol, and plenty of time.",
    dmFocus: "No combat pressure. Present mysteries that ritual spells answer (Detect Magic, Identify, Comprehend Languages, Alarm, Find Familiar). Point out that a ritual takes 10 minutes longer and uses no slot, and that time is what they have here.",
  },
];

export function lessonsFor(track: Track): Lesson[] {
  return track === "magic" ? MAGIC_LESSONS : LESSONS;
}

/** Can this character play the lesson? */
export function lessonFits(lesson: Lesson, character: { class?: string | null; level?: number | null }): boolean {
  if (lesson.classes && !lesson.classes.includes((character.class ?? "").toLowerCase())) return false;
  return (character.level ?? 1) >= (lesson.minLevel ?? 1);
}

export function lessonById(id: unknown): Lesson | undefined {
  return typeof id === "string" ? [...LESSONS, ...MAGIC_LESSONS].find((l) => l.id === id) : undefined;
}

export interface LessonProgress {
  lesson: Lesson;
  learned: boolean;
  /** The first unlearned lesson is "next"; later ones are locked (but can still be played). */
  state: "learned" | "next" | "locked";
}

export function learningProgress(rulesSeen: Set<string>, skipped: Set<string> = new Set(), lessons: Lesson[] = LESSONS): LessonProgress[] {
  let nextGiven = false;
  return lessons.map((lesson) => {
    const learned = skipped.has(lesson.id) || lesson.ruleIds.some((r) => rulesSeen.has(r));
    if (learned) return { lesson, learned, state: "learned" };
    if (!nextGiven) {
      nextGiven = true;
      return { lesson, learned, state: "next" };
    }
    return { lesson, learned, state: "locked" };
  });
}

export function lessonPromptLine(lesson: Lesson): string {
  const magic = MAGIC_LESSONS.includes(lesson)
    ? " This is a spellcasting lesson: build the scenes around the spells actually on the character's sheet, offer spell choices from that list, and let the game's rules decide slots, saves and concentration."
    : "";
  return `LESSON ONE-SHOT: "${lesson.title}". ${lesson.dmFocus}${magic} When the mechanic comes up, use its real 5e name in the narration. Keep the whole adventure to about ${lesson.minutes} minutes.`;
}
