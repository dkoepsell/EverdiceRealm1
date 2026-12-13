/**
 * Public rules pages (shared/rules/rulePages.ts, shared/rules/tryIt.ts, server/seo.ts):
 * every explainer has a page with its own description and example, the try-it math
 * follows the SRD 5.1, and crawlers get the example, related links and the demo link.
 *
 * Run with: npx tsx tests/rulePages.test.ts
 */
import { RULE_EXPLAINERS } from "../shared/rules/ruleExplainers";
import { RULE_CATEGORIES, RULE_PAGES } from "../shared/rules/rulePages";
import {
  DYING,
  cantripDice,
  concentrationDc,
  deathSave,
  exhaustionEffects,
  magicMissileDarts,
  passiveScore,
  preparedSpellCount,
  proficiencyBonus,
  resolveAttack,
  resolveCheck,
  sneakAttackDice,
  spellSaveDc,
  squaresReachable,
} from "../shared/rules/tryIt";
import { DEMO_PATH, metaForPath, ruleSlug, rulesByCategory } from "../shared/seo";
import { renderIndexHtml } from "../server/seo";

let failures = 0;
let checks = 0;
function ok(name: string, cond: boolean, detail = "") {
  checks++;
  if (!cond) { failures++; console.error(`  ✗ ${name}${detail ? `\n      ${detail}` : ""}`); } else console.log(`  ✓ ${name}`);
}

console.log("Every explainer has a full page");
const ids = Object.keys(RULE_EXPLAINERS);
const missing = ids.filter((id) => !RULE_PAGES[id]);
ok("each rule has page content", missing.length === 0, missing.join(", "));
ok("no page for a rule that doesn't exist", Object.keys(RULE_PAGES).every((id) => RULE_EXPLAINERS[id]));
const badDesc = ids.filter((id) => { const d = RULE_PAGES[id]?.description ?? ""; return d.length < 100 || d.length > 165; });
ok("descriptions are 100-165 characters", badDesc.length === 0, badDesc.map((id) => `${id}: ${RULE_PAGES[id].description.length}`).join(", "));
const descs = ids.map((id) => RULE_PAGES[id]?.description);
ok("descriptions are all different", new Set(descs).size === descs.length);
ok("every page has an example", ids.every((id) => (RULE_PAGES[id]?.example ?? "").length > 80));
const badRelated = ids.flatMap((id) => (RULE_PAGES[id]?.related ?? []).filter((r) => !RULE_EXPLAINERS[r] || r === id).map((r) => `${id}->${r}`));
ok("related rules exist and aren't the rule itself", badRelated.length === 0, badRelated.join(", "));
ok("categories are known", ids.every((id) => RULE_CATEGORIES.some((c) => c.id === RULE_PAGES[id]?.category)));
ok("index groups cover every rule once", rulesByCategory().flatMap((g) => g.rules).length === ids.length);
ok("a dozen or more pages have a live example", ids.filter((id) => RULE_PAGES[id]?.tryIt).length >= 12);
ok("meta uses the page description", metaForPath("/rules/death-saves").description === RULE_PAGES.death_saves.description);

