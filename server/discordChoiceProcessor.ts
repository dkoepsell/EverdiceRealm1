// server/discordChoiceProcessor.ts
// ---------------------------------------------------------------------------
// Closes the Discord play loop (the missing INBOUND half).
//
// A choice tapped in Discord is stored by the button handler in server/discord.ts
// via storage.createPendingDiscordChoice(... processed:false). Nothing consumed
// those rows, so a campaign only advanced when a human acted in the web app.
//
// This poller drains pending choices and feeds each into the real turn engine
// through advanceStoryInternal(). The handler's existing postCampaignEvent()
// calls then post the next narrative + buttons back to the channel, so a player
// can take a whole turn from the chat alone.
//
// Requires INTERNAL_TASK_SECRET to be set (see server/internalTurn.ts) and the
// storage method getUnprocessedDiscordChoices().
// ---------------------------------------------------------------------------

import { advanceStoryInternal, internalTurnsEnabled } from "./internalTurn";

export interface PendingDiscordChoiceRow {
  id: number;
  campaignId: number;
  sessionNumber: number;
  discordUserId: string;
  userId: number;
  choiceIndex: number;
  choiceText: string;
}

export interface ProcessorDeps {
  storage: any;
  // Optional: post a friendly note back to the campaign channel on failure.
  notifyChannel?: (campaignId: number, message: string) => Promise<void>;
  intervalMs?: number; // default 3000
}

let timer: NodeJS.Timeout | null = null;
let draining = false;

export function startDiscordChoiceProcessor(deps: ProcessorDeps): void {
  if (timer) return;
  if (!internalTurnsEnabled()) {
    console.warn(
      "[DiscordLoop] INTERNAL_TASK_SECRET is not set - choices tapped in Discord will NOT advance the story. Set it to enable play-through-Discord.",
    );
    return;
  }
  const intervalMs = deps.intervalMs ?? 3000;
  timer = setInterval(() => {
    void drainOnce(deps);
  }, intervalMs);
  console.log(`[DiscordLoop] Choice processor started (every ${intervalMs}ms)`);
}

export function stopDiscordChoiceProcessor(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

// Exported so it can be unit-tested or triggered by hand.
export async function drainOnce(deps: ProcessorDeps): Promise<void> {
  if (draining) return; // never overlap ticks
  draining = true;
  try {
    const rows: PendingDiscordChoiceRow[] =
      await deps.storage.getUnprocessedDiscordChoices(25);
    if (!rows?.length) return;

    // One choice per campaign per tick, oldest first, so a campaign advances in
    // order and simultaneous taps don't race the engine. (Multiplayer: the
    // handler already enforces turn order and returns 403 for an out-of-turn
    // tap, which we surface below. Tighten here if only the active seat's tap
    // should ever be consumed.)
    const seen = new Set<number>();
    for (const row of rows) {
      if (seen.has(row.campaignId)) continue;
      seen.add(row.campaignId);
      await processRow(deps, row);
    }
  } catch (err: any) {
    console.error("[DiscordLoop] drain failed:", err?.message ?? err);
  } finally {
    draining = false;
  }
}

async function processRow(
  deps: ProcessorDeps,
  row: PendingDiscordChoiceRow,
): Promise<void> {
  // Mark processed BEFORE running the turn so a throwing turn can't be retried
  // forever. For at-least-once instead, move this after a success check and add
  // a retry-count column to pending_discord_choices.
  await deps.storage.markPendingChoiceProcessed(row.id);
  try {
    const { status, body } = await advanceStoryInternal({
      campaignId: row.campaignId,
      userId: row.userId,
      choice: row.choiceText,
    });

    if (status < 200 || status >= 400) {
      const msg = body?.message || `turn rejected (HTTP ${status})`;
      console.warn(`[DiscordLoop] Campaign ${row.campaignId}: ${msg}`);
      await deps
        .notifyChannel?.(
          row.campaignId,
          status === 403
            ? "It is not your turn yet. Wait for the other players, then tap your choice again."
            : "That choice could not be resolved just now. Try again, or continue in the Everdice web app.",
        )
        .catch(() => {});
      return;
    }

    console.log(
      `[DiscordLoop] Advanced campaign ${row.campaignId} from Discord choice "${String(
        row.choiceText,
      ).slice(0, 40)}"`,
    );
  } catch (err: any) {
    console.error(
      `[DiscordLoop] Turn failed for campaign ${row.campaignId}:`,
      err?.message ?? err,
    );
    await deps
      .notifyChannel?.(
        row.campaignId,
        "That choice could not be resolved just now. Try again, or continue in the Everdice web app.",
      )
      .catch(() => {});
  }
}
