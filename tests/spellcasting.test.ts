/**
 * Spellcasting rules (shared/rules/spellcasting.ts), checked against SRD 5.1 / PHB numbers.
 * Run with: npx tsx tests/spellcasting.test.ts
 */
import {
  cantripDice, checkCast, concentrationDC, magicMissileDarts, maxSpellLevel, parseCastIntent, scorchingRays,
  spellAttackBonus, spellDice, spellLimits, spellResolution, spellSaveDC, slotsRemaining, upcastBonus,
  STARTER_SPELLS, STARTER_PREPARED,
} from '../shared/rules/spellcasting';
import { SRD_SPELLS } from '../server/spellData';

let failures = 0, checks = 0;
function check(name: string, actual: unknown, expected: unknown) {
  checks++;
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) { failures++; console.error(`  ✗ ${name}\n      expected ${e}\n      actual   ${a}`); } else console.log(`  ✓ ${name}`);
}
const ok = (n: string, c: boolean) => check(n, c, true);
const spell = (n: string) => { const s = SRD_SPELLS.find((x) => x.name === n); if (!s) throw new Error(`no spell ${n}`); return s as any; };
const slots = (max: number[], used: number[] = []) => {
  const r: Record<string, number> = {};
  for (let i = 1; i <= 9; i++) { r[`slotsLevel${i}Max`] = max[i - 1] ?? 0; r[`slotsLevel${i}Used`] = used[i - 1] ?? 0; }
  return r;
};

const wiz1 = { class: 'Wizard', level: 1, intelligence: 16 };
const wiz5 = { class: 'Wizard', level: 5, intelligence: 18 };
const clr3 = { class: 'Cleric', level: 3, wisdom: 16 };
const sorc3 = { class: 'Sorcerer', level: 3, charisma: 16 };
const wlk5 = { class: 'Warlock', level: 5, charisma: 16 };
const pal1 = { class: 'Paladin', level: 1, charisma: 14 };
const pal4 = { class: 'Paladin', level: 4, charisma: 14 };

console.log('casting numbers');
check('wizard 1, INT 16: attack +5', spellAttackBonus(wiz1), 5);
check('wizard 1, INT 16: save DC 13', spellSaveDC(wiz1), 13);
check('wizard 5, INT 18: save DC 15 (prof +3)', spellSaveDC(wiz5), 15);
check('max spell level: full caster 5 -> 3rd', maxSpellLevel('Wizard', 5), 3);
check('max spell level: paladin 1 -> none', maxSpellLevel('Paladin', 1), 0);
check('max spell level: paladin 5 -> 2nd', maxSpellLevel('Paladin', 5), 2);
check('max spell level: warlock 5 -> 3rd', maxSpellLevel('Warlock', 5), 3);
check('fighter is not a caster', maxSpellLevel('Fighter', 9), 0);

console.log('spell budgets (PHB tables)');
check('wizard 1: 3 cantrips, prepares INT mod + level = 4, spellbook 6', [spellLimits(wiz1).cantrips, spellLimits(wiz1).preparedMax, spellLimits(wiz1).spellbookSize], [3, 4, 6]);
check('wizard 5: spellbook 6 + 2 per level = 14', spellLimits(wiz5).spellbookSize, 14);
check('cleric 3 (WIS 16): prepares 6 from the whole list', [spellLimits(clr3).preparedMax, spellLimits(clr3).wholeClassList], [6, true]);
check('sorcerer 3: 4 cantrips, 4 spells known', [spellLimits(sorc3).cantrips, spellLimits(sorc3).spellsKnown], [4, 4]);
check('warlock 5: 3 cantrips, 6 spells known', [spellLimits(wlk5).cantrips, spellLimits(wlk5).spellsKnown], [3, 6]);
check('paladin 1: prepares nothing yet', spellLimits(pal1).preparedMax, 0);
check('paladin 4 (CHA 14): prepares CHA mod + half level = 4', spellLimits(pal4).preparedMax, 4);
check('prepared minimum is 1', spellLimits({ class: 'Cleric', level: 1, wisdom: 8 }).preparedMax, 1);

