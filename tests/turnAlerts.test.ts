/**
 * "It's your turn" alerts (server/lib/turnAlerts.ts).
 *
 * Run with: npx tsx tests/turnAlerts.test.ts
 */
import {
  EMAIL_GAP_MS, PRESENCE_WINDOW_MS, composeDiscordPing, composeTurnEmail, decideAlert, markViewing, recentlyViewing,
  resetTurnAlertMemory, resolvePrefs, runTurnAlert, snippet, type TurnAlertDeps,
} from "../server/lib/turnAlerts";
import { mergeOnboardingState } from "../shared/onboarding";
import { resolveFlags, allFlagsOn } from "../shared/engagementFlags";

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

console.log("flag and preferences");
check("off by default", resolveFlags(null).turnAlerts, false);
check("not forced on for one-shots", allFlagsOn().turnAlerts, false);
check("both channels default on", resolvePrefs(undefined), { email: true, discord: true });
check("a player can turn email off", resolvePrefs({ email: false }), { email: false, discord: true });
check("prefs merge", mergeOnboardingState({ turnAlerts: { email: false } }, { turnAlerts: { discord: false } }).turnAlerts, { email: false, discord: false });

console.log("the decision");
const base = {
  flagOn: true, stillTheirTurn: true, viewing: false, alreadyAlerted: false, prefs: { email: true, discord: true },
  hasEmail: true, emailConfigured: true, emailedRecently: false, campaignOnDiscord: true, discordLinked: true,
};
check("everything lined up: both", decideAlert(base), { email: true, discord: true });
check("flag off: nothing", [decideAlert({ ...base, flagOn: false }).email, decideAlert({ ...base, flagOn: false }).discord], [false, false]);
check("they took it already: nothing", decideAlert({ ...base, stillTheirTurn: false }).email, false);
check("they're looking at the game: nothing", decideAlert({ ...base, viewing: true }).discord, false);
check("already alerted for this turn", decideAlert({ ...base, alreadyAlerted: true }).email, false);
check("no SMTP: Discord only", decideAlert({ ...base, emailConfigured: false }), { email: false, discord: true });
check("emailed a minute ago: Discord only", decideAlert({ ...base, emailedRecently: true }), { email: false, discord: true });
check("not on Discord: email only", decideAlert({ ...base, campaignOnDiscord: false }), { email: true, discord: false });
check("Discord not linked: email only", decideAlert({ ...base, discordLinked: false }), { email: true, discord: false });
check("opted out of both", decideAlert({ ...base, prefs: { email: false, discord: false } }), { email: false, discord: false });

console.log("presence");
resetTurnAlertMemory();
markViewing(1, 2, 1000);
ok("polled just now: viewing", recentlyViewing(1, 2, 1000 + 10_000));
ok("long gone: not viewing", !recentlyViewing(1, 2, 1000 + PRESENCE_WINDOW_MS + 1));
ok("another campaign: not viewing", !recentlyViewing(9, 2, 1000));

console.log("messages");
const m = { playerName: "Justin", campaignTitle: "The Sunken Crypt", actorName: "Brannoc", actionText: "I kick the door open and charge the skeletons", playUrl: "https://x/campaigns?open=1", unsubscribeUrl: "https://x/u" };
const mail = composeTurnEmail(m);
check("subject", mail.subject, "Your turn in The Sunken Crypt");
ok("says what happened", mail.text.includes('Brannoc just acted: "I kick the door open'));
ok("links to the game", mail.html.includes("https://x/campaigns?open=1"));
ok("has a stop link", mail.text.includes("Stop turn emails: https://x/u"));
ok("escapes HTML", !composeTurnEmail({ ...m, actionText: "<script>x</script>" }).html.includes("<script>"));
check("long actions are trimmed", snippet("a".repeat(300))!.length, 220);
const ping = composeDiscordPing("123", m);
ok("mentions the player", ping.startsWith("<@123>, it's your turn in **The Sunken Crypt**."));
ok("can't ping everyone", !composeDiscordPing("1", { ...m, actionText: "hi @everyone" }).includes("@everyone"));

