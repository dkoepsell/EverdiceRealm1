# Playing a campaign through Discord (inbound loop)

## What this adds
Before this change, the Discord integration was one-directional. Turns taken in
the web app auto-posted narrative + choice buttons to the linked channel
(`postCampaignEvent` in `server/routes.ts`), but tapping a choice button in
Discord only recorded a row via `storage.createPendingDiscordChoice(...)`. Those
rows were never consumed (`getPendingDiscordChoice` / `markPendingChoiceProcessed`
had no callers), so a campaign only advanced when someone opened the web app.

This closes the loop: a choice tapped in Discord now drives a real turn, and the
handler's existing auto-post sends the next beat back to the channel. A player
can take a full turn without leaving Discord.

## How it works
1. `server/discordChoiceProcessor.ts` polls `storage.getUnprocessedDiscordChoices()`
   every few seconds (one turn per campaign per tick, oldest first).
2. For each pending choice it calls `advanceStoryInternal()`
   (`server/internalTurn.ts`), which POSTs to our own
   `/api/campaigns/:id/advance-story` over loopback.
3. `internalTurnAuth` (route-level middleware on that endpoint only)
   authenticates the loopback request as the connected Everdice user, so the
   existing turn engine runs unchanged, including its Discord auto-post.
4. The choice row is marked processed. On a rejected turn (e.g. HTTP 403 out of
   turn in multiplayer) the player gets a short note back in the channel.

No turn logic was duplicated or extracted. The engine remains the single
`/advance-story` handler; web and Discord now share it.

## Required configuration
Set `INTERNAL_TASK_SECRET` to any long random string in the server environment
(e.g. a Replit secret). It gates the loopback auth and never leaves the process.

- Secret set: the loop is live.
- Secret unset: `internalTurnAuth` is inert, the processor logs a warning and
  does nothing, and the app behaves exactly as before. Nothing is half-wired.

## Files
- `server/internalTurn.ts` (new) - loopback auth shim + internal caller
- `server/discordChoiceProcessor.ts` (new) - the poller
- `server/storage.ts` - `getUnprocessedDiscordChoices()` on IStorage + both impls
- `server/routes.ts` - `internalTurnAuth` added to the advance-story route only
- `server/index.ts` - start on boot, stop on SIGTERM/SIGINT

## How to test
1. Set `INTERNAL_TASK_SECRET` and `DISCORD_BOT_TOKEN`, start the server.
2. `/everdice link <code>` then `/everdice connect` and link your account.
3. Take a turn in the web app so a narrative with choice buttons posts to the
   channel.
4. Tap a choice button in Discord. Within a few seconds the story should advance
   and the next narrative + buttons should post, with no web interaction.

## Known follow-ups (not in this change)
- Multiplayer: the engine already enforces turn order and returns 403 for an
  out-of-turn tap (surfaced as a channel note). Add seat arbitration in
  `drainOnce` if only the active seat's tap should ever be consumed.
- Optional `/everdice choose <n>` text command as a button fallback.
- `/everdice roll` still uses a local RNG, disconnected from character modifiers
  and the signed-roll system.
