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
import { LIGHT_WORD, buildBattle, settingLook } from "./battle";
import { useCampaignSceneData, type CampaignSceneProps } from "./campaignData";

export type { CampaignSceneProps } from "./campaignData";

export default function IsoCampaignScene(p: CampaignSceneProps) {
  const { folded, setFolded, foes, present, presentKey, head, place, kind, light, partyKey, foeKey, tiled, mapKey, title, subtitle, titleTip } = useCampaignSceneData(p);
  // In a fight with a battle map, draw that map itself.
  const battle = !!(p.combat && p.tactical && Array.isArray(p.tactical.terrain) && p.tactical.tokens?.length);
  const battleKey = battle ? JSON.stringify([p.tactical!.terrain, p.tactical!.tokens.map((t) => [t.id, t.x, t.y, t.out ? 1 : 0]), p.tactical!.setting]) : "";
  const battleDrawing = useMemo(
    () => (battle ? buildBattle(p.tactical!, { meId: p.meTokenId ?? "" }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [battleKey, p.meTokenId],
  );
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
        title={battle ? (
          <span title="The battle map for this fight, drawn from where everyone stands on it. Switch to Battle map below to move and attack.">
            {p.tactical!.setting?.place || place.name || p.location || "The fight"}
            <span className="ml-2 text-[#c0cbdc]">
              {`Battle map · ${LIGHT_WORD[settingLook(p.tactical!).light]}`}
            </span>
          </span>
        ) : <span title={titleTip}>{title}<span className="ml-2 text-[#c0cbdc]">{subtitle}</span></span>}
        right={<PixelButton onClick={() => setFolded((f) => !f)}>{folded ? "SHOW" : "HIDE"}</PixelButton>}
      >
        {!folded && <PixelSvg d={battleDrawing ?? drawing} />}
      </PixelFrame>
    </div>
  );
}
