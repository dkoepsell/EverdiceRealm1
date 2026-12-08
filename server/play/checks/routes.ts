/**
 * Server-resolved ability checks (engagement spec Phase 2).
 *
 *   GET  /api/campaigns/:campaignId/roll-check/preview?skill=persuasion&action=...
 *        → the math the Roll dialog shows before rolling (modifier breakdown,
 *          Inspiration available, a companion who can Help, any advantage or
 *          disadvantage that already applies). The DC stays hidden, as at a real table.
 *   POST /api/campaigns/:campaignId/roll-check
 *        body: { skill, action, useInspiration?, useHelp?, useSkill?, roller? }
 *        useSkill: a related skill to roll instead (Intimidation for Persuasion...),
 *        only from the same family as the check the DM asked for.
 *        roller: a companion's name, to let the best-suited companion roll.
 *        → rolls on the server and returns the result + a signed token the
 *          turn routes accept in place of a client-side roll.
 *
 * The DC comes from the menu choice the DM offered (looked up server-side by
 * the action text), never from the client; typed actions use the DC that
 * /assess-action proposed, clamped to the 5–30 bands.
 */
import type { Express, Request, Response } from "express";
import { storage } from "../../storage";
import type { Character } from "@shared/schema";
import {
  type CheckCharacter, type CheckModifier, checkModifier, combineRollMode, relatedSkills, describeCheck, dcLabel, normalizeSkill, resolveCheck, saveModifier, savingThrowAbility, validateDc,
} from "@shared/rules/checks";
import { signRollToken } from "./rollToken";
import { itemAdvantages } from "@shared/rules/magicItems";
import { recordRulesFired } from "../rules/rulesSeen";
import { companionCheckCharacter } from "../companions/companions";
import { loadCompanions } from "../companions/load";
import { resolveFlags } from "@shared/engagementFlags";

function parseStoryState(raw: unknown): any {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw && typeof raw === "object" ? raw : {};
}

const normText = (v: unknown) => (typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() : "");

interface CheckContext {
  campaignId: number;
  userId: number;
  character: Character;
  session: Awaited<ReturnType<typeof storage.getCurrentSession>>;
  storyState: any;
  choice: any | null;
  modifier: CheckModifier;
  dc: number;
  helper: string | null;
  flags: ReturnType<typeof resolveFlags>;
  /** A companion rolling their own skill (companions spec), or null for the player character. */
  actor: string | null;
  /** Other ways to make this roll: a related skill of yours, or a companion's (best first). */
  options: RollOption[];
}

export interface RollOption { kind: "skill" | "companion"; skill: string; name: string; label: string; total: number; current?: boolean }



