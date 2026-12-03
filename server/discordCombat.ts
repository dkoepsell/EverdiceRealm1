// =============================================================================
// discordCombat.ts — the class-combat turn panel, played from Discord.
// =============================================================================
// The web app's CombatTurnPanel posts to /combat-action (server-rolled attack,
// movement on the battle map, resources spent) and then advances the story with
// the signed token it returns. This module gives a Discord player the same
// turn, through the same two routes, over loopback (internalRequest):
//
//   "⚔️ Take your combat turn" (public button, any linked player)
//     → private panel built from THAT player's /combat-action/options
//     → selects for action, target, bonus action, extras (state rides in the
//       components' customIds, so nothing is held in memory between taps)
//     → "Take turn": turn-order check FIRST (combat-action spends potions,
//       Second Wind and spell slots before advance-story checks the turn),
//       then /combat-action, then /advance-story with the class_turn token.
//
// Movement: the server's autoMove steps you into reach or range of the target,
// as the web app's text view does. Picking a specific square is map-only.
// =============================================================================
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type ButtonInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { advanceStoryInternal, internalRequest, internalTurnsEnabled } from "./internalTurn";
import { buildTurnState } from "./lib/turnOrder";

const BONUS_LABEL: Record<string, string> = {
  second_wind: "Second Wind", rage: "Rage", cunning_dash: "Dash (Cunning Action)", cunning_disengage: "Disengage (Cunning Action)",
  cunning_hide: "Hide (Cunning Action)", flurry_of_blows: "Flurry of Blows", patient_defense: "Patient Defense",
  step_of_the_wind: "Step of the Wind", bardic_inspiration: "Bardic Inspiration", offhand_attack: "Off-hand attack",
};

// Actions /combat-action resolves directly (resolveClassTurn's whitelist), plus potion.
const ACTIONS: Array<{ code: string; action: string; label: string; needsTarget: boolean }> = [
  { code: "at", action: "attack", label: "Attack", needsTarget: true },
  { code: "da", action: "dash", label: "Dash", needsTarget: false },
  { code: "di", action: "disengage", label: "Disengage", needsTarget: false },
  { code: "do", action: "dodge", label: "Dodge", needsTarget: false },
  { code: "he", action: "help", label: "Help an ally", needsTarget: true },
  { code: "hi", action: "hide", label: "Hide", needsTarget: false },
  { code: "sh", action: "shove", label: "Shove", needsTarget: true },
];

/** Panel state. Encoded into every component's customId (Discord keeps no state for us). */
interface PanelState {
  campaignId: number;
  a: string;      // action code, or "po" (potion) / "fN" (battlefield feature N)
  t: number;      // target index into the living enemies, -1 = none
  b: number;      // bonus action index into options.bonusActions, -1 = none
  x: number;      // bit 1 reckless, bit 2 action surge
  s: number;      // smite slot level, 0 = none
  c: number;      // cover feature index into coverFeatures, -1 = none
}

const enc = (s: PanelState) => `${s.campaignId}.${s.a}.${s.t}.${s.b}.${s.x}.${s.s}.${s.c}`;
function dec(raw: string): PanelState | null {
  const [cid, a, t, b, x, s, c] = raw.split(".");
  const n = (v: string) => parseInt(v, 10);
  const st = { campaignId: n(cid), a: a || "at", t: n(t), b: n(b), x: n(x), s: n(s), c: n(c ?? "-1") };
  return Object.values(st).some((v) => typeof v === "number" && Number.isNaN(v)) ? null : st;
}

/** The public button that opens the private panel. */
export function combatTurnButtonRow(campaignId: number): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`cbtopen_${campaignId}`)
      .setLabel("⚔️ Take your combat turn")
      .setStyle(ButtonStyle.Danger),
  );
}

export function isCombatInteraction(customId: string): boolean {
  return customId.startsWith("cbtopen_") || customId.startsWith("cbt|");
}

const livingEnemies = (opts: any): any[] =>
  (opts?.enemies ?? []).filter((e: any) => (e.currentHp ?? 1) > 0 && !/defeated|fled|surrender/i.test(String(e.status ?? "")));

