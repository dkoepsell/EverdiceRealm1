/**
 * Story-driven fights: terrain read from the scene (not a bare map label),
 * no repeated battlefields, the campaign's own villain and factions as the
 * enemies, combat buttons not counted as improvised prose, and the roll
 * payload for the trace. Cases come from a real trace ("The Unwanted
 * Succession"), where every fight under a capital city got a wagon, barrels,
 * a campfire and wolves.
 *
 * Run with: npx tsx tests/storyFights.test.ts
 */
import { planSkirmish, skirmishPromptLine, terrainFor, terrainForScene } from "../server/play/director/danger";
import { foeKind, foeLabel, foesFrom, pickFoe } from "../server/play/director/foes";
import { rememberFeatures, seededRng } from "../server/play/director/dangerTurn";
import { pickBattlefield } from "../shared/rules/battlefield";
import { classifyTurn, isCombatButton } from "../server/play/progression/signals";
import { traceRollPayload } from "../server/play/checks/traceRoll";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  if (!ok) { failures++; console.error(`  ✗ ${name}${detail ? `\n      ${detail}` : ""}`); } else console.log(`  ✓ ${name}`);
}

console.log("\nWhere the fight is");
check("a bare map label no longer decides anything on its own", terrainFor("The Unwanted Succession - Level 4") === "road");
check("the scene text says it's a maintenance tunnel", terrainForScene("The Unwanted Succession - Level 4", "Make haste through the maintenance tunnel", "") === "underground");
check("the setting says it's under a capital city", terrainForScene("The Unwanted Succession - Level 2", "", "A succession crisis in the capital city of Ashfen") === "town");
check("the location name wins when it says something", terrainForScene("The Sunken Crypt", "a forest outside", "") === "crypt");
check("cellars, sewers and archives are underground", ["the wine cellar", "the old sewers", "the archive stacks", "a secret passage"].every((t) => terrainFor(t) === "underground"));
check("caves are still caves", terrainFor("a dripping cavern") === "cave");
check("nothing anywhere falls back to the road", terrainForScene(null, "", undefined) === "road");

console.log("\nBattlefields that change");
const under = pickBattlefield("underground", 3, seededRng("a"));
check("underground fights have no wagon or campfire", !under.some((f) => ["wagon", "campfire", "barrels"].includes(f.id)), under.map((f) => f.id).join(","));
check("and always have cover", under.some((f) => f.kind === "cover"));
const first = pickBattlefield("road", 3, seededRng("b"));
const second = pickBattlefield("road", 3, seededRng("b"), first.map((f) => f.id));
check("the next road fight avoids last fight's features", !second.some((f) => first.map((x) => x.id).includes(f.id)), `${first.map((f) => f.id)} then ${second.map((f) => f.id)}`);
const all = pickBattlefield("crypt", 3, seededRng("c"), ["sarcophagus", "pillar", "open_grave"]);
check("when everything was used recently, it still builds a field", all.length >= 2 && all.some((f) => f.kind === "cover"));
check("remembers at most the last 8 features", rememberFeatures(["a", "b", "c", "d", "e", "f", "g"], [{ id: "h" }, { id: "i" }]).join(",") === "b,c,d,e,f,g,h,i");

console.log("\nThe story's own enemies");
check("'Lord Cassius Voss' -> Voss's", foeLabel("Lord Cassius Voss", true) === "Voss's");
check("'Duchess Thessaly' -> Thessaly's", foeLabel("Duchess Thessaly", true) === "Thessaly's");
check("'Silas' -> Silas's", foeLabel("Silas", true) === "Silas's");
check("'The Ravenhollow Smugglers' -> Ravenhollow", foeLabel("The Ravenhollow Smugglers", false) === "Ravenhollow");
check("'House Veld' -> House Veld", foeLabel("House Veld", false) === "House Veld");
check("smugglers are criminals", foeKind("The Ravenhollow Smugglers") === "criminal");
check("a duke's men are soldiers", foeKind("political power, the ducal guard") === "soldiers");
check("a sect is a cult", foeKind("a secret sect of the old god") === "cult");
const foes = foesFrom(
  { name: "Lord Cassius Voss", archetype: "Usurper", goal: "to seize the ducal throne before the true heir is found", resources: "hired blades and bribed officials" },
  [
    { name: "The Ravenhollow Smugglers", disposition: "hostile", type: "criminal" },
    { name: "The Weavers' Guild", disposition: "friendly", type: "guild" },
    { name: "Order of the Pale Lamp", disposition: "suspicious", type: "religious", description: "a sect that guards the old records" },
  ],
);
check("villain first, then hostile and suspicious factions only", foes.map((f) => f.label).join("|") === "Voss's|Ravenhollow|Order of", foes.map((f) => f.label).join("|"));
check("no villain and no factions: no foes", foesFrom(null, []).length === 0);
let people = 0;
for (let i = 0; i < 200; i++) if (pickFoe(foes, "underground", seededRng(`u${i}`))) people++;
check("under a city, the story's people come most of the time (about 75%)", people > 120 && people < 180, String(people));
let wild = 0;
for (let i = 0; i < 200; i++) if (pickFoe(foes, "forest", seededRng(`f${i}`))) wild++;
check("in the wild, beasts still get their turn (about 35%)", wild > 40 && wild < 100, String(wild));

