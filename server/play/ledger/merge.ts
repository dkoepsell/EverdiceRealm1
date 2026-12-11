/**
 * Merge a turn's `ledgerUpdates` from the model into the campaign ledger
 * (engagement spec 3.2). Everything the model sends is validated; NPCs are
 * deduped by normalized name ("Mira" and "Mira the ferrywoman" are one
 * person); lists are capped (cast 30, threads 12, deeds 40) by dropping the
 * least salient entries.
 */
import {
  type CastMember, type Clue, type DeedTag, DEED_TAGS, type Ledger, liveThreads, MAX_OPEN_THREADS, type Question, type Thread, parseLedger,
} from "@shared/ledger";
import { whoIsHere } from "@shared/narrative/present";

export const CAPS = { cast: 30, threads: 12, deeds: 40, places: 30, items: 15, clues: 40, questions: 10, news: 12 } as const;

const TITLE_WORDS = new Set(["the", "a", "an", "old", "young", "captain", "brother", "sister", "lady", "lord", "sir", "dame", "master", "mistress", "mother", "father", "elder", "mayor", "king", "queen", "prince", "princess", "doctor", "dr"]);

/** "Captain Korrin the Grey" → ["korrin", "grey"]; "Mira, ferrywoman" → ["mira", "ferrywoman"]. */
export function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !TITLE_WORDS.has(t));
}

/** Same person? Exact token match, or the same first name where one side is just the first name. */
export function sameName(a: string, b: string): boolean {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.length || !tb.length) return false;
  if (ta.join(" ") === tb.join(" ")) return true;
  return ta[0] === tb[0] && (ta.length === 1 || tb.length === 1);
}

const clampInt = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
};
const str = (v: unknown, max = 160) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const slug = (s: string) => nameTokens(s).join("_").slice(0, 40) || `x${Math.random().toString(36).slice(2, 8)}`;

function wordsOf(s: string): Set<string> {
  return new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
}
export function overlaps(a: string, b: string): boolean {
  const wb = wordsOf(b);
  return Array.from(wordsOf(a)).some((w) => wb.has(w));
}

export interface MergeResult {
  ledger: Ledger;
  /** Cast members who came back this turn after being away (for the "Returning:" chip). */
  returning: string[];
  /** New named NPCs introduced this turn. */
  introduced: string[];
}