const usableFeatures = (opts: any): any[] => (opts?.battlefield ?? []).filter((f: any) => !f.spent && f.kind !== "cover");
const coverFeatures = (opts: any): any[] => (opts?.battlefield ?? []).filter((f: any) => !f.spent && f.kind === "cover");

/** Resolve the tapping Discord user to an Everdice player allowed to act here. */
async function resolvePlayer(interaction: ButtonInteraction | StringSelectMenuInteraction, storage: any, campaignId: number) {
  const user = await storage.getUserByDiscordId(interaction.user.id);
  if (!user) {
    return { error: "❌ Connect your Everdice account first: run `/everdice connect`, then enter the code under **Profile Settings → Connect Discord** in Everdice." };
  }
  const campaign = await storage.getCampaign(campaignId);
  if (!campaign) return { error: "❌ Campaign not found." };
  const participants = await storage.getCampaignParticipants(campaignId);
  if (!participants.some((p: any) => p.userId === user.id && p.characterId)) {
    return { error: "❌ You don't have a character in this campaign." };
  }
  return { user, campaign };
}

async function loadOptions(campaignId: number, userId: number) {
  const r = await internalRequest("GET", `/api/campaigns/${campaignId}/combat-action/options`, userId);
  if (r.status !== 200) return { error: r.body?.message || `Couldn't load your combat options (HTTP ${r.status}).` };
  return { opts: r.body };
}