console.log("\nA planned skirmish under the capital");
let foePlan: ReturnType<typeof planSkirmish> | null = null;
for (let i = 0; i < 40 && !foePlan; i++) {
  const p = planSkirmish({ level: 4, pacing: "balanced", locationText: "The Unwanted Succession - Level 6", sceneTexts: ["We slip into the old cistern beneath the hall."], foes, rng: seededRng(`s${i}`) });
  if (p.foe) foePlan = p;
}
check("some plans are the story's people", !!foePlan);
if (foePlan) {
  check("fought underground", foePlan.terrain === "underground", foePlan.terrain);
  const villainFoe = foePlan.foe!.label.endsWith("'s");
  check(villainFoe ? "a villain's people aren't named after the villain (no \"Voss's Captain\" mistaken for Voss)" : "a faction's people carry its name",
    villainFoe ? foePlan.combatants.every((c) => !c.name.includes(foePlan!.foe!.label)) : foePlan.combatants.every((c) => c.name.startsWith(foePlan!.foe!.label)),
    foePlan.combatants.map((c) => c.name).join(", "));
  check("people, not wolves", foePlan.combatants.every((c) => !/wolf|worg|goblin/i.test(c.key)), foePlan.combatants.map((c) => c.key).join(","));
  const line = skirmishPromptLine(foePlan);
  check("the narrator is told whose people they are and that they break", line.includes(foePlan.foe!.name) && line.includes("flee or surrender"));
}
const a = planSkirmish({ level: 3, pacing: "action", locationText: "Level 2", sceneTexts: ["the archive"], foes, rng: seededRng("same") });
const b = planSkirmish({ level: 3, pacing: "action", locationText: "Level 2", sceneTexts: ["the archive"], foes, rng: seededRng("same") });
check("seeded plans match (both turn prompts stage the same fight)", JSON.stringify(a) === JSON.stringify(b));
const plain = planSkirmish({ level: 3, pacing: "balanced", locationText: "deep in the forest", rng: seededRng("x") });
check("with no foes, plans work as before", !plain.foe && plain.combatants.length > 0);

console.log("\nCombat buttons are not improvised prose");
for (const c of ["Attack Goblin 2 with Longsword", "Attack Thug with Longsword (Rage) from behind the wagon", "Shove Bandit 2 into the campfire", "Use the barrels on a slope against Bandit 1", "Dash", "Help and Rage from behind the wagon", "Attack the nearest enemy"]) {
  check(`button: "${c}"`, isCombatButton(c));
}
for (const c of ["I attack the guard with my fists while shouting", "examine the crack very carefully to determine how the seam gets activated", "Dig into the stone with raw power and staunch the flow."]) {
  check(`prose: "${c}"`, !isCombatButton(c));
}
const dash = classifyTurn({ turnIndex: 1, choice: "Dash", presentedChoices: [], hadRoll: false });
check("'Dash' is a menu pick, and not a struggling player", dash.inputMode === "menu" && dash.resolutionType === "scripted_edge" && !dash.struggleSignal);
const typed = classifyTurn({ turnIndex: 2, choice: "strike a match and threaten to burn the document if anyone moves", presentedChoices: ["Run"], hadRoll: false });
check("real freeform is still freeform", typed.inputMode === "freeform" && typed.resolutionType === "improvised");

console.log("\nRolls in the trace");
const check1 = traceRollPayload({ diceType: "d20", result: 14, dice: [14], modifier: 3, total: 17, dc: 15, success: true, purpose: "Athletics" }, "pc.76");
check("a skill check records total, DC and success", check1?.kind === "check" && check1.total === 17 && check1.dc === 15 && check1.success === true && check1.purpose === "Athletics");
const atk = traceRollPayload({ type: "class_turn", weaponName: "Longsword", targetName: "Thug", hit: true, attackRoll: 19, damage: { total: 9 } }, "pc.76");
check("an attack records the hit and damage", atk?.kind === "attack" && atk.hit === true && atk.total === 19 && atk.damage === 9 && atk.target === "Thug");
check("no roll, no event", traceRollPayload(null, "pc.1") === null && traceRollPayload({}, "pc.1") === null);

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
