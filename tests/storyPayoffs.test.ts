import { isAskTurn, scrubMechanics, tableRulesBlock, partyGearLine } from "../server/play/story/tableRules";
import { parseFinaleChoices, fallbackFinaleChoices, matchFinaleChoice, writeFinaleChoices, writeEpilogue, endingPromptLine } from "../server/play/story/finale";
import { successorName } from "../server/play/director/danger";
import { mergeLedgerUpdates } from "../server/play/ledger/merge";

let checks = 0, failures = 0;
function check(name: string, ok: boolean, detail = "") { checks++; if (!ok) failures++; console.log(`  ${ok ? "✓" : "✗"} ${name}${!ok && detail ? `\n      ${detail}` : ""}`); }

console.log("Questions get answers before trouble");
check("asking someone is an ask turn", isAskTurn("Ask Thessaly who sent the assassins", null));
check("a question mark is an ask turn", isAskTurn("What happened to the old king?", null));
check("attacking is not", !isAskTurn("Attack the captain", "attack"));
check("the rule appears on ask turns", /answer/i.test(tableRulesBlock({ ask: true })));

console.log("\nGame numbers stay out of the prose");
const prose = "The captain staggers back. He has 6 hit points left. Rain runs off his blade as he snarls at you. \"You'll pay for that,\" he says. Behind him the gate groans.";
const clean = scrubMechanics(prose);
check("the hit point sentence is gone", !/hit points/.test(clean), clean);
check("the story stays", /staggers back/.test(clean) && /You'll pay/.test(clean));
check("dialogue mentioning damage is kept", /damage/.test(scrubMechanics('"That did real damage," Lyra says. The hall burns.')));

console.log("\nThe party's gear is pinned");
const gear = partyGearLine([{ name: "Doug", equippedWeapon: "Longsword", equippedShield: "Shield" }, { name: "Lyra", weapon: "Shortbow" }, { name: "Pip" }]);
check("weapons listed", /Doug: Longsword, Shield/.test(gear) && /Lyra: Shortbow/.test(gear), gear);
check("nothing to pin, no line", partyGearLine([{ name: "Pip" }]) === "");

console.log("\nThe ending is chosen");
const ctx = { campaignTitle: "The Unwanted Succession", campaignQuestion: "Who will hold the throne?", heroNames: ["Doug"], companions: ["Lyra", "Thessaly"], ledger: null, quests: [], lastNarrative: "Voss stands at the altar.", chapterGoal: null } as any;
const parsed = parseFinaleChoices('{"choices":[{"text":"Strike Voss down at the altar","endingType":"costly_victory"},{"text":"Offer Voss exile","endingType":"mercy_ending"},{"text":"Crown the heir yourself","endingType":"new_order"}]}');
check("the model's choices parse", parsed?.length === 3, JSON.stringify(parsed));
check("fallback offers three real endings", fallbackFinaleChoices(ctx).length === 3);
const state = { offeredAt: 8, choices: parsed! };
check("picking one matches its ending type", matchFinaleChoice(state, "Offer Voss exile")?.endingType === "mercy_ending");
check("typing your own is honoured", matchFinaleChoice(state, "I burn the throne")?.endingType === "their_own_way");
check("the ending line closes everything", /Close every open thread/.test(endingPromptLine(parsed![1])));

console.log("\nThe epilogue is written, not copied");
(async () => {
  const slow = () => new Promise<string>((r) => setTimeout(() => r("{}"), 50));
  const choices = await writeFinaleChoices(ctx, slow, 10);
  check("a slow model still yields choices", choices.length === 3);
  const ep = await writeEpilogue(ctx, null, true, async () => { throw new Error("down"); });
  check("forced ending without the model still has an epilogue", ep.epilogue.length > 40 && ep.epilogue !== ctx.lastNarrative, ep.epilogue);
  check("and it isn't labelled 'destiny fulfilled'", ep.endingType !== "destiny_fulfilled", ep.endingType);
  const good = await writeEpilogue(ctx, parsed![1], false, async () => '{"epilogue":"Voss rode north into exile at dawn, and the bells of Ravenhollow rang for a new queen while Lyra and Thessaly watched from the walls.","endingType":"mercy_ending"}');
  check("the model's epilogue is used", /exile/.test(good.epilogue) && good.endingType === "mercy_ending");

  console.log("\nSuccessors and fixed looks");
  check("a captain who left is followed by a lieutenant", successorName("Bandit Captain") === "Bandit Lieutenant", successorName("Bandit Captain"));
  check("anyone else gets a veteran", /^Veteran /.test(successorName("Cultist")), successorName("Cultist"));
  const base = { turn: 3, cast: [], threads: [], deeds: [], places: [], itemsOfNote: [], clues: [], questions: [], news: [] } as any;
  const a = mergeLedgerUpdates(base, { cast: [{ name: "Thessaly", look: "she/her; grey braid; crossbow" }] }, {});
  const b = mergeLedgerUpdates(a.ledger, { cast: [{ name: "Thessaly", look: "he/him; sword" }] }, {});
  check("a look is kept once set", b.ledger.cast[0].look === "she/her; grey braid; crossbow", String(b.ledger.cast[0].look));

  console.log(`\n${checks - failures}/${checks} checks passed`);
  if (failures) process.exit(1);
})();