console.log('dice');
check('Fire Bolt at 1st level', cantripDice('1d10', 1), '1d10');
check('Fire Bolt at 5th level', cantripDice('1d10', 5), '2d10');
check('Fire Bolt at 11th level', cantripDice('1d10', 11), '3d10');
check('Fire Bolt at 17th level', cantripDice('1d10', 17), '4d10');
check('Fireball upcast bonus', upcastBonus(spell('Fireball')), { count: 1, die: 6 });
check('Fireball with a 5th-level slot: 10d6', spellDice(spell('Fireball'), 5, 9), '10d6');
check('Cure Wounds with a 3rd-level slot heals 3d8', spellDice(spell('Cure Wounds'), 3, 5, 'healing'), '3d8');
check('Burning Hands at its own level: 3d6', spellDice(spell('Burning Hands'), 1, 1), '3d6');
check('Magic Missile darts: 3 at 1st, 5 at 3rd', [magicMissileDarts(1), magicMissileDarts(3)], [3, 5]);
check('Scorching Ray rays: 3 at 2nd, 4 at 3rd', [scorchingRays(2), scorchingRays(3)], [3, 4]);
check('concentration DC: 10 minimum', concentrationDC(7), 10);
check('concentration DC: half of 30 damage is 15', concentrationDC(30), 15);

console.log('attack or save');
check('Fire Bolt is a spell attack', spellResolution(spell('Fire Bolt')).kind, 'attack');
check('Fireball is a Dexterity save', spellResolution(spell('Fireball')), { kind: 'save', save: 'dexterity' });
check('Sacred Flame is a Dexterity save', spellResolution(spell('Sacred Flame')), { kind: 'save', save: 'dexterity' });
check('Hold Person is a Wisdom save', spellResolution(spell('Hold Person')), { kind: 'save', save: 'wisdom' });
check('Magic Missile always hits', spellResolution(spell('Magic Missile')).kind, 'auto');
check("Hunter's Mark is not an attack", spellResolution(spell("Hunter's Mark")).kind, 'none');

