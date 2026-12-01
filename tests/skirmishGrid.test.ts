/**
 * Tactical mode in exploration combat: the skirmish engine on a battle map
 * (server/play/skirmish/engine.ts + shared/rules/grid.ts).
 *
 * Run with: npx tsx tests/skirmishGrid.test.ts
 */
import { MONSTERS } from '../shared/rules/monsters';
import { startSkirmish, playerTurn, PC_TOKEN, type SkirmishCharacter, type SkirmishState } from '../server/play/skirmish/engine';
import { buildFeatureState } from '../shared/rules/leveling';
import { getClassDef } from '../shared/rules/classProgression';
import { tokenById, type TacticalGrid, type Token } from '../shared/rules/grid';

let failures = 0;
let checks = 0;
function check(name: string, actual: unknown, expected: unknown) {
  checks++;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) { failures++; console.error(`  ✗ ${name}\n      expected ${e}\n      actual   ${a}`); }
  else console.log(`  ✓ ${name}`);
}
const ok = (name: string, cond: boolean) => check(name, cond, true);
const always = (n: number) => ({ d: (_s: number) => n });

const fighter: SkirmishCharacter = { name: 'Bram', class: 'Fighter', level: 3, race: 'Human', hitPoints: 28, maxHitPoints: 28, armorClass: 16, strength: 16, dexterity: 12, constitution: 14, intelligence: 10, wisdom: 12, charisma: 8, skills: ['athletics'], equippedWeapon: 'Longsword' } as any;
const archer: SkirmishCharacter = { ...fighter, name: 'Vale', equippedWeapon: 'Longbow', dexterity: 16 } as any;
const wizard: SkirmishCharacter = { name: 'Ilse', class: 'Wizard', level: 3, race: 'Elf', hitPoints: 17, maxHitPoints: 17, armorClass: 12, strength: 8, dexterity: 14, constitution: 12, intelligence: 16, wisdom: 12, charisma: 10, skills: ['arcana'], equippedWeapon: 'Quarterstaff' } as any;
const features = buildFeatureState(getClassDef('fighter')!, 3, null, { strength: 16, dexterity: 12, constitution: 14, intelligence: 10, wisdom: 12, charisma: 8 } as any);
const ctx = (dice = always(10)) => ({ features, slotFree: () => true, dice });

const tok = (id: string, name: string, side: 'party' | 'foe', x: number, y: number): Token =>
  ({ id, name, side, x, y, speed: 30, movedFt: 0, reachFt: 5 });

/** A fight on a hand-drawn map: the character acts first every round, the monsters after. */
function fight(c: SkirmishCharacter, monsters: any[], rows: string[], at: Record<string, [number, number]>): SkirmishState {
  const s = startSkirmish({ mode: 'delve', ref: { source: 'test' }, character: c, monsters, encounterNote: 't', rating: 'easy', dice: always(1) });
  s.pc.initiative = 30;
  s.enemies.forEach((e) => { e.initiative = 1; });
  const g: TacticalGrid = {
    v: 1, w: rows[0].length, h: rows.length, theme: 'crypt', seed: 1, terrain: rows,
    tokens: [tok(PC_TOKEN, c.name, 'party', ...at.pc), ...s.enemies.map((e) => tok(e.id, e.name, 'foe', ...(at[e.id] ?? [rows[0].length - 2, 1])))],
  };
  s.grid = g;
  s.log = [];
  return s;
}
const where = (s: SkirmishState, id: string) => { const t = tokenById(s.grid!, id)!; return [t.x, t.y]; };
const logText = (s: SkirmishState) => s.log.map((l) => [l.text, ...(l.detail ?? [])].join(' | ')).join('\n');

const open = ['..............', '..............', '..............', '..............', '..............'];

