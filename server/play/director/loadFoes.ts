import { storage } from "../../storage";
import { foesFrom, type Foe } from "./foes";

const cache = new Map<number, { at: number; foes: Foe[] }>();

/** The campaign's villain and hostile factions as story foes (cached for a minute: both turn handlers ask). */
export async function loadFoes(campaign: { id: number; villainModel?: unknown } | null | undefined): Promise<Foe[]> {
  if (!campaign?.id) return [];
  const hit = cache.get(campaign.id);
  if (hit && Date.now() - hit.at < 60_000) return hit.foes;
  let factions: any[] = [];
  try { factions = await storage.getFactions(campaign.id); } catch { /* factions are optional */ }
  const foes = foesFrom(campaign.villainModel as any, factions);
  cache.set(campaign.id, { at: Date.now(), foes });
  return foes;
}
