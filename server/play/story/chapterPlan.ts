/**
 * Real chapters. A chapter used to be a turn counter with a stock gate ("a key
 * alliance is forged"), so a new chapter changed nothing: same room, same
 * goal-less scene. Now, when a chapter opens, the game writes it a plan from
 * the story so far: a title, ONE concrete goal the party can reach, the place
 * it starts in, and the open threads and quests it carries. The plan is shown
 * to the player and put in every prompt; the chapter ends when the goal is
 * reached (chapterGateMet) or, as a backstop, at the pacing cap.
 *
 * Pure except planChapter(), which asks the fast model and falls back to a
 * plan built from the threads and quests when the model fails or is slow.
 */
import type { Ledger } from "@shared/ledger";
import { liveThreads } from "@shared/ledger";

export interface ChapterPlan {
  chapter: number;
  title: string;
  /** One sentence, concrete and reachable: what ends this chapter. */
  goal: string;
  /** Where the chapter opens. */
  place: string;
  /** Threads and quests this chapter carries forward, in a few words each. */
  carry: string[];
  /** The turn counter (turnsInChapter) when it was made. */
  madeAtTurn: number;
  /** False until the first scene of the chapter has been played at `place`. */
  opened: boolean;
  /** "model" or "fallback": how it was written. */
  source: "model" | "fallback";
}

