/**
 * Living world: the villain's clock names a real plan step and moves the plan
 * on, stalling feeds it, and the mystery moves (questions, clues, answers,
 * no circling). Cases come from "The Unwanted Succession", where the party
 * asked about the same document for weeks and Voss never visibly acted.
 *
 * Run with: npx tsx tests/livingWorld.test.ts
 */
import { parseLedger, cluesFor } from "../shared/ledger";
import { mergeLedgerUpdates, sameQuestion } from "../server/play/ledger/merge";
import { detectStall, mysteryPromptBlock, mysteryStreamLine, rememberChoice } from "../server/play/ledger/mystery";
import { clocksPromptLine, fireFullClock, seedClocks, tickClocks, villainNow } from "../server/play/clocks";
import { postTurn, preTurn } from "../server/play/combat/turnHooks";
import { resolveFlags } from "../shared/engagementFlags";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  if (!ok) { failures++; console.error(`  ✗ ${name}${detail ? `\n      ${detail}` : ""}`); } else console.log(`  ✓ ${name}`);
}

console.log("\nOld ledgers still load");
const old = parseLedger({ turn: 5, cast: [], threads: [], deeds: [], places: [], itemsOfNote: [] });
check("missing clues, questions and news become empty lists", Array.isArray(old.clues) && Array.isArray(old.questions) && Array.isArray(old.news));

console.log("\nQuestions, clues and answers");
let m = mergeLedgerUpdates(old, { questionsOpened: ["Who wrote the second clause of the proclamation?"] }, {});
const q = m.ledger.questions[0];
check("a question opens", m.ledger.questions.length === 1 && q.status === "open");
m = mergeLedgerUpdates(m.ledger, { questionsOpened: ["Who wrote the proclamation's second clause?"] }, {});
check("the same question in other words isn't opened twice", m.ledger.questions.length === 1, m.ledger.questions.map((x) => x.text).join(" | "));
m = mergeLedgerUpdates(m.ledger, { clues: [{ text: "The second clause is in a different, shakier hand than the first.", about: "second clause" }] }, {});
check("a clue links to its question", cluesFor(m.ledger, q.id).length === 1);
m = mergeLedgerUpdates(m.ledger, { clues: [{ text: "The second clause is written in a different shakier hand than the first", about: "second clause" }] }, {});
check("the same clue again is not news", m.ledger.clues.length === 1, m.ledger.clues.map((c) => c.text).join(" | "));
m = mergeLedgerUpdates(m.ledger, { clues: ["Aldric says the ledgers below the hall record every birth in the ducal line."] }, {});
check("a clue with no question is kept as a loose note", m.ledger.clues.length === 2 && m.ledger.clues[1].questionId === null);
m = mergeLedgerUpdates(m.ledger, { questionsAnswered: [{ question: "second clause", answer: "Voss's clerk added it after the Duke died." }] }, {});
check("a question gets answered", m.ledger.questions[0].status === "answered" && /clerk/.test(m.ledger.questions[0].answer ?? ""));
m = mergeLedgerUpdates(m.ledger, {}, { news: ["Lord Cassius Voss: seal the city gates"] });
check("news from the villain's clock is kept", m.ledger.news.length === 1 && m.ledger.news[0].text.includes("gates"));
let many = m.ledger;
const distinct = ["Where is the heir?", "Who forged the seal?", "What is the carter hauling?", "Why did the wagon burn?", "Who feeds the ravens?", "What does the ledger hide?", "Who opened the vault?", "Where does the tunnel lead?", "Is the bishop lying?", "Who holds the tower?", "What sails from the harbor?", "Who burned the archive?", "Where did the midwife go?", "How did the duke die?", "Who backs the regent?"];
for (const text of distinct) many = mergeLedgerUpdates(many, { questionsOpened: [text] }, {}).ledger;
check("questions are capped at 10, open ones kept first", many.questions.length === 10 && many.questions.every((x) => x.status === "open"), String(many.questions.length));
check("near-duplicate detection needs a few real words", !sameQuestion("the seal", "the heir") && sameQuestion("who forged the ducal seal on the letter", "who forged the ducal seal"));

console.log("\nNoticing when the player circles (from the real log)");
const doc = ["Reveal the document in full view, demanding answers.", "Study the document carefully, searching for any hidden meaning or clues."];
check("three turns on the document is a stall", detectStall(doc, "Attempt to make sense of the document as a map, as Aldric suggests.")?.topic === "document");
check("three attacks on goblins is a fight, not a stall", detectStall(["Attack Goblin 1 with Longsword", "Attack Goblin 2 with Longsword"], "Attack Goblin 3 with Longsword") === null);
check("talking to the same companion three times isn't circling", detectStall(["Ask Lyra about her perspective on balance", "Ask Lyra what she makes of all this"], "Ask Lyra what she thinks we should do", ["Lyra Moonshadow"]) === null);
check("different things aren't a stall", detectStall(["Head towards Thornwood Reach", "Ask Thessaly how she acquired this genealogy copy."], "Stealthily approach the source of the noise") === null);
check("remembers the last 6 choices", rememberChoice(["a", "b", "c", "d", "e", "f"], "g").join("") === "bcdefg");