export function mergeLedgerUpdates(
  raw: unknown,
  updates: any,
  ctx: { location?: string | null; news?: string[]; narrative?: string | null; exclude?: string[]; gone?: { name: string; why: string }[] },
): MergeResult {
  const ledger = parseLedger(raw);
  const turn = ledger.turn + 1;
  const location = ctx.location ? str(ctx.location, 80) : null;
  const cast = ledger.cast.map((c) => ({ ...c }));
  const threads = ledger.threads.map((t) => ({ ...t }));
  const deeds = [...ledger.deeds];
  const places = ledger.places.map((p) => ({ ...p }));
  const items = [...ledger.itemsOfNote];
  const returning: string[] = [];
  const introduced: string[] = [];
  const u = updates && typeof updates === "object" ? updates : {};

  for (const raw of Array.isArray(u.cast) ? u.cast.slice(0, 8) : []) {
    const name = str(raw?.name, 60);
    if (!name) continue;
    let member = cast.find((c) => sameName(c.name, name));
    if (member) {
      if (member.lastSeenTurn < turn - 1 && member.status === "alive") returning.push(member.name);
      if (member.lastSeenTurn !== turn) member.timesMet += 1;
      member.lastSeenTurn = turn;
      // Keep the fuller name ("Mira" → "Mira, ferrywoman" if the model got more specific).
      if (nameTokens(name).length > nameTokens(member.name).length) member.name = name;
    } else {
      member = {
        id: slug(name), name, role: "", want: "", attitude: 0, firstSeenTurn: turn, lastSeenTurn: turn,
        location: null, status: "alive", secrets: [], promisesMade: [], timesMet: 1,
      };
      cast.push(member);
      introduced.push(name);
    }
    if (str(raw?.role)) member.role = str(raw.role, 80);
    if (str(raw?.want)) member.want = str(raw.want);
    if (raw?.attitudeChange != null) member.attitude = clampInt(member.attitude + clampInt(raw.attitudeChange, -2, 2, 0), -3, 3, member.attitude);
    if (raw?.attitude != null && raw?.attitudeChange == null) member.attitude = clampInt(raw.attitude, -3, 3, member.attitude);
    if (["alive", "dead", "missing", "gone"].includes(raw?.status)) member.status = raw.status;
    // Fixed facts are written once: a later scene can't turn her into him or the bow into a sword.
    const look = str(raw?.look, 100);
    if (look && !member.look) member.look = look;
    const now = str(raw?.now ?? raw?.standing, 120);
    if (now) member.standing = now;
    member.location = str(raw?.location, 80) || location || member.location;
    const secret = str(raw?.secret);
    if (secret && !member.secrets.includes(secret)) member.secrets = [...member.secrets, secret].slice(-5);
    const promise = str(raw?.promise);
    if (promise && !member.promisesMade.includes(promise)) member.promisesMade = [...member.promisesMade, promise].slice(-5);
  }

  // People named in the narration who the model didn't list: still met, so still remembered.
  for (const p of ctx.narrative ? whoIsHere(ctx.narrative, { exclude: ctx.exclude, places: location ? [location] : [] }) : []) {
    if (p.companion || cast.some((c) => sameName(c.name, p.name))) continue;
    cast.push({
      id: slug(p.name), name: p.name, role: "", want: "", attitude: 0, firstSeenTurn: turn, lastSeenTurn: turn,
      location, status: "alive", secrets: [], promisesMade: [], timesMet: 1,
    });
    introduced.push(p.name);
  }
  // Enemies who surrendered, fled or were sent off stay out of the story (the game knows this, not the model).
  for (const g of ctx.gone ?? []) {
    const member = cast.find((c) => sameName(c.name, g.name));
    if (member) {
      if (member.status === "alive") member.status = "gone";
      member.standing = g.why;
    }
  }

  // Older ledgers can hold more open threads than the cap: keep the ones that matter, set the rest down.
  const keepOpen = new Set(liveThreads(threads).map((t) => t.id));
  for (const t of threads) if (t.status === "open" && !keepOpen.has(t.id)) t.status = "abandoned";

  const findThread = (ref: unknown): Thread | undefined => {
    const r = str(ref, 140).toLowerCase();
    if (!r) return undefined;
    return threads.find((t) => t.id === r) ?? threads.find((t) => t.summary.toLowerCase() === r) ?? threads.find((t) => t.status === "open" && overlaps(t.summary, r));
  };
  // Resolve before opening, so closing one thread makes room for the next.
  for (const ref of Array.isArray(u.threadsResolved) ? u.threadsResolved : []) {
    const t = findThread(typeof ref === "object" ? ref?.id ?? ref?.summary : ref);
    if (t) t.status = "resolved";
  }
  for (const ref of Array.isArray(u.threadsDropped) ? u.threadsDropped : []) {
    const t = findThread(typeof ref === "object" ? ref?.id ?? ref?.summary : ref);
    if (t && t.status === "open") t.status = "abandoned";
  }
  for (const opened of Array.isArray(u.threadsOpened) ? u.threadsOpened.slice(0, 3) : []) {
    const s = str(typeof opened === "object" ? opened?.summary : opened, 140);
    if (!s || threads.some((t) => t.status === "open" && (t.summary.toLowerCase() === s.toLowerCase() || sameQuestion(t.summary, s)))) continue;
    // At most MAX_OPEN_THREADS at once: a new thread waits until one resolves.
    if (threads.filter((t) => t.status === "open").length >= MAX_OPEN_THREADS) break;
    const dueIn = typeof opened === "object" ? clampInt(opened?.dueInScenes, 1, 20, 0) : 0;
    threads.push({
      id: `t${turn}_${threads.length}`, summary: s, openedTurn: turn, status: "open", heat: dueIn ? 2 : 1,
      dueTurn: dueIn ? turn + dueIn : null, dueLabel: dueIn ? str(opened?.dueLabel, 80) || null : null,
    });
  }
  // A deadline the story let slip: two scenes past due, it happened without the party.
  const lapsed: string[] = [];
  for (const t of threads) {
    if (t.status === "open" && t.dueTurn != null && turn > t.dueTurn + 1) {
      t.status = "abandoned";
      lapsed.push(`${t.dueLabel ? `${t.dueLabel}: ` : ""}${t.summary} (it happened without the party)`);
    }
  }
  for (const h of Array.isArray(u.threadHeat) ? u.threadHeat : []) {
    const t = findThread(h?.id ?? h?.summary);
    if (t) t.heat = clampInt(h?.heat, 0, 3, t.heat);
  }

  if (u.deed && str(u.deed.summary)) {
    const tag = (DEED_TAGS as string[]).includes(u.deed.tag) ? (u.deed.tag as DeedTag) : null;
    if (tag) deeds.push({ turn, summary: str(u.deed.summary), tag, location });
  }

  if (location) {
    const p = places.find((pl) => pl.name.toLowerCase() === location.toLowerCase());
    if (p) {
      p.lastVisitedTurn = turn;
      p.changedSince = null; // seen it now
    } else {
      places.push({ name: location, lastVisitedTurn: turn, changedSince: null });
    }
  }
  if (u.placeChanged && str(u.placeChanged.name)) {
    const name = str(u.placeChanged.name, 80);
    const p = places.find((pl) => pl.name.toLowerCase() === name.toLowerCase());
    if (p && p.name.toLowerCase() !== location?.toLowerCase()) p.changedSince = str(u.placeChanged.change) || p.changedSince;
  }
  if (u.itemOfNote && str(u.itemOfNote.name)) {
    const name = str(u.itemOfNote.name, 60);
    if (!items.some((i) => i.name.toLowerCase() === name.toLowerCase())) items.push({ name, note: str(u.itemOfNote.note) });
  }

  // The mystery (living-world spec): questions the party is chasing, the clues they find, the answers they reach.
  const questions: Question[] = ledger.questions.map((q) => ({ ...q }));
  const clues: Clue[] = [...ledger.clues];
  const findQuestion = (ref: unknown): Question | undefined => {
    const r = str(ref, 160).toLowerCase();
    if (!r) return undefined;
    const pool = questions.filter((q) => q.status === "open");
    return pool.find((q) => q.id === r) ?? pool.find((q) => q.text.toLowerCase() === r) ?? pool.find((q) => sameQuestion(q.text, r)) ?? pool.find((q) => overlaps(q.text, r));
  };
  for (const text of Array.isArray(u.questionsOpened) ? u.questionsOpened.slice(0, 2) : []) {
    const t = str(text, 140);
    if (!t || questions.some((q) => q.text.toLowerCase() === t.toLowerCase() || (q.status === "open" && sameQuestion(q.text, t)))) continue;
    questions.push({ id: `q${turn}_${questions.length}`, text: t, openedTurn: turn, status: "open", answer: null, answeredTurn: null });
  }
  for (const c of Array.isArray(u.clues) ? u.clues.slice(0, 3) : []) {
    const text = str(typeof c === "string" ? c : c?.text, 200);
    // A clue the party already has isn't news: skip near-duplicates.
    if (!text || clues.some((k) => k.text.toLowerCase() === text.toLowerCase() || sameQuestion(k.text, text))) continue;
    const q = findQuestion(typeof c === "object" ? c?.about ?? c?.question : null);
    clues.push({ id: `c${turn}_${clues.length}`, text, turn, questionId: q?.id ?? null });
  }
  for (const a of Array.isArray(u.questionsAnswered) ? u.questionsAnswered.slice(0, 2) : []) {
    const q = findQuestion(a?.question ?? a?.id);
    const answer = str(a?.answer, 200);
    if (q && answer) {
      q.status = "answered";
      q.answer = answer;
      q.answeredTurn = turn;
    }
  }
  const news = [...ledger.news, ...[...(ctx.news ?? []), ...lapsed].map((t) => ({ turn, text: str(t, 220) })).filter((n) => n.text)].slice(-CAPS.news);

  return {
    ledger: {
      turn,
      clues: clues.slice(-CAPS.clues),
      questions: capQuestions(questions),
      news,
      cast: capCast(cast, turn),
      threads: capThreads(threads),
      deeds: deeds.slice(-CAPS.deeds),
      places: places.sort((a, b) => b.lastVisitedTurn - a.lastVisitedTurn).slice(0, CAPS.places),
      itemsOfNote: items.slice(-CAPS.items),
    },
    returning,
    introduced,
  };
}

