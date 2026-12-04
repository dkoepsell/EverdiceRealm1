/**
 * The mystery moves (living-world spec). The ledger keeps the questions the
 * party is chasing, the clues they've found and the answers they've reached;
 * this module turns that into the narrator's rules:
 *
 *  - never hand back a clue the party already has as if it were new;
 *  - an investigating or questioning scene yields something new: a clue, a
 *    lead somewhere else, or an answer;
 *  - every open question can be reached more than one way (the "three clue
 *    rule": a person, a place, a document), and once a question has three
 *    clues the next sensible deduction answers it;
 *  - when the player keeps circling the same thing, the game notices (a
 *    stall) and the scene must move it: answer it, or point away from it.
 *
 * Pure, so tests can use it.
 */
import { type Ledger, cluesFor } from "@shared/ledger";
import { isCombatButton } from "../progression/signals";

const STOP = new Set([
  "about", "after", "again", "their", "there", "these", "those", "which", "while", "would", "could", "should", "where", "whether",
  "carefully", "closely", "anything", "something", "through", "toward", "towards", "before", "behind", "around", "every", "still",
  "attack", "longsword", "nearest", "enemy", "against", "using", "examine", "investigate", "study", "search", "discuss", "think",
  "tells", "telling", "asking", "really", "being", "other", "might", "maybe", "listen",
]);

function keyWords(text: string): string[] {
  return Array.from(new Set(
    String(text ?? "").toLowerCase().replace(/[^a-z\s'-]/g, " ").split(/\s+/)
      .map((w) => w.replace(/'s$/, "").replace(/s$/, ""))
      .filter((w) => w.length >= 5 && !STOP.has(w) && !STOP.has(`${w}s`)),
  ));
}

export interface Stall {
  /** The word the player keeps coming back to ("document"). */
  topic: string;
  /** How many of the recent turns touched it. */
  times: number;
}

/**
 * The player is circling when one subject turns up in at least 3 of the last
 * 5 choices (this one included) and they've been talking or looking, not
 * moving the story on. Fights don't count: "Attack Goblin" four times is a fight.
 */
export function detectStall(
  recentChoices: readonly string[],
  choice: string | null | undefined,
  /** Names to ignore: talking to the same companion three times isn't circling. */
  names: readonly string[] = [],
): Stall | null {
  const window = [...recentChoices.slice(-4), String(choice ?? "")].filter((c) => c && !isCombatButton(c));
  if (window.length < 3) return null;
  const ignore = new Set(names.flatMap((n) => keyWords(n)));
  const counts = new Map<string, number>();
  for (const c of window) for (const w of keyWords(c)) if (!ignore.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  let best: Stall | null = null;
  for (const [topic, times] of Array.from(counts.entries())) if (times >= 3 && (!best || times > best.times)) best = { topic, times };
  return best;
}

/** Keep the last few choices on storyState for stall detection. */
export function rememberChoice(prev: unknown, choice: string | null | undefined): string[] {
  const old = Array.isArray(prev) ? prev.map(String) : [];
  const c = String(choice ?? "").trim().slice(0, 200);
  return c ? [...old, c].slice(-6) : old;
}

/** Prompt block for the structured pass: what the party knows, the rules, and the contract. */
export function mysteryPromptBlock(ledger: Ledger, stall: Stall | null): string {
  const open = ledger.questions.filter((q) => q.status === "open").slice(-5);
  const answered = ledger.questions.filter((q) => q.status === "answered").slice(-3);
  const loose = ledger.clues.filter((c) => !c.questionId).slice(-4);
  const lines: string[] = [];
  if (open.length || answered.length || loose.length) {
    lines.push("WHAT THE PARTY KNOWS (never present any of this as new; build on it):");
    for (const q of open) {
      const found = cluesFor(ledger, q.id);
      const ripe = found.length >= 3 ? " [ENOUGH CLUES: the next sensible deduction, check or question answers this]" : "";
      lines.push(`- OPEN: ${q.text}${found.length ? ` Clues so far: ${found.map((c) => c.text).join("; ")}.` : " No clues yet."}${ripe}`);
    }
    for (const q of answered) lines.push(`- ANSWERED: ${q.text} → ${q.answer}`);
    if (loose.length) lines.push(`- Other things they've learned: ${loose.map((c) => c.text).join("; ")}.`);
  }
  lines.push(
    "MYSTERY RULES: When the party investigates, questions someone or studies something, give them something NEW: a fresh clue, a lead that points to a specific person or place, or a real answer. Never restate what they already know as a discovery. Every open question must be reachable more than one way (a person, a place, a document or object), so a missed check or a wrong turn never dead-ends it.",
  );
  if (stall) {
    lines.push(
      `STALL: the player has come back to "${stall.topic}" in ${stall.times} of their last few actions. This scene MOVES it: answer a question about it outright, or turn up a lead that sends the party somewhere specific to learn the rest. Do not offer another choice to look at or ask about it again.`,
    );
  }
  lines.push(
    `MYSTERY UPDATES: inside "ledgerUpdates", add "questionsOpened": [question the party is now trying to answer] when one arises, "clues": [{"text": what they learned, in one sentence, "about": the open question it bears on}] for anything new they found out, and "questionsAnswered": [{"question", "answer"}] when they've worked something out.`,
  );
  return lines.join("\n");
}

/** The prose-only version for the streamed narrative. */
export function mysteryStreamLine(ledger: Ledger, stall: Stall | null): string {
  const open = ledger.questions.filter((q) => q.status === "open").slice(-3).map((q) => q.text);
  const known = ledger.clues.slice(-4).map((c) => c.text);
  return [
    open.length ? `The party is trying to find out: ${open.join(" | ")}` : "",
    known.length ? `They already know (don't present it as new): ${known.join("; ")}` : "",
    "If they investigate or question someone, give them something new: a clue, a lead to a specific person or place, or an answer.",
    stall ? `They keep coming back to "${stall.topic}": this scene must move it, with an answer or a lead elsewhere.` : "",
  ].filter(Boolean).join("\n");
}
