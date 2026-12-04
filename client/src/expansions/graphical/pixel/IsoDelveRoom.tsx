/**
 * The Graphical expansion's Delve view: the room you're standing in. Its
 * doorways lead to the neighbouring rooms on the dungeon map, and clicking one
 * calls the same handler as clicking that room on the classic hex map.
 */
import { useMemo } from "react";
import { buildDelveRoom, type DelveRoomNode } from "./delve";
import { DIR_WORD, axialDir } from "./engine";
import { PixelSvg } from "./PixelSvg";
import { PixelFrame } from "./PixelFrame";

export interface DelveRoomProps<N extends DelveRoomNode & { adjacentNodes: string[] }> {
  node: N;
  revealed: N[];
  cleared: string[];
  lightTicks: number;
  maxLight?: number;
  heroClass?: string | null;
  onGo?: (node: N) => void;
}

export default function IsoDelveRoom<N extends DelveRoomNode & { adjacentNodes: string[] }>(p: DelveRoomProps<N>) {
  const exits = useMemo(() => p.revealed.filter((n) => p.node.adjacentNodes.includes(n.nodeId)), [p.revealed, p.node]);
  const drawing = useMemo(() => buildDelveRoom({
    node: p.node,
    exits: exits.map((n) => ({ nodeId: n.nodeId, q: n.q, r: n.r, name: n.name, cleared: p.cleared.includes(n.nodeId) })),
    cleared: p.cleared.includes(p.node.nodeId),
    light: p.lightTicks / (p.maxLight ?? 20),
    heroClass: p.heroClass,
  }), [p.node, exits, p.cleared, p.lightTicks, p.maxLight, p.heroClass]);
  const onHit = (id: string) => {
    const n = exits.find((e) => e.nodeId === id.slice(2));
    if (n) p.onGo?.(n);
  };
  return (
    <div data-testid="delve-room-pixel">
      <PixelFrame title={p.node.name} right={<span className="text-[#c0cbdc]">{p.onGo && exits.length ? "Click a doorway to go on" : ""}</span>}>
        <PixelSvg d={drawing} onHit={p.onGo ? onHit : undefined} hitLabel={(id) => {
          const e = exits.find((x) => x.nodeId === id.slice(2));
          if (!e) return "Go on";
          const dir = axialDir(e.q - p.node.q, e.r - p.node.r);
          return `Go ${dir ? `${DIR_WORD[dir]} ` : ""}to ${e.name}${p.cleared.includes(e.nodeId) ? " (cleared)" : ""}`;
        }} />
      </PixelFrame>
    </div>
  );
}