async function loadContext(req: Request, res: Response, skillRaw: unknown, action: unknown, dcHint: unknown): Promise<CheckContext | null> {
  if (!req.isAuthenticated?.() || !req.user) {
    res.status(401).json({ message: "Not authenticated" });
    return null;
  }
  const userId = (req.user as any).id as number;
  const campaignId = Number(req.params.campaignId);
  const campaign = await storage.getCampaign(campaignId);
  if (!campaign) {
    res.status(404).json({ message: "Campaign not found" });
    return null;
  }
  const participants = await storage.getCampaignParticipants(campaignId);
  const mine = participants.filter((p: any) => p.userId === userId && p.characterId);
  const wanted = Number((req.body as any)?.characterId ?? req.query.characterId);
  const seat = mine.find((p: any) => p.characterId === wanted) ?? mine[0];
  if (!seat) {
    res.status(403).json({ message: "You don't have a character in this campaign." });
    return null;
  }
  const character = await storage.getCharacter(seat.characterId!);
  if (!character) {
    res.status(404).json({ message: "Character not found" });
    return null;
  }
  const session = await storage.getCurrentSession(campaignId);
  const storyState = parseStoryState(session?.storyState);
  const choices: any[] = Array.isArray(session?.choices) ? (session!.choices as any[]) : [];
  const want = normText(action);
  const choice = want ? choices.find((c) => [c?.text, c?.action].some((t) => normText(t) === want)) ?? null : null;
  const skill = normalizeSkill(choice?.skillType ?? skillRaw) ?? normalizeSkill(choice?.rollPurpose) ?? "strength";
  // A saving throw (hazards and traps, danger spec Phase 6) uses class save proficiency, not skills.
  const saveAbility = savingThrowAbility(choice?.skillType ?? skillRaw) ?? savingThrowAbility(choice?.rollPurpose);
  const flags = resolveFlags(campaign);
  // Companions spec: a choice whose "actor" is a companion rolls with that companion's own modifier.
  let actor: string | null = null;
  let roller: CheckCharacter = character;
  const actorWanted = typeof choice?.actor === "string" ? normText(choice.actor) : "";
  if (flags.companionsAlive && actorWanted) {
    const companions = await loadCompanions(campaignId);
    const c = companions.find((x) => normText(x.name) === actorWanted || normText(x.name).split(" ")[0] === actorWanted.split(" ")[0]);
    if (c && c.hp > 0) {
      actor = c.name;
      roller = companionCheckCharacter(c);
    }
  }
  // The player may pick a related skill, or hand the roll to a companion (never for a saving throw).
  const body = (req.body ?? {}) as any;
  const useSkill = !saveAbility ? normalizeSkill(body.useSkill ?? req.query.useSkill) : null;
  const rollSkill = useSkill && relatedSkills(skill).includes(useSkill) ? useSkill : skill;
  const rollerWanted = !saveAbility ? normText(body.roller ?? req.query.roller) : "";
  const companions = !saveAbility ? await loadCompanions(campaignId).catch(() => []) : [];
  if (rollerWanted && rollerWanted !== normText(character.name)) {
    const c = companions.find((x) => normText(x.name) === rollerWanted);
    if (c && c.hp > 0) { actor = c.name; roller = companionCheckCharacter(c); }
  }
  const base = saveAbility ? saveModifier(roller, saveAbility) : checkModifier(roller, rollSkill);
  const modifier = actor ? { ...base, label: `${actor}'s ${base.label}` } : base;
  const dc = validateDc(choice?.rollDC ?? dcHint);

  const options: RollOption[] = [];
  if (!saveAbility) {
    for (const sk of [skill, ...relatedSkills(skill)]) {
      const m = checkModifier(character, sk);
      options.push({ kind: "skill", skill: sk, name: character.name, label: m.label, total: m.total, current: !actor && sk === rollSkill });
    }
    for (const c of companions) {
      if (c.hp <= 0) continue;
      const m = checkModifier(companionCheckCharacter(c), skill);
      options.push({ kind: "companion", skill, name: c.name, label: `${c.name}'s ${m.label}`, total: m.total, current: actor === c.name });
    }
    options.sort((a, b) => b.total - a.total);
  }

  let helper: string | null = null;
  if (!storyState?.director?.helpUsed) {
    const npcs = await storage.getCampaignNpcs(campaignId);
    for (const cn of npcs) {
      if ((cn.role === "companion" || cn.role === "ally") && (cn.status ?? "conscious") === "conscious") {
        const npc = await storage.getNpc(cn.npcId);
        if (npc?.name && npc.name !== actor) {
          helper = npc.name;
          break;
        }
      }
    }
  }
  // When a companion rolls, the player character can take the Help action for them.
  if (actor) helper = character.name;
  return { campaignId, userId, character, session, storyState, choice, modifier, dc, helper, flags, actor, options };
}

/** Advantage/disadvantage sources that already apply, with reasons (5e: they never stack). */
function standingModifiers(ctx: CheckContext) {
  const adv: string[] = [];
  const dis: string[] = [];
  if (typeof ctx.choice?.advantage === "string" && ctx.choice.advantage) adv.push(ctx.choice.advantage);
  if (typeof ctx.choice?.disadvantage === "string" && ctx.choice.disadvantage) dis.push(ctx.choice.disadvantage);
  // Exhaustion is the player character's: it doesn't follow the roll to a companion.
  const exhaustion = ctx.actor ? 0 : (ctx.character as any).exhaustionLevel ?? 0;
  if (ctx.modifier.skill.endsWith("_save")) {
    // SRD: exhaustion reaches saving throws only at level 3.
    if (exhaustion >= 3) dis.push(`Exhaustion (level ${exhaustion}) gives disadvantage on saving throws`);
  } else if (exhaustion >= 1) dis.push(`Exhaustion (level ${exhaustion}) gives disadvantage on ability checks. Each long rest removes one level`);
  // Magic items that grant advantage (Cloak of Elvenkind on Stealth, Eyes of the Eagle on Perception...).
  const owned = Array.isArray(ctx.character.equipment) ? (ctx.character.equipment as string[]) : [];
  for (const item of itemAdvantages(owned, ctx.modifier.skill)) adv.push(item);
  return { adv, dis };
}

