/**
 * The Graphical expansion's battle map. Same props as the classic BattleMap
 * and the same rules underneath (useBattleData): a click does exactly what a
 * click on the classic map does.
 */
import { useMemo } from "react";
import { MapLegend, type BattleMapProps } from "@/components/tactical/BattleMap";
import { buildBattle } from "./battle";
import { PixelSvg } from "./PixelSvg";
import { PixelFrame } from "./PixelFrame";
import { useBattleData } from "./battleData";

export default function IsoBattleMap(props: BattleMapProps) {
  const { meId, targetId, destination, disabled } = props;
  const { g, reachable, plan, preview, threat, area, clickable, onHit, label, targetName } = useBattleData(props);
  const drawing = useMemo(() => buildBattle(g, {
    meId, targetId, reachable: disabled ? undefined : reachable, threat, area, path: plan?.path ?? [], pathOk: plan?.ok, destination, clickable,
  }), [g, meId, targetId, reachable, threat, area, plan, destination, clickable, disabled]);
  return (
    <div className="space-y-1.5" data-testid="battle-map-pixel">
      <PixelFrame>
        <PixelSvg d={drawing} onHit={clickable ? onHit : undefined} hitLabel={label} />
      </PixelFrame>
      <MapLegend preview={preview} hasDestination={!!destination} targetName={targetName} />
    </div>
  );
}
