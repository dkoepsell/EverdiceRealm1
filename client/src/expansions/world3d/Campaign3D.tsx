/** Everdice 3D campaign scene: where the party is, from the campaign's own maps (useCampaignSceneData). */
import { useMemo } from "react";
import { useCampaignSceneData, type CampaignSceneProps } from "../graphical/pixel/campaignData";
import { localScene, placeScene } from "./adapters";
import { Frame3D, View3D } from "./View3D";

export default function Campaign3D(p: CampaignSceneProps) {
  const { folded, setFolded, foes, present, presentKey, place, kind, light, partyKey, foeKey, tiled, mapKey, title, subtitle, titleTip } = useCampaignSceneData(p);
  const scene = useMemo(
    () => tiled
      ? localScene(p.localMap!, { environment: p.mapTheme, party: p.party, foes, me: p.me, light, key: `local:${p.localMap!.name ?? p.location}`, ...present })
      : placeScene(kind, { location: place.name || p.location, party: p.party, foes, me: p.me, light, ...present }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tiled, mapKey, p.mapTheme, kind, light, place.name, p.location, partyKey, foeKey, presentKey, p.me],
  );
  return (
    <div className="mb-4" data-testid="campaign-scene-3d">
      <Frame3D
        title={<span title={titleTip}>{title}<span className="ml-2 font-normal text-stone-400">{subtitle}</span></span>}
        right={<button type="button" className="rounded border border-amber-500/60 px-2 py-0.5 text-amber-200 hover:bg-stone-800" onClick={() => setFolded((f) => !f)}>{folded ? "Show" : "Hide"}</button>}
      >
        {!folded && <View3D scene={scene} height={380} />}
      </Frame3D>
    </div>
  );
}
