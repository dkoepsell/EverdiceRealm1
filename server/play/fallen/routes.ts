/**
 * Search the fallen (shared/rules/fallen.ts).
 *
 *   POST /api/campaigns/:campaignId/search-fallen   body: { characterId? }
 *
 * After a fight, one of the party goes through the foes that were cut down or
 * surrendered. Their carried gear is found without a roll; an Investigation
 * check (DC 12, rolled here on the server) turns up coin purses and trinkets.
 * The finds go to the searching character's equipment and gold, the list is
 * marked searched, and a line is left on storyState for the narrator.
 */
import type { Express } from "express";
import { storage } from "../../storage";
import type { Character } from "@shared/schema";
import { checkModifier, describeCheck, resolveCheck } from "@shared/rules/checks";
import { searchTheFallen, type FallenState } from "@shared/rules/fallen";
import { resolveFlags } from "@shared/engagementFlags";
import { recordRulesFired } from "../rules/rulesSeen";

export const SEARCH_DC = 12;

function parseStoryState(raw: unknown): any {
  if (typeof raw === "string") {
    try { return JSON.parse(raw); } catch { return {}; }
  }
  return raw && typeof raw === "object" ? raw : {};
}

export function registerFallenRoutes(app: Express) {
  app.post("/api/campaigns/:campaignId/search-fallen", async (req, res) => {
    try {
      if (!req.isAuthenticated?.() || !req.user) return res.status(401).json({ message: "Not authenticated" });
      const userId = (req.user as any).id as number;
      const campaignId = Number(req.params.campaignId);
      const campaign = await storage.getCampaign(campaignId);
      if (!campaign) return res.status(404).json({ message: "Campaign not found" });
      const seats = (await storage.getCampaignParticipants(campaignId)).filter((p: any) => p.userId === userId && p.characterId);
      const wanted = Number(req.body?.characterId);
      const seat = seats.find((p: any) => p.characterId === wanted) ?? seats[0];
      if (!seat) return res.status(403).json({ message: "You don't have a character in this campaign." });
      const character = await storage.getCharacter(seat.characterId!);
      if (!character) return res.status(404).json({ message: "Character not found" });

      const session = await storage.getCurrentSession(campaignId);
      const storyState = parseStoryState(session?.storyState);
      const fallen = storyState.fallen as FallenState | undefined;
      if (storyState.inCombat) return res.status(409).json({ message: "Finish the fight first." });
      if (!fallen?.foes?.length) return res.status(409).json({ message: "There's no one here to search." });
      if (fallen.searched) return res.status(409).json({ message: `${fallen.searchedBy ?? "Someone"} already searched them.` });

      const modifier = checkModifier(character, "investigation");
      const roll = resolveCheck(modifier, SEARCH_DC, "normal");
      const found = searchTheFallen(fallen.foes, roll.success);

      const equipment = Array.isArray(character.equipment) ? [...(character.equipment as string[])] : [];
      equipment.push(...found.items);
      await storage.updateCharacter(character.id, { equipment, gold: (character.gold ?? 0) + found.gold } as Partial<Character>);

      const note = `${character.name} searched the fallen (${roll.success ? "thoroughly" : "quickly"}): ${found.summary}`;
      if (session) {
        await storage.updateSessionStoryState(campaignId, session.sessionNumber, {
          ...storyState,
          fallen: { ...fallen, searched: true, searchedBy: character.name },
          lastSearch: note,
        });
      }
      const rules = resolveFlags(campaign).rulesUnderneath
        ? await recordRulesFired(userId, [{ id: "ability_check" }, ...(modifier.proficient ? [{ id: "proficiency" }] : [])])
        : [];
      res.json({
        roll: { ...roll, description: describeCheck(roll) },
        ...found,
        searchedBy: character.name,
        note,
        rulesFired: rules,
      });
    } catch (err) {
      console.error("[search-fallen] failed:", err);
      res.status(500).json({ message: "Couldn't search the fallen." });
    }
  });
}
