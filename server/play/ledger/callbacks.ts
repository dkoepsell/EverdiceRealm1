/**
 * Reading the ledger (engagement spec 3.3 and 5.2): the 0–2 callbacks the DM
 * should weave into this scene, the prompt block that carries them, and the
 * templated "Previously on…" recap (no AI call).
 */
import { attitudeLabel, dueWords, type Ledger, liveThreads, MAX_OPEN_THREADS, reputationOf } from "@shared/ledger";
import { overlaps } from "./merge";

export interface Callback {
  kind: "absent_npc" | "hot_thread" | "known_deed" | "changed_place";
  text: string;
  npc?: string;
}

/**
 * Up to two callbacks, in priority order:
 * 1. a changed place the party is revisiting,
 * 2. an NPC not seen for 5+ turns whose want/location touches here or an open thread,
 * 3. an open thread with heat ≥ 2,
 * 4. a past deed people here would plausibly have heard of (every few turns, not every turn).
 */
export function selectCallbacks(ledger: Ledger, ctx: { location?: string | null; max?: number }): Callback[] {
  const out: Callback[] = [];
  const max = ctx.max ?? 2;
  const turn = ledger.turn + 1;
  const here = (ctx.location ?? "").toLowerCase();
  const openThreads = ledger.threads.filter((t) => t.status === "open");

  const place = ledger.places.find((p) => p.changedSince && here && p.name.toLowerCase() === here);
  if (place) out.push({ kind: "changed_place", text: `${place.name} has changed since the party was last here: ${place.changedSince}` });

  const absent = ledger.cast
    .filter((c) => c.status === "alive" && c.timesMet > 0 && turn - c.lastSeenTurn >= 5)
    .filter((c) =>
      // Someone carried over from a previous campaign (firstSeenTurn < 0) returns early on, anywhere.
      (c.firstSeenTurn < 0 && turn <= 8) ||
      (here && (c.location ?? "").toLowerCase() === here) || openThreads.some((t) => overlaps(t.summary, `${c.want} ${c.role} ${c.name}`)) || (here && overlaps(here, c.want)))
    .sort((a, b) => b.timesMet - a.timesMet || Math.abs(b.attitude) - Math.abs(a.attitude))[0];
  if (absent && out.length < max) {
    const owes = absent.promisesMade[0] ? `; ${absent.promisesMade[0]}` : "";
    out.push({
      kind: "absent_npc",
      npc: absent.name,
      text: `${absent.name}${absent.role ? ` (${absent.role})` : ""}, ${attitudeLabel(absent.attitude).toLowerCase()} toward the party${absent.want ? `, wants ${absent.want}` : ""}${owes}, could plausibly turn up here.`,
    });
  }

  const hot = [...openThreads].filter((t) => t.heat >= 2).sort((a, b) => b.heat - a.heat)[0];
  if (hot && out.length < max) out.push({ kind: "hot_thread", text: `Unresolved and pressing: ${hot.summary}` });

  const deed = [...ledger.deeds].reverse().find((d) => turn - d.turn >= 3);
  if (deed && out.length < max && turn % 3 === 0) {
    out.push({ kind: "known_deed", text: `Word has spread of the party's choice to ${deed.summary.replace(/^you\s+/i, "").replace(/\.$/, "")} (turn ${deed.turn}); someone here may know of it.` });
  }
  return out.slice(0, max);
}

/** One line per person the party has met: who, how they feel, and where things stand now. */
function metLines(ledger: Ledger, max: number): string[] {
  return ledger.cast
    .filter((c) => c.status !== "dead" && c.status !== "gone" && c.timesMet > 0)
    .sort((a, b) => b.lastSeenTurn - a.lastSeenTurn)
    .slice(0, max)
    .map((c) => `${c.name}${c.role ? `, ${c.role}` : ""}${c.look ? ` [${c.look}]` : ""} (${attitudeLabel(c.attitude).toLowerCase()}${c.standing ? `; now: ${c.standing}` : ""})`);
}
function goneLines(ledger: Ledger): string[] {
  return ledger.cast
    .filter((c) => c.status === "gone" || c.status === "dead")
    .sort((a, b) => b.lastSeenTurn - a.lastSeenTurn)
    .slice(0, 8)
    .map((c) => `${c.name} (${c.status === "dead" ? "dead" : c.standing || "out of the story"})`);
}
/** Places the party has been, most recent first, with what changed there. */
function placeLines(ledger: Ledger, max: number): string[] {
  return [...(ledger.places ?? [])]
    .sort((a, b) => b.lastVisitedTurn - a.lastVisitedTurn)
    .slice(0, max)
    .map((p) => `${p.name}${p.changedSince ? ` (${p.changedSince})` : ""}`);
}
const PLACE_RULE = "Keep these places where and as they were: same names, same layout, same people in charge.";

/** The open threads, at most three, with any deadline and what to do when it's due. */
function threadLines(ledger: Ledger): string[] {
  const turn = ledger.turn + 1;
  return liveThreads(ledger.threads).map((t) => {
    const due = dueWords(t, turn);
    return `${t.summary}${due ? ` [${t.dueLabel ? `${t.dueLabel}, ` : ""}${due}]` : ""}`;
  });
}
function dueNow(ledger: Ledger): string[] {
  const turn = ledger.turn + 1;
  return liveThreads(ledger.threads).filter((t) => t.dueTurn != null && t.dueTurn <= turn).map((t) => `${t.dueLabel ? `${t.dueLabel}: ` : ""}${t.summary}`);
}