function renderPanel(st: PanelState, opts: any) {
  const enemies = livingEnemies(opts);
  const features = usableFeatures(opts);
  const potions: any[] = opts?.vitals?.potions ?? [];
  const bonuses: any[] = (opts?.bonusActions ?? []).filter((b: any) => b.usesLeft === null || b.usesLeft > 0);

  const vit = opts?.vitals;
  const lines: string[] = [];
  if (vit) lines.push(`❤️ **${vit.hp}/${vit.maxHp} HP**${potions.length ? ` · 🧪 ${potions.reduce((a, p) => a + (p.quantity ?? 0), 0)} potion(s)` : ""}`);
  if (opts?.weapon?.name) lines.push(`🗡️ ${opts.weapon.name}${opts.attacksPerAction > 1 ? ` · ${opts.attacksPerAction} attacks per action` : ""}`);
  if (opts?.raging) lines.push(`😤 Raging (${opts.raging.roundsLeft} rounds, +${opts.raging.damageBonus} damage)`);
  if (opts?.hidden) lines.push("👤 Hidden: your next attack has advantage");
  if (opts?.sneakAttack?.eligible) lines.push(`🗡️ Sneak Attack ready (${opts.sneakAttack.dice})`);
  if (opts?.cover) lines.push(`🛡️ +${opts.cover} AC from cover`);
  if (enemies.length) {
    lines.push("", "**Enemies**");
    enemies.slice(0, 10).forEach((e) => lines.push(`👹 ${e.name}: ${e.currentHp}/${e.maxHp} HP · AC ${e.ac ?? "?"}${e.zone && e.zone !== "engaged" ? ` · ${e.zone}` : ""}`));
  }
  const embed = new EmbedBuilder().setColor(0xef4444).setTitle("⚔️ Your combat turn").setDescription(lines.join("\n") || "Choose your action.");

  const rows: any[] = [];

  // 1. Action
  const actionMenu = new StringSelectMenuBuilder().setCustomId(`cbt|act|${enc(st)}`).setPlaceholder("Action");
  for (const a of ACTIONS) {
    actionMenu.addOptions(new StringSelectMenuOptionBuilder().setLabel(a.label).setValue(a.code).setDefault(st.a === a.code));
  }
  if (potions.length) {
    potions.slice(0, 5).forEach((p, i) =>
      actionMenu.addOptions(new StringSelectMenuOptionBuilder()
        .setLabel(`Drink ${p.name} (${p.dice}) ×${p.quantity}`.slice(0, 100)).setValue(`po${i}`)
        .setDefault(st.a === `po${i}`)));
  }
  features.slice(0, 5).forEach((f, i) => {
    const o = new StringSelectMenuOptionBuilder()
      .setLabel(`${f.kind === "push_hazard" ? "Shove into" : "Use"}: ${f.name}`.slice(0, 100))
      .setValue(`f${i}`).setDefault(st.a === `f${i}`);
    const detail = String(f.detail ?? "").trim().slice(0, 100);
    if (detail) o.setDescription(detail);
    actionMenu.addOptions(o);
  });
  rows.push(new ActionRowBuilder().addComponents(actionMenu));

  // 2. Target
  if (enemies.length) {
    const tMenu = new StringSelectMenuBuilder().setCustomId(`cbt|tgt|${enc(st)}`).setPlaceholder("Target");
    enemies.slice(0, 25).forEach((e, i) =>
      tMenu.addOptions(new StringSelectMenuOptionBuilder().setLabel(`${e.name} (${e.currentHp}/${e.maxHp} HP)`.slice(0, 100)).setValue(String(i)).setDefault(st.t === i || (st.t < 0 && i === 0))));
    rows.push(new ActionRowBuilder().addComponents(tMenu));
  }

  // 3. Bonus action
  if (bonuses.length) {
    const bMenu = new StringSelectMenuBuilder().setCustomId(`cbt|bon|${enc(st)}`).setPlaceholder("Bonus action (optional)");
    bMenu.addOptions(new StringSelectMenuOptionBuilder().setLabel("No bonus action").setValue("-1").setDefault(st.b < 0));
    bonuses.slice(0, 24).forEach((b) => {
      const idx = (opts.bonusActions as any[]).indexOf(b);
      bMenu.addOptions(new StringSelectMenuOptionBuilder()
        .setLabel(`${BONUS_LABEL[b.id] ?? b.id}${b.usesLeft != null ? ` (${b.usesLeft} left)` : ""}`.slice(0, 100))
        .setValue(String(idx)).setDefault(st.b === idx));
    });
    rows.push(new ActionRowBuilder().addComponents(bMenu));
  }

  // 4. Extras: Reckless, Action Surge, Divine Smite
  const extras: StringSelectMenuOptionBuilder[] = [];
  if (opts?.recklessAttack) extras.push(new StringSelectMenuOptionBuilder().setLabel("Reckless Attack").setValue("r").setDefault(!!(st.x & 1)));
  if (opts?.actionSurge) extras.push(new StringSelectMenuOptionBuilder().setLabel(`Action Surge (${opts.actionSurge} left)`).setValue("s").setDefault(!!(st.x & 2)));
  for (const lvl of (opts?.smiteSlots ?? []) as number[]) {
    extras.push(new StringSelectMenuOptionBuilder().setLabel(`Divine Smite (level ${lvl} slot)`).setValue(`m${lvl}`).setDefault(st.s === lvl));
  }
  coverFeatures(opts).slice(0, 5).forEach((f, i) =>
    extras.push(new StringSelectMenuOptionBuilder().setLabel(`Fight from behind the ${String(f.name).toLowerCase()} (+${f.cover ?? 2} AC)`.slice(0, 100)).setValue(`c${i}`).setDefault(st.c === i)));
  if (extras.length) {
    rows.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(`cbt|ext|${enc(st)}`).setPlaceholder("Extras (optional)")
        .setMinValues(0).setMaxValues(extras.length).addOptions(extras)));
  }

  // 5. Go
  rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`cbt|go|${enc(st)}`).setLabel("✅ Take turn").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`cbt|ref|${enc(st)}`).setLabel("↻ Refresh").setStyle(ButtonStyle.Secondary),
  ));
  return { embeds: [embed], components: rows.slice(0, 5) };
}

