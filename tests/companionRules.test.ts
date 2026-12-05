/**
 * 5e rules for NPC companions: dropping to 0, death saves, massive damage,
 * healing, tending after a fight, leveling with the party, attacks, rests.
 *   npx tsx tests/companionRules.test.ts
 */
import {
  attackProfile, companionLevel, deathSave, heal, levelUpdates, longRest, shortRest,
  takeDamage, tendAfterCombat, vitalsOf, type CompanionVitals,
} from "../server/play/companions/companionRules";

let checks = 0, failures = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  if (!ok) { failures++; console.error(`  ✗ ${name}${detail ? `\n      ${detail}` : ""}`); }
  else console.log(`  ✓ ${name}`);
}
function seq(...vals: number[]) { let i = 0; return (n: number) => Math.min(n, vals[Math.min(i++, vals.length - 1)]); }
const up = (hp: number, max = 20): CompanionVitals => ({ currentHp: hp, maxHp: max, status: "conscious", deathSaveSuccesses: 0, deathSaveFailures: 0 });
const dying = (s = 0, f = 0): CompanionVitals => ({ currentHp: 0, maxHp: 20, status: "unconscious", deathSaveSuccesses: s, deathSaveFailures: f });

console.log("\nDropping to 0 HP");
{
  const a = takeDamage(up(12), 5);
  check("ordinary damage just lowers HP", a.vitals.currentHp === 7 && a.vitals.status === "conscious");
  const b = takeDamage(up(12), 20);
  check("reaching 0 knocks them unconscious and dying", b.vitals.currentHp === 0 && b.vitals.status === "unconscious", JSON.stringify(b.vitals));
  const c = takeDamage(up(12), 32);
  check("overflow equal to max HP kills outright (massive damage)", c.vitals.status === "dead", JSON.stringify(c.vitals));
  const d = takeDamage(up(12), 31);
  check("overflow one short of max HP does not", d.vitals.status === "unconscious");
  const e = takeDamage(dying(1, 0), 3);
  check("damage while down is one failed death save", e.vitals.deathSaveFailures === 1 && e.vitals.status === "unconscious");
  const f = takeDamage(dying(0, 1), 3, { critical: true });
  check("a critical hit while down is two failures (third = death)", f.vitals.status === "dead");
  const g = takeDamage({ ...dying(), status: "stabilized" }, 2);
  check("a stable creature that is hurt starts dying again", g.vitals.status === "unconscious" && g.vitals.deathSaveFailures === 1);
}

console.log("\nDeath saving throws");
{
  check("10 is a success", deathSave(dying(), seq(10)).vitals.deathSaveSuccesses === 1);
  check("9 is a failure", deathSave(dying(), seq(9)).vitals.deathSaveFailures === 1);
  check("natural 1 is two failures", deathSave(dying(), seq(1)).vitals.deathSaveFailures === 2);
  const nat20 = deathSave(dying(0, 2), seq(20)).vitals;
  check("natural 20 restores 1 HP and consciousness, clearing the saves", nat20.currentHp === 1 && nat20.status === "conscious" && nat20.deathSaveFailures === 0);
  check("third success stabilizes", deathSave(dying(2, 2), seq(15)).vitals.status === "stabilized");
  check("third failure kills", deathSave(dying(2, 2), seq(5)).vitals.status === "dead");
  check("a conscious companion does not roll", deathSave(up(5), seq(1)).vitals.status === "conscious");
  check("a stable companion does not roll", deathSave({ ...dying(), status: "stabilized" }, seq(1)).vitals.status === "stabilized");
}

console.log("\nHealing");
{
  const h = heal(dying(1, 2), 7);
  check("healing at 0 wakes them and clears death saves", h.currentHp === 7 && h.status === "conscious" && h.deathSaveFailures === 0 && h.deathSaveSuccesses === 0);
  check("healing caps at max HP", heal(up(18), 10).currentHp === 20);
  check("the dead are not healed", heal({ ...dying(), status: "dead" }, 10).status === "dead");
}

