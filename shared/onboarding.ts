/**
 * Shape + helpers for `users.onboardingState` (jsonb).
 *
 * This single jsonb column backs the whole new-player journey so that NONE of
 * the onboarding / teaching / re-engagement features require a schema
 * migration (db:push is dangerous on this deploy — it can drop the session
 * table). Everything additive lives here.
 *
 * Shared by client and server; import from "@shared/onboarding".
 */

import { mergeExpansions, type ExpansionsState } from "./expansions";

export type FunnelStep = "character" | "tone" | "playing" | "done";

/**
 * What the user says they came here to do (early intent sort, step 0 of /begin).
 * - new_solo:          brand-new to tabletop, wants the guided solo tutorial.
 * - experienced_solo:  knows TTRPGs, wants engaging solo/co-op without hand-holding.
 * - dm_group:          wants to run campaigns for an established group.
 * - author:            wants to plan/author campaigns with the DM tools.
 */
export type UserIntent = "new_solo" | "experienced_solo" | "dm_group" | "author";

export interface FunnelState {
  step: FunnelStep;
  startedAt?: string;
  completedAt?: string;
  characterId?: number;
  campaignId?: number;
  /** Chosen pregen archetype id + tone seed, for analytics. */
  archetype?: string;
  tone?: string;
}

export interface EmailState {
  /** User has opted out of gentle re-engagement email. */
  optOut?: boolean;
  /** Opaque token used for one-click unsubscribe links. */
  unsubscribeToken?: string;
  /** ISO timestamp of the last re-engagement email we sent. */
  lastReengagementAt?: string;
  /** How many re-engagement emails we've ever sent this user. */
  reengagementCount?: number;
}

/**
 * "It's your turn" alerts (server/lib/turnAlerts.ts). Both channels default
 * on; they only fire in campaigns whose owner switched on the turnAlerts flag,
 * and never while you're looking at the game.
 */
export interface TurnAlertPrefs {
  /** Email me when a turn-based campaign passes the turn to me. */
  email?: boolean;
  /** Mention me in the campaign's Discord channel. */
  discord?: boolean;
}

export interface OnboardingState {
  /** First-run funnel progress. */
  funnel?: FunnelState;
  /** Early intent sort — which path the user chose at the top of /begin. */
  intent?: UserIntent;
  /** IDs of one-time contextual tips the user has seen/dismissed. */
  seenTips?: string[];
  /** User dismissed the in-play "need a hand?" coach-mark for good. */
  coachDismissed?: boolean;
  /** Email re-engagement prefs + throttling. */
  email?: EmailState;
  /** "It's your turn" alert preferences. */
  turnAlerts?: TurnAlertPrefs;
  /** Player has been invited to try DMing (Phase 4 on-ramp). */
  dmInvited?: boolean;
  /** Player accepted the DM on-ramp. */
  dmStarted?: boolean;
  /** Expansions an admin granted, and the player's own on/off switch (shared/expansions.ts). */
  expansions?: ExpansionsState;
  /** The hero this player brought in from The Barrow Mouth (shared/barrow.ts), once claimed. */
  barrow?: { claimedAt: string; characterId: number; npcIds: number[]; campaignId?: number | null };
}

/**
 * Keys a player may not set through the generic onboarding PATCH. Expansions
 * are granted by an admin and switched through their own route; the barrow
 * claim is written only by the claim route.
 */
export function stripProtectedOnboarding(patch: unknown): Partial<OnboardingState> {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return {};
  const { expansions: _ignored, barrow: _claim, ...rest } = patch as OnboardingState;
  return rest;
}

/** Coerce an unknown jsonb value into a safe OnboardingState object. */
export function parseOnboardingState(raw: unknown): OnboardingState {
  if (!raw || typeof raw !== "object") return {};
  return raw as OnboardingState;
}

/** Shallow-merge a patch into a state, with one level of nesting for known objects. */
export function mergeOnboardingState(
  prev: OnboardingState | null | undefined,
  patch: Partial<OnboardingState>,
): OnboardingState {
  const base = parseOnboardingState(prev);
  const next: OnboardingState = { ...base, ...patch };
  if (patch.funnel) next.funnel = { ...base.funnel, ...patch.funnel } as FunnelState;
  if (patch.email) next.email = { ...base.email, ...patch.email };
  if (patch.turnAlerts) next.turnAlerts = { ...base.turnAlerts, ...patch.turnAlerts };
  if (patch.expansions) next.expansions = mergeExpansions(base.expansions, patch.expansions);
  if (patch.seenTips) {
    // union, preserve order, dedupe
    next.seenTips = Array.from(new Set([...(base.seenTips ?? []), ...patch.seenTips]));
  }
  return next;
}

export function hasSeenTip(state: OnboardingState | null | undefined, tipId: string): boolean {
  return parseOnboardingState(state).seenTips?.includes(tipId) ?? false;
}