console.log("running it");
async function scenario(over: Partial<{ campaign: any; user: any; turn: any; socket: boolean; emailOk: boolean }> = {}) {
  const sent: { email: any[]; discord: any[] } = { email: [], discord: [] };
  let now = 1_000_000;
  const deps: TurnAlertDeps = {
    getCampaign: async () => over.campaign ?? { id: 1, title: "The Sunken Crypt", isTurnBased: true, engagementFlags: { turnAlerts: true }, isDiscordDeployed: true, discordChannelId: "chan" },
    getUser: async () => over.user ?? { id: 7, username: "feando", displayName: "Justin", email: "j@example.com", discordUserId: "555", onboardingState: {} },
    getCurrentTurn: async () => over.turn ?? { userId: 7, startedAt: "T1" },
    actorName: async () => "Brannoc",
    flagOn: (c) => resolveFlags(c).turnAlerts,
    onCampaignSocket: () => over.socket ?? false,
    emailConfigured: () => true,
    sendEmail: async (msg) => { sent.email.push(msg); return over.emailOk ?? true; },
    sendDiscord: async (ch, content) => { sent.discord.push({ ch, content }); return true; },
    unsubscribeToken: async () => "tok",
    baseUrl: () => "https://realmofeverdice.com",
    now: () => now,
  };
  return { deps, sent, advance: (ms: number) => { now += ms; } };
}
(async () => {
  resetTurnAlertMemory();
  {
    const { deps, sent } = await scenario();
    const r = await runTurnAlert(deps, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T1", actionText: "I charge" });
    check("sends both", r, { email: true, discord: true });
    ok("email to the player with a turns-only stop link", sent.email[0]?.to === "j@example.com" && /k=turns/.test(sent.email[0]?.unsubscribeUrl));
    ok("Discord ping in the campaign channel", sent.discord[0]?.ch === "chan" && sent.discord[0]?.content.startsWith("<@555>"));
    const again = await runTurnAlert(deps, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T1" });
    check("same turn twice: nothing", [again.email, again.discord], [false, false]);
    const next = await runTurnAlert(deps, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T1" });
    check("still nothing", next.email, false);
  }
  resetTurnAlertMemory();
  {
    const { deps, sent, advance } = await scenario({ turn: { userId: 7, startedAt: "T2" } });
    await runTurnAlert(deps, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T2" });
    advance(60_000);
    const { deps: d2 } = await scenario({ turn: { userId: 7, startedAt: "T3" } });
    d2.now = deps.now;
    d2.sendEmail = deps.sendEmail; d2.sendDiscord = deps.sendDiscord;
    const r = await runTurnAlert(d2, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T3" });
    check("a fast table: one email per half hour, Discord each turn", [r.email, r.discord, sent.email.length], [false, true, 1]);
    advance(EMAIL_GAP_MS);
    const { deps: d3 } = await scenario({ turn: { userId: 7, startedAt: "T4" } });
    d3.now = deps.now;
    check("after the gap, email again", (await runTurnAlert(d3, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T4" })).email, true);
  }
  resetTurnAlertMemory();
  {
    const { deps } = await scenario({ turn: { userId: 9, startedAt: "T5" } });
    check("someone else already has it: nothing", (await runTurnAlert(deps, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T1" })).reason, "the turn has already moved on");
    const { deps: d2 } = await scenario({ socket: true });
    check("they have the game open: nothing", (await runTurnAlert(d2, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T1" })).reason, "they're looking at the game");
    const { deps: d3 } = await scenario({ campaign: { id: 1, title: "x", isTurnBased: true, engagementFlags: {} } });
    check("flag off: nothing", (await runTurnAlert(d3, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T1" })).reason, "turn alerts are off for this campaign");
    const { deps: d4 } = await scenario({ user: { id: 7, username: "feando", email: "j@x", onboardingState: { turnAlerts: { email: false } } } });
    check("email off, no Discord link: nothing", (await runTurnAlert(d4, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T1" })), { email: false, discord: false });
    const { deps: d5 } = await scenario();
    d5.getCampaign = async () => { throw new Error("db down"); };
    check("a failure never throws", (await runTurnAlert(d5, { campaignId: 1, toUserId: 7, fromUserId: 3, startedAt: "T1" })).reason, "error");
  }
  console.log(`\n${checks - failures}/${checks} checks passed`);
  if (failures) process.exit(1);
})();
