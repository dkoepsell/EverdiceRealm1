/**
 * The Barrow Mouth hand-off (shared/barrow.ts): a new player's hero from the
 * free 3D mini-game becomes a real Everdice character.
 *
 *   POST /api/barrow/claim { handoff, name?, look: "3d" | "classic" }
 *     -> { characterId, npcIds, campaign }  (the campaign body to POST to /api/campaigns)
 *   POST /api/barrow/claimed { campaignId } -> records the starter campaign
 *   GET  /api/barrow/claim -> what this player already claimed, if anything
 *
 * One claim per account. Everything is rebuilt from the server's own copy of
 * the heroes; the hand-off (from a browser, no account) only chooses among
 * them and is clamped to what the barrow can give.
 */
import type { Express } from "express";
import { storage } from "../../storage";
import { isAuthenticated } from "../../auth";
import { mergeOnboardingState, parseOnboardingState } from "@shared/onboarding";
import { BARROW_HEROES, barrowCampaign, heroCharacter, heroCompanion, parseHandoff } from "@shared/barrow";
import { CLASS_DEFS } from "@shared/rules/classes";
import { buildFeatureState } from "@shared/rules/leveling";

export function registerBarrowRoutes(app: Express) {
  app.get("/api/barrow/claim", isAuthenticated, async (req: any, res) => {
    const user = await storage.getUser(req.user.id);
    res.json({ claim: parseOnboardingState(user?.onboardingState).barrow ?? null });
  });

  app.post("/api/barrow/claim", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.id as number;
      const user = await storage.getUser(userId);
      const state = parseOnboardingState(user?.onboardingState);
      if (state.barrow?.characterId && (await storage.getCharacter(state.barrow.characterId))) {
        return res.status(409).json({ code: "ALREADY_CLAIMED", message: "You've already brought a hero in from the Barrow Mouth.", claim: state.barrow });
      }
      const handoff = parseHandoff(req.body?.handoff);
      if (!handoff) return res.status(400).json({ message: "That isn't a hero from the Barrow Mouth." });
      if (typeof req.body?.name === "string") handoff.name = parseHandoff({ ...req.body.handoff, hero: { ...req.body.handoff.hero, name: req.body.name } })?.name ?? handoff.name;

      const owned = await storage.getCharactersByUserId(userId);
      if (owned.some((c: any) => String(c.name).toLowerCase() === handoff.name.toLowerCase())) {
        return res.status(409).json({ code: "DUPLICATE_NAME", message: `You already have a character called "${handoff.name}". Give your hero another name.` });
      }

      const def = BARROW_HEROES[handoff.heroId];
      const built = heroCharacter(handoff);
      const classDef = CLASS_DEFS[def.cls.toLowerCase()];
      const scores = { strength: def.abilities.strength, dexterity: def.abilities.dexterity, constitution: def.abilities.constitution, intelligence: def.abilities.intelligence, wisdom: def.abilities.wisdom, charisma: def.abilities.charisma } as any;
      const features = classDef ? buildFeatureState(classDef, built.level, def.subclass, scores) : [];
      const character = await storage.createCharacter({ ...built, userId, features } as any);
      try {
        const { grantStarterSpells } = await import("../spellbook");
        await grantStarterSpells(character);
      } catch (e) { console.error("[barrow] starter spells failed:", e); }

      const npcIds: number[] = [];
      for (const id of handoff.companions) {
        try {
          const npc = await storage.createNpc({ ...heroCompanion(id), createdBy: userId } as any);
          npcIds.push(npc.id);
        } catch (e) { console.error(`[barrow] companion ${id} failed:`, e); }
      }

      // "Let them choose": every barrow hero may see Everdice 3D; the player's pick sets it on or off.
      const look = req.body?.look === "3d" ? "3d" : "classic";
      const next = mergeOnboardingState(state, {
        expansions: { world3d: { granted: true, grantedBy: userId, grantedAt: new Date().toISOString(), enabled: look === "3d" } } as any,
        barrow: { claimedAt: new Date().toISOString(), characterId: character.id, npcIds, campaignId: null },
      });
      await storage.updateUser(userId, { onboardingState: next as any });
      console.log(`[barrow] user ${userId} claimed ${def.name} as "${handoff.name}" (character ${character.id}, ${npcIds.length} companions, look ${look})`);
      res.status(201).json({
        characterId: character.id,
        npcIds,
        campaign: { ...barrowCampaign(handoff), characterId: character.id, selectedAssets: { npcs: npcIds } },
      });
    } catch (error) {
      console.error("[barrow] claim failed:", error);
      res.status(500).json({ message: "Couldn't bring your hero in. Please try again." });
    }
  });

  app.post("/api/barrow/claimed", isAuthenticated, async (req: any, res) => {
    const userId = req.user.id as number;
    const campaignId = Number(req.body?.campaignId);
    const user = await storage.getUser(userId);
    const state = parseOnboardingState(user?.onboardingState);
    const campaign = Number.isInteger(campaignId) ? await storage.getCampaign(campaignId) : undefined;
    if (!state.barrow || !campaign || campaign.userId !== userId) return res.status(400).json({ message: "Nothing to record" });
    await storage.updateUser(userId, { onboardingState: mergeOnboardingState(state, { barrow: { ...state.barrow, campaignId } }) as any });
    res.json({ ok: true });
  });
}
