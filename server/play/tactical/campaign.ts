/**
 * Tactical mode in campaign combat: the battle map kept on the session's
 * storyState (`storyState.tactical`) next to the combatants the narrator and
 * the combat panel already use. Pure; routes do the loading and saving.
 *
 *  - The map is built the first time anyone asks for it during a fight, from
 *    the zones the story gave the enemies (engaged / near / far), and is
 *    dropped when the fight ends.
 *  - Party tokens are `pc:<characterId>` and `npc:<companion name>`; enemy
 *    tokens are `foe:<combatant name>`. New arrivals (reinforcements, a
 *    companion joining) get a square on the next sync.
 *  - Enemy zones are rewritten from positions after each move, so the
 *    zone-based rules, the narrator and the turn notes see where things stand.
 */
import type { MonsterAttack } from "@shared/rules/monsters";
import {
  type MapTheme, type TacticalGrid, type Token, type Zone, SQUARE_FT, approach, applyMove, attackGeometry, buildGrid, describeMove,
  distanceFt, isRangedAttackName, nearestOpen, tokenById, weaponRange, zoneBetween,
} from "@shared/rules/grid";
import type { MonsterSpatial } from "../combat/monsterRound";
import { type LocalMapLite, buildCampaignBattle, envFor, themeForEnv } from "@shared/rules/gridFromMap";

export const partyTokenId = (characterId: number) => `pc:${characterId}`;
export const companionTokenId = (name: string) => `npc:${name}`;
export const foeTokenId = (name: string) => `foe:${name}`;

export interface PartySeat { id: string; name: string; speed: number; reachFt: number; down: boolean; art?: string }
export interface FoeSeat { name: string; status?: string; currentHp?: number; zone?: string; speed?: number; srdKey?: string | null }

/** Still in the fight (not defeated, fled, surrendered or down). */
export function foeIsUp(f: FoeSeat): boolean {
  return (f.currentHp ?? 1) > 0 && !/defeated|fled|surrender|unconscious|dead/i.test(String(f.status ?? ""));
}

/** Dwarves, halflings and gnomes walk 25 ft; most others 30 (PHB). */
export function raceSpeed(race?: string | null): number {
  return /dwarf|halfling|gnome/i.test(race ?? "") ? 25 : 30;
}

const asZone = (z: unknown): Zone => (z === "engaged" || z === "near" || z === "far" ? z : "near");

/** Where the story says the party is: the place name the views show. */
export function placeFor(storyState: any): string {
  return String(storyState?.location || storyState?.currentLocation || storyState?.sceneTitle || "").trim();
}

/** Walls and dark floor (crypt) for anywhere indoors or underground, open ground otherwise. */
export function themeFor(storyState: any): MapTheme {
  const where = [storyState?.location, storyState?.currentLocation, storyState?.sceneTitle, storyState?.terrain].filter(Boolean).join(" ");
  return themeForEnv(envFor({ place: where }));
}

/**
 * The map as it should stand now: built if missing, new arrivals placed,
 * the fallen marked out. Returns a new object; `prev` is not changed.
 */
export function syncCampaignGrid(prev: TacticalGrid | undefined | null, opts: {
  seed: number;
  /** Force a theme (tests, Wander); otherwise it follows the place. */
  theme?: MapTheme;
  party: PartySeat[];
  foes: FoeSeat[];
  /** The campaign's local map of where the party is: the fight is cut from it. */
  map?: LocalMapLite | null;
  place?: string | null;
  /** The current narration, for the light ("in darkness", "by moonlight"). */
  text?: string | null;
  /** Rebuild a map made before maps carried their setting, so every view agrees on the place. */
  rebuildUnset?: boolean;
}): TacticalGrid {
  if (!prev || prev.v !== 1 || (opts.rebuildUnset && !prev.setting)) {
    return buildCampaignBattle({
      seed: opts.seed,
      theme: opts.theme,
      map: opts.map,
      place: opts.place,
      text: opts.text,
      party: opts.party.map((p) => ({ id: p.id, name: p.name, speed: p.speed, reachFt: p.reachFt, out: p.down, art: p.art })),
      foes: opts.foes.map((f) => ({ id: foeTokenId(f.name), name: f.name, speed: f.speed, zone: asZone(f.zone), out: !foeIsUp(f), art: f.srdKey ?? f.name })),
    });
  }
  const g: TacticalGrid = JSON.parse(JSON.stringify(prev));
  const lead = g.tokens.find((t) => t.side === "party" && !t.out) ?? g.tokens.find((t) => t.side === "party");
  for (const p of opts.party) {
    let t = tokenById(g, p.id);
    if (!t) {
      const c = nearestOpen(g, lead ? { x: lead.x - 1, y: lead.y } : { x: 2, y: Math.floor(g.h / 2) });
      t = { id: p.id, name: p.name, side: "party", x: c.x, y: c.y, speed: p.speed, movedFt: 0, reachFt: p.reachFt };
      g.tokens.push(t);
    }
    t.speed = p.speed;
    t.reachFt = p.reachFt;
    t.out = p.down || undefined;
    if (p.art) t.art = p.art;
  }
  for (const f of opts.foes) {
    const id = foeTokenId(f.name);
    let t = tokenById(g, id);
    if (!t) {
      // Reinforcements come in from the far side.
      const c = nearestOpen(g, { x: g.w - 2, y: Math.floor(g.h / 2) });
      t = { id, name: f.name, side: "foe", x: c.x, y: c.y, speed: f.speed ?? 30, movedFt: 0, reachFt: SQUARE_FT, art: f.srdKey ?? f.name };
      g.tokens.push(t);
    }
    t.out = !foeIsUp(f) || undefined;
    if (!t.art) t.art = f.srdKey ?? f.name;
  }
  return g;
}

