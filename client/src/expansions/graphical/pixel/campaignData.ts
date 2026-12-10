/**
 * What a campaign scene shows, shared by every view of it (pixel, 3D): where
 * the party is and when (place.ts), who's there, the foes in a fight, and the
 * campaign's own local map when it has one. Only reads what the campaign view
 * already loads.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { LocalMap } from "./localmap";
import type { TacticalGrid } from "@shared/rules/grid";
import { SCENE_LABEL, type SceneFigure } from "./scenes";
import { rememberHere, sameName, whatIsHere, whoIsHere, type CastMember, type PresentNpc } from "./present";
import { LIGHT_LABEL, resolvePlace, type ExplorationData, type WorldLocationLite } from "./place";
import { isPlaceholderRoomName } from "@shared/dungeonMapPick";

export interface CampaignSceneProps {
  location: string;
  narrative?: string | null;
  sceneType?: string | null;
  party: SceneFigure[];
  foes?: SceneFigure[];
  me?: string | null;
  /** The campaign's local tile map for this place, with the party's square, when it has one. */
  localMap?: LocalMap | null;
  /** The campaign view's theme for that map (Forest, Cave, Castle, Crypt...). */
  mapTheme?: string | null;
  /** Where the campaign map and world map are read from. */
  campaignId?: number | null;
  /** The campaign's NPCs: companions stand with the party, others when the narration names them. */
  cast?: CastMember[] | null;
  /** In a fight, the foes are read from the same combat options the combat panel loads. */
  combat?: { campaignId: number; characterId?: number | null } | null;
  /**
   * The fight's battle map (tactical mode). When there is one, the scene draws
   * it: the same squares, the same people where they stand, the same light,
   * so the picture and the battle map can never disagree.
   */
  tactical?: TacticalGrid | null;
  /** Your token on that map (`pc:<characterId>`). */
  meTokenId?: string | null;
}

interface CombatEnemy { name: string; currentHp?: number; maxHp?: number; status?: string }
const GONE = ["defeated", "fled", "surrendered", "evaded"];

const FOLD_KEY = "everdice.graphical.sceneFolded";

