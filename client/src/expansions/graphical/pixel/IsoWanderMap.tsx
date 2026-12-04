/**
 * The Graphical expansion's Wander map. Takes the classic map's props; a
 * click on a neighbouring hex calls the same onMove the classic map calls.
 */
import { useMemo, type ComponentProps } from "react";
import type { WanderHexMap } from "@/components/wander/WanderHexMap";
import { TERRAIN_LABEL } from "@/components/wander/WanderHexMap";
import { buildWander, type WHex } from "./wander";
import { DIR_WORD, axialDir, clockText, type WorldClock } from "./engine";
import { PixelSvg } from "./PixelSvg";
import { PixelFrame } from "./PixelFrame";

export type IsoWanderProps = ComponentProps<typeof WanderHexMap> & { heroClass?: string | null; clock?: WorldClock | null };

export default function IsoWanderMap(props: IsoWanderProps) {
  const { hexes, current, route, glyphAt, canMove, onMove, sight, view, heroClass, clock, children } = props;
  const drawing = useMemo(
    () => buildWander({ hexes: hexes as WHex[], current, route, glyphAt: glyphAt as any, canMove, sight, view, heroClass, clock }),
    [hexes, current.q, current.r, route, glyphAt, canMove, sight, view, heroClass, clock?.day, clock?.hour, clock?.weather],
  );
  const byKey = useMemo(() => new Map(hexes.map((h) => [`${h.q},${h.r}`, h])), [hexes]);
  const label = (id: string) => {
    const h = byKey.get(id.slice(2));
    if (!h) return "Travel";
    const g = glyphAt(h);
    const dir = axialDir(h.q - current.q, h.r - current.r);
    return `Travel ${dir ? `${DIR_WORD[dir]} ` : ""}into ${TERRAIN_LABEL[h.terrain] ?? h.terrain}${g?.title ? `: ${g.title}` : g?.label ? `: ${g.label}` : ""}`;
  };
  const onHit = (id: string) => {
    if (!canMove) return;
    const [q, r] = id.slice(2).split(",").map(Number);
    onMove(q, r);
  };
  return (
    <div className="relative" data-testid="wander-map-pixel">
      <PixelFrame title={clock ? `The wilds · ${clockText(clock)}` : "The wilds"} right={<span className="text-[#c0cbdc]">{canMove ? "Click a gold hex to travel" : ""}</span>}>
        <PixelSvg d={drawing} onHit={canMove ? onHit : undefined} hitLabel={label} />
      </PixelFrame>
      {children}
    </div>
  );
}
