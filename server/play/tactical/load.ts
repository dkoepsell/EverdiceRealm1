/**
 * Loading the party for a campaign's battle map: every seated character and
 * every active companion or ally, with their speed and reach.
 */
import { storage } from "../../storage";
import type { TacticalGrid } from "@shared/rules/grid";
import { weaponReach } from "@shared/rules/grid";
import { type PartySeat, companionTokenId, partyTokenId, raceSpeed, syncCampaignGrid, themeFor } from "./campaign";

export async function partySeats(campaignId: number): Promise<PartySeat[]> {
  const seats: PartySeat[] = [];
  const participants = await storage.getCampaignParticipants(campaignId);
  const seen = new Set<number>();
  for (const p of participants as any[]) {
    if (!p.characterId || seen.has(p.characterId)) continue;
    seen.add(p.characterId);
    const ch = await storage.getCharacter(p.characterId);
    if (!ch) continue;
    seats.push({
      id: partyTokenId(ch.id), name: ch.name, speed: raceSpeed((ch as any).race),
      reachFt: weaponReach(ch.equippedWeapon), down: (ch.hitPoints ?? 1) <= 0, art: String(ch.class ?? "").toLowerCase(),
    });
  }
  const npcs = await storage.getCampaignNpcs(campaignId);
  for (const cn of npcs as any[]) {
    if (!cn.isActive || (cn.role !== "companion" && cn.role !== "ally")) continue;
    const npc = await storage.getNpc(cn.npcId);
    if (!npc) continue;
    seats.push({
      id: companionTokenId(npc.name), name: npc.name, speed: 30, reachFt: 5, art: String((npc as any).occupation ?? (npc as any).role ?? "companion").toLowerCase(),
      down: (cn.currentHp ?? 1) <= 0 || /unconscious|dead/.test(String(cn.status ?? "")),
    });
  }
  return seats;
}

/**
 * The battle map for the fight in this storyState, built or brought up to
 * date. Null when there's no fight. Doesn't save: the caller writes the
 * returned grid back to `storyState.tactical`.
 */
export async function campaignGrid(campaignId: number, storyState: any): Promise<TacticalGrid | null> {
  if (!storyState?.inCombat) return null;
  const foes = (Array.isArray(storyState.combatants) ? storyState.combatants : []).filter((e: any) => e?.type === "enemy" || e?.type === "boss");
  const party = await partySeats(campaignId);
  const seed = ((campaignId * 2654435761) ^ Date.now()) >>> 0;
  return syncCampaignGrid(storyState.tactical, { seed, theme: themeFor(storyState), party, foes });
}