console.log('setting up the map');
{
  const s = startSkirmish({ mode: 'wander', ref: { source: 'test' }, character: fighter, monsters: [MONSTERS.goblin, MONSTERS.goblin], encounterNote: 't', rating: 'easy', dice: always(5), tactical: { seed: 11, theme: 'wilds' } });
  ok('a tactical fight has a battle map', !!s.grid);
  check('one token each', s.grid!.tokens.map((t) => t.id), ['pc', 'e0', 'e1']);
  ok('the map explains squares', s.log.some((l) => l.text.includes('battle map')));
  const plain = startSkirmish({ mode: 'wander', ref: { source: 'test' }, character: fighter, monsters: [MONSTERS.goblin], encounterNote: 't', rating: 'easy', dice: always(5) });
  check('theater of the mind has none', plain.grid, undefined);
}

console.log('reach and moving');
{
  const s = fight(fighter, [MONSTERS.goblin], open, { pc: [1, 2], e0: [6, 2] });
  const r = playerTurn(s, fighter, { action: 'attack', targetId: 'e0', autoMove: false }, ctx());
  ok('the battle map view must move first', !!r.error && /reach/.test(r.error));
  const moved = playerTurn(s, fighter, { action: 'attack', targetId: 'e0', autoMove: false, move: { x: 5, y: 2 } }, ctx());
  check('move then swing', moved.error, undefined);
  check('standing next to it', where(moved.state, 'pc'), [5, 2]);
  ok('the log says how far', /move 20 ft east/.test(logText(moved.state)));
  ok('movement rule fired', moved.effects.rulesFired.includes('movement'));
  const text = playerTurn(s, fighter, { action: 'attack', targetId: 'e0' }, ctx());
  check('the text view closes in for you', [text.error, where(text.state, 'pc')], [undefined, [5, 2]]);
  ok('and says so', /Closing in: you move 20 ft/.test(logText(text.state)));
  const tooFar = playerTurn(s, fighter, { action: 'attack', targetId: 'e0', autoMove: false, move: { x: 8, y: 2 } }, ctx());
  ok('can\'t walk through or past 30 ft', !!tooFar.error);
}
{
  const s = fight(fighter, [MONSTERS.goblin], open, { pc: [1, 2], e0: [12, 2] });
  const r = playerTurn(s, fighter, { action: 'attack', targetId: 'e0' }, ctx());
  ok('out of reach even after moving: told to Dash', !!r.error && /Dash/.test(r.error));
  const dash = playerTurn(s, fighter, { action: 'dash', targetId: 'e0' }, ctx());
  check('Dash closes 60 ft', dash.error, undefined);
  ok('dashing next to it', Math.abs(where(dash.state, 'pc')[0] - 12) <= 1);
}

console.log('opportunity attacks');
{
  const s = fight(fighter, [MONSTERS.goblin], open, { pc: [5, 2], e0: [6, 2] });
  const away = playerTurn(s, fighter, { action: 'dodge', autoMove: false, move: { x: 1, y: 2 } }, ctx(always(15)));
  ok('walking out of reach provokes', /lashes out with an opportunity attack/.test(logText(away.state)));
  ok('the rule fires', away.effects.rulesFired.includes('opportunity_attack'));
  const careful = playerTurn(s, fighter, { action: 'disengage', autoMove: false, move: { x: 1, y: 2 } }, ctx(always(15)));
  ok('Disengage first: no attack', !/lashes out/.test(logText(careful.state)));
  const sidestep = playerTurn(s, fighter, { action: 'dodge', autoMove: false, move: { x: 5, y: 3 } }, ctx(always(15)));
  ok('moving around it inside its reach is free', !/lashes out/.test(logText(sidestep.state)));
}