console.log('checking a cast');
const wizKnown = [
  { spell: spell('Fire Bolt'), isPrepared: true },
  { spell: spell('Magic Missile'), isPrepared: true, inSpellbook: true },
  { spell: spell('Sleep'), isPrepared: false, inSpellbook: true },
  { spell: spell('Detect Magic'), isPrepared: false, inSpellbook: true },
];
const s1 = slots([2]);
check('cantrip: no slot', (({ ok, slotLevel }) => ({ ok, slotLevel }))(checkCast({ char: wiz1, spell: spell('Fire Bolt'), known: wizKnown, slots: s1 })), { ok: true, slotLevel: null });
check('Magic Missile uses a 1st-level slot', checkCast({ char: wiz1, spell: spell('Magic Missile'), known: wizKnown, slots: s1 }).slotLevel, 1);
check('Fireball at 1st level is refused', checkCast({ char: wiz1, spell: spell('Fireball'), known: wizKnown, slots: s1 }).ok, false);
ok('...because it is not in the spellbook', /isn't one of your spells/.test(checkCast({ char: wiz1, spell: spell('Fireball'), known: wizKnown, slots: s1 }).reason!));
check('unprepared Sleep is refused', checkCast({ char: wiz1, spell: spell('Sleep'), known: wizKnown, slots: s1 }).reason, "Sleep isn't prepared today.");
check('out of slots', checkCast({ char: wiz1, spell: spell('Magic Missile'), known: wizKnown, slots: slots([2], [2]) }).ok, false);
check('Detect Magic as a ritual needs no slot even when out of slots', (({ ok, ritual, slotLevel }) => ({ ok, ritual, slotLevel }))(checkCast({ char: wiz1, spell: spell('Detect Magic'), known: wizKnown, slots: slots([2], [2]), asRitual: true })), { ok: true, ritual: true, slotLevel: null });
ok('out of slots mentions the ritual option', /ritual/.test(checkCast({ char: wiz1, spell: spell('Detect Magic'), known: [{ spell: spell('Detect Magic'), isPrepared: true, inSpellbook: true }], slots: slots([2], [2]) }).rule!));
check('upcast on request', checkCast({ char: wiz5, spell: spell('Magic Missile'), known: wizKnown, slots: slots([4, 3, 2]), requestedSlot: 3 }).slotLevel, 3);
check('can\'t cast with a lower slot', checkCast({ char: wiz5, spell: spell('Fireball'), known: [{ spell: spell('Fireball'), isPrepared: true }], slots: slots([4, 3, 2]), requestedSlot: 2 }).ok, false);
check('falls back to the next slot up', checkCast({ char: wiz5, spell: spell('Magic Missile'), known: wizKnown, slots: slots([4, 3, 2], [4]) }).slotLevel, 2);
check('cleric can cast any prepared spell from the class list', checkCast({ char: clr3, spell: spell('Bless'), known: [{ spell: spell('Bless'), isPrepared: true }], slots: slots([4, 2]) }).ok, true);
check('cleric needs it prepared', checkCast({ char: clr3, spell: spell('Bless'), known: [{ spell: spell('Bless'), isPrepared: false }], slots: slots([4, 2]) }).ok, false);
check('warlock always casts with pact slots (3rd at 5th level)', checkCast({ char: wlk5, spell: spell('Charm Person'), known: [{ spell: spell('Charm Person'), isPrepared: true }], slots: slots([0, 0, 2]) }).slotLevel, 3);
check('warlock out of pact slots', checkCast({ char: wlk5, spell: spell('Charm Person'), known: [{ spell: spell('Charm Person'), isPrepared: true }], slots: slots([0, 0, 2], [0, 0, 2]) }).ok, false);
check('paladin 1 cannot cast', checkCast({ char: pal1, spell: spell('Bless'), known: [], slots: slots([]) }).ok, false);
check('slotsRemaining', slotsRemaining(slots([4, 3, 2], [1, 3])).slice(0, 3), [3, 0, 2]);

console.log('reading the player');
const names = SRD_SPELLS.map((s) => s.name);
check('"I cast magic missile at the goblin"', parseCastIntent('I cast magic missile at the goblin', names), { spellName: 'Magic Missile', slotLevel: null, asRitual: false });
check('upcast in words', parseCastIntent('I cast Cure Wounds at 2nd level on Pip', names)?.slotLevel, 2);
check('upcast with "using a third-level slot"', parseCastIntent('casting fireball using a third-level slot', names)?.slotLevel, 3);
check('longest name wins', parseCastIntent('I cast mass cure wounds', names)?.spellName, 'Mass Cure Wounds');
check('ritual', parseCastIntent('I cast detect magic as a ritual', names)?.asRitual, true);
check('no cast verb, no intent', parseCastIntent('I look for magic missile scrolls', names), null);
check('"cast a line... sleep" is not Sleep', parseCastIntent('I cast a line into the river and then go to sleep', [...names, 'Sleep']), null);
check('a word or two between verb and name', parseCastIntent('I quickly cast a hasty Shield', [...names, 'Shield'])?.spellName, 'Shield');
check("apostrophes", parseCastIntent("I cast Hunter's Mark on the wolf", names)?.spellName, "Hunter's Mark");

console.log('starter kits use real spells');
for (const [cls, kit] of Object.entries(STARTER_SPELLS)) {
  for (const n of [...kit.cantrips, ...kit.spells]) {
    const s = SRD_SPELLS.find((x) => x.name === n);
    ok(`${cls}: ${n} exists and is on the ${cls} list`, !!s && (s.classes as string[]).includes(cls));
  }
}
for (const [cls, list] of Object.entries(STARTER_PREPARED)) {
  for (const n of list) {
    const s = SRD_SPELLS.find((x) => x.name === n);
    ok(`${cls} prepares ${n}: exists and is on the list`, !!s && (s.classes as string[]).includes(cls));
  }
}
check('starter cantrip counts match the 1st-level tables', Object.fromEntries(Object.entries(STARTER_SPELLS).map(([c, k]) => [c, k.cantrips.length])),
  { wizard: 3, sorcerer: 4, warlock: 2, bard: 2, cleric: 3, druid: 2, ranger: 0, paladin: 0 });
check('starter spells-known counts match the 1st-level tables (wizard: spellbook of 6)', Object.fromEntries(Object.entries(STARTER_SPELLS).map(([c, k]) => [c, k.spells.length])),
  { wizard: 6, sorcerer: 2, warlock: 2, bard: 4, cleric: 0, druid: 0, ranger: 2, paladin: 0 });

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
