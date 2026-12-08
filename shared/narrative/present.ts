/**
 * Who and what the current narration puts in the scene, for the pictures only.
 *
 * The campaign's local map holds monsters in a fight, but the people the story
 * introduces ("Crouched beside it is Thessaly Wren") and the things it puts on
 * the floor ("a single lantern sits on the floor") live only in the narration.
 * This reads them out of it so every look (pixel, 3D) can stand them in the
 * room. It decides nothing for the game: it is a reading of text the player
 * already sees, kept conservative so a place or a name in a quote is not drawn
 * as a person.
 */

export interface CastMember {
  name: string;
  /** campaign NPC role: companion, ally, quest_giver, merchant... */
  role?: string | null;
  occupation?: string | null;
  out?: boolean;
}

export type NpcLook = "villager" | "barkeep" | "elder" | "priest" | "captain" | "minstrel" | "patron";
export interface PresentNpc { name: string; look: NpcLook; sub: string; companion?: boolean; out?: boolean }
export type PresentProp = "lantern" | "chest" | "altar" | "table" | "barrel" | "fire" | "tomb" | "bones" | "lectern" | "runes" | "well";
export interface PresentObject { prop: PresentProp; label: string }

// Capitalised words that open sentences or name things, never people on their own.
const NOT_NAMES = new Set(
  ("the a an and but or nor so yet for if then when while as at by in on of to from with without into onto over under " +
   "he she it they we you i her his its their our your my me him them us this that these those there here what who " +
   "which where why how no not nothing none someone something everyone everything somewhere one two three " +
   "behind beside before after above below beyond near inside outside across along around through between among " +
   "crouched seated standing kneeling leaning slumped bent half just only still even now soon once again yes " +
   "monday tuesday wednesday thursday friday saturday sunday " +
   "god gods north south east west chapter scene round turn dm narrator").split(" "),
);

// Verbs a person does in the scene, right after their name.
const AFTER = /^\s+(?:is|was|sits|sat|stands|stood|crouches|crouched|kneels|knelt|leans|leaned|waits|waited|looks|looked|turns|turned|nods|nodded|says|said|smiles|smiled|steps|stepped|watches|watched|glances|glanced|raises|raised|rises|rose|holds|held|frowns|frowned|sighs|sighed|whispers|whispered|mutters|muttered|asks|asked|calls|called|lifts|lifted|gestures|gestured|eyes|eyed|hums|grins|grinned|laughs|laughed|shrugs|shrugged|straightens|straightened|freezes|froze|offers|offered|replies|replied|answers|answered|beckons|beckoned|squints|squinted|works|worked|reads|writes|paces|paced|bows|bowed|greets|greeted|hands|handed|sets|set|pauses|paused|tenses|tensed|scowls|whirls|spins|catches|blinks|clears)\b/;
// "...is Thessaly Wren." / "...waits Thessaly Wren"
const BEFORE = /\b(?:is|was|sits|stands|waits|crouches|kneels|meet|meets|find|finds|found|greets you,?|stood|sat)\s+$/;
const GONE = /\b(?:leaves|left|departs|departed|gone|vanish|vanishes|vanished|disappears|disappeared|dies|died|dead|corpse|body of|remains of|grave of|memory of|statue of|portrait of|letter from|name of)\b/i;
// Titles stay part of a name ("Captain Mira Holt") but are no name alone.
const TITLES = new Set("lord lady sir dame master mistress captain king queen prince princess brother sister father mother elder magister archmage sergeant commander".split(" "));
const NAME = /\b[A-Z][a-z'’-]+(?:\s+(?:of|de|du|van|von|al|ibn)\s+[A-Z][a-z'’-]+|\s+[A-Z][a-z'’-]+){0,2}\b/g;

/** Narration with quoted speech blanked out (names in speech may be elsewhere). Positions are kept. */
function unquote(t: string): string {
  return t.replace(/"[^"\n]*"|“[^”\n]*”/g, (m) => " ".repeat(m.length));
}
function sentenceAround(t: string, i: number): string {
  const a = Math.max(t.lastIndexOf(".", i - 1), t.lastIndexOf("!", i - 1), t.lastIndexOf("?", i - 1), t.lastIndexOf("\n", i - 1));
  const ends = [".", "!", "?", "\n"].map((c) => t.indexOf(c, i)).filter((n) => n >= 0);
  return t.slice(a + 1, ends.length ? Math.min(...ends) + 1 : t.length);
}
/** True when position i opens a sentence (so a capital there proves nothing). */
function opensSentence(t: string, i: number): boolean {
  const before = t.slice(Math.max(0, i - 4), i);
  return i === 0 || /(?:[.!?:]\s*|\n\s*|^\s*|[—–-]\s+)$/.test(before);
}

const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, " ").replace(/[’']s$/, "").replace(/[^a-z' -]/g, " ").replace(/\s+/g, " ").trim();
/** The given name, past any title ("Captain Mira Holt" -> "mira"). */
function given(s: string): string {
  const w = norm(s).split(" ").filter(Boolean);
  while (w.length > 1 && TITLES.has(w[0])) w.shift();
  return w[0] ?? "";
}
/** Two spellings of one person: "Lyra", "Lyra Ashwind", "Lyra (companion)". */
export function sameName(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  return x === y || given(a) === given(b);
}
const firstWord = (s: string) => s.split(/\s+/)[0];

