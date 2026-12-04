/**
 * The Graphical expansion's settlement map. Takes the classic SettlementMap's
 * props; a click on a neighbouring district calls the same onMove.
 */
import { useMemo, type ComponentProps } from "react";
import type { SettlementMap } from "@/components/wander/SettlementMap";
import { DISTRICT_HINT } from "@/components/wander/SettlementMap";
import { buildSettlement } from "./settlement";
import { DIR_WORD, axialDir, clockText, type WorldClock } from "./engine";
import { PixelSvg } from "./PixelSvg";
import { PixelFrame } from "./PixelFrame";

export type IsoSettlementProps = ComponentProps<typeof SettlementMap> & { heroClass?: string | null; clock?: WorldClock | null };

export default function IsoSettlementMap({ view, canMove, onMove, heroClass, clock, children }: IsoSettlementProps) {
  const drawing = useMemo(() => buildSettlement({
    name: view.name, kind: view.kind, flavor: view.flavor, at: view.at, districts: view.districts, canMove, heroClass, clock, seed: view.key, hint: (k) => DISTRICT_HINT[k as keyof typeof DISTRICT_HINT],
  }), [view, canMove, heroClass, clock?.day, clock?.hour, clock?.weather]);
  const label = (id: string) => {
    const [q, r] = id.slice(2).split(",").map(Number);
    const d = view.districts.find((x) => x.q === q && x.r === r);
    if (!d) return "Walk";
    const dir = axialDir(q - view.at.q, r - view.at.r);
    return `Walk ${dir ? `${DIR_WORD[dir]} ` : ""}to ${d.name}${DISTRICT_HINT[d.kind] ? `: ${DISTRICT_HINT[d.kind]}` : ""}`;
  };
  const onHit = (id: string) => {
    if (!canMove) return;
    const [q, r] = id.slice(2).split(",").map(Number);
    onMove(q, r);
  };
  return (
    <div className="relative" data-testid="settlement-map-pixel">
      <PixelFrame title={clock ? `${view.name} · ${clockText(clock)}` : view.name} right={<span className="text-[#c0cbdc]">{canMove ? "Click a gold district to walk" : ""}</span>}>
        <PixelSvg d={drawing} onHit={canMove ? onHit : undefined} hitLabel={label} />
      </PixelFrame>
      {children}
    </div>
  );
}
