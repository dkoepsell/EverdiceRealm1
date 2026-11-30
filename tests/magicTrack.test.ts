/**
 * Magic track: lessons, who can play them, the rules they teach, and the
 * concentration save when a concentrating caster takes damage.
 * Run: npx tsx tests/magicTrack.test.ts
 */
import { MAGIC_LESSONS, LESSONS, learningProgress, lessonFits, lessonById, lessonsFor, lessonPromptLine } from "../shared/rules/learningPath";
import { RULE_EXPLAINERS } from "../shared/rules/ruleExplainers";

let pass = 0, fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
}

console.log("lessons");
check("six magic lessons", MAGIC_LESSONS.length, 6);
check("core track unchanged", lessonsFor("core"), LESSONS);
check("every lesson rule has an explainer", [...LESSONS, ...MAGIC_LESSONS].flatMap((l) => l.ruleIds).filter((r) => !RULE_EXPLAINERS[r]), []);
check("ids are unique across tracks", new Set([...LESSONS, ...MAGIC_LESSONS].map((l) => l.id)).size, LESSONS.length + MAGIC_LESSONS.length);
check("lessonById finds magic lessons", lessonById("magic_rituals")?.title, "Rituals and utility magic");
check("magic prompt line asks for the sheet's spells", /spells actually on the character's sheet/.test(lessonPromptLine(MAGIC_LESSONS[0])), true);
check("core prompt line doesn't", /character's sheet/.test(lessonPromptLine(LESSONS[0])), false);

console.log("who can play");
const rituals = lessonById("magic_rituals")!;
const upcast = lessonById("magic_upcasting")!;
check("wizard can do rituals", lessonFits(rituals, { class: "Wizard", level: 1 }), true);
check("sorcerer can't (no Ritual Casting)", lessonFits(rituals, { class: "Sorcerer", level: 1 }), false);
check("upcasting needs level 3", lessonFits(upcast, { class: "Cleric", level: 2 }), false);
check("level 3 cleric can upcast", lessonFits(upcast, { class: "cleric", level: 3 }), true);
check("fighters aren't in the magic track", lessonFits(MAGIC_LESSONS[0], { class: "Fighter", level: 5 }), false);

console.log("progress");
const p = learningProgress(new Set(["cantrips"]), new Set(), MAGIC_LESSONS);
check("a cantrip cast learns lesson 1", p[0].state, "learned");
check("lesson 2 is next", p[1].state, "next");
check("lesson 3 locked", p[2].state, "locked");
const p2 = learningProgress(new Set(), new Set(["magic_slots"]), MAGIC_LESSONS);
check("skipping lesson 1 moves on", [p2[0].state, p2[1].state], ["learned", "next"]);

(async () => {
  console.log("concentration save");
  process.env.DATABASE_URL ||= "postgres://x@localhost:1/none";
  const { concentrationCheck, withoutConcentration, concentrationDetail } = await import("../server/play/storyCasting");
  const wiz: any = { id: 7, class: "Wizard", level: 1, constitution: 14 };
  const sorc: any = { id: 8, class: "Sorcerer", level: 1, constitution: 14 };
  const map = { "7": { spell: "Detect Magic", since: "x" }, "8": { spell: "Fog Cloud", since: "x" } };
  check("not concentrating, no save", concentrationCheck({ ...wiz, id: 99 }, 10, 5, map), null);
  check("no damage, no save", concentrationCheck(wiz, 0, 5, map), null);
  const c = concentrationCheck(wiz, 8, 4, map, () => 9)!;
  check("DC 10 for small hits; wizard adds only Con +2", [c.dc, c.bonus, c.total, c.kept], [10, 2, 11, true]);
  check("DC is half of big hits", concentrationCheck(wiz, 30, 4, map, () => 9)!.dc, 15);
  check("sorcerers are proficient in Con saves", concentrationCheck(sorc, 8, 4, map, () => 5)!.bonus, 4);
  const down = concentrationCheck(wiz, 8, 0, map, () => 20)!;
  check("0 HP ends it without a roll", [down.kept, !!down.autoLost], [false, true]);
  check("dropping it keeps the others", Object.keys(withoutConcentration(map, 7)), ["8"]);
  check("detail reads like a rules line", concentrationDetail(c), "Took 8 damage: Constitution save d20(9) + 2 = 11 vs DC 10. Detect Magic holds.");

  console.log("rules a cast shows");
  const { castRules } = await import("../server/play/storyCasting");
  const mira: any = { id: 1, class: "Wizard", level: 1, intelligence: 16 };
  const ids = (r: { id: string }[]) => r.map((x) => x.id);
  check("cantrip attack", ids(castRules({ name: "Fire Bolt", level: 0, damageDice: "1d10" }, { ok: true, slotLevel: null }, mira)), ["cantrips", "spell_attack"]);
  check("spell attack math", castRules({ name: "Fire Bolt", level: 0, damageDice: "1d10" }, { ok: true, slotLevel: null }, mira)[1].detail, "Spell attack +5 = proficiency 2 + Int +3.");
  check("save spell with a slot", ids(castRules({ name: "Burning Hands", level: 1, damageDice: "3d6", savingThrow: "DEX" }, { ok: true, slotLevel: 1 }, mira)), ["spell_slots", "spell_save_dc"]);
  check("upcast", ids(castRules({ name: "Burning Hands", level: 1, damageDice: "3d6", savingThrow: "DEX" }, { ok: true, slotLevel: 2 }, mira)).includes("upcasting"), true);
  check("ritual with concentration", ids(castRules({ name: "Detect Magic", level: 1, concentration: true }, { ok: true, slotLevel: null, ritual: true }, mira)), ["ritual_casting", "concentration"]);
  check("not prepared teaches preparing", ids(castRules({ name: "Sleep", level: 1 }, { ok: false, slotLevel: null, reason: "Sleep isn't prepared today." }, mira)), ["prepared_spells"]);
  check("bard: not your spell teaches spells known", ids(castRules({ name: "Fireball", level: 3 }, { ok: false, slotLevel: null, reason: "Fireball isn't one of your spells." }, { ...mira, class: "Bard", charisma: 14 })), ["known_spells"]);

  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})();
