/**
 * "It's your turn" alerts for turn-based campaigns.
 *
 * When the rotation passes the turn to a player who isn't looking at the game,
 * tell them: by email, and by a mention in the campaign's Discord channel if
 * the campaign is deployed there and their Discord account is linked.
 *
 * Guardrails, so this stays a tap on the shoulder and never a stream of mail:
 *  - Only in campaigns whose owner switched on the `turnAlerts` flag.
 *  - Wait a couple of minutes first (TURN_ALERT_DELAY_MS), then check again:
 *    in a live session the player has usually already taken the turn, or the
 *    turn has moved on, and nothing is sent.
 *  - Never while they're looking at the campaign (an open play page polls the
 *    turn endpoint and holds a campaign socket).
 *  - One alert per turn, and at most one email per player per campaign per
 *    EMAIL_GAP_MS, however fast the table plays.
 *  - Each player chooses their channels (users.onboardingState.turnAlerts),
 *    and every email carries a one-click "stop turn emails" link.
 *  - Email only goes out when SMTP is configured (server/lib/email.ts).
 *
 * The decision and the messages are pure; `runTurnAlert` takes its
 * dependencies as arguments so the rules can be tested without a database,
 * a mail server or a Discord bot.
 */
import type { TurnAlertPrefs } from "@shared/onboarding";

/** How long to wait after the turn passes before alerting. */
export const TURN_ALERT_DELAY_MS = Number(process.env.TURN_ALERT_DELAY_MS ?? 2 * 60 * 1000);
/** A play page that polled within this window counts as "looking at the game". */
export const PRESENCE_WINDOW_MS = 90 * 1000;
/** At most one turn email per player per campaign in this window. */
export const EMAIL_GAP_MS = 30 * 60 * 1000;

// ── presence ────────────────────────────────────────────────────────────────

const viewing = new Map<string, number>();
const vkey = (campaignId: number, userId: number) => `${campaignId}:${userId}`;

/** Called whenever a player's play page polls the campaign's turn state. */
export function markViewing(campaignId: number, userId: number, now = Date.now()): void {
  viewing.set(vkey(campaignId, userId), now);
  if (viewing.size > 5000) {
    for (const [k, t] of Array.from(viewing)) if (now - t > PRESENCE_WINDOW_MS) viewing.delete(k);
  }
}

export function recentlyViewing(campaignId: number, userId: number, now = Date.now()): boolean {
  const t = viewing.get(vkey(campaignId, userId));
  return t != null && now - t <= PRESENCE_WINDOW_MS;
}

// ── de-duplication ──────────────────────────────────────────────────────────

const alertedTurns = new Map<string, number>();
const lastEmailAt = new Map<string, number>();

function remember(map: Map<string, number>, k: string, now: number, ttl: number) {
  map.set(k, now);
  if (map.size > 5000) for (const [kk, t] of Array.from(map)) if (now - t > ttl) map.delete(kk);
}

/** For tests. */
export function resetTurnAlertMemory(): void {
  viewing.clear();
  alertedTurns.clear();
  lastEmailAt.clear();
}

// ── the decision ────────────────────────────────────────────────────────────

/** Both channels default on; a player turns either off on their profile. */
export function resolvePrefs(p: TurnAlertPrefs | null | undefined): { email: boolean; discord: boolean } {
  return { email: p?.email !== false, discord: p?.discord !== false };
}

export interface AlertSituation {
  flagOn: boolean;
  /** The turn still belongs to this player and hasn't changed since it passed. */
  stillTheirTurn: boolean;
  viewing: boolean;
  alreadyAlerted: boolean;
  prefs: { email: boolean; discord: boolean };
  hasEmail: boolean;
  emailConfigured: boolean;
  /** Sent them a turn email in this campaign within EMAIL_GAP_MS. */
  emailedRecently: boolean;
  campaignOnDiscord: boolean;
  discordLinked: boolean;
}

export function decideAlert(s: AlertSituation): { email: boolean; discord: boolean; reason?: string } {
  if (!s.flagOn) return { email: false, discord: false, reason: "turn alerts are off for this campaign" };
  if (!s.stillTheirTurn) return { email: false, discord: false, reason: "the turn has already moved on" };
  if (s.viewing) return { email: false, discord: false, reason: "they're looking at the game" };
  if (s.alreadyAlerted) return { email: false, discord: false, reason: "already alerted for this turn" };
  return {
    email: s.prefs.email && s.hasEmail && s.emailConfigured && !s.emailedRecently,
    discord: s.prefs.discord && s.campaignOnDiscord && s.discordLinked,
  };
}

