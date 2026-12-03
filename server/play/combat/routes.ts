/**
 * Managed combat with the 5e action economy (engagement spec Phase 4.3).
 *
 *   GET  /api/campaigns/:campaignId/combat-action/options
 *        → what this character can do: attacks per action, bonus actions with
 *          uses left, Action Surge, Divine Smite slots, Reckless Attack,
 *          whether Sneak Attack currently applies.
 *   POST /api/campaigns/:campaignId/combat-action
 *        body: { action, bonus?, targetName?, reckless?, smiteSlot?, actionSurge? }
 *        → resolves the turn on the server, spends resources, and returns a
 *          signed token the turn routes apply (damage once, via the normal path).
 */
import type { Express, Request, Response } from "express";
import { storage } from "../../storage";
import type { Character } from "@shared/schema";
import { resolveFlags } from "@shared/engagementFlags";
import { parseFeatureState } from "@shared/rules/leveling";
import {
  attacksPerAction, availableBonusActions, rageDamageBonus, secondWindHeal, sneakAttackDice, sneakAttackEligibility, weaponProfile,
} from "@shared/rules/classActions";
import { type ClassCombatState, resolveClassTurn } from "./classTurn";
import { signPayload, type ClassTurnPayload } from "../checks/rollToken";
import { recordRulesFired } from "../rules/rulesSeen";
import { type BattlefieldFeature, useFeature } from "@shared/rules/battlefield";
import { checkModifier } from "@shared/rules/checks";
import { statBlockFor } from "./monsterRound";
import { potionsOnHand, healingOptions, woundState, HEALING_SPELLS, SHOP_PRICE } from "@shared/rules/healing";
import { drinkPotion } from "../storyHealing";
import {
  type Cell, type TacticalGrid, applyMove, approach, attackGeometry, cloneGrid, describeMove, isRangedAttackName, planMove,
  tokenById, weaponRange, weaponReach,
} from "@shared/rules/grid";
import { foeTokenId, opportunityStrike, partyTokenId, writeZones } from "../tactical/campaign";
import { campaignGrid } from "../tactical/load";
import { internalTurnAuth } from "../../internalTurn";

const cellOf = (v: unknown): Cell | null => {
  const o = v as any;
  return o && Number.isInteger(o.x) && Number.isInteger(o.y) ? { x: o.x, y: o.y } : null;
};

const parseState = (raw: unknown): any => {
  if (typeof raw === "string") { try { return JSON.parse(raw); } catch { return {}; } }
  return raw && typeof raw === "object" ? raw : {};
};

async function load(req: Request, res: Response) {
  if (!req.isAuthenticated?.() || !req.user) { res.status(401).json({ message: "Not authenticated" }); return null; }
  const userId = (req.user as any).id as number;
  const campaignId = Number(req.params.campaignId);
  const campaign = await storage.getCampaign(campaignId);
  if (!campaign) { res.status(404).json({ message: "Campaign not found" }); return null; }
  const flags = resolveFlags(campaign);
  if (!flags.classCombat) { res.status(409).json({ message: "Class combat isn't enabled for this campaign." }); return null; }
  const participants = await storage.getCampaignParticipants(campaignId);
  const mine = participants.filter((p: any) => p.userId === userId && p.characterId);
  const wanted = Number((req.body as any)?.characterId ?? req.query.characterId);
  const seat = mine.find((p: any) => p.characterId === wanted) ?? mine[0];
  if (!seat) { res.status(403).json({ message: "You don't have a character in this campaign." }); return null; }
  const character = await storage.getCharacter(seat.characterId!);
  if (!character) { res.status(404).json({ message: "Character not found" }); return null; }
  const session = await storage.getCurrentSession(campaignId);
  const storyState = parseState(session?.storyState);
  if (!storyState.inCombat) { res.status(409).json({ message: "You're not in a fight right now." }); return null; }
  const enemies = (Array.isArray(storyState.combatants) ? storyState.combatants : []).filter((e: any) => e?.type === "enemy" || e?.type === "boss");
  const npcs = await storage.getCampaignNpcs(campaignId);
  const allyEngaged =
    npcs.some((n) => (n.role === "companion" || n.role === "ally") && (n.status ?? "conscious") === "conscious") ||
    participants.some((p: any) => p.characterId && p.characterId !== character.id);
  const slots = await storage.getCharacterSpellSlots(character.id);
  return { userId, campaignId, character, session, storyState, enemies, allyEngaged, slots, flags };
}