export interface PlanContext {
  chapter: number;
  totalChapters: number;
  campaignTitle: string;
  campaignQuestion?: string | null;
  location?: string | null;
  quests: { title: string; description?: string; status?: string }[];
  ledger?: Ledger | null;
  recentNarrative: string[];
  previous?: ChapterPlan | null;
  turn: number;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export function openQuests(quests: PlanContext["quests"]): PlanContext["quests"] {
  return (quests ?? []).filter((q) => q && q.title && q.status !== "completed" && q.status !== "failed");
}

/** A plan without the model: the most pressing thread or quest becomes the goal, the place stays. */
export function fallbackPlan(c: PlanContext): ChapterPlan {
  const threads = c.ledger ? liveThreads(c.ledger.threads) : [];
  const quests = openQuests(c.quests);
  const lead = threads[0]?.summary ?? quests[0]?.description ?? quests[0]?.title ?? c.campaignQuestion ?? "Find out what is really going on";
  const final = c.chapter >= c.totalChapters;
  return {
    chapter: c.chapter,
    title: final ? "The Reckoning" : `Chapter ${c.chapter}`,
    goal: final ? `Face the final choice: ${str(c.campaignQuestion ?? lead, 160)}` : `Settle this: ${str(lead, 160)}`,
    place: str(c.location, 80) || "where the party stands",
    carry: [...threads.map((t) => t.summary), ...quests.map((q) => q.title)].map((s) => str(s, 80)).slice(0, 4),
    madeAtTurn: c.turn,
    opened: true, // nothing to travel to
    source: "fallback",
  };
}

export function chapterPlanPrompt(c: PlanContext): string {
  const threads = c.ledger ? liveThreads(c.ledger.threads).map((t) => `- ${t.summary}${t.dueLabel ? ` (deadline: ${t.dueLabel})` : ""}`) : [];
  const people = (c.ledger?.cast ?? []).filter((p) => p.timesMet > 0 && p.status !== "dead").slice(-8).map((p) => `- ${p.name}${p.role ? `, ${p.role}` : ""}${p.standing ? ` (${p.standing})` : p.status === "gone" ? " (out of the story)" : ""}`);
  const places = (c.ledger?.places ?? []).slice(0, 6).map((p) => p.name);
  const final = c.chapter >= c.totalChapters;
  return `You are planning chapter ${c.chapter} of ${c.totalChapters} of the D&D campaign "${c.campaignTitle}".
${c.campaignQuestion ? `Campaign question: ${c.campaignQuestion}\n` : ""}Where the party is now: ${c.location || "unknown"}
Places already visited: ${places.join(", ") || "none recorded"}
${c.previous ? `Last chapter's goal: ${c.previous.goal}\n` : ""}Open quests:
${openQuests(c.quests).map((q) => `- ${q.title}: ${q.description ?? ""}`).join("\n") || "- none"}
Open threads:
${threads.join("\n") || "- none"}
People met:
${people.join("\n") || "- none"}
The last scenes:
${c.recentNarrative.map((n) => `> ${str(n, 600)}`).join("\n")}

Write the plan for chapter ${c.chapter}, like a human DM preparing the next session:
- "goal": ONE concrete, reachable objective that follows from the story so far and pays off an open thread or quest (who to find, what to stop, where to get to, what to decide). Not a mood, not "uncover the truth". ${final ? "This is the FINAL chapter: the goal is the confrontation that answers the campaign question." : "Reaching it ends the chapter."}
- "place": where the chapter opens. Somewhere NEW that the goal leads to (a named place in this world), unless the goal truly happens where they are.
- "opening": one sentence on how the party gets there (a short journey, a summons, a lead followed).
- "title": 2 to 5 words.
- "carry": up to 3 open threads or quests this chapter keeps alive, a few words each.
Respond with JSON only: {"title": "", "goal": "", "place": "", "opening": "", "carry": [""]}`;
}

export function parseChapterPlan(raw: unknown, c: PlanContext): ChapterPlan | null {
  let j: any = raw;
  if (typeof raw === "string") {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { j = JSON.parse(m[0]); } catch { return null; }
  }
  const goal = str(j?.goal, 220);
  const place = str(j?.place, 80);
  if (!goal || goal.length < 12) return null;
  const here = str(c.location, 80);
  const moves = !!place && place.toLowerCase() !== here.toLowerCase();
  return {
    chapter: c.chapter,
    title: str(j?.title, 60) || `Chapter ${c.chapter}`,
    goal,
    place: place || here || "where the party stands",
    carry: (Array.isArray(j?.carry) ? j.carry : []).map((x: unknown) => str(x, 80)).filter(Boolean).slice(0, 3),
    madeAtTurn: c.turn,
    opened: !moves,
    source: "model",
  };
}

/** Ask the fast model for the plan; any failure or a slow answer gives the fallback. */
export async function planChapter(
  c: PlanContext,
  ask: (prompt: string) => Promise<string>,
  timeoutMs = 12000,
): Promise<ChapterPlan> {
  try {
    const text = await Promise.race([
      ask(chapterPlanPrompt(c)),
      new Promise<string>((_, rej) => setTimeout(() => rej(new Error("chapter plan timed out")), timeoutMs)),
    ]);
    return parseChapterPlan(text, c) ?? fallbackPlan(c);
  } catch (err) {
    console.warn(`[chapter plan] ch${c.chapter}: ${(err as Error)?.message}; using fallback`);
    return fallbackPlan(c);
  }
}

/** The prompt lines for this turn: the chapter, its goal, and on its first scene, the move to its place. */
export function chapterPromptBlock(p: ChapterPlan, o: { totalChapters: number; scenesIn: number; target: number }): string {
  const lines = [
    `CHAPTER ${p.chapter} OF ${o.totalChapters}: "${p.title}". GOAL: ${p.goal}`,
    `Every scene moves the party toward this goal or makes it harder in a way they can answer. When the party reaches it, return "chapterGateMet" for chapter ${p.chapter} with the reason. Aim to get there in about ${o.target} scenes (this is scene ${o.scenesIn + 1}).`,
  ];
  if (p.carry.length) lines.push(`This chapter carries: ${p.carry.join("; ")}.`);
  if (!p.opened) {
    lines.push(`THIS SCENE OPENS THE CHAPTER at ${p.place}. Begin with the party getting there in a line or two, then play the scene there, and set storyState.location to "${p.place}". Do not start with a fight.`);
  }
  return lines.join("\n");
}

/** A short version for the streamed prose. */
export function chapterStreamLine(p: ChapterPlan): string {
  return `Chapter ${p.chapter} goal: ${p.goal}${p.opened ? "" : ` This scene opens the chapter at ${p.place}: get the party there in a line or two, then play the scene there.`}`;
}

/** Quests from the model's latest storyState merged onto the ones already open: nothing silently dropped. */
export function mergeQuests(prev: unknown, next: unknown, max = 6): any[] {
  const a = Array.isArray(prev) ? prev.filter((q) => q && q.title) : [];
  const b = Array.isArray(next) ? next.filter((q) => q && q.title) : [];
  const key = (q: any) => String(q.id ?? "").toLowerCase() || String(q.title).toLowerCase();
  const sameQuest = (x: any, y: any) => key(x) === key(y) || String(x.title).toLowerCase() === String(y.title).toLowerCase();
  const out: any[] = [];
  for (const q of b) out.push(q);
  for (const q of a) {
    if (out.some((o) => sameQuest(o, q))) continue;
    if (q.status === "completed" || q.status === "failed") continue;
    out.push(q);
  }
  // Open quests first, then the most recent finished ones, within the cap.
  const open = out.filter((q) => q.status !== "completed" && q.status !== "failed");
  const done = out.filter((q) => q.status === "completed" || q.status === "failed");
  return [...open.slice(0, max), ...done.slice(-2)];
}
