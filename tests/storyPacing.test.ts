/**
 * The "feels like D&D" pass: fair checks, real chapters, story memory and
 * combat pacing. Pure parts only.  npx tsx tests/storyPacing.test.ts
 */
import assert from "node:assert/strict";
import { chapterPromptBlock, fallbackPlan, mergeQuests, parseChapterPlan, planChapter, type PlanContext } from "../server/play/story/chapterPlan";
import { mergeLedgerUpdates } from "../server/play/ledger/merge";
import { ledgerPromptBlock, ledgerStreamLine } from "../server/play/ledger/callbacks";
import { EMPTY_LEDGER, liveThreads, dueWords, MAX_OPEN_THREADS } from "../shared/ledger";
import { applyMorale } from "../server/play/combat/morale";
import { pickNextBeat } from "../server/play/director/beats";
import { relatedSkills } from "../shared/rules/checks";
import { validateDc } from "../shared/rules/checks";

let n = 0;
const ok = (c: unknown, m: string) => { assert.ok(c, m); n++; };

// ── Fair checks ────────────────────────────────────────────────────────────
ok(validateDc("x") === 12, "a DC the model didn't give is 12, not 15");
ok(relatedSkills("persuasion").includes("intimidation"), "a barbarian may intimidate where the script said persuade");
ok(relatedSkills("athletics").includes("acrobatics") && !relatedSkills("athletics").includes("athletics"), "related skills exclude the asked one");
ok(relatedSkills("perception").includes("investigation"), "perception and investigation answer the same question");

// ── Story memory ───────────────────────────────────────────────────────────
{
  let lg: any = { ...EMPTY_LEDGER };
  // Three threads open; a fourth waits until one resolves.
  lg = mergeLedgerUpdates(lg, { threadsOpened: ["Find the heir", { summary: "Stop the execution", dueInScenes: 3, dueLabel: "the execution at dawn" }, "Recover Thessaly's satchel"] }, { location: "Everdawn" }).ledger;
  ok(lg.threads.filter((t: any) => t.status === "open").length === 3, "three threads open");
  lg = mergeLedgerUpdates(lg, { threadsOpened: ["Learn who Voss serves"] }, {}).ledger;
  ok(!lg.threads.some((t: any) => t.summary === "Learn who Voss serves"), `at most ${MAX_OPEN_THREADS} open threads: the fourth waits`);
  lg = mergeLedgerUpdates(lg, { threadsResolved: ["Recover Thessaly's satchel"], threadsOpened: ["Learn who Voss serves"] }, {}).ledger;
  ok(lg.threads.some((t: any) => t.summary === "Learn who Voss serves" && t.status === "open"), "resolving one makes room in the same scene");
  const exec = lg.threads.find((t: any) => t.summary === "Stop the execution");
  ok(exec.dueTurn === 4 && exec.dueLabel === "the execution at dawn", "a deadline is a turn and a label");
  ok(dueWords(exec, 4) === "due now" && dueWords(exec, 2) === "due in 2 scenes", "deadline words");
  ok(liveThreads(lg.threads)[0].summary === "Stop the execution", "the thread due soonest comes first");
  ok(/DEADLINE DUE NOW/.test(ledgerPromptBlock({ ...lg, turn: 3 }, [])), "the prompt says when a deadline is due");
  lg = mergeLedgerUpdates({ ...lg, turn: 5 }, {}, {}).ledger; // turn 6: two past due
  ok(lg.threads.find((t: any) => t.summary === "Stop the execution").status === "abandoned", "a deadline the story let slip closes");
  ok(lg.news.some((x: any) => /happened without the party/.test(x.text)), "and the world says so");

  // People met: from the model, and from the narration when the model forgets.
  let m = mergeLedgerUpdates(EMPTY_LEDGER, { cast: [{ name: "Thessaly Wren", role: "record-keeper", now: "travels with the party" }] }, { location: "Undercroft" }).ledger;
  m = mergeLedgerUpdates(m, {}, { narrative: "Grimshaw nods. Crouched by the door is Aldric Venn. He looks up.", exclude: ["Grimshaw"] }).ledger;
  ok(m.cast.some((c: any) => c.name === "Aldric Venn"), "a person the narration introduces is remembered even if the model didn't list them");
  ok(!m.cast.some((c: any) => c.name === "Grimshaw"), "the party's own companions aren't added as strangers");
  const block = ledgerPromptBlock(m, []);
  ok(/ALREADY been introduced/.test(block) && /Thessaly Wren, record-keeper \(indifferent; now: travels with the party\)/.test(block), "the prompt says who's met, where things stand, and not to reintroduce them");
  ok(/already met/.test(ledgerStreamLine(m, [])), "the streamed prose is told too");
  // A foe who surrendered is out of the story.
  m = mergeLedgerUpdates(m, { cast: [{ name: "Captain Mara Voss" }] }, {}).ledger;
  m = mergeLedgerUpdates(m, {}, { gone: [{ name: "Captain Mara Voss", why: "surrendered and was let go" }] }).ledger;
  ok(m.cast.find((c: any) => c.name === "Captain Mara Voss").status === "gone", "surrendered foes are gone");
  ok(/OUT OF THE STORY[^\n]*Mara Voss/.test(ledgerPromptBlock(m, [])), "and the prompt says never to bring them back");
  // An old ledger with too many open threads is trimmed to three.
  const many = { ...EMPTY_LEDGER, threads: Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, summary: `thread ${i}`, openedTurn: i, status: "open", heat: i % 3 })) };
  ok(mergeLedgerUpdates(many, {}, {}).ledger.threads.filter((t: any) => t.status === "open").length === 3, "older ledgers drop to three open threads");
}