export function useCampaignSceneData(p: CampaignSceneProps) {
  const [folded, setFolded] = useState(() => { try { return window.localStorage.getItem(FOLD_KEY) === "1"; } catch { return false; } });
  useEffect(() => { try { window.localStorage.setItem(FOLD_KEY, folded ? "1" : "0"); } catch { /* keep for this page */ } }, [folded]);
  // Only the opening of the narration matters for the pick, so the scene
  // doesn't jump around while text streams in.
  const qs = p.combat?.characterId ? `?characterId=${p.combat.characterId}` : "";
  const { data: opt } = useQuery<{ enemies?: CombatEnemy[] }>({
    queryKey: [`/api/campaigns/${p.combat?.campaignId}/combat-action/options${qs}`],
    enabled: !!p.combat?.campaignId,
    staleTime: 10_000,
  });
  const foes: SceneFigure[] = p.foes ?? (p.combat && opt?.enemies ? opt.enemies.map((e) => ({
    name: e.name,
    hpPct: e.maxHp ? Math.max(0, (e.currentHp ?? e.maxHp) / e.maxHp) : null,
    out: GONE.includes(String(e.status)) || (e.currentHp ?? 1) <= 0,
  })) : []);
  const head = (p.narrative ?? "").slice(0, 600);
  // The same data the campaign view already loads: its map, and the world's locations.
  const exKey = [`/api/campaigns/${p.campaignId}/exploration`];
  const { data: exploration } = useQuery<ExplorationData>({ queryKey: exKey, enabled: !!p.campaignId, staleTime: 30_000 });
  // Each new narration may have moved the party on the campaign map: read it again.
  const qc = useQueryClient();
  const narrationKey = (p.narrative ?? "").length + ":" + (p.narrative ?? "").slice(-80);
  useEffect(() => { if (p.campaignId) qc.invalidateQueries({ queryKey: exKey }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [p.campaignId, narrationKey]);
  const { data: worldLocations } = useQuery<WorldLocationLite[]>({ queryKey: ["/api/world/locations"], staleTime: 5 * 60_000 });
  const place = useMemo(
    () => resolvePlace({ location: p.location, narrative: p.narrative, sceneType: p.sceneType, exploration, worldLocations }),
    [p.location, p.narrative, p.sceneType, exploration, worldLocations],
  );
  // Who and what the narration puts here (present.ts): companions, the people it
  // introduces, the things on the floor. Map entities and the party are already drawn.
  const castKey = (p.cast ?? []).map((c) => `${c.name}:${c.role}:${c.out ? 1 : 0}`).join("|");
  const present = useMemo(() => {
    // The map's own people are matched where they're drawn (the adapters), so a companion
    // the map holds out of view still stands with the party.
    const exclude = [...p.party.map((m) => m.name), ...foes.map((f) => f.name)];
    const now = whoIsHere(p.narrative, { cast: p.cast ?? [], exclude, places: [p.location, place.name].filter(Boolean) as string[] });
    // People met in this room stay on the next turns, when the narration may only say "she".
    const where = `${p.localMap?.name ?? ""}|${p.localMap?.currentRoom?.name ?? ""}|${p.location}`;
    const KEY = `everdice.scene.met.${p.campaignId ?? 0}`;
    let stored: { place: string; npcs: PresentNpc[] } | null = null;
    try { stored = JSON.parse(window.localStorage.getItem(KEY) || "null"); } catch { /* none */ }
    const next = rememberHere(stored, where, now, p.narrative);
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* keep for this page */ }
    const npcs = next.npcs.filter((n) => !exclude.some((e) => sameName(e, n.name)));
    return { npcs, objects: whatIsHere(p.narrative) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.narrative, castKey, p.location, place.name, p.party.length, foes.length, (p.localMap?.entities ?? []).length, p.localMap?.name, p.localMap?.currentRoom?.name, p.campaignId]);
  const presentKey = present.npcs.map((n) => n.name).join("|") + "/" + present.objects.map((o) => o.prop).join("|");
  const kind = place.kind;
  const light = place.timeSource === "not recorded" ? null : place.light;
  const partyKey = p.party.map((m) => `${m.name}:${m.cls}:${m.hpPct?.toFixed(2)}:${m.out ? 1 : 0}`).join("|");
  const foeKey = foes.map((m) => `${m.name}:${m.hpPct?.toFixed(2)}:${m.out ? 1 : 0}`).join("|");
  const tiled = !!(p.localMap && Array.isArray(p.localMap.tiles) && p.localMap.tiles.length && p.localMap.playerPosition);
  const mapKey = tiled ? `${p.localMap!.playerPosition!.x},${p.localMap!.playerPosition!.y}:${(p.localMap!.entities ?? []).length}:${p.localMap!.tiles.reduce((n, row) => n + row.filter((t) => t?.explored).length, 0)}:${p.localMap!.lighting ?? ""}` : "";
  const roomName = isPlaceholderRoomName(p.localMap?.currentRoom?.name) ? "" : p.localMap!.currentRoom!.name;
  const title = tiled ? (roomName || p.location || p.localMap!.name || "") : (place.name || SCENE_LABEL[kind]);
  const subtitle = `${tiled ? "Local map · " : place.terrain ? `${place.terrain} · ` : ""}${place.timeSource === "not recorded" ? "time not recorded" : LIGHT_LABEL[place.light]}`;
  const titleTip = tiled
    ? "Drawn tile for tile from the campaign's local map, around the party's square. It moves when the story moves you."
    : `Place: from the ${place.source}. Time: ${place.timeSource === "not recorded" ? "the campaign doesn't record it" : `from the ${place.timeSource}`}.`;
  return { folded, setFolded, foes, present, presentKey, head, place, kind, light, partyKey, foeKey, tiled, mapKey, title, subtitle, titleTip };
}
