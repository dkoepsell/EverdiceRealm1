import { foldChronicle, stripBarks } from "../shared/chronicle";

let checks = 0, failures = 0;
function check(name: string, ok: boolean, detail = "") { checks++; if (!ok) failures++; console.log(`  ${ok ? "✓" : "✗"} ${name}${!ok && detail ? `\n      ${detail}` : ""}`); }
const t = (choice: string | null, narrative: string) => ({ actorName: "K", characterName: "Doug", choice, narrative, at: null });
const scene = "The hall falls quiet. Thessaly lowers her crossbow and studies you for a long moment before she speaks, and when she does her voice is barely above the rain. ".repeat(3);

console.log("Fight rounds fold");
{
  const items = foldChronicle([
    t("Go in", scene),
    t("Attack", "You hit the Scout. The Scout twists aside.\n\nBrakk: \"Again!\""),
    t("Attack", "You miss. Not this time."),
    t("Attack", "You hit the Scout. The Scout goes down."),
    t("Search the body", scene),
  ]);
  check("scene, one fight block, scene", items.map((i) => i.kind).join(",") === "turn,fight,turn", items.map((i) => i.kind).join(","));
  const fight = items[1];
  check("the fight holds all three rounds", fight.kind === "fight" && fight.turns.length === 3);
  check("cheers are gone", fight.kind === "fight" && !fight.turns.some((x) => /Brakk/.test(x.narrative ?? "")));
}
console.log("A lone short line stays a turn");
{
  const items = foldChronicle([t("Go in", scene), t("Attack", "You hit the Scout."), t("Talk", scene)]);
  check("no block for one round", items.every((i) => i.kind === "turn") && items.length === 3);
}
console.log("Cheers come out of scenes too");
check("bark paragraph stripped", stripBarks(`${scene}\n\nLyra: "Well struck!"`) === scene.trim());
check("dialogue inside prose kept", stripBarks(`Lyra says, "Stay close." She draws.`) === `Lyra says, "Stay close." She draws.`);

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
