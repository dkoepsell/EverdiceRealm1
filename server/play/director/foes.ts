/**
 * Story foes: who the danger director sends when a fight breaks out. The
 * people in this campaign who want the party stopped (its villain, and any
 * faction that is hostile or suspicious) send their own agents, named as
 * theirs, rather than whatever the terrain's random roster holds. Pure, so
 * tests can use it; loadFoes reads the campaign and its factions.
 */

export type FoeKind = "criminal" | "soldiers" | "cult" | "agents";

export interface Foe {
  /** "Lord Cassius Voss", "The Ravenhollow Smugglers". */
  name: string;
  /** Prefix for combatant names: "Voss's", "Ravenhollow". */
  label: string;
  kind: FoeKind;
  /** What they want, for the narrator. */
  goal?: string;
}

/** Roster key in THEME_ROSTERS for each kind of foe. */
export const FOE_THEMES: Record<FoeKind, string> = {
  criminal: "bandit",
  soldiers: "house_guard",
  cult: "cult",
  agents: "agents",
};

export function foeKind(text: string): FoeKind {
  const t = text.toLowerCase();
  if (/\b(cult|cultists?|zealots?|heretics?|sect|coven|acolytes?|priests? of)\b/.test(t)) return "cult";
  if (/\b(smugglers?|thieves|thief|bandits?|gang|crime|criminal|syndicate|brigands?|pirates?|mercenar(y|ies)|cutthroats?)\b/.test(t)) return "criminal";
  if (/\b(guards?|watch|army|soldiers?|knights?|garrison|militia|legion|military|house|household|lord|lady|duke|duchess|baron|regent|crown|court)\b/.test(t)) return "soldiers";
  return "agents";
}

const GENERIC_FIRST = new Set(["house", "order", "guild", "circle", "brotherhood", "sisterhood", "league", "company", "children", "hand", "cult", "church", "temple"]);
const TITLES = new Set(["lord", "lady", "sir", "dame", "duke", "duchess", "baron", "baroness", "count", "countess", "king", "queen", "prince", "princess", "captain", "regent", "master", "mistress", "high", "the"]);

/** "Lord Cassius Voss" -> "Voss's"; "The Ravenhollow Smugglers" -> "Ravenhollow"; "House Veld" -> "House Veld". */
export function foeLabel(name: string, isPerson: boolean): string {
  const words = name.replace(/[^A-Za-z0-9\u00C0-\u024F' -]/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  if (isPerson) {
    const core = words.filter((w) => !TITLES.has(w.toLowerCase()));
    const last = (core[core.length - 1] ?? words[words.length - 1]).replace(/'s$/i, "");
    return `${last}'s`;
  }
  const w = words[0].toLowerCase() === "the" ? words.slice(1) : words;
  if (!w.length) return "";
  return GENERIC_FIRST.has(w[0].toLowerCase()) && w[1] ? `${w[0]} ${w[1]}` : w[0];
}

/** Foes from the campaign's villain and its hostile or suspicious factions. The villain comes first. */
export function foesFrom(
  villain: { name?: string; archetype?: string; goal?: string; resources?: string } | null | undefined,
  factions: { name?: string | null; description?: string | null; type?: string | null; disposition?: string | null }[] | null | undefined,
): Foe[] {
  const out: Foe[] = [];
  if (villain?.name && villain.name.trim()) {
    const label = foeLabel(villain.name, true);
    if (label) out.push({
      name: villain.name.trim(),
      label,
      kind: foeKind(`${villain.resources ?? ""} ${villain.archetype ?? ""}`),
      goal: villain.goal?.trim() || undefined,
    });
  }
  for (const f of factions ?? []) {
    if (!f?.name || !/^(hostile|suspicious)$/i.test(String(f.disposition ?? ""))) continue;
    const label = foeLabel(f.name, false);
    if (!label || out.some((o) => o.label === label)) continue;
    out.push({ name: f.name.trim(), label, kind: foeKind(`${f.type ?? ""} ${f.name} ${f.description ?? ""}`) });
  }
  return out.slice(0, 4);
}

/** Places where people, not beasts, are who comes for you. */
const PEOPLE_PLACES = new Set(["town", "underground", "ruin", "road", "coast", "crypt"]);

/**
 * Should this fight be the story's people? Usually, in towns, under them and
 * on roads; sometimes in the wild, so wolves and owlbears still happen.
 */
export function pickFoe(foes: readonly Foe[], terrain: string, rng: () => number): Foe | null {
  if (!foes.length) return null;
  const chance = PEOPLE_PLACES.has(terrain) ? 0.75 : 0.35;
  if (rng() >= chance) return null;
  // The villain most often; otherwise any of them.
  return rng() < 0.5 ? foes[0] : foes[Math.floor(rng() * foes.length)];
}

/** Narrator line: who these people are and how they fight. */
export function foePromptLine(foe: Foe): string {
  return `These enemies are ${foe.name}'s people (followers, not ${foe.name} themself: ${foe.name} is not here unless the story has brought them)${foe.goal ? ` (${foe.name} wants ${foe.goal.replace(/[.\s]+$/, "")})` : ""}. They are here for a reason tied to the story so far: what the party carries, someone the party protects, or a loose end. Show it in what they say or do. They fight to win, but once half of them fall the rest break, flee or surrender, and a captured one can be questioned.`;
}
