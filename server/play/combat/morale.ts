/**
 * Morale (DMG "Morale", p. 273): a group breaks when its leader falls or it
 * loses half its number; a lone, badly hurt creature gives up. Mindless and
 * undead foes fight on. This is what keeps D&D fights to a few rounds: most
 * enemies don't fight to the last, and the ones who flee or surrender are out
 * of the story (the ledger marks them "gone").
 *
 * Pure: in go this turn's combatants (after damage), out come the same list
 * with broken enemies marked "fled" or "surrendered", and who broke and why.
 */

export interface MoraleFoe {
  name: string;
  type?: string;
  status?: string;
  currentHp?: number;
  maxHp?: number;
  [k: string]: unknown;
}

const FEARLESS = /\b(skeleton|zombie|ghoul|ghast|wight|wraith|specter|spectre|ghost|shadow|mummy|lich|vampire spawn|golem|construct|animated|ooze|jelly|pudding|cube|elemental|homunculus|undead|swarm|fanatic|berserker|demon|devil|fiend)\b/i;
const LEADER = /\b(captain|chief|chieftain|leader|boss|lieutenant|sergeant|warlord|commander|priest|high priest|mage|shaman|alpha|matriarch|patriarch|king|queen|lord|lady)\b/i;
const OUT = ["defeated", "fled", "surrendered", "evaded"];

const isFoe = (c: MoraleFoe) => c.type === "enemy" || c.type === "boss";
const isOut = (c: MoraleFoe) => OUT.includes(String(c.status)) || (typeof c.currentHp === "number" && c.currentHp <= 0);
export const isFearless = (c: MoraleFoe) => FEARLESS.test(c.name);
export const isLeader = (c: MoraleFoe) => c.type === "boss" || LEADER.test(c.name);
const hpRatio = (c: MoraleFoe) => (typeof c.currentHp === "number" && typeof c.maxHp === "number" && c.maxHp > 0 ? c.currentHp / c.maxHp : 1);

export interface MoraleResult {
  combatants: MoraleFoe[];
  broke: { name: string; status: "fled" | "surrendered" }[];
  reason: string | null;
}

/**
 * @param fightSize how many enemies the fight started with (storyState.fightSize)
 * @param leadersAtStart names of the leaders at the start of the fight
 */
export function applyMorale(combatants: MoraleFoe[], o: { fightSize?: number | null; leadersAtStart?: string[] } = {}): MoraleResult {
  const foes = combatants.filter(isFoe);
  const standing = foes.filter((c) => !isOut(c));
  const breakable = standing.filter((c) => !isFearless(c) && c.type !== "boss");
  if (!breakable.length) return { combatants, broke: [], reason: null };

  const size = Math.max(o.fightSize ?? 0, foes.length);
  const leaderNames = (o.leadersAtStart ?? []).filter(Boolean);
  const leaderDown = leaderNames.length > 0 && !standing.some((c) => leaderNames.includes(c.name));
  const halfGone = size >= 3 && standing.length <= Math.floor(size / 2);
  const lone = standing.length === 1 && size >= 2 && hpRatio(standing[0]) <= 0.25;

  let reason: string | null = null;
  let who: MoraleFoe[] = [];
  if (leaderDown && standing.length) { reason = "their leader fell"; who = breakable; }
  else if (halfGone) { reason = "they lost half their number"; who = breakable; }
  else if (lone && breakable.includes(standing[0])) { reason = "the last of them is badly hurt and alone"; who = [standing[0]]; }
  if (!reason || !who.length) return { combatants, broke: [], reason: null };

  const broke: MoraleResult["broke"] = [];
  const out = combatants.map((c) => {
    if (!who.includes(c)) return c;
    // Badly hurt or cornered ones throw down their weapons; the rest run.
    const status: "fled" | "surrendered" = hpRatio(c) <= 0.5 ? "surrendered" : "fled";
    broke.push({ name: c.name, status });
    return { ...c, status };
  });
  return { combatants: out, broke, reason };
}

/** The line for next scene's prompt, so the prose shows the break. */
export function moralePromptLine(m: { broke: { name: string; status: string }[]; reason: string | null } | null | undefined): string {
  if (!m || !m.broke.length) return "";
  const fled = m.broke.filter((b) => b.status === "fled").map((b) => b.name);
  const gave = m.broke.filter((b) => b.status === "surrendered").map((b) => b.name);
  return `THE ENEMY BROKE (decided by the game, ${m.reason}): ${[fled.length ? `${fled.join(", ")} fled` : "", gave.length ? `${gave.join(", ")} surrendered` : ""].filter(Boolean).join("; ")}. Open the scene with it. The fight is over; they are out of the story unless the party goes after them.`;
}