const slotFree = (slots: any, level: number) => !!slots && (slots[`slotsLevel${level}Max`] ?? 0) > (slots[`slotsLevel${level}Used`] ?? 0);

export function registerCombatRoutes(app: Express) {
  app.get("/api/campaigns/:campaignId/combat-action/options", internalTurnAuth, async (req, res) => {
    try {
      const ctx = await load(req, res);
      if (!ctx) return;
      const c = ctx.character;
      const features = parseFeatureState(c.features);
      const ids = features.map((f) => f.id);
      const weapon = weaponProfile(c.equippedWeapon);
      const combat: ClassCombatState = ctx.storyState.classCombat ?? {};
      const sneak = sneakAttackEligibility({ className: c.class, weapon, advantage: !!combat.hidden, disadvantage: false, allyAdjacent: ctx.allyEngaged, usedThisTurn: false });
      // Tactical mode: the battle map, built the first time anyone asks during a fight.
      let tactical: { grid: TacticalGrid; me: string; reachFt: number; range: { normalFt: number; longFt: number } | null } | null = null;
      if (ctx.flags.tacticalGrid) {
        const grid = await campaignGrid(ctx.campaignId, ctx.storyState);
        if (grid) {
          writeZones(grid, ctx.storyState.combatants, partyTokenId(c.id));
          if (ctx.session && JSON.stringify(grid) !== JSON.stringify(ctx.storyState.tactical)) {
            await storage.updateSessionStoryState(ctx.campaignId, ctx.session.sessionNumber, { ...ctx.storyState, tactical: grid });
          }
          tactical = { grid, me: partyTokenId(c.id), reachFt: weaponReach(c.equippedWeapon), range: weapon.ranged ? weaponRange(weapon.name) : null };
        }
      }
      res.json({
        tactical,
        weapon,
        attacksPerAction: attacksPerAction(c.class, c.level || 1),
        bonusActions: availableBonusActions(c.class, ids).map((b) => ({ id: b, usesLeft: features.find((f) => f.id === ({ second_wind: "second_wind", rage: "rage", flurry_of_blows: "ki", patient_defense: "ki", step_of_the_wind: "ki", bardic_inspiration: "bardic_inspiration" } as any)[b])?.usesRemaining ?? null })),
        actionSurge: ids.includes("action_surge") ? features.find((f) => f.id === "action_surge")?.usesRemaining ?? 0 : null,
        recklessAttack: ids.includes("reckless_attack"),
        smiteSlots: ids.includes("divine_smite") ? [1, 2, 3, 4, 5].filter((l) => slotFree(ctx.slots, l)) : [],
        sneakAttack: c.class.toLowerCase() === "rogue" ? { dice: sneakAttackDice(c.level || 1), ...sneak } : null,
        raging: (combat.rageRoundsLeft ?? 0) > 0 ? { roundsLeft: combat.rageRoundsLeft, damageBonus: rageDamageBonus(c.level || 1) } : null,
        hidden: !!combat.hidden,
        enemies: ctx.enemies.map((e: any) => ({ name: e.name, ac: e.ac, currentHp: e.currentHp, maxHp: e.maxHp, status: e.status, zone: e.zone ?? "engaged" })),
        encounter: ctx.storyState.encounter ?? null,
        battlefield: Array.isArray(ctx.storyState.battlefield) ? ctx.storyState.battlefield : [],
        cover: combat.cover ?? 0,
        vitals: await (async () => {
          const potions = potionsOnHand((c as any).consumables);
          const sw = features.find((f) => f.id === "second_wind");
          const known = await storage.getCharacterSpells(c.id).catch(() => []);
          const slotOk = [1, 2, 3, 4, 5, 6, 7, 8, 9].some((l) => slotFree(ctx.slots, l));
          const healingSpells = known
            .filter((k: any) => HEALING_SPELLS[String(k.spell?.name ?? "").toLowerCase()])
            .map((k: any) => ({ name: k.spell.name, ready: (k.isPrepared || k.spell.level === 0) && slotOk, dice: HEALING_SPELLS[k.spell.name.toLowerCase()].dice }));
          return {
            hp: c.hitPoints ?? 0,
            maxHp: c.maxHitPoints ?? 1,
            state: woundState(c.hitPoints ?? 0, c.maxHitPoints ?? 1),
            potions: potions.map((p) => ({ item: p.itemName, name: p.kind.name, quantity: p.quantity, dice: `${p.dice}+${p.bonus}` })),
            options: healingOptions({
              hp: c.hitPoints ?? 0, maxHp: c.maxHitPoints ?? 1, inCombat: true, potions,
              secondWindUses: sw?.usesRemaining ?? null, fighterLevel: c.level ?? 1, healingSpells,
            }),
          };
        })(),
      });
    } catch (err) {
      console.error("[combat-action] options failed:", err);
      res.status(500).json({ message: "Failed to load combat options" });
    }
  });

  app.post("/api/campaigns/:campaignId/combat-action", internalTurnAuth, async (req, res) => {
    try {
      const ctx = await load(req, res);
      if (!ctx) return;
      const c = ctx.character;
      const body = req.body ?? {};
      const features = parseFeatureState(c.features);
      const battlefield: BattlefieldFeature[] = Array.isArray(ctx.storyState.battlefield) ? ctx.storyState.battlefield : [];
      const feature = typeof body.featureId === "string" ? battlefield.find((f) => f.id === body.featureId) : undefined;
      const d = (n: number) => 1 + Math.floor(Math.random() * n);

      // Tactical mode: move first (Dash and Disengage count for the whole move),
      // taking opportunity attacks from any enemy whose reach you leave.
      const moveLines: string[] = [];
      const gridRules: string[] = [];
      const myId = partyTokenId(c.id);
      const grid = ctx.flags.tacticalGrid ? await campaignGrid(ctx.campaignId, ctx.storyState) : null;
      const weaponNow = weaponProfile(c.equippedWeapon);
      const band = weaponNow.ranged ? weaponRange(weaponNow.name) : null;
      const attackTarget = body.action === "attack" && !feature
        ? (typeof body.targetName === "string" ? ctx.enemies.find((e: any) => e.name.toLowerCase() === body.targetName.toLowerCase()) : null)
          ?? ctx.enemies.find((e: any) => (e.currentHp ?? 1) > 0 && !/defeated|fled|surrender/.test(String(e.status ?? "")))
        : null;
      const me = grid ? tokenById(grid, myId) : undefined;
      if (grid && me) {
        me.dashed = !!me.dashed || body.action === "dash" || body.bonus === "cunning_dash" || body.bonus === "step_of_the_wind";
        me.disengaged = !!me.disengaged || body.action === "disengage" || body.bonus === "cunning_disengage" || body.bonus === "step_of_the_wind";
        let dest = cellOf(body.move);
        if (!dest && body.autoMove !== false && attackTarget) {
          // Text view: step into reach or range of the target, as a DM would narrate it.
          const tid = foeTokenId(attackTarget.name);
          if (tokenById(grid, tid) && !attackGeometry(grid, myId, tid, { ranged: band }).ok) {
            const a = approach(grid, myId, tid, { ranged: band });
            if (a.plan.ok && a.plan.path.length) dest = a.dest;
          }
        }
        if (dest) {
          const plan = planMove(grid, myId, dest);
          if (!plan.ok) return res.status(400).json({ message: plan.error });
          if (attackTarget) {
            // Check the attack works from there before anyone takes a swing at you.
            const sim = cloneGrid(grid);
            applyMove(sim, myId, plan);
            const geo = attackGeometry(sim, myId, foeTokenId(attackTarget.name), { ranged: band });
            if (!geo.ok) return res.status(400).json({ message: geo.error });
          }
          let hp = c.hitPoints ?? 0;
          let upTo: number | undefined;
          const strikes: string[] = [];
          for (const oa of plan.provokes) {
            const foe = ctx.enemies.find((e: any) => foeTokenId(e.name) === oa.attackerId);
            if (!foe) continue;
            const block = statBlockFor(foe);
            const melee = block ? block.attacks.find((a) => !isRangedAttackName(a.name)) : null;
            if (block && !melee) continue;
            tokenById(grid, oa.attackerId)!.reactionUsed = true;
            const r = opportunityStrike({ name: foe.name, attack: melee, attackBonus: foe.attackBonus, damageRoll: foe.damageRoll }, { name: c.name, armorClass: c.armorClass ?? 10 }, d);
            strikes.push(r.line);
            gridRules.push("opportunity_attack");
            hp = Math.max(0, hp - r.damage);
            if (hp <= 0) { upTo = oa.atStep + 1; break; }
          }
          const from = { x: me.x, y: me.y };
          const before = me.movedFt;
          applyMove(grid, myId, plan, upTo);
          if (me.movedFt > before) moveLines.push(`Movement: you move ${describeMove(from, me, me.movedFt - before)}${me.dashed ? " (dashing)" : ""}.`);
          moveLines.push(...strikes);
          gridRules.push("movement");
          if (hp !== (c.hitPoints ?? 0)) {
            await storage.updateCharacter(c.id, { hitPoints: hp } as Partial<Character>);
            c.hitPoints = hp;
          }
          if (hp <= 0) {
            writeZones(grid, ctx.storyState.combatants, myId);
            if (ctx.session) await storage.updateSessionStoryState(ctx.campaignId, ctx.session.sessionNumber, { ...ctx.storyState, tactical: grid });
            return res.status(409).json({ message: `${c.name} is cut down by opportunity attacks while moving and falls unconscious.`, breakdown: moveLines });
          }
        }
        ctx.storyState.tactical = grid;
        writeZones(grid, ctx.storyState.combatants, myId);
        if (band && attackTarget) gridRules.push("ranged_attack");
      }

      // Danger spec 4.2: a push hazard or an interactable IS the action this turn.
      if (feature && feature.kind !== "cover") {
        const fr = useFeature(feature, {
          targetName: typeof body.targetName === "string" ? body.targetName : null,
          enemies: ctx.enemies.map((e: any) => {
            const block = statBlockFor(e);
            return { name: e.name, status: e.status, currentHp: e.currentHp, dexMod: block?.dexMod ?? 0, strMod: 0 };
          }),
          check: (skill) => {
            const m = checkModifier(c, skill);
            const roll = d(20);
            return { roll, total: roll + m.total, text: `${m.label} d20 (${roll}) ${m.total >= 0 ? "+" : "−"} ${Math.abs(m.total)} = ${roll + m.total}` };
          },
          dice: { d },
        });
        if (!fr.ok) return res.status(400).json({ message: fr.error });
        fr.breakdown.unshift(...moveLines);
        const nextBattlefield = battlefield.map((f) => (f.id === feature.id && fr.spent ? { ...f, spent: true } : f));
        if (ctx.session) {
          await storage.updateSessionStoryState(ctx.campaignId, ctx.session.sessionNumber, { ...ctx.storyState, battlefield: nextBattlefield });
        }
        const [first, ...rest] = fr.damage;
        const payload: ClassTurnPayload = {
          kind: "class_turn",
          campaignId: ctx.campaignId,
          userId: ctx.userId,
          characterId: c.id,
          issuedAt: Date.now(),
          action: feature.name,
          targetName: first?.name ?? null,
          hit: !!first,
          attackRoll: null,
          damageTotal: first?.amount ?? 0,
          damageType: first?.damageType ?? "",
          summary: fr.summary,
          breakdown: fr.breakdown,
          extraDamage: rest,
        };
        const flags = resolveFlags(await storage.getCampaign(ctx.campaignId));
        const fired = [{ id: "action_economy" }, ...(feature.kind === "push_hazard" ? [{ id: "shove" }] : [{ id: "use_object" }])];
        const rules = flags.rulesUnderneath ? await recordRulesFired(ctx.userId, fired) : [];
        return res.json({
          ok: true, summary: fr.summary, breakdown: fr.breakdown, targetName: first?.name ?? null, hit: !!first,
          damageTotal: fr.damage.reduce((a, x) => a + x.amount, 0), token: signPayload(payload), rulesFired: rules,
        });
      }

      // Drinking a potion is the turn's action (SRD 5.1). The enemies still act.
      if (body.action === "potion") {
        const held = potionsOnHand((c as any).consumables);
        const pick = held.find((p) => p.itemName === body.item) ?? held[0];
        if (!pick) return res.status(400).json({ message: `${c.name} has no healing potions. Buy them in town (${SHOP_PRICE} gp) between fights.` });
        if ((c.hitPoints ?? 0) >= (c.maxHitPoints ?? 1)) return res.status(400).json({ message: `${c.name} is at full health.` });
        // Second Wind is a bonus action, so a fighter can use it in the same turn.
        let swHealed = 0;
        let swLine: string | null = null;
        const sw = features.find((f) => f.id === "second_wind");
        if (body.bonus === "second_wind" && sw && (sw.usesRemaining ?? 0) > 0 && (c.hitPoints ?? 0) < (c.maxHitPoints ?? 1)) {
          const roll = d(10);
          const before = c.hitPoints ?? 0;
          const after = Math.min(c.maxHitPoints ?? 1, Math.max(0, before) + secondWindHeal(c.level || 1, roll));
          swHealed = after - Math.max(0, before);
          swLine = `Bonus action, Second Wind: 1d10 (${roll}) + ${c.level || 1} = ${roll + (c.level || 1)} HP.`;
          await storage.updateCharacter(c.id, {
            hitPoints: after,
            features: features.map((f) => (f.id === "second_wind" ? { ...f, usesRemaining: Math.max(0, (f.usesRemaining ?? 1) - 1) } : f)),
          } as Partial<Character>);
          c.hitPoints = after;
        }
        const r = (c.hitPoints ?? 0) < (c.maxHitPoints ?? 1)
          ? await drinkPotion(c, pick)
          : { rolls: [], total: 0, healed: 0, hpAfter: c.hitPoints ?? 0, left: potionsOnHand((c as any).consumables).reduce((a, p) => a + p.quantity, 0), revived: false };
        const summary = `${c.name} ${swHealed ? "catches a second wind and " : ""}drinks a ${pick.kind.name}, regaining ${swHealed + r.healed} HP (${r.hpAfter}/${c.maxHitPoints}).`;
        if (grid && ctx.session) await storage.updateSessionStoryState(ctx.campaignId, ctx.session.sessionNumber, { ...ctx.storyState });
        const breakdown = [
          ...moveLines,
          ...(swLine ? [swLine] : []),
          r.rolls.length
            ? `Action, drink a potion: ${pick.dice}+${pick.bonus} = ${r.rolls.join(" + ")} + ${pick.bonus} = ${r.total} HP${r.total > r.healed ? ` (${r.healed} needed to reach full)` : ""}.`
            : "Second Wind brought you to full, so the potion stays corked.",
          r.left ? `${r.left} potion${r.left === 1 ? "" : "s"} left.` : "That was your last potion.",
        ];
        const payload: ClassTurnPayload = {
          kind: "class_turn",
          campaignId: ctx.campaignId,
          userId: ctx.userId,
          characterId: c.id,
          issuedAt: Date.now(),
          action: `drink a ${pick.kind.name}`,
          targetName: null,
          hit: false,
          attackRoll: null,
          damageTotal: 0,
          damageType: "",
          summary,
          breakdown,
        };
        const flags = resolveFlags(await storage.getCampaign(ctx.campaignId));
        const rules = flags.rulesUnderneath ? await recordRulesFired(ctx.userId, [{ id: "healing_potion", detail: breakdown[0] }]) : [];
        return res.json({ ok: true, summary, breakdown, targetName: null, hit: false, damageTotal: 0, healed: swHealed + r.healed, token: signPayload(payload), rulesFired: rules });
      }

      const r = resolveClassTurn(
        {
          action: ["attack", "dash", "disengage", "dodge", "help", "hide", "shove"].includes(body.action) ? body.action : "attack",
          bonus: typeof body.bonus === "string" ? body.bonus : null,
          targetName: typeof body.targetName === "string" ? body.targetName : null,
          reckless: !!body.reckless,
          smiteSlot: Number.isInteger(body.smiteSlot) ? body.smiteSlot : null,
          actionSurge: !!body.actionSurge,
        },
        {
          character: { ...c, level: c.level || 1 } as any,
          features,
          combat: ctx.storyState.classCombat ?? {},
          enemies: ctx.enemies,
          allyEngaged: ctx.allyEngaged,
          spellSlotsAvailable: (l) => slotFree(ctx.slots, l),
          d: (n) => 1 + Math.floor(Math.random() * n),
          positional: grid && me ? (name, w) => {
            if (!tokenById(grid, foeTokenId(name))) return { disadvantage: [], coverAC: 0 };
            const geo = attackGeometry(grid, myId, foeTokenId(name), { ranged: w.ranged ? weaponRange(w.name) : null });
            if (!geo.ok) return { error: geo.error, disadvantage: [], coverAC: 0 };
            return { disadvantage: geo.disadvantage, coverAC: geo.coverAC, coverFrom: geo.coverFrom };
          } : undefined,
        },
      );
      if (!r.ok) return res.status(400).json({ message: r.error });
      r.breakdown.unshift(...moveLines);
      r.rulesFired.push(...gridRules);

      // Spend resources and heal now; damage to enemies is applied by the turn route from the token.
      const nextFeatures = features.map((f) =>
        r.featureUses[f.id] && typeof f.usesRemaining === "number" ? { ...f, usesRemaining: Math.max(0, f.usesRemaining - r.featureUses[f.id]) } : f,
      );
      await storage.updateCharacter(c.id, {
        features: nextFeatures,
        ...(r.healed ? { hitPoints: Math.min(c.maxHitPoints, c.hitPoints + r.healed) } : {}),
      } as Partial<Character>);
      if (r.spellSlotUsed) await storage.useSpellSlot(c.id, r.spellSlotUsed);
      if (feature?.kind === "cover") {
        r.combat.cover = feature.cover ?? 2;
        r.breakdown.unshift(`From behind the ${feature.name.toLowerCase()}: +${feature.cover} AC against the enemies' attacks this round (${feature.cover === 5 ? "three-quarters" : "half"} cover).`);
        r.rulesFired.push("cover");
      }
      if (ctx.session) {
        await storage.updateSessionStoryState(ctx.campaignId, ctx.session.sessionNumber, { ...ctx.storyState, classCombat: r.combat });
      }
      const payload: ClassTurnPayload = {
        kind: "class_turn",
        campaignId: ctx.campaignId,
        userId: ctx.userId,
        characterId: c.id,
        issuedAt: Date.now(),
        action: body.action === "attack" ? weaponProfile(c.equippedWeapon).name : String(body.action ?? "attack"),
        targetName: r.targetName,
        hit: r.hit,
        attackRoll: r.attackRoll,
        damageTotal: r.damageTotal,
        damageType: r.damageType,
        summary: r.summary,
        breakdown: r.breakdown,
      };
      const flags = resolveFlags(await storage.getCampaign(ctx.campaignId));
      const rules = flags.rulesUnderneath ? await recordRulesFired(ctx.userId, r.rulesFired.map((id) => ({ id }))) : [];
      res.json({ ...r, token: signPayload(payload), rulesFired: rules });
    } catch (err) {
      console.error("[combat-action] failed:", err);
      res.status(500).json({ message: "Failed to resolve your turn" });
    }
  });
}