/** Two lines say the same thing when most of the longer words of the shorter one appear in the other. */
export function sameQuestion(a: string, b: string): boolean {
  const wa = Array.from(wordsOf(a));
  const wb = Array.from(wordsOf(b));
  const [small, big] = wa.length <= wb.length ? [wa, new Set(wb)] : [wb, new Set(wa)];
  if (small.length < 3) return false;
  return small.filter((w) => big.has(w)).length / small.length >= 0.75;
}

function capQuestions(questions: Question[]): Question[] {
  if (questions.length <= CAPS.questions) return questions;
  // Keep every open question that fits, then the newest answered ones.
  const open = questions.filter((q) => q.status === "open").slice(-CAPS.questions);
  const answered = questions.filter((q) => q.status === "answered").slice(-(CAPS.questions - open.length) || questions.length);
  return [...(open.length >= CAPS.questions ? [] : answered), ...open];
}

function castSalience(c: CastMember, turn: number): number {
  return c.timesMet * 2 + Math.abs(c.attitude) + c.promisesMade.length * 2 + (c.status === "alive" ? 2 : 0) - (turn - c.lastSeenTurn) * 0.1;
}

function capCast(cast: CastMember[], turn: number): CastMember[] {
  if (cast.length <= CAPS.cast) return cast;
  const keep = new Set([...cast].sort((a, b) => castSalience(b, turn) - castSalience(a, turn)).slice(0, CAPS.cast).map((c) => c.id + c.name));
  return cast.filter((c) => keep.has(c.id + c.name));
}

