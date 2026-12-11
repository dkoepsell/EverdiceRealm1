/**
 * A real ending for every campaign.
 *
 * The final chapter already tells both prompts to wind down (server/lib/finale.ts),
 * but a model in full flow kept opening new doors, and at 12 scenes the backstop
 * force-completed the campaign mid-scene, labelled it "destiny fulfilled" and
 * copied the last scene in as the epilogue. Now the game takes the ending over
 * from the model, the way a DM calls the last session:
 *
 *   1. scene 8 of the final chapter: the game writes three or four ENDING CHOICES
 *      that each answer the campaign question (finaleChoices), and offers them
 *      in place of the model's choices;
 *   2. the next turn plays the ending the player chose: both prompts are told it
 *      is the last scene, and the campaign completes after it;
 *   3. the epilogue is written separately (writeEpilogue): what became of each
 *      open thread, each companion and the campaign question. If the backstop
 *      still fires, it gets the same epilogue and an honest ending type.
 *
 * Pure except the two ask() calls, which fall back to plain text built from
 * the campaign's own threads and quests when the model fails or is slow.
 */
import type { Ledger } from "@shared/ledger";
import { liveThreads } from "@shared/ledger";

export interface FinaleChoice { text: string; endingType: string }
export interface FinaleState {
  /** The turn counter (turnsInChapter) when the ending choices were offered. */
  offeredAt: number;
  choices: FinaleChoice[];
  /** What the player chose, once they did. */
  chosen?: FinaleChoice | null;
}

