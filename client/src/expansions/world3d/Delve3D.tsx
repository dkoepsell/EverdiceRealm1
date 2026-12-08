/** Everdice 3D Delve room: doorways lead where the hex map's rooms do, with the same handler. */
import { useMemo } from "react";
import type { DelveRoomProps } from "../graphical/pixel/IsoDelveRoom";
import type { DelveRoomNode } from "../graphical/pixel/delve";
import { delveScene } from "./adapters";
import { Frame3D, View3D } from "./View3D";

export default function Delve3D<N extends DelveRoomNode & { adjacentNodes: string[] }>(p: DelveRoomProps<N>) {
  const exits = useMemo(() => p.revealed.filter((n) => p.node.adjacentNodes.includes(n.nodeId)), [p.revealed, p.node]);
  const scene = useMemo(() => delveScene({
    node: p.node,
    exits: exits.map((n) => ({ nodeId: n.nodeId, q: n.q, r: n.r, name: n.name, cleared: p.cleared.includes(n.nodeId) })),
    cleared: p.cleared.includes(p.node.nodeId), light: p.lightTicks / (p.maxLight ?? 20), heroClass: p.heroClass, clickable: !!p.onGo,
  }), [p.node, exits, p.cleared, p.lightTicks, p.maxLight, p.heroClass, p.onGo]);
  const onHit = (id: string) => { const n = exits.find((e) => e.nodeId === id.slice(2)); if (n) p.onGo?.(n); };
  return (
    <div data-testid="delve-room-3d">
      <Frame3D title={p.node.name} right={p.onGo && exits.length ? "Click a doorway to go on" : ""}>
        <View3D scene={scene} onHit={p.onGo ? onHit : undefined} height={360} />
      </Frame3D>
    </div>
  );
}