console.log("\nAfter the fight");
{
  const t = tendAfterCombat(dying(), 2, "Thessaly", seq(8));
  check("a passed DC 10 Medicine check stabilizes", t.vitals.status === "stabilized", t.notes.join(" | "));
  const t2 = tendAfterCombat(dying(), 0, "Thessaly", seq(3, 4, 3, 4, 3, 4));
  check("failed checks leave the companion rolling death saves until resolved", t2.vitals.status === "dead", t2.notes.join(" | "));
}

console.log("\nLeveling with the party");
{
  const npc = { level: 1, maxHitPoints: 12, hitPoints: 12, constitution: 14 };
  check("companion level follows the party", companionLevel({}, npc, 5) === 5);
  check("never drops below its own level", companionLevel({ level: 6 }, npc, 3) === 6);
  const u = levelUpdates(npc, { currentHp: 8 }, "Fighter", 3);
  // Fighter d10: 6 + 2 Con = 8 per level, 2 levels = 16.
  check("fixed HP per level (half die + 1 + Con) on max and current HP", u?.level === 3 && u.maxHp === 28 && u.currentHp === 24, JSON.stringify(u));
  check("nothing to do once synced", levelUpdates(npc, { level: 3, maxHp: 28 }, "Fighter", 3) === null);
  const dead = levelUpdates(npc, { currentHp: 0, status: "dead" }, "Fighter", 2);
  check("the dead don't regain HP by leveling", dead?.currentHp === undefined);
}

console.log("\nAttacks");
{
  const npc = { strength: 16, dexterity: 12 };
  const f1 = attackProfile(npc, { attackBonus: 3, damageRoll: "1d6+1" }, "Fighter", 1);
  check("1st-level fighter: +2 prof +3 Str, 1d8+3, one attack", f1.attackBonus === 5 && f1.damageRoll === "1d8+3" && f1.attacksPerRound === 1, JSON.stringify(f1));
  check("5th level: Extra Attack and +3 prof", (() => { const f = attackProfile(npc, {}, "Fighter", 5); return f.attacksPerRound === 2 && f.attackBonus === 6; })());
  check("fighters get a third attack at 11", attackProfile(npc, {}, "Fighter", 11).attacksPerRound === 3);
  check("a rogue never gets Extra Attack", attackProfile({ dexterity: 16 }, {}, "Rogue", 11).attacksPerRound === 1);
  const w = attackProfile({ intelligence: 16 }, {}, "Wizard", 5);
  check("a wizard's Fire Bolt scales to 2d10 at 5th", w.damageRoll === "2d10" && w.attackBonus === 6, JSON.stringify(w));
  const custom = attackProfile(npc, { attackBonus: 7, damageRoll: "2d6+4" }, "Fighter", 1);
  check("DM-set numbers are kept", custom.attackBonus === 7 && custom.damageRoll === "2d6+4");
}

console.log("\nResting");
{
  const s = shortRest(up(5, 30), 3, "Fighter", 14, seq(4, 4, 4));
  // d10 + 2 each: 6, 6, 6 = 18 → 23 HP, all three dice spent.
  check("short rest spends Hit Dice (die + Con) until healed or out", s.vitals.currentHp === 23 && s.hitDiceRemaining === 0, JSON.stringify(s));
  const stop = shortRest(up(25, 30), 3, "Fighter", 14, seq(10));
  check("stops spending once at full HP", stop.vitals.currentHp === 30 && stop.hitDiceRemaining === 2);
  check("no Hit Dice, no healing", shortRest(up(5, 30), 0, "Fighter", 14).healed === 0);
  const woke = shortRest({ ...dying(), status: "stabilized" }, 0, "Fighter", 14);
  check("a stable companion comes to with 1 HP", woke.vitals.currentHp === 1 && woke.vitals.status === "conscious");
  check("a dying companion gets nothing from a rest", shortRest(dying(), 3, "Fighter", 14).vitals.status === "unconscious");
  const l = longRest(up(3, 30), 0, 5);
  check("long rest: full HP, half the Hit Dice back (5th level → 2)", l.vitals.currentHp === 30 && l.hitDiceRemaining === 2);
  check("long rest does not raise the dead", longRest({ ...dying(), status: "dead" }, 0, 5).vitals.status === "dead");
}

console.log("\nLegacy rows");
{
  check("'conscious' at 0 HP is read as dying", vitalsOf({ maxHitPoints: 10 }, { currentHp: 0, status: "conscious" }).status === "unconscious");
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