export function lookForNpc(name: string, context = ""): NpcLook {
  const s = `${name} ${context}`.toLowerCase();
  if (/^(brother|sister|father|mother)\s/i.test(name)) return "priest";
  if (/\b(priest|priestess|cleric|acolyte|monk|nun|abbot|oracle|healer)\b/.test(s)) return "priest";
  if (/\b(guard|captain|soldier|knight|sergeant|warden|commander|watchman|sentry)\b/.test(s)) return "captain";
  if (/\b(barkeep|innkeeper|bartender|tavernkeeper|host)\b/.test(s)) return "barkeep";
  if (/\b(bard|minstrel|singer|musician|lute)\b/.test(s)) return "minstrel";
  if (/\b(elder|old|aged|grey-haired|gray-haired|white-haired|crone|grandfather|grandmother|archivist|sage|scholar)\b/.test(s)) return "elder";
  return "villager";
}

/**
 * The people in the scene: the party's companions (always with you), named
 * campaign NPCs the narration mentions outside speech, and new names the
 * narration introduces doing something here.
 */
export function whoIsHere(narrative: string | null | undefined, o: { cast?: CastMember[]; exclude?: string[]; places?: string[]; max?: number } = {}): PresentNpc[] {
  const raw = narrative ?? "";
  const t = unquote(raw);
  const out: PresentNpc[] = [];
  const have = new Set((o.exclude ?? []).map(norm));
  const placeWords = new Set((o.places ?? []).flatMap((p) => p.split(/[\s,·]+/)).filter(Boolean).map((w) => w.toLowerCase()));
  const add = (n: PresentNpc) => {
    const k = norm(n.name);
    // "Thessaly" after "Thessaly Wren", "Lyra (companion)" and "Lyra Ashwind": one person each.
    if (!k || Array.from(have).some((h) => sameName(h, k))) return;
    have.add(k); out.push(n);
  };

  // Companions travel with the party.
  for (const c of o.cast ?? []) {
    if (/^(companion|ally)$/i.test(String(c.role ?? "")) && !c.out) add({ name: c.name, look: lookForNpc(c.name, c.occupation ?? ""), sub: "Companion", companion: true });
  }
  // Campaign NPCs the narration names (full name, or first name when it is distinctive).
  for (const c of o.cast ?? []) {
    if (!c.name || /^(companion|ally)$/i.test(String(c.role ?? ""))) continue;
    const words = [c.name, firstWord(c.name)].filter((w, i, a) => w.length > 2 && a.indexOf(w) === i && !NOT_NAMES.has(w.toLowerCase()));
    const hit = words.map((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).exec(t)).find(Boolean);
    if (!hit || GONE.test(sentenceAround(t, hit.index))) continue;
    add({ name: c.name, look: lookForNpc(c.name, `${c.occupation ?? ""} ${sentenceAround(t, hit.index)}`), sub: c.occupation ? String(c.occupation) : "In the scene" });
  }
  // New names the narration puts in the room doing something.
  const seenMid = new Set<string>();
  for (const m of Array.from(t.matchAll(NAME))) if (!opensSentence(t, m.index!)) seenMid.add(norm(m[0]));
  for (const m of Array.from(t.matchAll(NAME))) {
    let name = m[0];
    const i = m.index!;
    const words = name.split(/\s+/);
    // Drop a sentence-opening filler word ("Behind Thessaly Wren" -> "Thessaly Wren").
    while (words.length && NOT_NAMES.has(words[0].toLowerCase())) words.shift();
    if (!words.length || (words.length === 1 && TITLES.has(words[0].toLowerCase()))) continue;
    name = words.join(" ");
    if (words.some((w) => placeWords.has(w.toLowerCase()))) continue;
    if (/^(?:of|de|du|van|von|al|ibn)$/i.test(words[words.length - 1])) continue;
    const start = i + m[0].length - name.length;
    const after = t.slice(i + m[0].length, i + m[0].length + 24);
    const before = t.slice(Math.max(0, start - 24), start);
    if (!AFTER.test(after) && !BEFORE.test(before)) continue;
    // One capitalised word at the start of a sentence could be anything ("Nothing is...").
    if (words.length === 1 && opensSentence(t, start) && name === m[0] && !seenMid.has(norm(name))) continue;
    const s = sentenceAround(t, i);
    if (GONE.test(s)) continue;
    // A thing, not a person: "The Gate is...", "Everdawn City is..."
    if (/\b(?:city|town|village|keep|castle|road|gate|hall|tower|river|forest|wood|woods|mountains?|hills?|sea|lake|vale|valley|heartlands|realm|kingdom|empire|guild|order|temple|church|inn|tavern|market|street|square|district|quarter|bridge|pass|ruins?)$/i.test(name)) continue;
    add({ name, look: lookForNpc(name, s), sub: "In the scene" });
  }
  return out.slice(0, o.max ?? 4);
}

