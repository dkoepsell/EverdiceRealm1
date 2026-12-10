/**
 * Loading the party for a campaign's battle map: every seated character and
 * every active companion or ally, with their speed and reach.
 */
import { isDungeonPlace } from "@shared/dungeonMapPick";
import { storage } from "../../storage";
import type { TacticalGrid } from "@shared/rules/grid";
import { weaponReach } from "@shared/rules/grid";
import { type PartySeat, companionTokenId, partyTokenId, placeFor, raceSpeed, syncCampaignGrid } from "./campaign";
import type { LocalMapLite } from "@shared/rules/gridFromMap";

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
  const place = placeFor(storyState);
  // Only a new map needs the local map; an existing one keeps its squares.
  const needsBuild = !storyState.tactical || !storyState.tactical.setting;
  const map = needsBuild ? await localMapFor(campaignId, place) : null;
  return syncCampaignGrid(storyState.tactical, {
    seed, party, foes, map, place,
    text: [storyState.currentNarrative, storyState.narrative, storyState.sceneDescription].filter(Boolean).join(" ").slice(0, 2000),
    rebuildUnset: true,
  });
}

/**
 * The campaign's local map of where the party is, chosen the way the campaign
 * view chooses it: the map named for this place if there is one, else the
 * active map. Its tiles, the party's square and its lighting word.
 */
export async function localMapFor(campaignId: number, place: string): Promise<LocalMapLite | null> {
  // Outside a dungeon a generated grid of rooms is not the place: fight on a map
  // set from the story (a street, a hall, a clearing) instead.
  if (!isDungeonPlace(place)) return null;
  try {
    const maps = await storage.getCampaignDungeonMaps(campaignId);
    const p = place.toLowerCase();
    const named = p ? maps.find((m) => m.mapName.toLowerCase().startsWith(p)) ?? maps.find((m) => m.mapName.toLowerCase().includes(p) || p.includes(m.mapName.toLowerCase())) : undefined;
    const row: any = named ?? maps.find((m: any) => m.isActive) ?? null;
    if (!row) return null;
    const data = typeof row.mapData === "string" ? JSON.parse(row.mapData) : row.mapData;
    if (!data || !Array.isArray(data.tiles)) return null;
    const pos = row.playerPosition && Number.isFinite(row.playerPosition.x) ? row.playerPosition : data.playerPosition;
    return { tiles: data.tiles, playerPosition: pos ?? null, environment: data.environment ?? null, lighting: data.lighting ?? null, name: data.name ?? row.mapName };
  } catch {
    return null;
  }
}
