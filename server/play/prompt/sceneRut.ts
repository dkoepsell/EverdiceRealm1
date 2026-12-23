/**
 * Scene rut: the NARRATOR circling, not the player.
 *
 * detectStall (ledger/mystery.ts) notices a player who keeps asking about one
 * thing. It never looks at what the storyteller wrote, so a narrator that
 * replays one scene turn after turn (the same clerk, the same scattered pages
 * on the same stone floor, twelve turns running in The Sundered Codex) went
 * unnoticed however the player tried to move on. This reads the last few
 * scenes' own text: when the same few subjects fill nearly all of them, the
 * next scene is told to close that thread and move the party somewhere new.
 */
import { isCombatButton } from "../progression/signals";

/** Words that turn up in any scene and say nothing about what it is about. */
const COMMON = new Set([
  // function words and connectives
  "about", "above", "across", "after", "again", "against", "along", "already", "although", "among", "another", "around",
  "away", "because", "before", "behind", "below", "beneath", "beside", "between", "beyond", "both", "cannot", "could",
  "down", "each", "either", "enough", "even", "ever", "every", "from", "have", "having", "here", "into", "itself", "just",
  "like", "more", "most", "much", "must", "never", "next", "nothing", "once", "only", "onto", "other", "over", "past",
  "perhaps", "quite", "rather", "really", "same", "should", "since", "some", "something", "still", "such", "than", "that",
  "their", "them", "themselves", "then", "there", "these", "they", "this", "those", "though", "through", "toward",
  "towards", "under", "until", "upon", "very", "what", "whatever", "when", "where", "whether", "which", "while", "with",
  "within", "without", "would", "your", "yours", "himself", "herself", "anything", "everything", "someone", "anyone",
  "everyone", "nobody", "instead", "almost", "always", "barely", "finally", "slowly", "quickly", "suddenly", "softly",
  "half", "whole", "first", "last", "little", "long", "enough", "beat", "moment", "moments", "breath", "second", "seconds",
  // generic narration: bodies, senses, motion, speech
  "hand", "hands", "eyes", "face", "head", "voice", "words", "word", "body", "shoulder", "shoulders", "fingers", "finger",
  "arm", "arms", "foot", "feet", "back", "side", "edge", "front", "turn", "turns", "turned", "step", "steps", "stepped",
  "look", "looks", "looked", "feel", "feels", "felt", "seem", "seems", "seemed", "know", "knows", "knew", "come", "comes",
  "came", "goes", "going", "gone", "make", "makes", "made", "take", "takes", "took", "give", "gives", "gave", "says", "said",
  "tell", "tells", "told", "speak", "speaks", "spoke", "move", "moves", "moved", "hold", "holds", "held", "keep", "keeps",
  "kept", "find", "finds", "found", "want", "wants", "need", "needs", "light", "dark", "darkness", "silence", "quiet",
  "sound", "sounds", "air", "room", "place", "thing", "things", "time", "way", "world", "where", "low", "high", "cold",
  "warm", "party", "choice", "scene", "story", "rolls", "roll", "check", "success", "fails", "failure",
  // the bare fabric of a place: every indoor scene has stone, walls and a floor
  "stone", "wall", "floor", "ground", "chamber", "door", "doorway", "corridor", "passage", "street", "road", "path",
  "shadow", "dust", "wood", "iron", "steel", "blade", "weapon", "sword", "flank", "gaze", "grip", "nod", "smile", "jaw",
]);