const OBJECTS: Array<[PresentProp, RegExp, string]> = [
  ["lantern", /\b(lantern|lamp|candle|candles)\b/i, "A lantern"],
  ["chest", /\b(chest|strongbox|coffer|lockbox)\b/i, "A chest"],
  ["altar", /\b(altar|shrine)\b/i, "An altar"],
  ["table", /\b(table|desk|workbench)\b/i, "A table"],
  ["barrel", /\b(barrel|barrels|cask|casks|crate|crates)\b/i, "Barrels"],
  ["fire", /\b(campfire|fire pit|firepit|brazier|embers)\b/i, "A fire"],
  ["tomb", /\b(sarcophagus|coffin|bier)\b/i, "A sarcophagus"],
  ["bones", /\b(bones|skull|skeletal remains)\b/i, "Bones"],
  ["lectern", /\b(lectern|pedestal|plinth)\b/i, "A lectern"],
  ["runes", /\b(runes|glyphs|sigils|circle of chalk|summoning circle)\b/i, "Runes"],
  ["well", /\b(well)\b(?!\s*(?:-|,)?\s*(?:as|enough|known|worn|made|kept|lit|over|aware|before|after|into|beyond|past))/i, "A well"],
];

/** Things the narration puts in the room, outside speech, at most three. */
export function whatIsHere(narrative: string | null | undefined, max = 3): PresentObject[] {
  const t = unquote(narrative ?? "");
  const out: PresentObject[] = [];
  for (const [prop, re, label] of OBJECTS) {
    const m = re.exec(t);
    if (!m) continue;
    const s = sentenceAround(t, m.index);
    if (/\b(no|without|lacks?|missing|instead of)\s+(?:a\s+|an\s+|the\s+)?\w*\s*$/i.test(t.slice(Math.max(0, m.index - 24), m.index))) continue;
    if (prop === "well" && !/\b(the|a|old|stone|dry|village)\s+well\b/i.test(s)) continue;
    out.push({ prop, label });
    if (out.length >= max) break;
  }
  return out;
}

/** True when the narration says this person left, fell or died. */
export function leftScene(narrative: string | null | undefined, name: string): boolean {
  const t = unquote(narrative ?? "");
  const g = given(name);
  if (!g) return false;
  const re = new RegExp(`\\b${g.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
  for (const m of Array.from(t.matchAll(re))) if (GONE.test(sentenceAround(t, m.index!))) return true;
  return false;
}

/**
 * Someone introduced in this room stays in it on the next turns, when the
 * narration may only say "she". Kept per campaign and place on this device;
 * dropped when the party leaves the place or the narration says they left.
 */
export function rememberHere(store: { place: string; npcs: PresentNpc[] } | null, place: string, now: PresentNpc[], narrative: string | null | undefined): { place: string; npcs: PresentNpc[] } {
  const kept = store && store.place === place ? store.npcs.filter((n) => !n.companion && !leftScene(narrative, n.name)) : [];
  const out = now.filter((n) => !leftScene(narrative, n.name) || n.companion);
  for (const k of kept) if (!out.some((n) => sameName(n.name, k.name))) out.push(k);
  return { place, npcs: out.slice(0, 5) };
}