/** Build the /combat-action body and the action text the web panel would send. */
function buildAction(st: PanelState, opts: any) {
  const enemies = livingEnemies(opts);
  const tgt = enemies[st.t < 0 ? 0 : st.t] ?? enemies[0];
  const bonusId: string | null = st.b >= 0 ? opts.bonusActions?.[st.b]?.id ?? null : null;
  const base = { reckless: !!(st.x & 1), actionSurge: !!(st.x & 2), smiteSlot: st.s > 0 ? st.s : null };

  if (st.a.startsWith("po")) {
    const potions: any[] = opts?.vitals?.potions ?? [];
    const pot = potions[Math.max(0, parseInt(st.a.slice(2), 10) || 0)] ?? potions[0];
    return {
      body: { action: "potion", item: pot?.item, bonus: bonusId === "second_wind" ? "second_wind" : null },
      text: `Drink a ${pot?.name ?? "healing potion"}${bonusId === "second_wind" ? " (and Second Wind)" : ""}`,
    };
  }
  if (st.a.startsWith("f")) {
    const f = usableFeatures(opts)[parseInt(st.a.slice(1), 10) || 0];
    return {
      body: { action: "attack", featureId: f?.id, targetName: tgt?.name, bonus: null },
      text: f?.kind === "push_hazard"
        ? `Shove ${tgt?.name ?? "the enemy"} into the ${String(f?.name ?? "hazard").toLowerCase()}`
        : `Use the ${String(f?.name ?? "feature").toLowerCase()} against ${tgt?.name ?? "the enemy"}`,
    };
  }
  const a = ACTIONS.find((x) => x.code === st.a) ?? ACTIONS[0];
  const bonusLabel = bonusId ? BONUS_LABEL[bonusId] ?? bonusId : "";
  // Cover rides along with a normal action (web panel: coverFeature → featureId).
  const cover = st.c >= 0 ? coverFeatures(opts)[st.c] : undefined;
  const fromCover = cover ? ` from behind the ${String(cover.name).toLowerCase()}` : "";
  return {
    // The web panel always sends the selected target; the resolver ignores it where it doesn't apply.
    body: { action: a.action, targetName: tgt?.name, bonus: bonusId, ...base, ...(cover ? { featureId: cover.id } : {}) },
    text: a.action === "attack"
      ? `Attack ${tgt?.name ?? "the enemy"} with ${opts?.weapon?.name ?? "my weapon"}${bonusLabel ? ` (${bonusLabel})` : ""}${fromCover}`
      : `${a.label}${a.needsTarget && tgt ? ` (${tgt.name})` : ""}${bonusLabel ? ` and ${bonusLabel}` : ""}${fromCover}`,
  };
}