function capThreads(threads: Thread[]): Thread[] {
  if (threads.length <= CAPS.threads) return threads;
  // Drop closed threads first (oldest first), then the coolest open ones.
  const rank = (t: Thread) => (t.status === "open" ? 10 + t.heat : 0) + t.openedTurn / 1000;
  const keep = new Set([...threads].sort((a, b) => rank(b) - rank(a)).slice(0, CAPS.threads).map((t) => t.id));
  return threads.filter((t) => keep.has(t.id));
}

/** Seed a new ledger from the campaign's generated decision-makers (npcAttitudes, -100..100). */
export function seedLedgerFromCampaign(npcAttitudes: unknown): Ledger {
  const cast: CastMember[] = [];
  for (const n of Array.isArray(npcAttitudes) ? npcAttitudes.slice(0, 8) : []) {
    const name = str(n?.name, 60);
    if (!name) continue;
    cast.push({
      id: slug(name), name, role: str(n?.role, 80), want: str(n?.wants), attitude: clampInt(Number(n?.attitude) / 34, -3, 3, 0),
      firstSeenTurn: 0, lastSeenTurn: 0, location: null, status: "alive",
      secrets: Array.isArray(n?.secrets) ? n.secrets.map((x: unknown) => str(x)).filter(Boolean).slice(0, 3) : [],
      promisesMade: [], timesMet: 0,
    });
  }
  return { turn: 0, cast, threads: [], deeds: [], places: [], itemsOfNote: [], clues: [], questions: [], news: [] };
}