console.log("\nWhat the narrator is told");
const stall = detectStall(doc, "Ask Lyra what she thinks should be done with the document.");
let led = mergeLedgerUpdates(parseLedger({}), { questionsOpened: ["Where is the true heir hidden?"] }, {}).ledger;
for (const c of ["The midwife's name was Orla", "Orla left the capital the night of the birth", "A carter took 'quiet cargo' toward Ravenhollow that night"]) {
  led = mergeLedgerUpdates(led, { clues: [{ text: c, about: "true heir" }] }, {}).ledger;
}
const block = mysteryPromptBlock(led, stall);
check("open questions are listed with their clues", block.includes("OPEN: Where is the true heir hidden?") && block.includes("Orla"));
check("three clues mark a question ripe", block.includes("ENOUGH CLUES"));
check("the rule: something new every investigation", block.includes("give them something NEW"));
check("the stall is named and must move", block.includes('"document"') && block.includes("MOVES it"));
check("the contract asks for clues and answers", block.includes('"questionsAnswered"') && block.includes('"clues"'));
const streamLine = mysteryStreamLine(led, stall);
check("the streamed prose gets the same stall", streamLine.includes('"document"'));
check("no stall, no stall line", !mysteryPromptBlock(led, null).includes("STALL"));

console.log("\nThe villain acts");
const voss = { name: "Lord Cassius Voss", goal: "the ducal throne", currentStep: 1, planStructure: ["Stage 1: Bribe the city watch", "Stage 2: Seal the city gates and hunt the heir's midwife", "Stage 3: Crown himself regent"] };
const v = villainNow(voss);
check("the current step, without its 'Stage 2:' label", v?.step === "Seal the city gates and hunt the heir's midwife", String(v?.step));
check("steps written as objects work too", villainNow({ name: "X", currentStep: 0, planStructure: [{ description: "Poison the well" }] })?.step === "Poison the well");
check("no villain model, no villain", villainNow(null) === null && villainNow({ goal: "x" }) === null);
let clocks = seedClocks({ villainGoal: voss.goal });
check("the villain's clock is 6 segments now", clocks.find((c) => c.id === "villain_plan")!.segments === 6);
const plan = (cs: typeof clocks) => cs.find((c) => c.id === "villain_plan")!.filled;
check("stalling ticks the villain's clock", plan(tickClocks(clocks, { stalled: true }).clocks) === 1);
check("but not in the middle of a fight", plan(tickClocks(clocks, { stalled: true, inCombat: true }).clocks) === 0);
check("pacing sets its size (action: 4)", tickClocks(clocks, { villainSegments: 4 }).clocks.find((c) => c.id === "villain_plan")!.segments === 4);
const full = clocks.map((c) => (c.id === "villain_plan" ? { ...c, filled: 6 } : c));
const fire1 = fireFullClock(full, v);
check("when it fills, the step is named and happens offscreen", fire1.trigger?.beat === "pressure" && fire1.trigger.villainStep === v!.step && fire1.trigger.directive.includes("Seal the city gates") && fire1.trigger.directive.includes("Lord Cassius Voss"));
check("the party learns of it this scene, with a choice to answer it", fire1.trigger!.directive.includes("THIS scene") && fire1.trigger!.directive.includes("answers it"));
const fire2 = fireFullClock(fire1.clocks.map((c) => (c.id === "villain_plan" ? { ...c, filled: 6 } : c)), v);
check("the next time, he sends his people", fire2.trigger?.beat === "combat" && fire2.trigger.directive.includes("Lord Cassius Voss sends agents") && !fire2.trigger.villainStep);
check("without a plan, it still fires generically", fireFullClock(full, null).trigger?.beat === "pressure" && !fireFullClock(full, null).trigger?.villainStep);
const half = clocks.map((c) => (c.id === "villain_plan" ? { ...c, filled: 3 } : c));
check("past halfway, the narrator foreshadows the real next move", clocksPromptLine(half, v).includes("Seal the city gates"));
check("before halfway, it doesn't", !clocksPromptLine(clocks.map((c) => (c.id === "villain_plan" ? { ...c, filled: 1 } : c)), v).includes("Seal"));

console.log("\nThrough the turn hooks");
const flags = resolveFlags({});
const pre = preTurn(flags, { clocks: full }, { villainModel: voss });
const post = postTurn(flags, pre, {}, { inCombat: false, villain: v, scenesInChapter: 1 });
check("postTurn carries the villain's step to next turn", post.clockTrigger?.villainStep === v!.step);
const next = preTurn(flags, { clocks: post.clocks, clockTrigger: post.clockTrigger }, { villainModel: voss });
check("and next turn's prompt has it", next.trigger?.villainStep === v!.step && next.promptLine.includes("Seal the city gates"));

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
