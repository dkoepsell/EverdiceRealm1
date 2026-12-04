/**
 * The dnd5e.roll trace payload for a turn's roll, whichever shape it came in:
 * a server-checked d20 (total, dc, success), a class-turn attack (attackRoll,
 * hit, damage) or an older client roll. Null when there was no roll.
 */
export function traceRollPayload(roll: any, by: string): Record<string, unknown> | null {
  if (!roll || typeof roll !== "object") return null;
  if (roll.type === "class_turn" || roll.attackRoll !== undefined) {
    const total = typeof roll.attackRoll === "object" ? roll.attackRoll?.total : roll.attackRoll;
    return {
      by,
      kind: "attack",
      action: roll.weaponName ?? null,
      target: roll.targetName ?? null,
      total: typeof total === "number" ? total : null,
      hit: !!(roll.hit ?? roll.isHit),
      damage: typeof roll.damage?.total === "number" ? roll.damage.total : null,
    };
  }
  const total = typeof roll.total === "number" ? roll.total : typeof roll.result === "number" ? roll.result : null;
  if (total === null) return null;
  return {
    by,
    kind: "check",
    purpose: roll.purpose ?? roll.skill ?? roll.label ?? null,
    dice: Array.isArray(roll.dice) ? roll.dice : undefined,
    modifier: typeof roll.modifier === "number" ? roll.modifier : undefined,
    total,
    dc: typeof roll.dc === "number" ? roll.dc : null,
    success: typeof roll.success === "boolean" ? roll.success : null,
  };
}