// ── the messages ────────────────────────────────────────────────────────────

export interface TurnMessageInput {
  playerName: string;
  campaignTitle: string;
  /** Who acted before them: their character, or their name. */
  actorName: string;
  /** What that player did, if we know (trimmed). */
  actionText?: string | null;
  playUrl: string;
  /** Email only: one-click "stop turn emails" link. */
  unsubscribeUrl?: string;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** One sentence of what the last player did, or null. */
export function snippet(text: string | null | undefined, max = 220): string | null {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export function composeTurnEmail(m: TurnMessageInput): { subject: string; text: string; html: string } {
  const did = snippet(m.actionText);
  const subject = `Your turn in ${m.campaignTitle}`;
  const text = [
    `Hello ${m.playerName},`,
    ``,
    `It's your turn in "${m.campaignTitle}".`,
    did ? `${m.actorName} just acted: "${did}"` : `${m.actorName} just took their turn.`,
    ``,
    `Take your turn: ${m.playUrl}`,
    ``,
    `Everdice`,
    ``,
    `You're getting this because the campaign's owner turned on turn alerts and you're seated at the table.`,
    m.unsubscribeUrl ? `Stop turn emails: ${m.unsubscribeUrl}` : `You can turn these off on your profile.`,
  ].join("\n");
  const html = `
  <div style="max-width:520px;margin:0 auto;font-family:Georgia,'Times New Roman',serif;color:#1c140c;background:#ede4d3;padding:32px 28px;border-radius:10px">
    <p style="font-size:15px;margin:0 0 14px">Hello ${escapeHtml(m.playerName)},</p>
    <p style="font-size:18px;margin:0 0 16px">It's your turn in <strong>${escapeHtml(m.campaignTitle)}</strong>.</p>
    ${did
      ? `<p style="font-size:14px;margin:0 0 6px;color:#5a4a33">${escapeHtml(m.actorName)} just acted:</p>
    <blockquote style="font-style:italic;font-size:16px;line-height:1.6;margin:0 0 22px;padding:12px 16px;border-left:3px solid #d97706;background:rgba(217,119,6,.08)">${escapeHtml(did)}</blockquote>`
      : `<p style="font-size:14px;margin:0 0 22px;color:#5a4a33">${escapeHtml(m.actorName)} just took their turn.</p>`}
    <p style="text-align:center;margin:26px 0">
      <a href="${m.playUrl}" style="display:inline-block;background:linear-gradient(180deg,#f5a623,#d97706);color:#1c140c;text-decoration:none;font-weight:bold;font-family:Helvetica,Arial,sans-serif;font-size:15px;letter-spacing:.04em;padding:12px 28px;border-radius:6px">Take your turn</a>
    </p>
    <p style="font-size:11px;color:#8a7a5f;margin:28px 0 0;line-height:1.6">
      You're getting this because the campaign's owner turned on turn alerts and you're seated at the table.
      ${m.unsubscribeUrl ? `<a href="${m.unsubscribeUrl}" style="color:#8a7a5f">Stop turn emails.</a>` : "You can turn these off on your profile."}
    </p>
  </div>`;
  return { subject, text, html };
}

/** A Discord message that mentions the player (and so pings their phone). */
export function composeDiscordPing(discordUserId: string, m: TurnMessageInput): string {
  const did = snippet(m.actionText, 160);
  const safe = (s: string) => s.replace(/@(everyone|here)/g, "@​$1");
  const lead = `<@${discordUserId}>, it's your turn in **${safe(m.campaignTitle)}**.`;
  const what = did ? ` ${safe(m.actorName)} just acted: *${safe(did)}*` : ` ${safe(m.actorName)} just took their turn.`;
  return `${lead}${what}\n${m.playUrl}`;
}

// ── running it ──────────────────────────────────────────────────────────────

export interface TurnAlertEvent {
  campaignId: number;
  toUserId: number;
  fromUserId: number | null;
  /** The new turn's start time: identifies this turn. */
  startedAt: string;
  actionText?: string | null;
}

export interface TurnAlertDeps {
  getCampaign(id: number): Promise<any | undefined>;
  getUser(id: number): Promise<any | undefined>;
  getCurrentTurn(campaignId: number): Promise<{ userId: number; startedAt: string } | undefined>;
  /** Display name for the player who acted (their character's name if seated). */
  actorName(campaignId: number, userId: number | null): Promise<string>;
  flagOn(campaign: any): boolean;
  /** A live campaign socket for this player. */
  onCampaignSocket(campaignId: number, userId: number): boolean;
  emailConfigured(): boolean;
  sendEmail(msg: { to: string; subject: string; text: string; html: string; unsubscribeUrl?: string }): Promise<boolean>;
  sendDiscord(channelId: string, content: string): Promise<boolean>;
  /** The player's unsubscribe token, created and saved if they have none. */
  unsubscribeToken(user: any): Promise<string>;
  baseUrl(): string;
  now?: () => number;
}

export interface TurnAlertResult { email: boolean; discord: boolean; reason?: string }

/** Check everything and send what's due. Never throws. */
export async function runTurnAlert(deps: TurnAlertDeps, ev: TurnAlertEvent): Promise<TurnAlertResult> {
  try {
    const now = (deps.now ?? Date.now)();
    const campaign = await deps.getCampaign(ev.campaignId);
    const user = await deps.getUser(ev.toUserId);
    if (!campaign || !user) return { email: false, discord: false, reason: "campaign or player not found" };
    const current = await deps.getCurrentTurn(ev.campaignId);
    const turnKey = `${ev.campaignId}:${ev.toUserId}:${ev.startedAt}`;
    const emailKey = `${ev.campaignId}:${ev.toUserId}`;
    const prefs = resolvePrefs((user.onboardingState as any)?.turnAlerts);
    const decision = decideAlert({
      flagOn: deps.flagOn(campaign),
      stillTheirTurn: !!campaign.isTurnBased && current?.userId === ev.toUserId && current?.startedAt === ev.startedAt,
      viewing: recentlyViewing(ev.campaignId, ev.toUserId, now) || deps.onCampaignSocket(ev.campaignId, ev.toUserId),
      alreadyAlerted: alertedTurns.has(turnKey),
      prefs,
      hasEmail: !!user.email,
      emailConfigured: deps.emailConfigured(),
      emailedRecently: now - (lastEmailAt.get(emailKey) ?? -Infinity) < EMAIL_GAP_MS,
      campaignOnDiscord: !!(campaign.isDiscordDeployed && campaign.discordChannelId),
      discordLinked: !!user.discordUserId,
    });
    if (!decision.email && !decision.discord) return decision;

    const base = deps.baseUrl();
    const msg: TurnMessageInput = {
      playerName: user.displayName?.trim() || user.username,
      campaignTitle: campaign.title ?? "your campaign",
      actorName: await deps.actorName(ev.campaignId, ev.fromUserId),
      actionText: ev.actionText ?? null,
      playUrl: `${base}/campaigns?open=${ev.campaignId}`,
    };
    remember(alertedTurns, turnKey, now, 7 * 24 * 60 * 60 * 1000);
    const out: TurnAlertResult = { email: false, discord: false };
    if (decision.email) {
      const token = await deps.unsubscribeToken(user);
      const unsubscribeUrl = `${base}/api/email/unsubscribe?u=${user.id}&t=${encodeURIComponent(token)}&k=turns`;
      const mail = composeTurnEmail({ ...msg, unsubscribeUrl });
      out.email = await deps.sendEmail({ to: user.email, ...mail, unsubscribeUrl });
      if (out.email) remember(lastEmailAt, emailKey, now, EMAIL_GAP_MS);
    }
    if (decision.discord) {
      out.discord = await deps.sendDiscord(campaign.discordChannelId, composeDiscordPing(user.discordUserId, msg));
    }
    return out;
  } catch (err) {
    console.warn("[turnAlerts] failed:", (err as Error)?.message ?? err);
    return { email: false, discord: false, reason: "error" };
  }
}

/** Fire-and-forget: wait TURN_ALERT_DELAY_MS, then run the checks and send. */
export function scheduleTurnAlert(deps: TurnAlertDeps, ev: TurnAlertEvent, delayMs = TURN_ALERT_DELAY_MS): void {
  const t = setTimeout(() => { void runTurnAlert(deps, ev); }, delayMs);
  (t as any).unref?.();
}