export function registerCheckRoutes(app: Express) {
  app.get("/api/campaigns/:campaignId/roll-check/preview", async (req, res) => {
    try {
      const ctx = await loadContext(req, res, req.query.skill, req.query.action, req.query.dc);
      if (!ctx) return;
      const { adv, dis } = standingModifiers(ctx);
      const personality = (ctx.character.personality ?? {}) as Record<string, string>;
      res.json({
        label: ctx.modifier.label,
        modifier: ctx.modifier,
        dcHidden: true,
        // Inspiration is the player character's own; a companion's roll can't spend it.
        inspiration: ctx.flags.inspiration && !!ctx.character.inspiration && !ctx.actor,
        actor: ctx.actor,
        inspirationSource: personality.bond || personality.ideal || null,
        helper: ctx.flags.inspiration ? ctx.helper : null,
        advantageReasons: adv,
        disadvantageReasons: dis,
        options: ctx.options,
      });
    } catch (err) {
      console.error("[roll-check] preview failed:", err);
      res.status(500).json({ message: "Failed to prepare the roll" });
    }
  });

  app.post("/api/campaigns/:campaignId/roll-check", async (req, res) => {
    try {
      const body = req.body ?? {};
      const ctx = await loadContext(req, res, body.skill, body.action, body.dc);
      if (!ctx) return;
      const { adv, dis } = standingModifiers(ctx);
      const isSave = ctx.modifier.skill.endsWith("_save");
      const fired: { id: string; detail?: string }[] = [{ id: isSave ? "saving_throw" : "ability_check" }];
      let spentInspiration = false;
      let helped = false;
      if (ctx.flags.inspiration && body.useInspiration && ctx.character.inspiration && !ctx.actor) {
        adv.push("Inspiration");
        spentInspiration = true;
        fired.push({ id: "inspiration" });
      }
      if (ctx.flags.inspiration && body.useHelp && ctx.helper) {
        adv.push(`${ctx.helper} takes the Help action`);
        helped = true;
        fired.push({ id: "help" });
      }
      const mode = combineRollMode(adv.length, dis.length);
      if (adv.length || dis.length) fired.push({ id: "advantage" });
      if (ctx.modifier.expertise) fired.push({ id: "expertise" });
      else if (ctx.modifier.proficient) fired.push({ id: "proficiency" });
      if (dis.some((d) => d.startsWith("Exhaustion"))) fired.push({ id: "exhaustion" });

      const result = resolveCheck(ctx.modifier, ctx.dc, mode);
      if (spentInspiration) await storage.updateCharacter(ctx.character.id, { inspiration: false } as Partial<Character>);
      if (helped && ctx.session) {
        const director = { ...(ctx.storyState?.director ?? {}), helpUsed: true };
        await storage.updateSessionStoryState(ctx.campaignId, ctx.session.sessionNumber, { ...ctx.storyState, director });
      }
      const action = typeof body.action === "string" ? body.action.slice(0, 500) : "";
      const token = signRollToken({
        campaignId: ctx.campaignId,
        userId: ctx.userId,
        characterId: ctx.character.id,
        skill: ctx.modifier.skill,
        label: ctx.modifier.label,
        dice: result.dice,
        kept: result.kept,
        mode: result.mode,
        modifier: ctx.modifier.total,
        total: result.total,
        dc: result.dc,
        success: result.success,
        action,
        reasons: result.mode === "advantage" ? adv : result.mode === "disadvantage" ? dis : [],
        issuedAt: Date.now(),
      });
      const rules = ctx.flags.rulesUnderneath ? await recordRulesFired(ctx.userId, fired) : [];
      res.json({
        ...result,
        dcLabel: dcLabel(result.dc),
        description: describeCheck(result),
        advantageReasons: adv,
        disadvantageReasons: dis,
        spentInspiration,
        helpedBy: helped ? ctx.helper : null,
        actor: ctx.actor,
        token,
        rulesFired: rules,
      });
    } catch (err) {
      console.error("[roll-check] failed:", err);
      res.status(500).json({ message: "Failed to roll" });
    }
  });
}