const norm = (w: string) => {
  const s = w.toLowerCase().replace(/[’']s$/, "");
  return s.length > 4 && s.endsWith("s") && !s.endsWith("ss") ? s.slice(0, -1) : s;
};

/**
 * Proper nouns in a text: words written capitalised away from the start of a
 * sentence. People and places named every scene (the party, a companion, the
 * villain, the city) are the story's cast, not a rut.
 */
function properNouns(text: string): Set<string> {
  const out = new Set<string>();
  const re = /(?<![.!?:"“]\s)(?<!^)\b([A-Z][a-z]{2,})\b/g;
  for (const line of String(text ?? "").split(/\n+/)) {
    for (const m of Array.from(line.matchAll(re))) out.add(norm(m[1]));
  }
  return out;
}

function words(text: string): Set<string> {
  return new Set(
    String(text ?? "")
      .replace(/[^A-Za-z\s’'-]/g, " ")
      .split(/[\s-]+/)
      .filter((w) => !/[’']/.test(w.replace(/[’']s$/, "")))
      .map(norm)
      .filter((w) => w.length >= 4 && !COMMON.has(w) && !COMMON.has(`${w}s`)),
  );
}

export interface SceneRut {
  /** The subjects the last scenes keep circling, most frequent first ("clerk", "page", "ledger"). */
  topics: string[];
  /** How many recent scenes were read. */
  scenes: number;
}

export interface RutScene {
  choice?: string | null;
  description?: string | null;
}

/**
 * A rut is the same subjects in every one of the last 5 non-fight scenes, and
 * at least two of them (one shared word is a setting, two or more is the
 * same scene again). Names are ignored, both the ones passed in and anything
 * the scenes write as a proper noun: seeing your companion every scene is not
 * a rut.
 */
export function detectSceneRut(
  journey: readonly RutScene[] | null | undefined,
  names: readonly string[] = [],
  opts: { window?: number; minScenes?: number; minTopics?: number } = {},
): SceneRut | null {
  const windowSize = opts.window ?? 5;
  const need = opts.minScenes ?? windowSize;
  const minTopics = opts.minTopics ?? 2;
  const scenes = (Array.isArray(journey) ? journey : [])
    .filter((e) => e && typeof e.description === "string" && e.description.trim() && !isCombatButton(String(e.choice ?? "")))
    .slice(-windowSize);
  if (scenes.length < need) return null;
  const ignore = new Set(Array.from(names).flatMap((n) => Array.from(words(n))));
  for (const s of scenes) for (const p of Array.from(properNouns(String(s.description)))) ignore.add(p);
  const counts = new Map<string, number>();
  for (const s of scenes) {
    for (const w of Array.from(words(String(s.description)))) {
      if (!ignore.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
  }
  const topics = Array.from(counts.entries())
    .filter(([, n]) => n >= need)
    .sort((a, b) => b[1] - a[1])
    .map(([w]) => w);
  if (topics.length < minTopics) return null;
  return { topics: topics.slice(0, 6), scenes: scenes.length };
}

/** The narrator's instruction when it is stuck. Empty when there is no rut. */
export function sceneRutPromptLine(rut: SceneRut | null): string {
  if (!rut) return "";
  const list = rut.topics.join(", ");
  return `STORY IS STUCK (decided by the game): the last ${rut.scenes} scenes have all circled the same thing (${list}). That thread ENDS in this scene, whatever the player chose: resolve it decisively (the truth comes out, the person breaks, leaves or is taken, the object gives up its secret or is lost) and let the player's action land fully. Then move the story on: the party reaches a new place, a new person or force enters, or the consequence of all this arrives. End on something NEW, and offer choices that lead away from it. Do not open on, describe or offer choices about ${list} again unless the player explicitly goes back to them.`;
}

/**
 * Load the campaign's last turns from the permanent turn log (it keeps each
 * scene's full text; the journey log trims it to a line) and build the rut
 * line. Never throws: a bookkeeping failure must not cost the player a turn.
 */
export async function sceneRutLineFor(
  storage: { getCampaignTurnLog(campaignId: number, options?: { limit?: number }): Promise<{ choice: string | null; narrative: string | null; sceneType?: string | null }[]> },
  campaignId: number,
  names: readonly string[],
  inCombat: boolean,
): Promise<string> {
  if (inCombat) return "";
  try {
    const turns = await storage.getCampaignTurnLog(campaignId, { limit: 8 });
    const scenes = [...turns].reverse()
      .filter((t) => String(t.sceneType ?? "").toLowerCase() !== "combat")
      .map((t) => ({ choice: t.choice, description: t.narrative }));
    return sceneRutPromptLine(detectSceneRut(scenes, names));
  } catch (err) {
    console.warn("[sceneRut] could not read the turn log:", (err as Error)?.message);
    return "";
  }
}
