/**
 * Expansions: optional presentation packs an admin grants to chosen players.
 *
 * An expansion never changes the rules. It only changes how the same game
 * state is drawn, so every player at a table can use a different one (or none)
 * and the server neither knows nor cares. A granted player can switch it on or
 * off for themselves at any time.
 *
 * Stored in users.onboardingState.expansions (jsonb), so no migration. Players
 * can't grant themselves one: the generic onboarding PATCH strips this key, and
 * only the admin route writes `granted`.
 */

export type ExpansionId = "graphical" | "world3d";

export interface ExpansionInfo {
  id: ExpansionId;
  name: string;
  blurb: string;
}

export const EXPANSIONS: Record<ExpansionId, ExpansionInfo> = {
  graphical: {
    id: "graphical",
    name: "Everdice Graphical",
    blurb: "Isometric pixel-art views of your campaign scenes, fights, Delve rooms and the Wander map. Same game, same rules, drawn as a picture.",
  },
  world3d: {
    id: "world3d",
    name: "Everdice 3D",
    blurb: "A turnable 3D world for your campaign scenes, fights, Delve rooms, the Wander map and its towns, in the spirit of the old 3D Ultimas. Same game, same rules, same clicks.",
  },
};

/** When a player has more than one look switched on, the first in this list wins. */
export const VIEW_ORDER: ExpansionId[] = ["world3d", "graphical"];

export const EXPANSION_IDS = Object.keys(EXPANSIONS) as ExpansionId[];

export function isExpansionId(v: unknown): v is ExpansionId {
  return typeof v === "string" && (EXPANSION_IDS as string[]).includes(v);
}

/** One player's record for one expansion. */
export interface ExpansionGrant {
  /** An admin gave this player the expansion. */
  granted?: boolean;
  grantedBy?: number;
  grantedAt?: string;
  /** The player's own switch. Missing means on once granted. */
  enabled?: boolean;
}

export type ExpansionsState = Partial<Record<ExpansionId, ExpansionGrant>>;

/** What the client needs: may this player use it, and is it switched on. */
export interface ExpansionAccess {
  granted: boolean;
  enabled: boolean;
}

/**
 * Admins always have every expansion (so they can try it), but it starts
 * switched off for them. Granted players start with it on.
 */
export function expansionAccess(state: ExpansionsState | undefined | null, id: ExpansionId, opts: { isAdmin?: boolean } = {}): ExpansionAccess {
  const g = state?.[id];
  const granted = !!opts.isAdmin || !!g?.granted;
  if (!granted) return { granted: false, enabled: false };
  const enabled = g?.enabled ?? !opts.isAdmin;
  return { granted, enabled: !!enabled };
}

export function allExpansionAccess(state: ExpansionsState | undefined | null, opts: { isAdmin?: boolean } = {}): Record<ExpansionId, ExpansionAccess> {
  const out = {} as Record<ExpansionId, ExpansionAccess>;
  for (const id of EXPANSION_IDS) out[id] = expansionAccess(state, id, opts);
  return out;
}

/** Merge per-expansion patches one level deep. */
export function mergeExpansions(prev: ExpansionsState | undefined | null, patch: ExpansionsState): ExpansionsState {
  const next: ExpansionsState = { ...(prev ?? {}) };
  for (const id of EXPANSION_IDS) {
    if (patch[id]) next[id] = { ...(prev?.[id] ?? {}), ...patch[id] };
  }
  return next;
}
