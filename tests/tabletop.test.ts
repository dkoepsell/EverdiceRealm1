/**
 * Tabletop view: which figurine stands on each base, and the camera's projection.
 *
 * Run with: npx tsx tests/tabletop.test.ts
 */
import { figureKind } from "../client/src/components/tactical/Figurine";
import { tableProject } from "../client/src/components/tactical/BattleMap";
import { buildGrid } from "../shared/rules/grid";
import { syncCampaignGrid } from "../server/play/tactical/campaign";

let failures = 0;
let checks = 0;
function check(name: string, actual: unknown, expected: unknown) {
  checks++;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.error(`  ✗ ${name}\n      expected ${e}\n      actual   ${a}`); }
  else console.log(`  ✓ ${name}`);
}
const p = (art: string, name = "X") => figureKind({ art, name, side: "party" });
const f = (art: string, name = "X") => figureKind({ art, name, side: "foe" });

console.log("party figures by class");
check("fighter, paladin, barbarian", [p("fighter"), p("paladin"), p("barbarian")], ["fighter", "fighter", "fighter"]);
check("wizard, sorcerer, warlock", [p("wizard"), p("sorcerer"), p("warlock")], ["caster", "caster", "caster"]);
check("rogue, ranger, monk", [p("rogue"), p("ranger"), p("monk")], ["rogue", "rogue", "rogue"]);
check("cleric, druid, bard", [p("cleric"), p("druid"), p("bard")], ["cleric", "cleric", "bard"]);
check("unknown: adventurer", p("", "Mira"), "adventurer");

console.log("foe figures by stat block or name");
check("bandit, captain, scout", [f("bandit"), f("bandit_captain"), f("scout")], ["humanoid", "leader", "archer"]);
check("skeleton, zombie, ghoul", [f("skeleton"), f("zombie"), f("ghoul")], ["skeleton", "undead", "undead"]);
check("wolf, giant rat, spider", [f("wolf"), f("giant_rat"), f("giant_spider")], ["beast", "beast", "beast"]);
check("ogre, troll, hill giant are big", [f("ogre"), f("troll"), f("hill_giant")], ["brute", "brute", "brute"]);
check("owlbear is big, a bear is an animal", [f("owlbear"), f("brown_bear")], ["brute", "beast"]);
check("goblins are small", f("goblin"), "small");
check("no art: guessed from the name", f("", "Skeleton B"), "skeleton");

console.log("camera");
check("the near-left corner sits lowest and leftmost", tableProject(0, 440, 440), { x: 0, y: 0.55 * 440 + 84 });
check("the far-left corner shifts right", tableProject(0, 0, 440).x > tableProject(0, 440, 440).x, true);
check("rows shrink in depth", tableProject(0, 40, 440).y - tableProject(0, 0, 440).y, 22);

console.log("tokens know what they are");
{
  const g = buildGrid({ seed: 1, theme: "crypt", party: [{ id: "pc", name: "Bram", art: "fighter" }], foes: [{ id: "e0", name: "Wolf", art: "wolf" }] });
  check("skirmish-style grid keeps art", g.tokens.map((t) => t.art), ["fighter", "wolf"]);
  const c = syncCampaignGrid(null, { seed: 1, theme: "crypt", party: [{ id: "pc:1", name: "Bram", speed: 30, reachFt: 5, down: false, art: "fighter" }], foes: [{ name: "Bandit Captain", srdKey: "bandit_captain" }] });
  check("campaign grid uses class and stat block", c.tokens.map((t) => t.art), ["fighter", "bandit_captain"]);
  const old = { ...c, tokens: c.tokens.map((t) => ({ ...t, art: undefined })) };
  const again = syncCampaignGrid(old, { seed: 1, theme: "crypt", party: [{ id: "pc:1", name: "Bram", speed: 30, reachFt: 5, down: false, art: "fighter" }], foes: [{ name: "Bandit Captain", srdKey: "bandit_captain" }] });
  check("a map saved before this gets its art on the next sync", again.tokens.map((t) => t.art), ["fighter", "bandit_captain"]);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