// ── Real chapters ──────────────────────────────────────────────────────────
{
  const ctx: PlanContext = {
    chapter: 14, totalChapters: 15, campaignTitle: "The Unwanted Succession", campaignQuestion: "Should the heir be crowned?",
    location: "Unknown Chamber", quests: [{ title: "The Sealed Succession", description: "Decide the document's fate", status: "in_progress" }],
    ledger: null, recentNarrative: ["Thessaly reads the clause."], turn: 166,
  };
  const p = parseChapterPlan('{"title":"The Weavers\' Hall","goal":"Free the clerk held beneath the Weavers\' Hall before Voss moves him","place":"The Weavers\' Hall, Everdawn","opening":"They follow the drain","carry":["The Sealed Succession"]}', ctx)!;
  ok(p && p.goal.startsWith("Free the clerk") && p.place.includes("Weavers") && !p.opened, "a model plan with a new place opens there");
  ok(/THIS SCENE OPENS THE CHAPTER at The Weavers' Hall/.test(chapterPromptBlock(p, { totalChapters: 15, scenesIn: 0, target: 10 })), "the first scene moves the party");
  ok(!/OPENS THE CHAPTER/.test(chapterPromptBlock({ ...p, opened: true }, { totalChapters: 15, scenesIn: 3, target: 10 })), "later scenes don't");
  ok(parseChapterPlan('{"goal":"vague"}', ctx) === null, "a goal too vague to act on is rejected");
  const f = fallbackPlan(ctx);
  ok(/Sealed Succession|Decide/.test(f.goal) && f.opened, "the fallback goal comes from an open quest and stays put");
  ok(/final choice/i.test(fallbackPlan({ ...ctx, chapter: 15 }).goal), "the last chapter's fallback is the final choice");
  planChapter(ctx, async () => { throw new Error("down"); }).then((pl) => ok(pl.source === "fallback", "a failed model call still gives a plan"));
  planChapter(ctx, () => new Promise((r) => setTimeout(() => r("{}"), 50)), 10).then((pl) => ok(pl.source === "fallback", "a slow one too"));

  const q = mergeQuests(
    [{ id: "quest_main_1", title: "The Sealed Succession", status: "in_progress" }, { id: "quest_main_2", title: "Who Silenced the Herald?", status: "in_progress" }],
    [{ id: "quest_1", title: "Uncover Voss's Intentions", status: "in_progress" }],
  );
  ok(q.length === 3 && q.some((x) => x.title === "Who Silenced the Herald?"), "quests the model left out are carried, not dropped");
  ok(mergeQuests([{ id: "a", title: "A", status: "in_progress" }], [{ id: "a", title: "A", status: "completed" }]).filter((x) => x.status !== "completed").length === 0, "a completed quest closes");
}

// ── Combat pacing ──────────────────────────────────────────────────────────
{
  const foes = (hp: number[]) => hp.map((h, i) => ({ name: i === 0 ? "Voss's Bandit Captain" : `Cultist ${i}`, type: "enemy", currentHp: h, maxHp: 10 }));
  let r = applyMorale(foes([0, 10, 4]), { fightSize: 3, leadersAtStart: ["Voss's Bandit Captain"] });
  ok(r.reason === "their leader fell" && r.broke.length === 2, "the leader falls, the rest break");
  ok(r.broke.find((b) => b.name === "Cultist 2")!.status === "surrendered" && r.broke.find((b) => b.name === "Cultist 1")!.status === "fled", "the badly hurt surrender, the rest flee");
  r = applyMorale([{ name: "Goblin 1", type: "enemy", currentHp: 0, maxHp: 7 }, { name: "Goblin 2", type: "enemy", currentHp: 0, maxHp: 7 }, { name: "Goblin 3", type: "enemy", currentHp: 7, maxHp: 7 }, { name: "Goblin 4", type: "enemy", currentHp: 7, maxHp: 7 }], { fightSize: 4 });
  ok(r.reason === "they lost half their number" && r.broke.length === 2, "half their number gone, the rest break");
  r = applyMorale([{ name: "Skeleton 1", type: "enemy", currentHp: 0, maxHp: 13 }, { name: "Skeleton 2", type: "enemy", currentHp: 13, maxHp: 13 }], { fightSize: 2 });
  ok(r.broke.length === 0, "the undead fight on");
  r = applyMorale([{ name: "Thug", type: "enemy", currentHp: 2, maxHp: 32 }], { fightSize: 3 });
  ok(r.broke.length === 1 && r.broke[0].status === "surrendered", "a lone, badly hurt foe gives up");
  r = applyMorale([{ name: "Ogre", type: "boss", currentHp: 5, maxHp: 59 }], { fightSize: 1 });
  ok(r.broke.length === 0, "a boss doesn't break");

  // The deck deals at most one fight a chapter.
  const rng = () => 0.01; // always the first option in a weighted pick
  let st: any = { recent: [], chapterBeats: ["open_question", "skirmish", "combat", "combat", "quiet"], chapter: 3, scenesSinceDanger: 10 };
  let dealtFight = false;
  for (let i = 0; i < 30; i++) {
    st = pickNextBeat(st, st.nextBeat ?? "quiet", { pacing: "action", rng: () => Math.random() });
    if (st.nextBeat === "skirmish") dealtFight = true;
  }
  ok(!dealtFight, "after the chapter's fight, the deck never deals another (even at Action pacing)");
  st = pickNextBeat({ recent: [], chapterBeats: ["quiet", "discovery", "open_question"], chapter: 1, scenesSinceDanger: 0 }, "conversation", { pacing: "balanced", rng });
  ok(st.nextBeat === "skirmish", "a chapter with no fight yet still gets one");
}

setTimeout(() => console.log(`storyPacing: all passed (${n} checks)`), 100);