export async function handleCombatInteraction(
  interaction: ButtonInteraction | StringSelectMenuInteraction,
  storage: any,
  sendToChannel: (channelId: string, msg: string | EmbedBuilder) => Promise<boolean>,
): Promise<void> {
  if (!internalTurnsEnabled()) {
    await interaction.reply({ content: "❌ Discord play isn't enabled on this server yet.", ephemeral: true });
    return;
  }

  // Open the private panel from the public button.
  if (interaction.customId.startsWith("cbtopen_")) {
    const campaignId = parseInt(interaction.customId.slice("cbtopen_".length), 10);
    const who = await resolvePlayer(interaction, storage, campaignId);
    if ("error" in who) { await interaction.reply({ content: who.error, ephemeral: true }); return; }
    await interaction.deferReply({ ephemeral: true });
    const o = await loadOptions(campaignId, who.user.id);
    if ("error" in o) { await interaction.editReply({ content: `❌ ${o.error}` }); return; }
    const st: PanelState = { campaignId, a: "at", t: -1, b: -1, x: 0, s: 0, c: -1 };
    await interaction.editReply(renderPanel(st, o.opts) as any);
    return;
  }

  // cbt|<op>|<state>
  const [, op, raw] = interaction.customId.split("|");
  const st = raw ? dec(raw) : null;
  if (!st) { await interaction.reply({ content: "❌ That panel is out of date. Tap **Take your combat turn** again.", ephemeral: true }); return; }

  const who = await resolvePlayer(interaction, storage, st.campaignId);
  if ("error" in who) { await interaction.reply({ content: who.error, ephemeral: true }); return; }

  if (interaction.isStringSelectMenu()) {
    const v = interaction.values;
    if (op === "act") {
      st.a = v[0] ?? "at";
    } else if (op === "tgt") st.t = parseInt(v[0] ?? "0", 10) || 0;
    else if (op === "bon") st.b = parseInt(v[0] ?? "-1", 10);
    else if (op === "ext") {
      st.x = (v.includes("r") ? 1 : 0) | (v.includes("s") ? 2 : 0);
      const smites = v.filter((x) => x.startsWith("m")).map((x) => parseInt(x.slice(1), 10));
      st.s = smites.length ? Math.max(...smites) : 0; // one smite per hit; keep the highest picked
      const cover = v.find((x) => x.startsWith("c"));
      st.c = cover ? parseInt(cover.slice(1), 10) : -1;
    }
    await interaction.deferUpdate();
    const o = await loadOptions(st.campaignId, who.user.id);
    if ("error" in o) { await interaction.editReply({ content: `❌ ${o.error}`, embeds: [], components: [] }); return; }
    await interaction.editReply(renderPanel(st, o.opts) as any);
    return;
  }

  if (op === "ref") {
    await interaction.deferUpdate();
    const o = await loadOptions(st.campaignId, who.user.id);
    if ("error" in o) { await interaction.editReply({ content: `❌ ${o.error}`, embeds: [], components: [] }); return; }
    await interaction.editReply(renderPanel(st, o.opts) as any);
    return;
  }

  if (op !== "go") return;
  await interaction.deferUpdate();

  // Turn order BEFORE /combat-action: it spends potions, Second Wind and slots
  // up front, and advance-story would only refuse the turn afterwards.
  const roster = await storage.getTurnRoster(st.campaignId);
  const turn = buildTurnState(who.campaign, roster, who.user.id);
  if (!turn.canAct) {
    const holder = turn.currentTurnUserId ? await storage.getUser(turn.currentTurnUserId) : null;
    await interaction.editReply({
      content: `⏳ It's ${holder?.displayName || holder?.username || "another player"}'s turn right now. Nothing was spent; try again when it's yours.`,
      embeds: [], components: [],
    });
    return;
  }

  const o = await loadOptions(st.campaignId, who.user.id);
  if ("error" in o) { await interaction.editReply({ content: `❌ ${o.error}`, embeds: [], components: [] }); return; }
  const participants = await storage.getCampaignParticipants(st.campaignId);
  const seat = participants.find((p: any) => p.userId === who.user.id && p.characterId);
  const character = seat ? await storage.getCharacter(seat.characterId) : null;
  const { body, text } = buildAction(st, o.opts);

  const r = await internalRequest("POST", `/api/campaigns/${st.campaignId}/combat-action`, who.user.id, body);
  if (r.status !== 200 || !r.body?.token) {
    const extra = Array.isArray(r.body?.breakdown) ? `\n${r.body.breakdown.join("\n")}` : "";
    await interaction.editReply({ content: `❌ ${r.body?.message || `That action couldn't be resolved (HTTP ${r.status}).`}${extra}`, embeds: [], components: [] });
    return;
  }

  // Show the dice in the channel, the way the web panel shows the breakdown.
  const res = r.body;
  const channelId = who.campaign.discordChannelId;
  if (channelId) {
    const roll = new EmbedBuilder()
      .setColor(res.hit ? 0x22c55e : 0x64748b)
      .setTitle(`🎲 ${character?.name ?? interaction.user.displayName}: ${text}`.slice(0, 256))
      .setDescription([res.summary, ...(Array.isArray(res.breakdown) ? res.breakdown : [])].filter(Boolean).join("\n").slice(0, 4000) || "Resolved.");
    sendToChannel(channelId, roll).catch(() => {});
  }
  await interaction.editReply({ content: `✅ ${res.summary ?? "Resolved."}\n*The story continues in the channel in a moment.*`, embeds: [], components: [] });

  // Narrate it: same rollResult shape as CampaignPanel.submitClassTurn.
  const rollResult = { type: "class_turn", token: res.token, summary: res.summary, targetName: res.targetName, hit: res.hit };
  try {
    const adv = await advanceStoryInternal({ campaignId: st.campaignId, userId: who.user.id, choice: text, rollResult });
    if (adv.status < 200 || adv.status >= 400) {
      console.warn(`[DiscordCombat] Campaign ${st.campaignId}: advance-story ${adv.status}: ${adv.body?.message ?? ""}`);
      if (channelId) {
        sendToChannel(channelId, `⚠️ The dice are rolled, but the story couldn't continue (${adv.body?.message || `HTTP ${adv.status}`}). Open the campaign in Everdice to carry on.`).catch(() => {});
      }
    }
  } catch (err: any) {
    console.error(`[DiscordCombat] advance-story failed for campaign ${st.campaignId}:`, err?.message ?? err);
  }
}