console.log("Try-it math follows the SRD 5.1");
ok("check: 11 + 3 + 2 meets DC 15", resolveCheck([11, 4], "normal", 3, 2, 15).success && resolveCheck([11, 4], "normal", 3, 2, 15).total === 16);
ok("advantage keeps the higher", resolveCheck([6, 17], "advantage", 0, 0, 10).kept === 17);
ok("disadvantage keeps the lower", resolveCheck([6, 17], "disadvantage", 0, 0, 10).kept === 6);
ok("normal ignores the second die", resolveCheck([6, 17], "normal", 0, 0, 10).kept === 6);
ok("passive: 10 + 2 + 2 = 14", passiveScore(2, 2) === 14);
ok("passive with advantage is +5", passiveScore(2, 2, "advantage") === 19 && passiveScore(2, 2, "disadvantage") === 9);
ok("half cover turns a hit into a miss", resolveAttack([8, 1], "normal", 5, 12, 0).hit && !resolveAttack([8, 1], "normal", 5, 12, 2).hit);
ok("natural 20 always hits and crits", resolveAttack([20, 1], "normal", -5, 30, 5).hit && resolveAttack([20, 1], "normal", -5, 30, 5).critical);
ok("natural 1 always misses", !resolveAttack([1, 1], "normal", 30, 5, 0).hit);
ok("proficiency by level", [1, 4, 5, 8, 9, 13, 17, 20].map(proficiencyBonus).join() === "2,2,3,3,4,5,6,6");
ok("sneak attack dice", [1, 2, 3, 5, 19, 20].map(sneakAttackDice).join() === "1,1,2,3,10,10");
ok("cantrip dice", [1, 4, 5, 10, 11, 17].map(cantripDice).join() === "1,1,2,2,3,4");
ok("concentration DC", [0, 13, 21, 22, 24, 50].map(concentrationDc).join() === "10,10,10,11,12,25");
ok("spell save DC 8 + 3 + 4 = 15", spellSaveDc(3, 4) === 15);
ok("magic missile darts", [1, 2, 3, 9].map(magicMissileDarts).join() === "3,4,5,11");
ok("prepared spells", preparedSpellCount("wizard", 4, 3) === 7 && preparedSpellCount("paladin", 4, 3) === 5 && preparedSpellCount("cleric", 1, -3) === 1);
ok("exhaustion is cumulative", exhaustionEffects(2).length === 2 && exhaustionEffects(6)[5] === "Death" && exhaustionEffects(0).length === 0);
ok("movement: 30 ft through 2 difficult squares leaves 2 clear", squaresReachable(30, 2).clear === 2 && squaresReachable(30, 9).difficult === 3);

console.log("Death saves");
let s = DYING;
for (const r of [12, 4]) s = deathSave(s, r);
ok("one of each", s.successes === 1 && s.failures === 1 && s.outcome === "dying");
s = deathSave(s, 1);
ok("natural 1 is two failures: dead", s.failures === 3 && s.outcome === "dead");
ok("dead stays dead", deathSave(s, 20).outcome === "dead");
ok("natural 20 wakes you", deathSave(DYING, 20).outcome === "conscious");
let st = DYING;
for (const r of [10, 15, 19]) st = deathSave(st, r);
ok("three successes: stable", st.outcome === "stable");

console.log("Crawlers read the whole rule page");
const template = `<!DOCTYPE html><html><head><meta charset="UTF-8" /><title>x</title></head><body><div id="root"></div></body></html>`;
const page = renderIndexHtml(template, "/rules/concentration");
ok("example in #root", page.includes("Example at the table") && page.includes("Bless holds"));
ok("demo link in #root", page.includes(`href="${DEMO_PATH}"`));
ok("related links in #root", RULE_PAGES.concentration.related.every((id) => page.includes(`/rules/${ruleSlug(id)}`)));
ok("breadcrumb structured data", page.includes('"@type":"BreadcrumbList"') && page.includes("https://realmofeverdice.com/rules/concentration"));
ok("large preview card", page.includes('content="summary_large_image"') && page.includes("/og/realm-of-everdice.jpg"));
const index = renderIndexHtml(template, "/rules");
ok("index is grouped", RULE_CATEGORIES.every((c) => index.includes(`<h2>${c.title}</h2>`)));
const learn = renderIndexHtml(template, "/learn");
ok("/learn links every rule page", ids.every((id) => learn.includes(`/rules/${ruleSlug(id)}"`)));
const ld = (page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] ?? "";
ok("structured data has no raw < to close its script early", ld.length > 0 && !ld.includes("<"));

console.log(`\n${checks - failures}/${checks} passed`);
if (failures) process.exit(1);
