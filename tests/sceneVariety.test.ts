/**
 * Scene variety: campaigns must move forward, not loop.
 *
 *  - Danger memory: a run of fights in one terrain does not keep dealing the
 *    same roster (the Bandit Captain in every fight), and a run of hazards does
 *    not keep dealing the same one (the ceiling collapsing again).
 *  - Scene rut: when the narrator tells the same scene again and again (the
 *    clerk and the scattered pages, twelve turns running in The Sundered
 *    Codex), the next prompt says so; ordinary varied play does not trip it.
 *
 * Run with: npx tsx tests/sceneVariety.test.ts
 */
import { planFor, rememberDanger, seededRng, type PlanContext } from "../server/play/director/dangerTurn";
import { planHazard, planSkirmish } from "../server/play/director/danger";
import { detectSceneRut, sceneRutPromptLine } from "../server/play/prompt/sceneRut";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  if (ok) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

console.log("Danger memory: fights");
for (const terrain of ["coast road", "town market", "city cellars", "forest", "ruined keep"]) {
  let recent: string[] = [];
  const themes: string[] = [];
  for (let i = 0; i < 12; i++) {
    const ctx: PlanContext = { campaignId: 67, chapter: 3, sceneIndex: i, level: 4, partySize: 3, pacing: "balanced", locationText: terrain, recentDanger: recent };
    const plan = planFor("skirmish", ctx);
    if (plan?.kind !== "skirmish") throw new Error("expected a skirmish");
    themes.push(plan.theme);
    recent = rememberDanger(recent, plan);
  }
  const back2back = themes.some((t, i) => i > 0 && t === themes[i - 1]);
  const distinct = new Set(themes).size;
  check(`${terrain}: no roster twice running`, !back2back, themes.join(" "));
  check(`${terrain}: 3+ different rosters in 12 fights`, distinct >= 3, themes.join(" "));
  const bandits = themes.filter((t) => t === "bandit").length;
  check(`${terrain}: bandits in at most a third of fights`, bandits <= 4, `${bandits}/12`);
}

console.log("Danger memory: story foes rest a turn");
{
  const foes = [{ id: "v", name: "Vane", label: "Vane's", kind: "bandit", goal: "" } as any];
  let recent: string[] = [];
  const themes: string[] = [];
  for (let i = 0; i < 10; i++) {
    const plan = planSkirmish({ level: 4, partySize: 3, pacing: "balanced", locationText: "town", foes, avoidThemes: recent.map((r) => r.slice(6)), rng: seededRng(`f${i}`) });
    themes.push(plan.theme);
    recent = rememberDanger(recent, plan);
  }
  check("the villain's crew never fights twice in a row", !themes.some((t, i) => i > 0 && t === themes[i - 1]), themes.join(" "));
}

console.log("Danger memory: hazards");
for (const terrain of ["ruined keep", "cellar", "cave", "town", "mountain pass", "desert", "coast"]) {
  let recent: string[] = [];
  const ids: string[] = [];
  for (let i = 0; i < 6; i++) {
    const plan = planHazard({ level: 3, pacing: "balanced", locationText: terrain, avoidHazards: recent.map((r) => r.slice(7)), rng: seededRng(`${terrain}${i}`) });
    ids.push(plan.id);
    recent = rememberDanger(recent, plan);
  }
  check(`${terrain}: no hazard repeats within 4 scenes`, ids.every((id, i) => !ids.slice(Math.max(0, i - 4), i).includes(id)), ids.join(" "));
}
{
  const ceilings = Array.from({ length: 400 }, (_, i) => planHazard({ level: 3, pacing: "balanced", locationText: "ruined vault", rng: seededRng(`c${i}`) }).id)
    .filter((id) => id === "ceiling").length;
  check("a collapsing ceiling is one ruin hazard among many (<15%)", ceilings / 400 < 0.15, `${ceilings}/400`);
}
check("rememberDanger keeps the last 8", rememberDanger(Array(10).fill("theme:x"), null).length === 8);
check("rememberDanger tags hazards", rememberDanger([], planHazard({ level: 1, pacing: "story", locationText: "cave", rng: seededRng("z") })).at(-1)!.startsWith("hazard:"));

console.log("Scene rut");
const clerk = [
  "The clerk flinches when DomLight steps forward. The scattered pages of the ledger lie across the floor of the archive.",
  "The clerk's eyes dart to Zivorah. He clutches the ledger pages to his chest and backs toward the alcove.",
  "DomLight gathers the ledger pages from the floor while the clerk protests, voice cracking.",
  "Zivorah spreads the pages of the ledger across the reading desk. The clerk watches, sweating.",
  "The clerk's nerve breaks. \"Braxis,\" he gasps, still staring at the ledger pages in Zivorah's hands.",
].map((description) => ({ choice: "Press the clerk about the ledger", description }));
const rut = detectSceneRut(clerk, ["DomLight", "Zivorah"]);
check("the clerk-and-pages loop is a rut", !!rut && rut.topics.includes("clerk") && rut.topics.includes("ledger"), JSON.stringify(rut));
check("party names are never topics", !!rut && !rut.topics.some((t) => t === "domlight" || t === "zivorah"));
check("the prompt line names the topics and orders a move on", /clerk/.test(sceneRutPromptLine(rut)) && /ENDS in this scene/.test(sceneRutPromptLine(rut)));
check("no rut, no line", sceneRutPromptLine(null) === "");

const varied = [
  "The road climbs out of the valley; a shepherd warns of wolves near the old watchtower.",
  "At the watchtower, a rusted bell hangs over a cold hearth and a map scratched on the lintel.",
  "The map leads to a river ford where a ferryman demands a toll in silver.",
  "Across the river the village of Hollin is shuttered; a child hides behind the well.",
  "The child leads the party to a barn where the missing miller lies bound and gagged.",
].map((description) => ({ choice: "Go on", description }));
check("a story that moves is not a rut", detectSceneRut(varied, []) === null);
check("fewer than five scenes is never a rut", detectSceneRut(clerk.slice(0, 4), []) === null);
check("fight turns are skipped", detectSceneRut(clerk.map((s) => ({ ...s, choice: "Attack the nearest enemy" })), []) === null);
const companion = [
  "Mara checks the trail ahead; the forest thins into a marsh.",
  "Mara laughs at the frog-choir in the reeds of the fen.",
  "A ruined chapel rises from the mire; Mara lights a torch.",
  "Inside, Mara finds a bell rope that still rings.",
  "Mara follows the sound to a hidden crypt below.",
].map((description) => ({ choice: "Follow", description }));
check("a companion named every scene is not a rut", detectSceneRut(companion, []) === null);

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
