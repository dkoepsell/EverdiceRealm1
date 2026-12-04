/**
 * The Graphical expansion's settlement map. Takes the classic SettlementMap's
 * props; a click on a neighbouring district calls the same onMove.
 */
import { useMemo, type ComponentProps } from "react";
import type { SettlementMap } from "@/components/wander/SettlementMap";
import { DISTRICT_HINT } from "@/components/wander/SettlementMap";
import { buildSettlement } from "./settlement";
import { PixelSvg } from "./PixelSvg";
import { PixelFrame } from "./PixelFrame";

export type IsoSettlementProps = ComponentProps<typeof SettlementMap> & { heroClass?: string | null };

export default function IsoSettlementMap({ view, canMove, onMove, heroClass, children }: IsoSettlementProps) {
  const drawing = useMemo(() => buildSettlement({
    name: view.name, kind: view.kind, flavor: view.flavor, at: view.at, districts: view.districts, canMove, heroClass, seed: view.key,
  }), [view, canMove, heroClass]);
  const label = (id: string) => {
    const [q, r] = id.slice(2).split(",").map(Number);
    const d = view.districts.find((x) => x.q === q && x.r === r);
    return d ? `Walk to ${d.name}${DISTRICT_HINT[d.kind] ? `: ${DISTRICT_HINT[d.kind]}` : ""}` : "Walk";
  };
  const onHit = (id: string) => {
    if (!canMove) return;
    const [q, r] = id.slice(2).split(",").map(Number);
    onMove(q, r);
  };
  return (
    <div className="relative" data-testid="settlement-map-pixel">
      <PixelFrame title={view.name} right={<span className="text-[#c0cbdc]">{canMove ? "Click a gold district to walk" : ""}</span>}>
        <PixelSvg d={drawing} onHit={canMove ? onHit : undefined} hitLabel={label} />
      </PixelFrame>
      {children}
    </div>
  );
}