const MET_RULE = "They have ALREADY been introduced: never describe them arriving, being found or meeting the party for the first time, and keep what they already did and said (a confession stays confessed, a captive stays captive, a companion stays with the party). Facts in [brackets] are fixed: keep their pronouns, looks and weapons exactly.";

/** Prompt block: callbacks + the cast/threads the DM must keep consistent + the ledgerUpdates contract. */
export function ledgerPromptBlock(ledger: Ledger, callbacks: Callback[]): string {
  const known = metLines(ledger, 10);
  const gone = goneLines(ledger);
  const open = threadLines(ledger);
  const due = dueNow(ledger);
  const rep = reputationOf(ledger.deeds);
  const lines = [
    callbacks.length ? `CALLBACKS (use at least one naturally): ${callbacks.map((c) => c.text).join(" ")}` : "",
    known.length ? `PEOPLE THE PARTY HAS MET (keep their names exact): ${known.join("; ")}. ${MET_RULE}` : "",
    placeLines(ledger, 6).length ? `PLACES ALREADY VISITED: ${placeLines(ledger, 6).join("; ")}. ${PLACE_RULE}` : "",
    gone.length ? `OUT OF THE STORY (surrendered, fled, sent off or dead: never bring them back unless the player goes after them, and never reuse their names for new enemies): ${gone.join("; ")}` : "",
    open.length
      ? `OPEN THREADS (at most ${MAX_OPEN_THREADS}; move one forward this scene; open a new one only by resolving or dropping one): ${open.join(" | ")}`
      : `OPEN THREADS: none yet. Open at most one this scene, from the story.`,
    due.length ? `DEADLINE DUE NOW: ${due.join(" | ")}. It happens this scene whether or not the party is there: show it or its consequence, then resolve or drop the thread.` : "",
    rep ? `REPUTATION: the party is known as ${rep.word}. NPCs react to it.` : "",
    `LEDGER: return "ledgerUpdates" with what changed this scene: {"cast": [{"name", "role"?, "want"?, "attitudeChange" (-2..2)?, "status" ("alive"|"dead"|"missing"|"gone")?, "now"? (where things stand with them, one line), "look"? (the first time they appear: pronouns, one physical detail, weapon if any, e.g. "she/her; grey braid; crossbow"), "secret"?, "promise"? (what the NPC now owes or was promised)}] for every named NPC who appears, "threadsOpened": [{"summary", "dueInScenes"? (only for a real deadline in the story), "dueLabel"? ("the execution at dawn")}], "threadsResolved": [summary], "threadsDropped": [summary], "threadHeat": [{"summary", "heat" 0..3}], "deed": {"summary" (second person, past tense), "tag": "mercy|cruelty|cunning|bravery|greed|loyalty|betrayal|generosity|honesty|deceit|piety|curiosity"} only for a notable act, "placeChanged": {"name", "change"}, "itemOfNote": {"name", "note"}}. Express NPC goodwill or cost through attitudeChange.`,
  ];
  return lines.filter(Boolean).join("\n");
}

/** "Previously on…" — three lines templated from the ledger. */
export function buildRecap(ledger: Ledger): string[] {
  const lines: string[] = [];
  const deed = ledger.deeds[ledger.deeds.length - 1];
  if (deed) lines.push(capitalize(deed.summary.endsWith(".") ? deed.summary : `${deed.summary}.`));
  const ally = [...ledger.cast]
    .filter((c) => c.status === "alive" && (c.promisesMade.length || c.attitude >= 2))
    .sort((a, b) => b.lastSeenTurn - a.lastSeenTurn)[0];
  if (ally) {
    lines.push(ally.promisesMade.length ? `${ally.name}: ${ally.promisesMade[ally.promisesMade.length - 1]}.`.replace(/\.\.$/, ".") : `${ally.name} is ${attitudeLabel(ally.attitude).toLowerCase()} toward you.`);
  }
  const thread = ledger.threads.filter((t) => t.status === "open").sort((a, b) => b.heat - a.heat || b.openedTurn - a.openedTurn)[0];
  if (thread) lines.push(capitalize(thread.summary.endsWith("?") || thread.summary.endsWith(".") ? thread.summary : `${thread.summary}.`));
  return lines.slice(0, 3);
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The narrative-only version for the streamed prose: callbacks and who's known, no JSON contract. */
export function ledgerStreamLine(ledger: Ledger, callbacks: Callback[]): string {
  const known = metLines(ledger, 8);
  const gone = goneLines(ledger);
  const open = threadLines(ledger);
  const due = dueNow(ledger);
  return [
    callbacks.length ? `CALLBACKS (weave at least one in naturally): ${callbacks.map((c) => c.text).join(" ")}` : "",
    known.length ? `People the party has already met (prefer them to new faces; at most one new named NPC every 3 scenes): ${known.join("; ")}. ${MET_RULE}` : "",
    placeLines(ledger, 5).length ? `Places already visited: ${placeLines(ledger, 5).join("; ")}. ${PLACE_RULE}` : "",
    gone.length ? `Out of the story, do not bring back or reuse their names: ${gone.join("; ")}` : "",
    open.length ? `Open threads (move one forward; don't open more than ${MAX_OPEN_THREADS}): ${open.join(" | ")}` : "",
    due.length ? `Due now, happening this scene: ${due.join(" | ")}` : "",
  ].filter(Boolean).join("\n");
}