/** Rewrite each enemy's zone relative to the acting character. */
export function writeZones(g: TacticalGrid, combatants: any[], partyId: string): void {
  const me = tokenById(g, partyId);
  if (!me || !Array.isArray(combatants)) return;
  for (const c of combatants) {
    if (c?.type !== "enemy" && c?.type !== "boss") continue;
    const t = tokenById(g, foeTokenId(c.name));
    if (t) c.zone = zoneBetween(me, t);
  }
}

/** The start of a new round: everyone's movement, Dash, Disengage and reaction reset. */
export function newRound(g: TacticalGrid): void {
  for (const t of g.tokens) {
    t.movedFt = 0;
    t.dashed = false;
    t.disengaged = false;
    t.reactionUsed = false;
  }
}

/**
 * The monsters' side of the map for processMonsterRound: each one walks
 * toward its target (melee into reach, archers to a clear shot), then attacks
 * with what it can use from there. Mutates `g`.
 */
export function monsterSpatial(g: TacticalGrid, partyIdByName: Record<string, string>): MonsterSpatial {
  return {
    nearest(enemyName, candidates) {
      const me = tokenById(g, foeTokenId(enemyName));
      if (!me) return undefined;
      let best: { name: string; d: number } | undefined;
      for (const n of candidates) {
        const t = tokenById(g, partyIdByName[n] ?? "");
        if (!t || t.out) continue;
        const d = distanceFt(me, t);
        if (!best || d < best.d) best = { name: n, d };
      }
      return best?.name;
    },
    position(enemyName, targetName, attacks) {
      const id = foeTokenId(enemyName);
      const me = tokenById(g, id);
      const target = tokenById(g, partyIdByName[targetName] ?? "");
      if (!me || !target) return { attacks, disadvantage: [], coverAC: 0 };
      me.movedFt = 0;
      const melee = attacks.filter((a) => !isRangedAttackName(a.name));
      const ranged = attacks.filter((a) => isRangedAttackName(a.name));
      if (melee.length && distanceFt(me, target) <= me.reachFt) return { attacks: melee, disadvantage: [], coverAC: 0 };
      const band = ranged.length ? weaponRange(ranged[0].name) : null;
      const plan = approach(g, id, target.id, { ranged: band });
      let note: string | undefined;
      if (plan.plan.ok && plan.plan.path.length) {
        const from = { x: me.x, y: me.y };
        applyMove(g, id, plan.plan);
        note = `${enemyName} moves ${describeMove(from, me, plan.plan.costFt)}.`;
      }
      if (melee.length && distanceFt(me, target) <= me.reachFt) return { attacks: melee, disadvantage: [], coverAC: 0, note };
      if (ranged.length && plan.inPosition) {
        const geo = attackGeometry(g, id, target.id, { ranged: band });
        if (geo.ok) {
          const why = geo.disadvantage.map((d) => (d.startsWith("a ranged attack with") ? `${targetName} is right next to it` : d));
          return { attacks: ranged, disadvantage: why, coverAC: geo.coverAC, coverFrom: geo.coverFrom, note };
        }
      }
      return { attacks: [], disadvantage: [], coverAC: 0, note };
    },
  };
}

export interface StrikeResult { hit: boolean; damage: number; damageType: string; line: string }

/**
 * An enemy's opportunity attack on a party member leaving its reach: one
 * melee attack from its stat block (or its listed attack bonus and damage).
 */
export function opportunityStrike(
  foe: { name: string; attack?: MonsterAttack | null; attackBonus?: number; damageRoll?: string },
  target: { name: string; armorClass: number },
  d: (n: number) => number,
): StrikeResult {
  const atk: MonsterAttack = foe.attack ?? { name: "Attack", bonus: foe.attackBonus ?? 3, damage: foe.damageRoll || "1d6+1", damageType: "bludgeoning" };
  const kept = d(20);
  const crit = kept === 20;
  const total = kept + atk.bonus;
  const hit = crit || (kept !== 1 && total >= target.armorClass);
  if (!hit) return { hit, damage: 0, damageType: atk.damageType, line: `${foe.name}'s opportunity attack as you leave its reach: ${atk.name} d20 (${kept}) + ${atk.bonus} = ${total} vs AC ${target.armorClass}: miss.` };
  const m = atk.damage.replace(/\s/g, "").match(/^(\d+)d(\d+)([+-]\d+)?$/);
  const rolls = m ? Array.from({ length: parseInt(m[1]) * (crit ? 2 : 1) }, () => d(parseInt(m[2]))) : [];
  const mod = m?.[3] ? parseInt(m[3]) : m ? 0 : Number(atk.damage) || 0;
  const damage = Math.max(0, rolls.reduce((a, b) => a + b, 0) + mod);
  return {
    hit, damage, damageType: atk.damageType,
    line: `${foe.name}'s opportunity attack as you leave its reach: ${atk.name} d20 (${kept}) + ${atk.bonus} = ${total} vs AC ${target.armorClass}: ${crit ? "critical hit" : "hit"}, ${rolls.length ? `${rolls.length}d${m![2]} (${rolls.join("+")})${mod ? ` ${mod > 0 ? "+" : "−"} ${Math.abs(mod)}` : ""} = ` : ""}${damage} ${atk.damageType}.`,
  };
}

/** The token on the map for each party member's name (for the monster hook). */
export function partyIdsByName(g: TacticalGrid): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of g.tokens) if (t.side === "party") out[t.name] = t.id;
  return out;
}

export type { Token };
