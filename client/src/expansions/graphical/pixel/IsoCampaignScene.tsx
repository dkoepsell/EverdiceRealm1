/**
 * The Graphical expansion's campaign backdrop: the place you're in, drawn as a
 * pixel scene with your party (and, in a fight, the foes) standing in it. It
 * only reads what the campaign view already has. A player can fold it away.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { buildLocalMap, type LocalMap } from "./localmap";
import { buildScene, SCENE_LABEL, type SceneFigure } from "./scenes";
import { LIGHT_LABEL, resolvePlace, type ExplorationData, type WorldLocationLite } from "./place";
import { PixelSvg } from "./PixelSvg";
import { PixelButton, PixelFrame } from "./PixelFrame";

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
  /** In a fight, the foes are read from the same combat options the combat panel loads. */
  combat?: { campaignId: number; characterId?: number | null } | null;
}

interface CombatEnemy { name: string; currentHp?: number; maxHp?: number; status?: string }
const GONE = ["defeated", "fled", "surrendered", "evaded"];

const FOLD_KEY = "everdice.graphical.sceneFolded";

export default function IsoCampaignScene(p: CampaignSceneProps) {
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
  const kind = place.kind;
  const light = place.timeSource === "not recorded" ? null : place.light;
  const partyKey = p.party.map((m) => `${m.name}:${m.cls}:${m.hpPct?.toFixed(2)}:${m.out ? 1 : 0}`).join("|");
  const foeKey = foes.map((m) => `${m.name}:${m.hpPct?.toFixed(2)}:${m.out ? 1 : 0}`).join("|");
  const tiled = !!(p.localMap && Array.isArray(p.localMap.tiles) && p.localMap.tiles.length && p.localMap.playerPosition);
  const mapKey = tiled ? `${p.localMap!.playerPosition!.x},${p.localMap!.playerPosition!.y}:${(p.localMap!.entities ?? []).length}:${p.localMap!.tiles.reduce((n, row) => n + row.filter((t) => t?.explored).length, 0)}:${p.localMap!.lighting ?? ""}` : "";
  const drawing = useMemo(
    () => tiled
      ? buildLocalMap({ map: p.localMap!, environment: p.mapTheme, party: p.party, foes, me: p.me, light })
      : buildScene({ location: place.name || p.location, narrative: head, sceneType: p.sceneType, party: p.party, foes, me: p.me, light }, kind),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tiled, mapKey, p.mapTheme, kind, light, place.name, p.location, partyKey, foeKey, p.me],
  );
  return (
    <div className="mb-4" data-testid="campaign-scene-pixel">
      <PixelFrame
        title={<span title={tiled
          ? "Drawn tile for tile from the campaign's local map, around the party's square. It moves when the story moves you."
          : `Place: from the ${place.source}. Time: ${place.timeSource === "not recorded" ? "the campaign doesn't record it" : `from the ${place.timeSource}`}.`}>
          {tiled ? (p.localMap!.currentRoom?.name || p.location || p.localMap!.name) : (place.name || SCENE_LABEL[kind])}
          <span className="ml-2 text-[#c0cbdc]">
            {tiled ? "Local map · " : place.terrain ? `${place.terrain} · ` : ""}{place.timeSource === "not recorded" ? "time not recorded" : LIGHT_LABEL[place.light]}
          </span>
        </span>}
        right={<PixelButton onClick={() => setFolded((f) => !f)}>{folded ? "SHOW" : "HIDE"}</PixelButton>}
      >
        {!folded && <PixelSvg d={drawing} />}
      </PixelFrame>
    </div>
  );
}
