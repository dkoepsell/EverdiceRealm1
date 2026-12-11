/**
 * Table manners a good DM keeps, for every Everdice campaign. Each fixes a
 * pattern seen across long campaigns:
 *
 * - ANSWERS FIRST. A player who asks an NPC something gets an answer that
 *   scene. In one 170-turn campaign the record-keeper was cut off by an
 *   ambush every time she started to explain the plot, so the story never
 *   became clear. Danger may follow the answer, never interrupt it.
 * - NO NUMBERS IN THE PROSE. "Six hit points between him and the ground" is
 *   the game's bookkeeping, not the story's.
 * - FAIR TRAPS. A hazard gives a chance to notice it and a real choice; it
 *   hurts whoever sets it off, not whoever the prose finds convenient.
 *
 * Pure: prompt lines, a turn classifier and a conservative scrub for numbers
 * that leak into narration anyway.
 */

const ASK = /\?|\b(ask|asks|asking|question|questions|interrogate|inquire|tell (me|us)|what|why|how|who|whom|where|when|explain|discuss|listen|talk|speak|learn about|find out|press (him|her|them|for)|hear (what|her|him|them))\b/i;
const ATTACK = /\b(attack|strike|stab|slash|shoot|fire at|kill|charge|swing at|smite|cast .* at|grapple|shove)\b/i;

/** A turn where the player is asking for something to be told or explained, not fighting. */
export function isAskTurn(choice: string | null | undefined, intent?: string | null): boolean {
  const c = String(choice ?? "");
  if (!c.trim() || intent === "attack" || ATTACK.test(c)) return false;
  return ASK.test(c);
}

export const ANSWER_FIRST_RULE =
  "ANSWERS FIRST: the player is asking. Answer it in THIS scene with something concrete and new (a name, a place, a reason, what the thing does), in the NPC's own words, finished, not cut off mid-sentence. Nothing interrupts the answer: no ambush, no door bursting open, no arrival, no collapse before it is given. Danger may come after it, at the end of the scene, as a threat the party can see coming.";

export const NO_NUMBERS_RULE =
  "Never put game numbers in the story text: no hit points, HP, damage totals, DCs, rolls or bonuses (not \"six hit points left\", not \"twenty points of damage\"). Show it instead: \"he can barely stand\", \"the wound burns\".";

export const FAIR_TRAP_RULE =
  "Traps and hazards are fair: the party gets a chance to notice one first (a careful look, a companion's warning, a passive Perception), and a real choice about it (go around, disarm, trigger it from a distance, accept the risk). Harm falls on whoever sets it off. Never spring unavoidable damage on a hero for someone else's action.";

/** The lines both prompts get on every turn, plus ANSWERS FIRST on an asking turn. */
export function tableRulesBlock(o: { ask: boolean }): string {
  return [o.ask ? ANSWER_FIRST_RULE : "", NO_NUMBERS_RULE, FAIR_TRAP_RULE].filter(Boolean).join("\n");
}

const NUMBER_WORDS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty";
const MECHANIC = new RegExp(
  `\\b(hit points?|HP)\\b|\\b(\\d+|${NUMBER_WORDS})(?:[ -](?:${NUMBER_WORDS}))?\\s+(points? of )?(damage|hurt|harm)\\b|\\bpoints? of (damage|hurt|harm)\\b|\\b(\\d+|${NUMBER_WORDS}) damage\\b|\\bDC \\d+\\b`,
  "i",
);

/**
 * Drop sentences that read out game numbers ("Twelve hit points between him and
 * nothing."). Quoted speech is left alone, and nothing is dropped if it would
 * cut more than a third of the text.
 */
export function scrubMechanics(narrative: string): string {
  if (!narrative || !MECHANIC.test(narrative)) return narrative;
  const paras = narrative.split(/\n/);
  let removed = 0;
  const out = paras.map((p) => {
    const sentences = p.match(/[^.!?]+[.!?]+["'”’)]*\s*|[^.!?]+$/g) ?? [p];
    return sentences.filter((s) => {
      if (/["“]/.test(s) || !MECHANIC.test(s)) return true;
      removed += s.length;
      return false;
    }).join("").trimEnd();
  });
  if (removed > narrative.length / 3) return narrative;
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

type GearHolder = { name?: string | null; equippedWeapon?: string | null; equippedShield?: string | null; equippedArmor?: string | null; weapon?: string | null };

/**
 * What each party member carries, so the prose doesn't hand the ranger a sword one scene and
 * a bow the next. Empty when nobody has anything equipped.
 */
export function partyGearLine(members: GearHolder[]): string {
  const bits = members
    .filter((m) => m && m.name)
    .map((m) => {
      const kit = [m.equippedWeapon || m.weapon, m.equippedShield, m.equippedArmor].map((x) => String(x ?? "").trim()).filter(Boolean);
      return kit.length ? `${m.name}: ${kit.join(", ")}` : "";
    })
    .filter(Boolean);
  return bits.length ? `PARTY GEAR (what they actually carry; describe these, not other weapons): ${bits.join("; ")}.` : "";
}
