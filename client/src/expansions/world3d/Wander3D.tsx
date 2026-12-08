/** Everdice 3D Wander map: the same hexes, route and markers; a click on a gold hex travels, as on the classic map. */
import { useMemo } from "react";
import type { IsoWanderProps } from "../graphical/pixel/IsoWanderMap";
import type { WHex } from "../graphical/pixel/wander";
import { clockText } from "../graphical/pixel/engine";
import { wanderScene } from "./adapters";
import { Frame3D, View3D } from "./View3D";

export default function Wander3D(props: IsoWanderProps) {
  const { hexes, current, route, glyphAt, canMove, onMove, sight, view, heroClass, clock, children } = props;
  const scene = useMemo(
    () => wanderScene({ hexes: hexes as WHex[], current, route, glyphAt: glyphAt as any, canMove, sight, view, heroClass, clock }),
    [hexes, current.q, current.r, route, glyphAt, canMove, sight, view, heroClass, clock?.day, clock?.hour, clock?.weather],
  );
  const onHit = (id: string) => { if (!canMove) return; const [q, r] = id.slice(2).split(",").map(Number); onMove(q, r); };
  return (
    <div className="relative" data-testid="wander-map-3d">
      <Frame3D title={clock ? `The wilds · ${clockText(clock)}` : "The wilds"} right={canMove ? "Click a gold hex to travel" : ""}>
        <View3D scene={scene} onHit={canMove ? onHit : undefined} height={480} />
      </Frame3D>
      {children}
    </div>
  );
}