console.log('the monsters move');
{
  const s = fight(fighter, [MONSTERS.goblin], open, { pc: [1, 2], e0: [12, 2] });
  const r = playerTurn(s, fighter, { action: 'dodge', autoMove: false }, ctx());
  check('the goblin runs 30 ft at you', where(r.state, 'e0'), [6, 2]);
  ok('and only closes in', /closes in/.test(logText(r.state)));
  const s2 = fight(fighter, [MONSTERS.goblin], open, { pc: [1, 2], e0: [6, 2] });
  const r2 = playerTurn(s2, fighter, { action: 'dodge', autoMove: false }, ctx());
  ok('close enough: it moves in and attacks', /Scimitar/.test(logText(r2.state)) && Math.abs(where(r2.state, 'e0')[0] - 1) <= 1);
}
{
  const s = fight(fighter, [MONSTERS.scout], open, { pc: [1, 2], e0: [10, 2] });
  const r = playerTurn(s, fighter, { action: 'dodge', autoMove: false }, ctx());
  check('an archer in range keeps its distance', where(r.state, 'e0'), [10, 2]);
  ok('and shoots', /Longbow/.test(logText(r.state)));
}

console.log('ranged attacks and cover');
{
  const s = fight(archer, [MONSTERS.goblin], open, { pc: [1, 2], e0: [2, 2] });
  const r = playerTurn(s, archer, { action: 'attack', targetId: 'e0', autoMove: false }, ctx());
  ok('shooting with a goblin in your face: disadvantage', /Disadvantage: a ranged attack with Goblin next to you/.test(logText(r.state)));
  ok('ranged rule fires', r.effects.rulesFired.includes('ranged_attack'));
}
{
  const walls = ['..............', '......#.......', '......#.......', '......#.......', '..............'];
  const s = fight(wizard, [MONSTERS.goblin], walls, { pc: [2, 2], e0: [10, 2] });
  const r = playerTurn(s, wizard, { action: 'spell', spellId: 'fire_bolt', targetId: 'e0', autoMove: false }, { features: [], slotFree: () => true, dice: always(10) });
  ok('no line of sight through a wall', !!r.error && /clear line/.test(r.error));
  const pillar = ['..............', '..............', '.....o........', '..............', '..............'];
  const s2 = fight(wizard, [MONSTERS.goblin], pillar, { pc: [2, 2], e0: [9, 2] });
  const r2 = playerTurn(s2, wizard, { action: 'spell', spellId: 'fire_bolt', targetId: 'e0', autoMove: false }, { features: [], slotFree: () => true, dice: always(10) });
  ok('behind a pillar: half cover', /AC 17 \(half cover behind a pillar\)/.test(logText(r2.state)));
}

console.log('area spells');
{
  const s = fight(wizard, [MONSTERS.thug, MONSTERS.thug, MONSTERS.thug], open, { pc: [3, 2], e0: [4, 2], e1: [6, 3], e2: [3, 0] });
  const r = playerTurn(s, wizard, { action: 'spell', spellId: 'thunderwave', autoMove: false }, { features: [], slotFree: () => true, dice: always(10) });
  check('Thunderwave', r.error, undefined);
  const t = logText(r.state);
  ok('spreads east, where two goblins are', /cube spreads east/.test(t));
  ok('catches both', /catches Thug A \(20\), Thug B \(20\)/.test(t));
  ok('the one to the north is spared', !/Thug C: d20/.test(t));
  ok('a failed save pushes it 10 ft', /Thug A is pushed 10 ft away/.test(t));
  ok('then walks back in on its own turn', /Thug A moves 10 ft west/.test(t));
  ok('area rule fires', r.effects.rulesFired.includes('area_of_effect'));
  const north = playerTurn(s, wizard, { action: 'spell', spellId: 'thunderwave', direction: 'n', autoMove: false }, { features: [], slotFree: () => true, dice: always(10) });
  ok('or aim it yourself', /spreads north/.test(logText(north.state)) && /catches Thug C/.test(logText(north.state)));
}

console.log('fleeing on the map');
{
  const s = fight(fighter, [MONSTERS.goblin, MONSTERS.goblin], open, { pc: [3, 2], e0: [4, 2], e1: [12, 2] });
  const r = playerTurn(s, fighter, { action: 'dash', flee: true }, ctx(always(15)));
  const t = logText(r.state);
  ok('only the goblin next to you gets a swing', /Goblin A lashes out with an opportunity attack/.test(t) && !/Goblin B lashes out/.test(t));
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
