/** Everdice 3D battle map: the same data and clicks as every other battle view (useBattleData). */
import { useMemo } from "react";
import { MapLegend, type BattleMapProps } from "@/components/tactical/BattleMap";
import { useBattleData } from "../graphical/pixel/battleData";
import { battleScene } from "./adapters";
import { Frame3D, View3D } from "./View3D";

export default function Battle3D(props: BattleMapProps) {
  const { meId, targetId, destination, disabled } = props;
  const { g, reachable, plan, preview, threat, area, clickable, onHit, label, targetName } = useBattleData(props);
  const scene = useMemo(() => battleScene(g, {
    meId, targetId, reachable: disabled ? undefined : reachable, threat, area, path: plan?.path ?? [], pathOk: plan?.ok, destination, clickable,
  }), [g, meId, targetId, reachable, threat, area, plan, destination, clickable, disabled]);
  return (
    <div className="space-y-1.5" data-testid="battle-map-3d">
      <Frame3D title="Battle map" right={clickable ? "Click a blue square to move, a foe to target · drag to turn" : "Drag to turn"}>
        <View3D scene={scene} onHit={clickable ? onHit : undefined} hitLabel={label} height={460} />
      </Frame3D>
      <MapLegend preview={preview} hasDestination={!!destination} targetName={targetName} />
    </div>
  );
}
