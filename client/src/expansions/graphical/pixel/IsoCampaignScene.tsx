/**
 * The Graphical expansion's campaign backdrop: the place you're in, drawn as a
 * pixel scene with your party (and, in a fight, the foes) standing in it. What
 * to show comes from useCampaignSceneData, shared with the 3D view.
 */
import { useMemo } from "react";
import { buildLocalMap } from "./localmap";
import { buildScene } from "./scenes";
import { PixelSvg } from "./PixelSvg";
import { PixelButton, PixelFrame } from "./PixelFrame";
import { useCampaignSceneData, type CampaignSceneProps } from "./campaignData";

export type { CampaignSceneProps } from "./campaignData";

export default function IsoCampaignScene(p: CampaignSceneProps) {
  const { folded, setFolded, foes, present, presentKey, head, place, kind, light, partyKey, foeKey, tiled, mapKey, title, subtitle, titleTip } = useCampaignSceneData(p);
  const drawing = useMemo(
    () => tiled
      ? buildLocalMap({ map: p.localMap!, environment: p.mapTheme, party: p.party, foes, me: p.me, light, npcs: present.npcs })
      : buildScene({ location: place.name || p.location, narrative: head, sceneType: p.sceneType, party: p.party, foes, me: p.me, light }, kind),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tiled, mapKey, p.mapTheme, kind, light, place.name, p.location, partyKey, foeKey, presentKey, p.me],
  );
  return (
    <div className="mb-4" data-testid="campaign-scene-pixel">
      <PixelFrame
        title={<span title={titleTip}>{title}<span className="ml-2 text-[#c0cbdc]">{subtitle}</span></span>}
        right={<PixelButton onClick={() => setFolded((f) => !f)}>{folded ? "SHOW" : "HIDE"}</PixelButton>}
      >
        {!folded && <PixelSvg d={drawing} />}
      </PixelFrame>
    </div>
  );
}