export interface FinaleContext {
  campaignTitle: string;
  campaignQuestion?: string | null;
  heroNames: string[];
  companions: string[];
  ledger?: Ledger | null;
  quests: { title: string; status?: string }[];
  lastNarrative: string;
  chapterGoal?: string | null;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "resolution";

function openThreads(c: FinaleContext): string[] {
  const t = c.ledger ? liveThreads(c.ledger.threads).map((x) => x.summary) : [];
  const q = (c.quests ?? []).filter((x) => x?.title && x.status !== "completed" && x.status !== "failed").map((x) => x.title);
  return [...t, ...q].slice(0, 6);
}

function contextBlock(c: FinaleContext): string {
  const people = (c.ledger?.cast ?? []).filter((p) => p.timesMet > 0).slice(-8)
    .map((p) => `- ${p.name}${p.role ? `, ${p.role}` : ""}${p.status === "dead" ? " (dead)" : p.status === "gone" ? " (gone)" : p.standing ? ` (${p.standing})` : ""}`);
  const deeds = (c.ledger?.deeds ?? []).slice(-6).map((d) => `- ${d.summary}`);
  return `Campaign: "${c.campaignTitle}"
${c.campaignQuestion ? `Campaign question: ${c.campaignQuestion}\n` : ""}${c.chapterGoal ? `The final chapter's goal: ${c.chapterGoal}\n` : ""}Heroes: ${c.heroNames.join(", ") || "the party"}${c.companions.length ? `; companions: ${c.companions.join(", ")}` : ""}
Open threads and quests:
${openThreads(c).map((t) => `- ${t}`).join("\n") || "- none recorded"}
People:
${people.join("\n") || "- none recorded"}
What the heroes did:
${deeds.join("\n") || "- not recorded"}
The latest scene:
> ${str(c.lastNarrative, 1500)}`;
}

export function finaleChoicesPrompt(c: FinaleContext): string {
  return `${contextBlock(c)}

The campaign is at its last decision. Write 3 or 4 ENDING CHOICES the heroes can make now, each a point of no return that ANSWERS the campaign question in a different way (one costs something dear, one is a compromise, one is bold and risky; a fourth may be pragmatic). Each is one sentence, second person, concrete, using the names and places above. No choice is plainly right.
Respond with JSON only: {"choices": [{"text": "", "endingType": "two_or_three_words_snake_case"}]}`;
}

export function parseFinaleChoices(raw: unknown): FinaleChoice[] | null {
  let j: any = raw;
  if (typeof raw === "string") {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { j = JSON.parse(m[0]); } catch { return null; }
  }
  const list = (Array.isArray(j?.choices) ? j.choices : [])
    .map((x: any) => ({ text: str(x?.text, 240), endingType: slug(str(x?.endingType, 40) || str(x?.text, 40)) }))
    .filter((x: FinaleChoice) => x.text.length >= 12);
  return list.length >= 2 ? list.slice(0, 4) : null;
}

/** Ending choices without the model: the campaign question, answered three ways. */
export function fallbackFinaleChoices(c: FinaleContext): FinaleChoice[] {
  const lead = openThreads(c)[0] ?? c.campaignQuestion ?? "the matter that brought you here";
  return [
    { text: `End it at any cost: settle ${str(lead, 120)} now, whatever it takes from you.`, endingType: "costly_victory" },
    { text: `Bargain: give up something you fought for so that ${str(lead, 100)} ends without more blood.`, endingType: "hard_compromise" },
    { text: `Walk away from the fight and carry what you know to people who can act on it.`, endingType: "witness_ending" },
  ];
}

/** The player's pick among the offered endings; anything else they typed counts as their own ending. */
export function matchFinaleChoice(state: FinaleState | null | undefined, choice: string): FinaleChoice | null {
  if (!state || !Array.isArray(state.choices) || !choice) return null;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, "").trim();
  const c = norm(choice);
  return state.choices.find((x) => norm(x.text) === c || c.includes(norm(x.text).slice(0, 40)))
    ?? { text: str(choice, 240), endingType: "their_own_way" };
}

/** Both prompts, on the last turn: play the chosen ending and stop. */
export function endingPromptLine(chosen: FinaleChoice): string {
  return `THE LAST SCENE. The player has chosen how the campaign ends: "${chosen.text}". Play that choice through to its consequence in this scene: the confrontation resolves, the campaign question is answered, and each companion gets a closing beat. Close every open thread. Do not open anything new, do not end on a cliffhanger or a new threat, and set "isCampaignFinale": true with "endingType": "${chosen.endingType}".`;
}

export const OFFER_LINE = "These are the campaign's ENDING choices, offered by the game: the next scene is the last.";

export function epiloguePrompt(c: FinaleContext, chosen: FinaleChoice | null, forced: boolean): string {
  return `${contextBlock(c)}

${chosen ? `The heroes chose: "${chosen.text}".` : forced ? "The campaign has reached its end without a final choice: the story closes on where things stand." : ""}
Write the EPILOGUE of this campaign, like the last page of a novel: 3 short paragraphs, past tense, no dice or numbers. Say what came of each open thread above (resolved, lost, or left for another day, said plainly), what the campaign question's answer cost, and one line for each hero and companion about where they go next. Do not introduce new threats or mysteries.
Respond with JSON only: {"epilogue": "", "endingType": "two_or_three_words_snake_case", "endingTitle": "Two To Four Words"}`;
}

export function parseEpilogue(raw: unknown): { epilogue: string; endingType: string } | null {
  let j: any = raw;
  if (typeof raw === "string") {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { j = JSON.parse(m[0]); } catch { return null; }
  }
  const epilogue = typeof j?.epilogue === "string" ? j.epilogue.trim().slice(0, 4000) : "";
  if (epilogue.length < 80) return null;
  return { epilogue, endingType: slug(str(j?.endingType, 40) || str(j?.endingTitle, 40)) };
}

/** An epilogue without the model, honest about what stayed open. */
export function fallbackEpilogue(c: FinaleContext, chosen: FinaleChoice | null): { epilogue: string; endingType: string } {
  const open = openThreads(c);
  const heroes = c.heroNames.join(" and ") || "The heroes";
  const lines = [
    chosen ? `${heroes} made their choice: ${chosen.text.replace(/^you /i, "they ")}` : `Here the tale of ${c.campaignTitle} closes, on where things stood.`,
    open.length ? `Some things were left for another day: ${open.join("; ")}.` : "Every thread they had picked up was, in the end, tied off.",
    c.companions.length ? `${c.companions.join(", ")} went on with them, for now.` : "",
  ].filter(Boolean);
  return { epilogue: lines.join("\n\n"), endingType: chosen?.endingType ?? (open.length ? "open_ending" : "quiet_resolution") };
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timed out")), ms))]);
}

export async function writeFinaleChoices(c: FinaleContext, ask: (prompt: string) => Promise<string>, ms = 12000): Promise<FinaleChoice[]> {
  try { return parseFinaleChoices(await withTimeout(ask(finaleChoicesPrompt(c)), ms)) ?? fallbackFinaleChoices(c); }
  catch (err) { console.warn(`[finale] ending choices: ${(err as Error)?.message}; fallback`); return fallbackFinaleChoices(c); }
}

export async function writeEpilogue(c: FinaleContext, chosen: FinaleChoice | null, forced: boolean, ask: (prompt: string) => Promise<string>, ms = 15000): Promise<{ epilogue: string; endingType: string }> {
  try { return parseEpilogue(await withTimeout(ask(epiloguePrompt(c, chosen, forced)), ms)) ?? fallbackEpilogue(c, chosen); }
  catch (err) { console.warn(`[finale] epilogue: ${(err as Error)?.message}; fallback`); return fallbackEpilogue(c, chosen); }
}

/** For the narrator on the scene before the ending choices: bring it to the brink, resolve nothing. */
export const BRINK_LINE = "THE BRINK. This is the scene before the campaign's ending. Bring the party face to face with the heart of the campaign question (the villain, the decision, the thing at stake) and stop at the moment of choice. Resolve nothing yet: the player chooses how it ends next.";
