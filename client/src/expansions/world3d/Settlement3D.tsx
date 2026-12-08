/** Everdice 3D town: the same districts; a click on a gold district walks there, as on the classic map. */
import { useMemo } from "react";
import type { IsoSettlementProps } from "../graphical/pixel/IsoSettlementMap";
import { DISTRICT_HINT } from "@/components/wander/SettlementMap";
import { clockText } from "../graphical/pixel/engine";
import { settlementScene } from "./adapters";
import { Frame3D, View3D } from "./View3D";

export default function Settlement3D({ view, canMove, onMove, heroClass, clock, children }: IsoSettlementProps) {
  const scene = useMemo(() => settlementScene({
    name: view.name, kind: view.kind, flavor: view.flavor, at: view.at, districts: view.districts, canMove, heroClass, clock,
    hint: (k) => DISTRICT_HINT[k as keyof typeof DISTRICT_HINT],
  }), [view, canMove, heroClass, clock?.day, clock?.hour, clock?.weather]);
  const onHit = (id: string) => { if (!canMove) return; const [q, r] = id.slice(2).split(",").map(Number); onMove(q, r); };
  return (
    <div className="relative" data-testid="settlement-map-3d">
      <Frame3D title={clock ? `${view.name} · ${clockText(clock)}` : view.name} right={canMove ? "Click a gold district to walk" : ""}>
        <View3D scene={scene} onHit={canMove ? onHit : undefined} height={460} />
      </Frame3D>
      {children}
    </div>
  );
}
